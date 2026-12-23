import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { DatabaseSync } from 'node:sqlite'
import { countDraftUnits, IncrementalProseCounter } from '../src/prose-counter.ts'
import { SqliteEngine } from '../src/sqlite-engine.ts'
import { KnowledgeIndex } from '../src/knowledge-index.ts'
import { ChapterRepository, ProjectRepository, initNovelSchema, type ChapterRow } from '../src/novel-repositories.ts'

// === Reference V1 algorithms copied verbatim from upstream Pagekin v1.5.3 ===

const HAN_CHARACTER_PATTERN = /\p{Script=Han}/gu
const UNICODE_WORD_PATTERN = /\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*/gu
const WHITESPACE_OR_PUNCTUATION_OR_SYMBOL_PATTERN = /[\s\p{P}\p{S}]/gu

function v1CountUncached(text: string): number {
  const normalized = text.normalize('NFC')
  const hanCharacters = normalized.match(HAN_CHARACTER_PATTERN)?.length ?? 0
  const withoutHan = normalized.replace(HAN_CHARACTER_PATTERN, ' ')
  const words = withoutHan.match(UNICODE_WORD_PATTERN)?.length ?? 0
  const otherVisibleCodePoints = [...withoutHan
    .replace(UNICODE_WORD_PATTERN, '')
    .replace(WHITESPACE_OR_PUNCTUATION_OR_SYMBOL_PATTERN, '')]
    .length
  return hanCharacters + words + otherVisibleCodePoints
}

function v1FullTextTerms(query: string): string[] {
  const words = query.match(/\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{N}-])+/gu) ?? []
  const terms = words.flatMap(word => {
    const chars = Array.from(word)
    return /\p{Script=Han}/u.test(word) && chars.length > 2 ? chars.slice(1).map((char, index) => chars[index]! + char) : [word]
  })
  const meaningful = terms.filter(term => Array.from(term).length >= 2)
  return [...new Set(meaningful.length ? meaningful : terms)].slice(0, 48)
}

function v1Occurrences(text: string, term: string): number {
  let count = 0
  for (let index = text.indexOf(term); index >= 0; index = text.indexOf(term, index + term.length)) count++
  return count
}

