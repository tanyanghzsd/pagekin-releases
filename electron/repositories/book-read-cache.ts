import type { Database } from 'better-sqlite3'
import { receiptWarmupWrites } from './receipt-index'

// Only for pure DB projections returned via IPC (Electron clones the result).
// data_version covers other connections, total_changes() covers this handle.
// Never expose uncommitted data to later calls, including after a rollback.
export function bookReadCache<T>(read: (db: Database) => T) {
  const snapshots = new WeakMap<Database, { revision: string; value: T }>()
  return (db: Database) => {
    if (db.inTransaction) return read(db)
    const revision = bookRevision(db)
    const previous = snapshots.get(db)
    if (previous?.revision === revision) return previous.value
    const value = read(db)
    if (bookRevision(db) === revision) snapshots.set(db, { revision, value })
    return value
  }
}

export function bookRevision(db: Database): string {
  const changes = db.prepare('SELECT total_changes()').pluck().get() as number
  return db.pragma('data_version', { simple: true }) + ':' + (changes - receiptWarmupWrites(db))
}
