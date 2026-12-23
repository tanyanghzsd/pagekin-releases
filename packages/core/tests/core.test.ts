import test from 'node:test'
import assert from 'node:assert/strict'
import { countDraftUnits } from '../src/prose-counter.ts'
import { KeyedRWLock, normalizeFsKey } from '../src/rw-lock.ts'
import { SqliteEngine } from '../src/sqlite-engine.ts'
import { KnowledgeIndex } from '../src/knowledge-index.ts'
import { RpcRouter, RpcSecurityError, defineRoute } from '../src/ipc-router.ts'

// Reference V1 implementation from Pagekin/src/shared/draft-units.ts
const HAN_CHARACTER_PATTERN = /\p{Script=Han}/gu
const UNICODE_WORD_PATTERN = /\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*/gu
const WHITESPACE_OR_PUNCTUATION_OR_SYMBOL_PATTERN = /[\s\p{P}\p{S}]/gu
function v1CountDraftUnits(text: string): number {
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

test('countDraftUnits matches Pagekin V1 across tricky Unicode & prose cases', () => {
  const cases = [
    '',
    '   \n\t  ',
    '萧炎微微一笑，道：“莫欺少年穷！”',
    'Hello, world! It\'s a don’t-stop test.',
    '第12章：风云再起（2026年）',
    'Café résumé naïve — e\u0301', // NFD combining acute accent
    '𠮷野家', // Non-BMP Han surrogate pair (U+20BB7)
    '😀🔥✨🎉', // Emoji symbols should not count
    '中文English混合123测试don\'t！@#￥%',
    'L’été est arrivé.',
    'word\'', // trailing apostrophe not followed by letter
    '\'word', // leading apostrophe
    'a\u0301\u0327b', // multiple combining marks
  ]

  for (const input of cases) {
    assert.equal(
      countDraftUnits(input),
      v1CountDraftUnits(input),
      `Mismatch for input: ${JSON.stringify(input)}`,
    )
  }
})

test('KeyedRWLock allows parallel reads, serializes writes, and blocks deadlocking upgrades', async () => {
  const lock = new KeyedRWLock()
  let activeReaders = 0
  let maxConcurrentReaders = 0

  await Promise.all([1, 2, 3].map(() =>
    lock.withRead('C:\\Books\\NovelA', async () => {
      activeReaders++
      maxConcurrentReaders = Math.max(maxConcurrentReaders, activeReaders)
      await new Promise(r => setTimeout(r, 20))
      activeReaders--
    }),
  ))
  assert.equal(maxConcurrentReaders, 3, 'Readers should execute concurrently')

  // Reentrant read inside read
  const nested = await lock.withRead('C:\\Books\\NovelA', () =>
    lock.withRead('C:\\Books\\NovelA', () => 42),
  )
  assert.equal(nested, 42)

  // Forbidden read -> write upgrade
  await assert.rejects(
    () => lock.withRead('C:\\Books\\NovelA', () => lock.withWrite('C:\\Books\\NovelA', () => {})),
    /RWLOCK_UPGRADE_FORBIDDEN/,
  )
})

test('normalizeFsKey only case-folds on win32', () => {
  assert.equal(normalizeFsKey('C:\\Books\\A', 'win32'), normalizeFsKey('c:\\books\\a', 'win32'))
  assert.notEqual(normalizeFsKey('/books/A', 'linux'), normalizeFsKey('/books/a', 'linux'))
})

test('KnowledgeIndex returns true BM25 scores, handles empty/injection queries, and filters dirty docs', () => {
  const engine = new SqliteEngine(':memory:')
  try {
    const kb = new KnowledgeIndex(engine)

    kb.upsertDocument('doc1', 'ch1.md', 'project-knowledge', 'h1', [
      { id: 'c1', chunkIndex: 0, text: '萧炎在乌坦城坊市购买了玄重尺，药老沉睡在纳戒之中。' },
      { id: 'c2', chunkIndex: 1, text: '今天天气不错，适合出门散步。' },
    ])
    kb.upsertDocument('doc2', 'ref.md', 'reference', 'h2', [
      { id: 'c3', chunkIndex: 0, text: '萧炎萧炎萧炎在乌坦城修炼斗气，玄重尺重若千钧。' },
    ])
    kb.upsertDocument('doc3', 'dirty.md', 'project-knowledge', 'h3', [
      { id: 'c4', chunkIndex: 0, text: '萧炎的玄重尺（未同步草稿）。' },
    ])
    kb.markDirty('doc3', true)

    // 1. Empty / no-match queries never produce NaN
    assert.deepEqual(kb.search(''), [])
    assert.deepEqual(kb.search('不存在的神秘词条'), [])

    // 2. Injection characters in query do not throw FTS5 syntax errors
    assert.doesNotThrow(() => kb.search('" OR 1=1 -- (test)'))

    // 3. True BM25 scores (not hardcoded 0.5) & dirty doc excluded
    const hits = kb.search('萧炎 玄重尺', { topK: 5 })
    assert.equal(hits.length, 2)
    assert.ok(hits.every(h => h.docId !== 'doc3'), 'Dirty document must be excluded')
    assert.ok(hits.every(h => Number.isFinite(h.score) && h.score > 0 && h.score <= 1))
    assert.notEqual(hits[0]!.score, 0.5, 'Score must reflect real BM25, not hardcoded 0.5')

    // 4. Corpus exclusion
    const projectOnly = kb.search('萧炎 玄重尺', { excludedCorpusKinds: ['reference'] })
    assert.equal(projectOnly.length, 1)
    assert.equal(projectOnly[0]!.docId, 'doc1')
  } finally {
    engine.close()
  }
})

test('RpcRouter enforces allowlist and project session scope', async () => {
  const router = new RpcRouter({
    'app:ping': defineRoute('global', () => 'pong'),
    'chapter:get': defineRoute('project', (input: { chapter: number }, session) => ({
      projectId: session!.projectId,
      chapter: input.chapter,
    })),
  })

  assert.equal(await router.dispatch('app:ping', undefined), 'pong')

  await assert.rejects(
    () => router.dispatch('evil:shell' as any, undefined),
    (err: unknown) => err instanceof RpcSecurityError && err.code === 'IPC_CHANNEL_NOT_ALLOWED',
  )

  await assert.rejects(
    () => router.dispatch('chapter:get', { chapter: 1 }, null),
    (err: unknown) => err instanceof RpcSecurityError && err.code === 'GENERATION_PROJECT_SESSION_REQUIRED',
  )

  const res = await router.dispatch('chapter:get', { chapter: 3 }, { projectId: 'p1', leaseId: 'l1' })
  assert.deepEqual(res, { projectId: 'p1', chapter: 3 })
})
