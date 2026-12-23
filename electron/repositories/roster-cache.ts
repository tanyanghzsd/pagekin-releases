import type Database from 'better-sqlite3'
import { readableLedgerJson } from './generation-ledger-admission'

const versions = new WeakMap<Database.Database, number>()
const version = (db: Database.Database) => db.pragma('data_version', { simple: true }) as number
const projection = (column: string) => {
  const valid = `CASE WHEN ${readableLedgerJson(column)} THEN ${column} END`
  return ['$."$characterRoster"','$.sourceManifest.operation','$.sourceManifest.batchId','$.sourceManifest.chapterNumber']
    .map(path => `json_extract(${valid},'${path}')`).join(',')
}

// Cache only the roster projection. No budget, elapsed time, or attempt status is cached.
export function installRosterCache(db: Database.Database) {
  const initial = version(db)
  db.exec(`CREATE TEMP TABLE roster_roots(root TEXT PRIMARY KEY);
    CREATE TEMP TABLE roster_rows(k INTEGER PRIMARY KEY,root TEXT,run_id TEXT,roster,operation,batch,chapter);
    CREATE INDEX temp.roster_by_root ON roster_rows(root);
    CREATE TEMP TRIGGER roster_insert AFTER INSERT ON main.generation_runs BEGIN
      INSERT OR REPLACE INTO roster_rows SELECT NEW.rowid,NEW.root_action_id,NEW.run_id,${projection('NEW.binding_json')}
        WHERE EXISTS(SELECT 1 FROM roster_roots WHERE root=NEW.root_action_id);
    END;
    CREATE TEMP TRIGGER roster_update AFTER UPDATE ON main.generation_runs
      WHEN OLD.rowid!=NEW.rowid OR OLD.root_action_id IS NOT NEW.root_action_id
        OR OLD.run_id IS NOT NEW.run_id OR OLD.binding_json IS NOT NEW.binding_json BEGIN
      DELETE FROM roster_rows WHERE k=OLD.rowid;
      INSERT OR REPLACE INTO roster_rows SELECT NEW.rowid,NEW.root_action_id,NEW.run_id,${projection('NEW.binding_json')}
        WHERE EXISTS(SELECT 1 FROM roster_roots WHERE root=NEW.root_action_id);
    END;
    CREATE TEMP TRIGGER roster_delete AFTER DELETE ON main.generation_runs BEGIN
      DELETE FROM roster_rows WHERE k=OLD.rowid;
    END;`)
  versions.set(db,initial)
}

export function rosterRows(db: Database.Database, root: string) {
  const direct = `SELECT run_id,json_extract(CASE WHEN ${readableLedgerJson('binding_json')} THEN binding_json END,'$."$characterRoster"') AS roster FROM generation_runs WHERE root_action_id=? ORDER BY rowid`
  type Row = {run_id:string; roster:string|null}
  if (!versions.has(db) || versions.get(db) !== version(db)) return db.prepare(direct).all(root) as Row[]
  if (!db.prepare('SELECT 1 FROM roster_roots WHERE root=?').get(root)) {
    db.transaction(() => {
      db.prepare(`INSERT INTO roster_rows SELECT rowid,root_action_id,run_id,${projection('binding_json')}
        FROM generation_runs WHERE root_action_id=?`).run(root)
      db.prepare('INSERT INTO roster_roots VALUES(?)').run(root)
    })()
  }
  return db.prepare('SELECT run_id,roster FROM roster_rows WHERE root=? ORDER BY k').all(root) as Row[]
}

// Missing operation includes unreadable rows; let the authoritative reader reject them.
export function rootCandidates(db: Database.Database, root: string, pending?: { batch: string; chapter: number | null }) {
  if (!versions.has(db) || versions.get(db) !== version(db))
    return db.prepare('SELECT run_id FROM generation_runs WHERE root_action_id=? ORDER BY rowid').all(root) as {run_id:string}[]
  rosterRows(db,root)
  const where = pending ? 'batch=? AND chapter IS ?' : "operation='chapter-draft'"
  return db.prepare(`SELECT run_id FROM roster_rows WHERE root=? AND (operation IS NULL OR (${where})) ORDER BY k`)
    .all(root,...(pending ? [pending.batch,pending.chapter] : [])) as {run_id:string}[]
}