function v1LinearSearch(rows: ReadonlyArray<{ text: string; fileName: string }>, query: string, topK: number) {
  const terms = v1FullTextTerms(query)
  // Simulates LanceDB LIKE '%term1%' OR ... linear scan + JS rankFullText
  const filtered = rows.filter(row => terms.some(t => row.text.includes(t)))
  if (filtered.length === 0) return []
  const counted = filtered.map(row => ({
    row,
    length: Array.from(row.text).length,
    counts: terms.map(term => v1Occurrences(row.text, term)),
  }))
  const averageLength = counted.reduce((sum, item) => sum + item.length, 0) / counted.length
  const totalRows = rows.length
  const idf = terms.map((_, index) => {
    const df = counted.filter(item => item.counts[index]! > 0).length
    return Math.log(1 + (totalRows - df + 0.5) / (df + 0.5))
  })
  return counted
    .map(({ row, length, counts }) => ({
      row,
      score: counts.reduce((sum, count, index) => count
        ? sum + idf[index]! * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * length / averageLength))
        : sum, 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
}

// === Benchmark 1: Prose Word Counting (10,000-char chapter) ===
const sampleParagraph = '萧炎站在青石台阶之上，望着远处云雾缭绕的迦南学院，手中紧握着那柄漆黑如墨的玄重尺。“三年之约，终于到了。”他低声喃喃，体内斗气如江河奔涌，Hello World 123！'
const chapterText = sampleParagraph.repeat(105) // ~10,000 chars

// Warmup
for (let i = 0; i < 10; i++) {
  v1CountUncached(chapterText)
  countDraftUnits(chapterText)
}

const PROSE_ITERS = 200
const t0 = performance.now()
let v1Sum = 0
for (let i = 0; i < PROSE_ITERS; i++) v1Sum += v1CountUncached(chapterText)
const v1ProseMs = performance.now() - t0

const t1 = performance.now()
let v2Sum = 0
for (let i = 0; i < PROSE_ITERS; i++) v2Sum += countDraftUnits(chapterText)
const v2ProseMs = performance.now() - t1

if (v1Sum !== v2Sum) throw new Error(`Parity mismatch: ${v1Sum} vs ${v2Sum}`)

// === Benchmark 2: Full-Text Search over 5,000-chunk Novel Corpus ===
const CHUNK_COUNT = 5000
const corpus: Array<{ id: string; text: string; fileName: string }> = []
const fillers = [
  '微风拂过山谷，树叶沙沙作响，远处的钟声在暮色中回荡。',
  '长老缓缓睁开双眼，目光如电，扫过台下数百名年轻弟子。',
  '炼丹炉内火焰升腾，药香弥漫了整座石室，众人屏息以待。',
  '夜色如墨，城墙上的火把在寒风中摇曳不定，守卫警惕地巡视。',
  '茶馆里人声鼎沸，说书先生惊堂木一拍，讲起百年前的旧事。',
]

const engine = new SqliteEngine(':memory:')
const kb = new KnowledgeIndex(engine)

const chunksForDoc: Array<{ id: string; chunkIndex: number; text: string }> = []
for (let i = 0; i < CHUNK_COUNT; i++) {
  const special = i % 250 === 0 ? '萧炎挥动玄重尺，在乌坦城广场施展八极崩，震退纳兰嫣然。' : ''
  const text = `${fillers[i % fillers.length]!.repeat(4)}${special}`
  const id = `c-${i}`
  corpus.push({ id, text, fileName: `chapter-${Math.floor(i / 50) + 1}.md` })
  chunksForDoc.push({ id, chunkIndex: i, text })
}
kb.upsertDocument('book-1', 'novel.md', 'project-knowledge', 'hash-1', chunksForDoc)

const query = '萧炎在乌坦城挥动玄重尺施展八极崩'
const SEARCH_ITERS = 100

// Warmup
for (let i = 0; i < 5; i++) {
  v1LinearSearch(corpus, query, 5)
  kb.search(query, { topK: 5 })
}

const s0 = performance.now()
for (let i = 0; i < SEARCH_ITERS; i++) v1LinearSearch(corpus, query, 5)
const v1SearchMs = performance.now() - s0

const s1 = performance.now()
for (let i = 0; i < SEARCH_ITERS; i++) kb.search(query, { topK: 5 })
const v2SearchMs = performance.now() - s1

engine.close()

console.log('=== Pagekin V1 vs Pagekin-Next V2 Benchmarks ===')
console.log(
  `1. Prose Counter (${PROSE_ITERS}x ~10k chars): V1=${v1ProseMs.toFixed(2)}ms | V2=${v2ProseMs.toFixed(2)}ms | Speedup=${(v1ProseMs / v2ProseMs).toFixed(1)}x`,
)
console.log(
  `2. Full-Text Search (${SEARCH_ITERS}x over ${CHUNK_COUNT} chunks): V1=${v1SearchMs.toFixed(2)}ms | V2=${v2SearchMs.toFixed(2)}ms | Speedup=${(v1SearchMs / v2SearchMs).toFixed(1)}x`,
)

// === Benchmark 3: SQLite Uncached prepare() vs SqliteEngine + BaseRepository ===
const CHAPTER_COUNT = 1000
const sampleChapters: ChapterRow[] = Array.from({ length: CHAPTER_COUNT }, (_, i) => ({
  id: `ch-${i}`,
  project_id: 'proj-bench',
  chapter_number: i + 1,
  title: `第${i + 1}章 风起`,
  status: 'drafting',
  content: `第${i + 1}章正文内容。`,
  word_count: 8,
  updated_at: '2026-12-04T00:00:00.000Z',
}))

// V1 style: uncached db.prepare() per call without batched transaction
const v1Db = new DatabaseSync(':memory:')
v1Db.exec(`
  CREATE TABLE projects (id TEXT PRIMARY KEY);
  INSERT INTO projects VALUES ('proj-bench');
  CREATE TABLE chapters (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL, chapter_number INTEGER NOT NULL,
    title TEXT NOT NULL, status TEXT NOT NULL, content TEXT NOT NULL,
    word_count INTEGER NOT NULL, updated_at TEXT NOT NULL
  );
`)
const dbT0 = performance.now()
for (const ch of sampleChapters) {
  v1Db.prepare('INSERT INTO chapters (id, project_id, chapter_number, title, status, content, word_count, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(ch.id, ch.project_id, ch.chapter_number, ch.title, ch.status, ch.content, ch.word_count, ch.updated_at)
}
for (let i = 0; i < CHAPTER_COUNT; i++) {
  v1Db.prepare('SELECT id, project_id, chapter_number, title, status, content, word_count, updated_at FROM chapters WHERE id = ?').get(`ch-${i}`)
}
const v1DbMs = performance.now() - dbT0
v1Db.close()

// V2 style: SqliteEngine (stmt cache + WAL pragmas) + BaseRepository.upsertMany
const v2Engine = new SqliteEngine(':memory:')
initNovelSchema(v2Engine)
new ProjectRepository(v2Engine).upsert({
  id: 'proj-bench',
  title: 'Bench',
  genre: '玄幻',
  language: 'zh-CN',
  planned_chapters: 1000,
  target_words_per_chapter: 3000,
  created_at: '2026-12-04T00:00:00.000Z',
  updated_at: '2026-12-04T00:00:00.000Z',
})
const v2Repo = new ChapterRepository(v2Engine)
const dbT1 = performance.now()
v2Repo.upsertMany(sampleChapters)
for (let i = 0; i < CHAPTER_COUNT; i++) {
  v2Repo.findById(`ch-${i}`)
}
const v2DbMs = performance.now() - dbT1
v2Engine.close()

console.log(
  `3. SQLite Repo (${CHAPTER_COUNT} inserts + ${CHAPTER_COUNT} reads): V1=${v1DbMs.toFixed(2)}ms | V2=${v2DbMs.toFixed(2)}ms | Speedup=${(v1DbMs / v2DbMs).toFixed(1)}x`,
)

// === Benchmark 4: Live Editor Keystroke Word Count (10,000-char chapter, 100 lines) ===
const editorLines = Array.from({ length: 100 }, () => sampleParagraph)
const editorText = editorLines.join('\n')
const incCounter = new IncrementalProseCounter(editorText)
for (let i = 0; i < 10; i++) incCounter.replaceLines(50, 1, [`修改后的第50行内容 ${i}`])

const k0 = performance.now()
let k1Sum = 0
for (let i = 0; i < PROSE_ITERS; i++) {
  editorLines[50] = `修改后的第50行内容 ${i}`
  k1Sum += v1CountUncached(editorLines.join('\n'))
}
const v1KeystrokeMs = performance.now() - k0

const k1 = performance.now()
let k2Sum = 0
for (let i = 0; i < PROSE_ITERS; i++) {
  k2Sum += incCounter.replaceLines(50, 1, [`修改后的第50行内容 ${i}`])
}
const v2KeystrokeMs = performance.now() - k1
if (k1Sum !== k2Sum) throw new Error(`Keystroke parity mismatch: ${k1Sum} vs ${k2Sum}`)

console.log(
  `4. Live Editor Keystroke (${PROSE_ITERS}x single-line edit in ~10k chars): V1=${v1KeystrokeMs.toFixed(2)}ms | V2=${v2KeystrokeMs.toFixed(2)}ms | Speedup=${(v1KeystrokeMs / v2KeystrokeMs).toFixed(1)}x`,
)

// === Benchmark 5: Real Disk-Backed SQLite (Unbatched FULL sync vs WAL + NORMAL + upsertMany) ===
const DISK_COUNT = 200
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pagekin-bench-'))
try {
  const v1File = path.join(tmpDir, 'v1.db')
  const v2File = path.join(tmpDir, 'v2.db')
  const diskChapters = sampleChapters.slice(0, DISK_COUNT)

  const d1 = new DatabaseSync(v1File)
  d1.exec(`
    CREATE TABLE chapters (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL, chapter_number INTEGER NOT NULL,
      title TEXT NOT NULL, status TEXT NOT NULL, content TEXT NOT NULL,
      word_count INTEGER NOT NULL, updated_at TEXT NOT NULL
    );
  `)
  const dt0 = performance.now()
  for (const ch of diskChapters) {
    d1.prepare('INSERT INTO chapters (id, project_id, chapter_number, title, status, content, word_count, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(ch.id, ch.project_id, ch.chapter_number, ch.title, ch.status, ch.content, ch.word_count, ch.updated_at)
  }
  const v1DiskMs = performance.now() - dt0
  d1.close()

  const d2Engine = new SqliteEngine(v2File)
  initNovelSchema(d2Engine)
  new ProjectRepository(d2Engine).upsert({
    id: 'proj-bench', title: 'Bench', genre: '玄幻', language: 'zh-CN',
    planned_chapters: 1000, target_words_per_chapter: 3000,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  })
  const d2Repo = new ChapterRepository(d2Engine)
  const dt1 = performance.now()
  d2Repo.upsertMany(diskChapters)
  const v2DiskMs = performance.now() - dt1
  d2Engine.close()

  console.log(
    `5. Disk SQLite (${DISK_COUNT} chapter writes): V1=${v1DiskMs.toFixed(2)}ms | V2=${v2DiskMs.toFixed(2)}ms | Speedup=${(v1DiskMs / v2DiskMs).toFixed(1)}x`,
  )
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true })
}
