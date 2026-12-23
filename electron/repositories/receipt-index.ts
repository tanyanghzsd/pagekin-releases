import type Database from 'better-sqlite3'

// Connection-local only. SQLite rolls back trigger writes with the original receipt.
const ready = new WeakMap<Database.Database, number>()
const warmedRows = new WeakMap<Database.Database, number>()
export const receiptWarmupWrites = (db: Database.Database) => warmedRows.get(db) ?? 0
const version = (db: Database.Database) => db.pragma('data_version', { simple: true }) as number
const fields = (row: string) => {
  const json = row + '.usage_receipt_json'
  return [row + '.rowid', ...['reviewRevisionEffect.id', 'draftCommit.id', 'draftCommit.batchId', 'directoryProgress.operationId']
    .map(key => `CASE WHEN json_valid(${json}) THEN json_extract(${json}, '$.${key}') END`),
    `${json} IS NOT NULL AND NOT json_valid(${json})`].join(',')
}

export async function warmReceiptIndex(db: Database.Database) {
  const initial = version(db)
  db.exec(`CREATE TEMP TABLE receipt_keys(k INTEGER PRIMARY KEY,review,draft,batch,directory,invalid);
    CREATE INDEX temp.receipt_directory ON receipt_keys(directory);
    CREATE INDEX temp.receipt_review ON receipt_keys(review);
    CREATE INDEX temp.receipt_draft ON receipt_keys(draft);
    CREATE INDEX temp.receipt_batch ON receipt_keys(batch);
    CREATE TEMP TRIGGER receipt_insert AFTER INSERT ON main.generation_attempts BEGIN
      INSERT OR REPLACE INTO receipt_keys VALUES(${fields('NEW')}); END;
    CREATE TEMP TRIGGER receipt_update AFTER UPDATE ON main.generation_attempts BEGIN
      DELETE FROM receipt_keys WHERE k=OLD.rowid;
      INSERT OR REPLACE INTO receipt_keys VALUES(${fields('NEW')}); END;
    CREATE TEMP TRIGGER receipt_delete AFTER DELETE ON main.generation_attempts BEGIN
      DELETE FROM receipt_keys WHERE k=OLD.rowid; END;`)
  let cursor = -9223372036854775808n
  const chunk = db.prepare(`INSERT OR REPLACE INTO receipt_keys SELECT ${fields('a')}
    FROM generation_attempts a WHERE a.rowid>=? ORDER BY a.rowid LIMIT 16 RETURNING k`).safeIntegers()
  while (db.open) {
    const rows = chunk.all(cursor) as { k: bigint }[]
    // Each returned row is exactly one TEMP change. Count only this synchronous
    // insert, never trigger writes or changes made by the app between slices.
    warmedRows.set(db, receiptWarmupWrites(db) + rows.length)
    if (rows.length < 16 || rows.some(r => r.k === 9223372036854775807n)) {
      ready.set(db, initial)
      return
    }
    cursor = rows.reduce((next, r) => r.k >= next ? r.k + 1n : next, cursor)
    await new Promise<void>(resolve => setImmediate(resolve))
  }
}

export function batchRowIds(db: Database.Database, batchId: string): string | undefined {
  if (!receiptFilter(db,'batch') || db.inTransaction) return undefined
  return db.prepare('SELECT json_group_array(k ORDER BY k) FROM receipt_keys WHERE batch=?').pluck().get(batchId) as string
}

export function receiptFilter(db: Database.Database, field: 'review' | 'draft' | 'batch' | 'directory', all = false) {
  if (!ready.has(db) || ready.get(db) !== version(db)
    || db.prepare('SELECT 1 FROM receipt_keys WHERE invalid LIMIT 1').get()) return ''
  return `rowid IN (SELECT k FROM receipt_keys WHERE ${field} ${all ? 'IS NOT NULL' : '= ?'}) AND `
}
