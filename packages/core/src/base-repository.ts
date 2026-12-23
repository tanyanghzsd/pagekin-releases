import type { SqliteEngine } from './sqlite-engine.ts'

export interface EntitySchema<T extends Record<string, unknown>> {
  readonly table: string
  readonly primaryKey: keyof T & string
  readonly columns: ReadonlyArray<keyof T & string>
}

export type SqlValue = string | number | bigint | Uint8Array | null

/**
 * Generic typed repository with cached prepared statements.
 *
 * Replaces 89 repetitive repository files (~25,952 LOC) and 572 uncached
 * `db.prepare()` calls in Pagekin V1.
 */
function assertValidIdentifier(name: string): void {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`INVALID_SQL_IDENTIFIER:${name}`)
  }
}

export class BaseRepository<T extends Record<string, SqlValue>> {
  protected readonly engine: SqliteEngine
  protected readonly schema: EntitySchema<T>

  private readonly insertSql: string
  private readonly upsertSql: string
  private readonly findByIdSql: string
  private readonly findAllSql: string
  private readonly deleteByIdSql: string
  private readonly countSql: string

  constructor(engine: SqliteEngine, schema: EntitySchema<T>) {
    assertValidIdentifier(schema.table)
    assertValidIdentifier(schema.primaryKey)
    for (const col of schema.columns) assertValidIdentifier(col)

    this.engine = engine
    this.schema = schema

    const cols = schema.columns.join(', ')
    const placeholders = schema.columns.map(() => '?').join(', ')
    const updates = schema.columns
      .filter(c => c !== schema.primaryKey)
      .map(c => `${c} = excluded.${c}`)
      .join(', ')

    this.insertSql = `INSERT INTO ${schema.table} (${cols}) VALUES (${placeholders})`
    this.upsertSql = updates.length > 0
      ? `INSERT INTO ${schema.table} (${cols}) VALUES (${placeholders}) ON CONFLICT(${schema.primaryKey}) DO UPDATE SET ${updates}`
      : `INSERT OR IGNORE INTO ${schema.table} (${cols}) VALUES (${placeholders})`
    this.findByIdSql = `SELECT ${cols} FROM ${schema.table} WHERE ${schema.primaryKey} = ?`
    this.findAllSql = `SELECT ${cols} FROM ${schema.table}`
    this.deleteByIdSql = `DELETE FROM ${schema.table} WHERE ${schema.primaryKey} = ?`
    this.countSql = `SELECT COUNT(*) AS cnt FROM ${schema.table}`
  }

  private valuesOf(entity: T): SqlValue[] {
    return this.schema.columns.map(col => entity[col] as SqlValue)
  }

  insert(entity: T): void {
    this.engine.stmt(this.insertSql).run(...this.valuesOf(entity))
  }

  upsert(entity: T): void {
    this.engine.stmt(this.upsertSql).run(...this.valuesOf(entity))
  }

  upsertMany(entities: readonly T[]): void {
    if (entities.length === 0) return
    this.engine.transaction(() => {
      const stmt = this.engine.stmt(this.upsertSql)
      for (const entity of entities) {
        stmt.run(...this.valuesOf(entity))
      }
    })
  }

  findById(id: SqlValue): T | undefined {
    return this.engine.stmt(this.findByIdSql).get(id) as T | undefined
  }

  findAll(): T[] {
    return this.engine.stmt(this.findAllSql).all() as T[]
  }

  deleteById(id: SqlValue): boolean {
    const res = this.engine.stmt(this.deleteByIdSql).run(id)
    return Number(res.changes) > 0
  }

  count(): number {
    const row = this.engine.stmt(this.countSql).get() as { cnt: number }
    return row.cnt
  }
}
