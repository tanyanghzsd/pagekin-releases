import type Database from 'better-sqlite3'
import type { MigrationImplementation, SchemaReader } from './registry'

export const M13_PROJECT_RULE_STAGES_SQL = `ALTER TABLE project_rules ADD COLUMN stages TEXT NOT NULL DEFAULT '["drafting","review","refinement"]';`

export function applyM13ProjectRuleStages(db: Database.Database): void {
  if (!db.inTransaction) throw new Error('M13_MIGRATION_TRANSACTION_REQUIRED')
  db.exec(M13_PROJECT_RULE_STAGES_SQL)
}

export function createM13Migration(deps: {
  database(reader: SchemaReader): Database.Database
  verifyKnownSchema(reader: SchemaReader): boolean
}): MigrationImplementation {
  return {
    id: 'M13',
    from: 13,
    to: 14,
    owner: 'project-rule-stages',
    migrate: reader => applyM13ProjectRuleStages(deps.database(reader)),
    verify: reader => deps.verifyKnownSchema(reader),
  }
}
