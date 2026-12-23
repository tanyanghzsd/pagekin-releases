import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import type BetterSqlite3 from 'better-sqlite3'

const require = createRequire(import.meta.url)
const Database = require('better-sqlite3') as typeof import('better-sqlite3')

const RE_TOKEN_RUN = /\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{N}-])+/gu
const RE_HAS_HAN = /\p{Script=Han}/u

const sidecarPool = new Map<string, { db: BetterSqlite3.Database; stmts: Map<string, BetterSqlite3.Statement> }>()

function sidecarPath(projectStorageRoot: string): string {
  return path.join(projectStorageRoot, 'fts5-index.db')
}

export function tokenizeForFts5(text: string): string {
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
        for (let i = 1; i < chars.length; i++) out.push(chars[i - 1]! + chars[i]!)
      }
    } else {
      out.push(run)
    }
  }
  return out.join(' ')
}

function getSidecar(projectStorageRoot: string): { db: BetterSqlite3.Database; stmt: (sql: string) => BetterSqlite3.Statement } {
  const file = sidecarPath(projectStorageRoot)
  let entry = sidecarPool.get(file)
  if (!entry) {
    fs.mkdirSync(projectStorageRoot, { recursive: true })
    const db = new Database(file)
    db.pragma('journal_mode = WAL')
    db.pragma('synchronous = NORMAL')
    db.pragma('busy_timeout = 5000')
    db.pragma('cache_size = -16384')
    db.pragma('temp_store = MEMORY')
    db.exec(`
      CREATE TABLE IF NOT EXISTS fts_docs (
        doc_id TEXT PRIMARY KEY,
        file_name TEXT NOT NULL,
        corpus_kind TEXT NOT NULL DEFAULT 'unknown',
        index_dirty INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS fts_chunks (
        rowid INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        doc_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        corpus_kind TEXT NOT NULL DEFAULT 'unknown',
        text TEXT NOT NULL,
        tokens TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_fts_chunks_doc ON fts_chunks(doc_id);
      CREATE INDEX IF NOT EXISTS idx_fts_docs_dirty ON fts_docs(index_dirty);
      CREATE VIRTUAL TABLE IF NOT EXISTS fts_chunks_idx USING fts5(
        tokens,
        content='fts_chunks',
        content_rowid='rowid',
        tokenize='unicode61'
      );
      CREATE TRIGGER IF NOT EXISTS fts_chunks_ai AFTER INSERT ON fts_chunks BEGIN
        INSERT INTO fts_chunks_idx(rowid, tokens) VALUES (new.rowid, new.tokens);
      END;
      CREATE TRIGGER IF NOT EXISTS fts_chunks_ad AFTER DELETE ON fts_chunks BEGIN
        INSERT INTO fts_chunks_idx(fts_chunks_idx, rowid, tokens) VALUES('delete', old.rowid, old.tokens);
      END;
      CREATE TRIGGER IF NOT EXISTS fts_chunks_au AFTER UPDATE ON fts_chunks BEGIN
        INSERT INTO fts_chunks_idx(fts_chunks_idx, rowid, tokens) VALUES('delete', old.rowid, old.tokens);
        INSERT INTO fts_chunks_idx(rowid, tokens) VALUES (new.rowid, new.tokens);
      END;
    `)
    entry = { db, stmts: new Map() }
    sidecarPool.set(file, entry)
  }
  return {
    db: entry.db,
    stmt: (sql: string) => {
      let s = entry!.stmts.get(sql)
      if (!s) {
        s = entry!.db.prepare(sql)
        entry!.stmts.set(sql, s)
      }
      return s
    },
  }
}

export function hasFts5Sidecar(projectStorageRoot: string): boolean {
  return fs.existsSync(sidecarPath(projectStorageRoot))
}

export function closeFts5Sidecar(projectStorageRoot: string): void {
  const file = sidecarPath(projectStorageRoot)
  const entry = sidecarPool.get(file)
  if (entry) {
    sidecarPool.delete(file)
    entry.db.close()
  }
}

