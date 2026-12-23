import type { SqliteEngine } from './sqlite-engine.ts'

export type KnowledgeCorpusKind = 'reference' | 'project-knowledge' | 'unknown'

export interface ChunkInput {
  id: string
  chunkIndex: number
  text: string
  chapterNumber?: number | null
  chapterTitle?: string | null
}

export interface SearchResult {
  docId: string
  fileName: string
  text: string
  score: number
  corpusKind: KnowledgeCorpusKind
}

export interface SearchOptions {
  topK?: number
  excludedCorpusKinds?: readonly KnowledgeCorpusKind[]
  excludedDocumentIds?: readonly string[]
}

const MAX_QUERY_TERMS = 48
const RE_TOKEN_RUN = /\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{N}-])+/gu
const RE_HAS_HAN = /\p{Script=Han}/u

/**
 * Tokenize text into CJK bigrams + non-Han words for SQLite FTS5 inverted indexing.
 * Preserves Pagekin V1's CJK bigram semantics without needing native ICU/Jieba plugins.
 */
export function tokenizeForFts(text: string): string {
  const runs = text.match(RE_TOKEN_RUN)
  if (!runs || runs.length === 0) return ''

  const out: string[] = []
  for (let r = 0; r < runs.length; r++) {
    const run = runs[r]!
    if (RE_HAS_HAN.test(run)) {
      const chars = Array.from(run)
      if (chars.length <= 2) {
        out.push(run)
      } else {
        for (let i = 1; i < chars.length; i++) {
          out.push(chars[i - 1]! + chars[i]!)
        }
      }
    } else {
      out.push(run)
    }
  }
  return out.join(' ')
}

/**
 * Extract deduplicated query terms (up to MAX_QUERY_TERMS) matching V1 `fullTextTerms`.
 */
export function extractQueryTerms(query: string): string[] {
  const runs = query.match(RE_TOKEN_RUN)
  if (!runs || runs.length === 0) return []

  const allTerms: string[] = []
  const meaningful: string[] = []
  const seenAll = new Set<string>()
  const seenMeaningful = new Set<string>()

  for (let r = 0; r < runs.length; r++) {
    const run = runs[r]!
    if (RE_HAS_HAN.test(run)) {
      const chars = Array.from(run)
      if (chars.length <= 2) {
        if (!seenAll.has(run)) {
          seenAll.add(run)
          allTerms.push(run)
        }
        if (chars.length >= 2 && !seenMeaningful.has(run)) {
          seenMeaningful.add(run)
          meaningful.push(run)
        }
      } else {
        for (let i = 1; i < chars.length; i++) {
          const bigram = chars[i - 1]! + chars[i]!
          if (!seenAll.has(bigram)) {
            seenAll.add(bigram)
            allTerms.push(bigram)
          }
          if (!seenMeaningful.has(bigram)) {
            seenMeaningful.add(bigram)
            meaningful.push(bigram)
          }
        }
      }
    } else {
      if (!seenAll.has(run)) {
        seenAll.add(run)
        allTerms.push(run)
      }
      if (Array.from(run).length >= 2 && !seenMeaningful.has(run)) {
        seenMeaningful.add(run)
        meaningful.push(run)
      }
    }
  }

  const chosen = meaningful.length > 0 ? meaningful : allTerms
  return chosen.slice(0, MAX_QUERY_TERMS)
}

function buildFtsMatchQuery(terms: readonly string[]): string {
  return terms.map(t => `"${t.replace(/"/g, '""')}"`).join(' OR ')
}

function escapeSqlLike(value: string): string {
  return value.replace(/[\\%_]/g, ch => `\\${ch}`)
}

/**
 * High-performance SQLite FTS5 Knowledge Base index.
 *
 * Replaces Pagekin V1's LanceDB `LIKE '%...%'` linear scan + JS `rankFullText`
 * + per-search `fs.readFileSync('knowledge-copies/*.json')` storm.
 *
 * Fixes V1 bugs:
 * - B1: Preserves real BM25 relevance scores (normalized to `(0, 1]`) instead of hardcoding `0.5`.
 * - B2: Zero `NaN` division-by-zero when query has no matches.
 * - B3: Tracks `index_dirty` in SQLite instead of reading N JSON files from disk per search.
 */
export class KnowledgeIndex {
  private readonly engine: SqliteEngine

  constructor(engine: SqliteEngine) {
    this.engine = engine
    this.initSchema()
  }

