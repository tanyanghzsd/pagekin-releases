import { AsyncLocalStorage } from 'node:async_hooks'
import path from 'node:path'

interface LockState {
  activeReaders: number
  writerActive: boolean
  readerQueue: Array<() => void>
  writerQueue: Array<() => void>
}

const held = new AsyncLocalStorage<ReadonlyMap<string, 'read' | 'write'>>()
const states = new Map<string, LockState>()
const normalized = (root: string) => process.platform === 'win32' ? path.resolve(root).toLowerCase() : path.resolve(root)

function getOrCreate(key: string): LockState {
  let state = states.get(key)
  if (!state) {
    state = { activeReaders: 0, writerActive: false, readerQueue: [], writerQueue: [] }
    states.set(key, state)
  }
  return state
}

function drain(key: string, state: LockState): void {
  if (state.writerActive) return
  if (state.activeReaders === 0 && state.writerQueue.length > 0) {
    state.writerActive = true
    state.writerQueue.shift()!()
    return
  }
  if (state.writerQueue.length === 0 && state.readerQueue.length > 0) {
    const readers = state.readerQueue.splice(0, state.readerQueue.length)
    state.activeReaders += readers.length
    for (const wake of readers) wake()
    return
  }
  if (state.activeReaders === 0 && !state.writerActive && state.readerQueue.length === 0 && state.writerQueue.length === 0) {
    states.delete(key)
  }
}

export function assertKnowledgeSourceIdle(projectStorageRoot: string): void {
  const key = normalized(projectStorageRoot)
  const state = states.get(key)
  if (state && (state.writerActive || state.activeReaders > 0 || state.writerQueue.length > 0) && !held.getStore()?.has(key)) {
    throw new Error('GENERATION_KNOWLEDGE_BUSY')
  }
}

/** V2: Concurrent read-locked KB access (parallel readers, writer-preference). */
export async function withKnowledgeSourceRead<T>(projectStorageRoot: string, operation: () => T | Promise<T>): Promise<T> {
  const key = normalized(projectStorageRoot)
  const mode = held.getStore()?.get(key)
  if (mode === 'read' || mode === 'write') return operation()
  const state = getOrCreate(key)
  if (state.writerActive || state.writerQueue.length > 0) {
    await new Promise<void>(resolve => state.readerQueue.push(resolve))
  } else {
    state.activeReaders++
  }
  try {
    return await held.run(new Map([...(held.getStore() ?? []), [key, 'read']]), operation)
  } finally {
    state.activeReaders--
    drain(key, state)
  }
}

/** Serializes canonical KB writes with atomic lock handoff. */
export async function withKnowledgeSourceGate<T>(projectStorageRoot: string, operation: () => T | Promise<T>): Promise<T> {
  const key = normalized(projectStorageRoot)
  const mode = held.getStore()?.get(key)
  if (mode === 'write') return operation()
  if (mode === 'read') throw new Error('RWLOCK_UPGRADE_FORBIDDEN')
  const state = getOrCreate(key)
  if (state.writerActive || state.activeReaders > 0 || state.writerQueue.length > 0) {
    await new Promise<void>(resolve => state.writerQueue.push(resolve))
  } else {
    state.writerActive = true
  }
  try {
    return await held.run(new Map([...(held.getStore() ?? []), [key, 'write']]), operation)
  } finally {
    state.writerActive = false
    drain(key, state)
  }
}
