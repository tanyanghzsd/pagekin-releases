import type { SqliteEngine } from './sqlite-engine.ts'

export type ImportPurpose = 'reference' | 'manuscript'
export type ImportStage = 'parsed' | 'knowledge' | 'blueprint' | 'completed' | 'failed' | 'cancelled'

export interface ImportRunRecord {
  id: string
  purpose: ImportPurpose
  stage: ImportStage
  execution_owner: string
  execution_epoch: number
  total_chapters: number
  completed_chapters: number
  last_checkpoint: string
  updated_at: string
}

export interface ImportBatchInput {
  runId: string
  epoch: number
  owner: string
  checkpointId: string
  chaptersProcessed: number
}

/**
 * Declarative, idempotent Import Pipeline with epoch-based lease fencing.
 *
 * Replaces Pagekin V1's 2,765-line `import-run-repository.ts` with a ~110-line
 * transactional state machine.
 */
export class ImportPipeline {
  private readonly engine: SqliteEngine

  constructor(engine: SqliteEngine) {
    this.engine = engine
    this.engine.exec(`
      CREATE TABLE IF NOT EXISTS import_runs_v2 (
        id TEXT PRIMARY KEY,
        purpose TEXT NOT NULL,
        stage TEXT NOT NULL,
        execution_owner TEXT NOT NULL DEFAULT '',
        execution_epoch INTEGER NOT NULL DEFAULT 1,
        total_chapters INTEGER NOT NULL DEFAULT 0,
        completed_chapters INTEGER NOT NULL DEFAULT 0,
        last_checkpoint TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS import_checkpoints_v2 (
        run_id TEXT NOT NULL REFERENCES import_runs_v2(id) ON DELETE CASCADE,
        checkpoint_id TEXT NOT NULL,
        committed_at TEXT NOT NULL,
        PRIMARY KEY (run_id, checkpoint_id)
      );
    `)
  }

  startOrResume(id: string, purpose: ImportPurpose, totalChapters: number, owner: string): ImportRunRecord {
    const now = new Date().toISOString()
    return this.engine.transaction(() => {
      const existing = this.engine.stmt('SELECT * FROM import_runs_v2 WHERE id = ?').get(id) as ImportRunRecord | undefined
      if (!existing) {
        this.engine.stmt(`
          INSERT INTO import_runs_v2 (id, purpose, stage, execution_owner, execution_epoch, total_chapters, completed_chapters, last_checkpoint, updated_at)
          VALUES (?, ?, 'parsed', ?, 1, ?, 0, '', ?)
        `).run(id, purpose, owner, totalChapters, now)
      } else {
        if (existing.stage === 'completed') throw new Error(`IMPORT_ALREADY_COMPLETED:${id}`)
        this.engine.stmt(`
          UPDATE import_runs_v2
          SET execution_owner = ?, execution_epoch = execution_epoch + 1, stage = CASE WHEN stage = 'failed' THEN 'parsed' ELSE stage END, updated_at = ?
          WHERE id = ?
        `).run(owner, now, id)
      }
      return this.engine.stmt('SELECT * FROM import_runs_v2 WHERE id = ?').get(id) as ImportRunRecord
    })
  }

  /**
   * Idempotently commits one import batch. Rejects stale epochs (fencing) and
   * skips duplicate checkpoints without double-counting chapters.
   */
  commitBatch(input: ImportBatchInput): { applied: boolean; completedChapters: number } {
    const now = new Date().toISOString()
    return this.engine.transaction(() => {
      const run = this.engine.stmt('SELECT * FROM import_runs_v2 WHERE id = ?').get(input.runId) as ImportRunRecord | undefined
      if (!run) throw new Error(`IMPORT_RUN_NOT_FOUND:${input.runId}`)
      if (run.execution_epoch !== input.epoch || run.execution_owner !== input.owner) {
        throw new Error(`IMPORT_LEASE_STALE:${input.runId}`)
      }
      if (run.stage === 'cancelled' || run.stage === 'completed') {
        throw new Error(`IMPORT_TERMINAL_STAGE:${run.stage}`)
      }

      const dup = this.engine.stmt(
        'SELECT 1 FROM import_checkpoints_v2 WHERE run_id = ? AND checkpoint_id = ?',
      ).get(input.runId, input.checkpointId)
      if (dup) {
        return { applied: false, completedChapters: run.completed_chapters }
      }

      this.engine.stmt(
        'INSERT INTO import_checkpoints_v2 (run_id, checkpoint_id, committed_at) VALUES (?, ?, ?)',
      ).run(input.runId, input.checkpointId, now)

      const nextCompleted = Math.min(run.total_chapters, run.completed_chapters + Math.max(0, input.chaptersProcessed))
      const nextStage: ImportStage = nextCompleted >= run.total_chapters ? 'completed' : 'knowledge'

      this.engine.stmt(`
        UPDATE import_runs_v2
        SET completed_chapters = ?, last_checkpoint = ?, stage = ?, updated_at = ?
        WHERE id = ?
      `).run(nextCompleted, input.checkpointId, nextStage, now, input.runId)

      return { applied: true, completedChapters: nextCompleted }
    })
  }

  fenceAllActiveRuns(): number {
    const res = this.engine.stmt(`
      UPDATE import_runs_v2
      SET execution_owner = '', execution_epoch = execution_epoch + 1, updated_at = ?
      WHERE stage NOT IN ('completed', 'cancelled', 'failed') AND execution_owner <> ''
    `).run(new Date().toISOString())
    return Number(res.changes)
  }
}