  private initSchema(): void {
    this.engine.exec(`
      CREATE TABLE IF NOT EXISTS kb_documents (
        id TEXT PRIMARY KEY,
        file_name TEXT NOT NULL,
        corpus_kind TEXT NOT NULL DEFAULT 'unknown',
        indexed_hash TEXT NOT NULL,
        index_dirty INTEGER NOT NULL DEFAULT 0,
        imported_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kb_chunks (
        rowid INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        doc_id TEXT NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        chapter_number INTEGER,
        chapter_title TEXT,
        text TEXT NOT NULL,
        tokens TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_kb_chunks_doc_id ON kb_chunks(doc_id);
      CREATE INDEX IF NOT EXISTS idx_kb_docs_dirty ON kb_documents(index_dirty);

      CREATE VIRTUAL TABLE IF NOT EXISTS kb_chunks_fts USING fts5(
        tokens,
        content='kb_chunks',
        content_rowid='rowid',
        tokenize='unicode61'
      );

      CREATE TRIGGER IF NOT EXISTS kb_chunks_ai AFTER INSERT ON kb_chunks BEGIN
        INSERT INTO kb_chunks_fts(rowid, tokens) VALUES (new.rowid, new.tokens);
      END;
      CREATE TRIGGER IF NOT EXISTS kb_chunks_ad AFTER DELETE ON kb_chunks BEGIN
        INSERT INTO kb_chunks_fts(kb_chunks_fts, rowid, tokens) VALUES('delete', old.rowid, old.tokens);
      END;
      CREATE TRIGGER IF NOT EXISTS kb_chunks_au AFTER UPDATE ON kb_chunks BEGIN
        INSERT INTO kb_chunks_fts(kb_chunks_fts, rowid, tokens) VALUES('delete', old.rowid, old.tokens);
        INSERT INTO kb_chunks_fts(rowid, tokens) VALUES (new.rowid, new.tokens);
      END;
    `)
  }