export function clearFts5Sidecar(projectStorageRoot: string): void {
  closeFts5Sidecar(projectStorageRoot)
  for (const suffix of ['', '-wal', '-shm']) {
    const f = sidecarPath(projectStorageRoot) + suffix
    if (fs.existsSync(f)) fs.rmSync(f, { force: true })
  }
}

export function upsertFts5Chunks(
  projectStorageRoot: string,
  chunks: ReadonlyArray<{ id: string; docId: string; fileName: string; corpusKind: string; text: string }>,
): void {
  if (chunks.length === 0) return
  const { db, stmt } = getSidecar(projectStorageRoot)
  db.transaction(() => {
    const upsertDoc = stmt(`
      INSERT INTO fts_docs (doc_id, file_name, corpus_kind, index_dirty)
      VALUES (?, ?, ?, 0)
      ON CONFLICT(doc_id) DO UPDATE SET file_name = excluded.file_name, corpus_kind = excluded.corpus_kind
    `)
    const upsertChunk = stmt(`
      INSERT INTO fts_chunks (id, doc_id, file_name, corpus_kind, text, tokens)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        doc_id = excluded.doc_id,
        file_name = excluded.file_name,
        corpus_kind = excluded.corpus_kind,
        text = excluded.text,
        tokens = excluded.tokens
    `)
    const seenDocs = new Set<string>()
    for (const c of chunks) {
      if (!seenDocs.has(c.docId)) {
        seenDocs.add(c.docId)
        upsertDoc.run(c.docId, c.fileName, c.corpusKind)
      }
      upsertChunk.run(c.id, c.docId, c.fileName, c.corpusKind, c.text, tokenizeForFts5(c.text))
    }
  })()
}

