import type { GenerationBatchHistory, GenerationBatchProgress } from '../../src/shared/generation-owner-contract'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'

import * as electron from 'electron'

import type { ProjectOverview } from '../../src/shared/project-overview'
import type { PeekSnapshotRequest } from './project-peek'
import type { SqliteContentIdentity } from './sqlite-project-migration'

const WORKER_SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'project-sqlite-worker.js')

export interface ProjectSqliteWorkerOptions {
  workerScript: string
  electronExports: string[]
}

export type ProjectSqliteJob =
  | { kind: 'recover-batches'; databasePath: string; projectId: string }
  | { kind: 'batch'; databasePath: string; projectId: string; batchId: string; rowIds?: string }
  | { kind: 'history'; databasePath: string; projectId: string }
  | { kind: 'open'; databasePath: string }
  | { kind: 'peek'; request: PeekSnapshotRequest }
export interface OpenedProjectSqlite { identity: SqliteContentIdentity; ledgerNeedsAdmission: boolean }
type JobResult<J extends ProjectSqliteJob> = J extends { kind: 'recover-batches' } ? { batches: GenerationBatchHistory[]; partial: boolean }
  : J extends { kind: 'batch' } ? GenerationBatchProgress
  : J extends { kind: 'history' } ? GenerationBatchHistory[]
  : J extends { kind: 'open' } ? OpenedProjectSqlite : ProjectOverview

export interface ProjectSqliteWorkerData { job?: ProjectSqliteJob; electronExports: string[] }
export interface ProjectSqliteWorkerRequest { id: number; job: ProjectSqliteJob }
export type ProjectSqliteWorkerResponse = { id: number; message: ProjectSqliteWorkerMessage }

/** 跨线程会丢掉错误的名字和 code；带回这两样，打开失败的报错与在主线程跑时一字不差。 */
export interface SerializedWorkerError { name: string; message: string; code?: string }
export type ProjectSqliteWorkerMessage = { ok: true; value: unknown } | { ok: false; error: SerializedWorkerError }

export function serializeWorkerError(error: unknown): SerializedWorkerError {
  const failure = error instanceof Error ? error : new Error(String(error))
  const code = (failure as { code?: unknown }).code
  return {
    name: failure.name,
    message: failure.message,
    ...(typeof code === 'string' ? { code } : {}),
  }
}

function rehydrateWorkerError(error: SerializedWorkerError): Error {
  return Object.assign(new Error(error.message), { name: error.name }, error.code === undefined ? {} : { code: error.code })
}

const WORKER_IDLE_TTL_MS = 30_000
let sharedWorker: Worker | null = null
let sharedWorkerQueue: Promise<unknown> = Promise.resolve()
let nextWorkerRequestId = 1
let sharedWorkerIdleTimer: NodeJS.Timeout | undefined

function resetSharedWorkerIdleTimer(): void {
  if (sharedWorkerIdleTimer) clearTimeout(sharedWorkerIdleTimer)
  sharedWorkerIdleTimer = setTimeout(() => {
    const w = sharedWorker
    sharedWorker = null
    sharedWorkerIdleTimer = undefined
    if (w) void w.terminate()
  }, WORKER_IDLE_TTL_MS)
  sharedWorkerIdleTimer.unref?.()
}

function runInSharedWorker<J extends ProjectSqliteJob>(job: J, electronExports: string[]): Promise<JobResult<J>> {
  const run = () => new Promise<JobResult<J>>((resolve, reject) => {
    if (sharedWorkerIdleTimer) {
      clearTimeout(sharedWorkerIdleTimer)
      sharedWorkerIdleTimer = undefined
    }
    if (!sharedWorker) {
      sharedWorker = new Worker(WORKER_SCRIPT, { workerData: { electronExports } satisfies ProjectSqliteWorkerData })
      sharedWorker.unref?.()
    }
    const worker = sharedWorker
    const id = nextWorkerRequestId++
    const cleanup = () => {
      worker.off('message', onMessage)
      worker.off('error', onError)
      worker.off('exit', onExit)
      resetSharedWorkerIdleTimer()
    }
    const onMessage = (payload: ProjectSqliteWorkerResponse) => {
      if (!payload || payload.id !== id) return
      cleanup()
      const { message } = payload
      if (message.ok) resolve(message.value as JobResult<J>)
      else reject(rehydrateWorkerError(message.error))
    }
    const onError = (error: Error) => {
      cleanup()
      if (sharedWorker === worker) sharedWorker = null
      reject(error)
    }
    const onExit = (code: number) => {
      cleanup()
      if (sharedWorker === worker) sharedWorker = null
      reject(new Error(`PROJECT_SQLITE_WORKER_EXITED_${code}`))
    }
    worker.on('message', onMessage)
    worker.once('error', onError)
    worker.once('exit', onExit)
    worker.postMessage({ id, job } satisfies ProjectSqliteWorkerRequest)
  })
  const queued = sharedWorkerQueue.then(run, run)
  sharedWorkerQueue = queued.catch(() => {})
  return queued
}

export async function runProjectSqliteJobInWorker<J extends ProjectSqliteJob>(
  job: J,
  { workerScript = WORKER_SCRIPT, electronExports = Object.keys(electron) }: Partial<ProjectSqliteWorkerOptions> = {},
): Promise<JobResult<J>> {
  // A full history audit can take seconds. Keep it out of the live batch queue.
  if (workerScript === WORKER_SCRIPT && job.kind !== 'history' && job.kind !== 'recover-batches') {
    return runInSharedWorker(job, electronExports)
  }
  const worker = new Worker(workerScript, { workerData: { job, electronExports } satisfies ProjectSqliteWorkerData })
  try {
    return await new Promise<JobResult<J>>((resolve, reject) => {
      worker.once('message', (message: ProjectSqliteWorkerMessage) => message.ok
        ? resolve(message.value as JobResult<J>)
        : reject(rehydrateWorkerError(message.error)))
      worker.once('error', reject)
      worker.once('exit', code => reject(new Error(`PROJECT_SQLITE_WORKER_EXITED_${code}`)))
    })
  } finally {
    await worker.terminate()
  }
}
