import type Database from 'better-sqlite3'
import type { MigrationImplementation, SchemaReader } from './registry'

export const M12_PROJECT_RULES_SQL = `
CREATE TABLE IF NOT EXISTS project_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'prompt',
  enabled INTEGER NOT NULL DEFAULT 1,
  content TEXT NOT NULL DEFAULT '',
  severity TEXT NOT NULL DEFAULT 'warn',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`

export function applyM12ProjectRules(db: Database.Database): void {
  if (!db.inTransaction) throw new Error('M12_MIGRATION_TRANSACTION_REQUIRED')
  db.exec(M12_PROJECT_RULES_SQL)
}

export function createM12Migration(deps: {
  database(reader: SchemaReader): Database.Database
  verifyKnownSchema(reader: SchemaReader): boolean
}): MigrationImplementation {
  return {
    id: 'M12',
    from: 12,
    to: 13,
    owner: 'project-rules',
    migrate: reader => applyM12ProjectRules(deps.database(reader)),
    verify: reader => deps.verifyKnownSchema(reader),
  }
}