export function replaceFts5DocumentChunks(
  projectStorageRoot: string,
  docId: string,
  fileName: string,
  corpusKind: string,
  chunks: ReadonlyArray<{ id: string; text: string }>,
): void {
  const { db, stmt } = getSidecar(projectStorageRoot)
  db.transaction(() => {
    stmt(`
      INSERT INTO fts_docs (doc_id, file_name, corpus_kind, index_dirty)
      VALUES (?, ?, ?, 0)
      ON CONFLICT(doc_id) DO UPDATE SET file_name = excluded.file_name, corpus_kind = excluded.corpus_kind, index_dirty = 0
    `).run(docId, fileName, corpusKind)
    stmt('DELETE FROM fts_chunks WHERE doc_id = ?').run(docId)
    const insertChunk = stmt(`
      INSERT INTO fts_chunks (id, doc_id, file_name, corpus_kind, text, tokens)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    for (const c of chunks) {
      insertChunk.run(c.id, docId, fileName, corpusKind, c.text, tokenizeForFts5(c.text))
    }
  })()
}

export function removeFts5Document(projectStorageRoot: string, docId: string): void {
  if (!hasFts5Sidecar(projectStorageRoot)) return
  const { db, stmt } = getSidecar(projectStorageRoot)
  db.transaction(() => {
    stmt('DELETE FROM fts_chunks WHERE doc_id = ?').run(docId)
    stmt('DELETE FROM fts_docs WHERE doc_id = ?').run(docId)
  })()
}

export function setFts5DocumentDirty(projectStorageRoot: string, docId: string, dirty: boolean): void {
  if (!hasFts5Sidecar(projectStorageRoot)) return
  const { stmt } = getSidecar(projectStorageRoot)
  stmt('UPDATE fts_docs SET index_dirty = ? WHERE doc_id = ?').run(dirty ? 1 : 0, docId)
}

export function queryFts5Candidates(
  projectStorageRoot: string,
  terms: readonly string[],
  excludedCorpusKinds: readonly string[] = [],
  excludedDocIds: readonly string[] = [],
): { candidates: Array<{ id: string; docId: string; fileName: string; text: string; corpusKind: string }>; totalScopedRows: number } | null {
  if (!hasFts5Sidecar(projectStorageRoot)) return null
  const { stmt } = getSidecar(projectStorageRoot)

  const scopeClauses: string[] = ['d.index_dirty = 0']
  const scopeParams: Array<string | number> = []
  if (excludedCorpusKinds.length > 0) {
    scopeClauses.push(`c.corpus_kind NOT IN (${excludedCorpusKinds.map(() => '?').join(',')})`)
    scopeParams.push(...excludedCorpusKinds)
  }
  if (excludedDocIds.length > 0) {
    scopeClauses.push(`c.doc_id NOT IN (${excludedDocIds.map(() => '?').join(',')})`)
    scopeParams.push(...excludedDocIds)
  }
  const scopeWhere = scopeClauses.join(' AND ')

  const countRow = stmt(`
    SELECT COUNT(*) AS cnt
    FROM fts_chunks c
    JOIN fts_docs d ON d.doc_id = c.doc_id
    WHERE ${scopeWhere}
  `).get(...scopeParams) as { cnt: number }

  if (countRow.cnt === 0) {
    return { candidates: [], totalScopedRows: 0 }
  }

  // If no query terms, return all scoped chunks (matching V1 `text LIKE '%%'`)
  if (terms.length === 0) {
    const rows = stmt(`
      SELECT c.id AS id, c.doc_id AS docId, c.file_name AS fileName, c.text AS text, c.corpus_kind AS corpusKind
      FROM fts_chunks c
      JOIN fts_docs d ON d.doc_id = c.doc_id
      WHERE ${scopeWhere}
    `).all(...scopeParams) as Array<{ id: string; docId: string; fileName: string; text: string; corpusKind: string }>
    return { candidates: rows, totalScopedRows: countRow.cnt }
  }

  const singleHanTerms = terms.filter(t => Array.from(t).length === 1 && RE_HAS_HAN.test(t))
  const ftsTerms = terms.filter(t => !(Array.from(t).length === 1 && RE_HAS_HAN.test(t)))

  const candidateMap = new Map<string, { id: string; docId: string; fileName: string; text: string; corpusKind: string }>()

  if (ftsTerms.length > 0) {
    const matchExpr = ftsTerms.map(t => `"${t.replace(/"/g, '""')}"`).join(' OR ')
    const rows = stmt(`
      SELECT c.id AS id, c.doc_id AS docId, c.file_name AS fileName, c.text AS text, c.corpus_kind AS corpusKind
      FROM fts_chunks_idx
      JOIN fts_chunks c ON c.rowid = fts_chunks_idx.rowid
      JOIN fts_docs d ON d.doc_id = c.doc_id
      WHERE fts_chunks_idx MATCH ? AND ${scopeWhere}
    `).all(matchExpr, ...scopeParams) as Array<{ id: string; docId: string; fileName: string; text: string; corpusKind: string }>
    for (const r of rows) candidateMap.set(r.id, r)
  }

  if (singleHanTerms.length > 0) {
    const likeExpr = singleHanTerms.map(() => "c.text LIKE ? ESCAPE '\\'").join(' OR ')
    const likeParams = singleHanTerms.map(t => `%${t.replace(/[\\%_]/g, ch => `\\${ch}`)}%`)
    const rows = stmt(`
      SELECT c.id AS id, c.doc_id AS docId, c.file_name AS fileName, c.text AS text, c.corpus_kind AS corpusKind
      FROM fts_chunks c
      JOIN fts_docs d ON d.doc_id = c.doc_id
      WHERE (${likeExpr}) AND ${scopeWhere}
    `).all(...likeParams, ...scopeParams) as Array<{ id: string; docId: string; fileName: string; text: string; corpusKind: string }>
    for (const r of rows) candidateMap.set(r.id, r)
  }

  return { candidates: [...candidateMap.values()], totalScopedRows: countRow.cnt }
}