  upsertDocument(
    docId: string,
    fileName: string,
    corpusKind: KnowledgeCorpusKind,
    indexedHash: string,
    chunks: readonly ChunkInput[],
    importedAt: string = new Date().toISOString(),
  ): void {
    this.engine.transaction(() => {
      this.engine.stmt(`
        INSERT INTO kb_documents (id, file_name, corpus_kind, indexed_hash, index_dirty, imported_at)
        VALUES (?, ?, ?, ?, 0, ?)
        ON CONFLICT(id) DO UPDATE SET
          file_name = excluded.file_name,
          corpus_kind = excluded.corpus_kind,
          indexed_hash = excluded.indexed_hash,
          index_dirty = 0,
          imported_at = excluded.imported_at
      `).run(docId, fileName, corpusKind, indexedHash, importedAt)

      this.engine.stmt('DELETE FROM kb_chunks WHERE doc_id = ?').run(docId)

      const insertChunk = this.engine.stmt(`
        INSERT INTO kb_chunks (id, doc_id, chunk_index, chapter_number, chapter_title, text, tokens)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)

      for (const chunk of chunks) {
        insertChunk.run(
          chunk.id,
          docId,
          chunk.chunkIndex,
          chunk.chapterNumber ?? null,
          chunk.chapterTitle ?? null,
          chunk.text,
          tokenizeForFts(chunk.text),
        )
      }
    })
  }

  markDirty(docId: string, dirty: boolean = true): void {
    this.engine.stmt('UPDATE kb_documents SET index_dirty = ? WHERE id = ?').run(dirty ? 1 : 0, docId)
  }

  removeDocument(docId: string): void {
    this.engine.stmt('DELETE FROM kb_documents WHERE id = ?').run(docId)
  }

  /**
   * Sub-millisecond full-text search using SQLite FTS5 + C-level BM25.
   * Deduplicates identical `(fileName, text)` pairs while preserving top BM25 score.
   */
  search(queryText: string, options: SearchOptions = {}): SearchResult[] {
    const rawTopK = options.topK ?? 5
    if (!Number.isFinite(rawTopK) || rawTopK <= 0) return []
    const topK = Math.min(Math.floor(rawTopK), 500)

    const terms = extractQueryTerms(queryText)
    if (terms.length === 0) return []

    const excludedKinds = options.excludedCorpusKinds ?? []
    const excludedDocs = options.excludedDocumentIds ?? []
    const fetchLimit = Math.max(topK * 3, 20)

    const singleHanTerms = terms.filter(t => Array.from(t).length === 1 && RE_HAS_HAN.test(t))
    const ftsTerms = terms.filter(t => !(Array.from(t).length === 1 && RE_HAS_HAN.test(t)))

    const seen = new Set<string>()
    const results: SearchResult[] = []

    // Primary path: sub-millisecond FTS5 inverted index
    if (ftsTerms.length > 0) {
      const matchExpr = buildFtsMatchQuery(ftsTerms)
      const clauses: string[] = ['kb_chunks_fts MATCH ?', 'd.index_dirty = 0']
      const params: Array<string | number> = [matchExpr]

      if (excludedKinds.length > 0) {
        clauses.push(`d.corpus_kind NOT IN (${excludedKinds.map(() => '?').join(',')})`)
        params.push(...excludedKinds)
      }
      if (excludedDocs.length > 0) {
        clauses.push(`d.id NOT IN (${excludedDocs.map(() => '?').join(',')})`)
        params.push(...excludedDocs)
      }
      params.push(fetchLimit)

      const sql = `
        SELECT
          c.doc_id AS docId,
          d.file_name AS fileName,
          d.corpus_kind AS corpusKind,
          c.text AS text,
          bm25(kb_chunks_fts) AS rawScore
        FROM kb_chunks_fts
        JOIN kb_chunks c ON c.rowid = kb_chunks_fts.rowid
        JOIN kb_documents d ON d.id = c.doc_id
        WHERE ${clauses.join(' AND ')}
        ORDER BY rawScore ASC, c.text ASC, d.file_name ASC
        LIMIT ?
      `

      const rows = this.engine.stmt(sql).all(...params) as Array<{
        docId: string
        fileName: string
        corpusKind: KnowledgeCorpusKind
        text: string
        rawScore: number
      }>

      for (const row of rows) {
        const dedupKey = `${row.fileName}\0${row.text}`
        if (seen.has(dedupKey)) continue
        seen.add(dedupKey)

        const positiveRelevance = Math.max(0, -row.rawScore)
        const normalizedScore = positiveRelevance / (1 + positiveRelevance)
        results.push({
          docId: row.docId,
          fileName: row.fileName,
          text: row.text,
          score: normalizedScore,
          corpusKind: row.corpusKind,
        })
        if (results.length >= topK) return results
      }
    }

    // Fallback for single-character Han queries (which cannot form 2-char bigrams)
    if (singleHanTerms.length > 0 && results.length < topK) {
      const likeClauses = singleHanTerms.map(() => "c.text LIKE ? ESCAPE '\\'")
      const clauses: string[] = [`(${likeClauses.join(' OR ')})`, 'd.index_dirty = 0']
      const params: Array<string | number> = singleHanTerms.map(t => `%${escapeSqlLike(t)}%`)

      if (excludedKinds.length > 0) {
        clauses.push(`d.corpus_kind NOT IN (${excludedKinds.map(() => '?').join(',')})`)
        params.push(...excludedKinds)
      }
      if (excludedDocs.length > 0) {
        clauses.push(`d.id NOT IN (${excludedDocs.map(() => '?').join(',')})`)
        params.push(...excludedDocs)
      }
      params.push(fetchLimit)

      const fallbackSql = `
        SELECT
          c.doc_id AS docId,
          d.file_name AS fileName,
          d.corpus_kind AS corpusKind,
          c.text AS text
        FROM kb_chunks c
        JOIN kb_documents d ON d.id = c.doc_id
        WHERE ${clauses.join(' AND ')}
        ORDER BY c.text ASC, d.file_name ASC
        LIMIT ?
      `
      const rows = this.engine.stmt(fallbackSql).all(...params) as Array<{
        docId: string
        fileName: string
        corpusKind: KnowledgeCorpusKind
        text: string
      }>
      for (const row of rows) {
        const dedupKey = `${row.fileName}\0${row.text}`
        if (seen.has(dedupKey)) continue
        seen.add(dedupKey)
        results.push({
          docId: row.docId,
          fileName: row.fileName,
          text: row.text,
          score: 0.25, // Single-char fallback relevance below multi-term BM25
          corpusKind: row.corpusKind,
        })
        if (results.length >= topK) break
      }
    }

    return results
  }

  getStats(): { documentCount: number; totalChunks: number } {
    const docRow = this.engine.stmt('SELECT COUNT(*) AS cnt FROM kb_documents').get() as { cnt: number }
    const chunkRow = this.engine.stmt('SELECT COUNT(*) AS cnt FROM kb_chunks').get() as { cnt: number }
    return {
      documentCount: docRow.cnt,
      totalChunks: chunkRow.cnt,
    }
  }
}
