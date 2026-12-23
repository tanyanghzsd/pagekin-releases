import fs from 'node:fs'
import { createRequire } from 'node:module'
import { parentPort, workerData } from 'node:worker_threads'

import type { OpenedProjectSqlite, ProjectSqliteJob, ProjectSqliteWorkerData, ProjectSqliteWorkerMessage, ProjectSqliteWorkerRequest, ProjectSqliteWorkerResponse } from './project-sqlite-host'
import { stubElectron } from './worker-electron-stub'

const Database = createRequire(import.meta.url)('better-sqlite3') as typeof import('better-sqlite3')
const { job: initialJob, electronExports } = workerData as ProjectSqliteWorkerData

function fileStatSignature(filePath: string): string {
  try {
    const st = fs.lstatSync(filePath, { bigint: true })
    return `${st.dev}:${st.ino}:${st.size}:${st.mtimeNs}:${st.ctimeNs}`
  } catch {
    return 'missing'
  }
}

const cleanLedgerCache = new Map<string, string>()

stubElectron(electronExports)
// 先装好 electron 桩再动态 import：静态 import 会先于 stubElectron 执行。
const modulesReady = Promise.all([
  import('./sqlite-project-migration'),
  import('./project-peek'),
  import('./project-sqlite-host'),
  import('../repositories/generation-ledger-admission'),
  import('./review-proof-tidy'),
])

async function executeJob(job: ProjectSqliteJob): Promise<ProjectSqliteWorkerMessage> {
  const [migration, peek, host, ledger, proofs] = await modulesReady
  const open = (databasePath: string): OpenedProjectSqlite => {
    let identity = migration.openProjectSqlite({ databasePath })
    // 此时主进程还没持有这本书，可以独占改写；改过就重新校验。
    if (proofs.tidyReviewProofs(databasePath)) identity = migration.openProjectSqlite({ databasePath })
    const sig = `${fileStatSignature(databasePath)}|${fileStatSignature(databasePath + '-wal')}`
    if (cleanLedgerCache.get(databasePath) === sig) {
      return { identity, ledgerNeedsAdmission: false }
    }
    const reader = new Database(databasePath, { readonly: true, fileMustExist: true })
    try {
      reader.pragma('cache_size = -131072')
      reader.pragma('temp_store = MEMORY')
      reader.pragma('mmap_size = 1073741824')
      const needs = ledger.ledgerNeedsAdmission(reader)
      if (!needs) cleanLedgerCache.set(databasePath, sig)
      else cleanLedgerCache.delete(databasePath)
      return { identity, ledgerNeedsAdmission: needs }
    } finally { reader.close() }
  }
  try {
    if (job.kind === 'batch' || job.kind === 'history' || job.kind === 'recover-batches') {
      const { GenerationDraftEffects } = await import('./generation-draft-effects')
      const { GenerationRunRepository } = await import('../repositories/generation-run-repository')
      const reader = new Database(job.databasePath, { readonly: true, fileMustExist: true })
      try {
        reader.pragma('mmap_size = 1073741824')
        const effects = new GenerationDraftEffects(reader, new GenerationRunRepository(() => reader))
        return { ok: true, value: reader.transaction(() => job.kind === 'batch'
          ? effects.readBatch(job.batchId, job.projectId, job.rowIds) : job.kind === 'recover-batches'
            ? effects.recoverBatches(job.projectId) : effects.listHistory(job.projectId))() }
      } finally { reader.close() }
    }
    return { ok: true, value: job.kind === 'open' ? open(job.databasePath) : peek.readPeekSnapshot(job.request) }
  } catch (error) {
    return { ok: false, error: host.serializeWorkerError(error) }
  }
}

if (initialJob) {
  void executeJob(initialJob).then(message => parentPort!.postMessage(message))
} else {
  parentPort!.on('message', (request: ProjectSqliteWorkerRequest) => {
    void executeJob(request.job).then(message => {
      parentPort!.postMessage({ id: request.id, message } satisfies ProjectSqliteWorkerResponse)
    })
  })
}
