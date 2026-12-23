import { AsyncLocalStorage } from 'node:async_hooks'
import path from 'node:path'

/**
 * Platform-aware filesystem key normalization.
 * Fixes V1 inconsistency where `project-access.ts` lowercased paths on Linux/macOS
 * while `knowledge-source-gate.ts` only lowercased on `win32`.
 */
export function normalizeFsKey(targetPath: string, platform: NodeJS.Platform = process.platform): string {
  const resolved = path.resolve(targetPath)
  return platform === 'win32' ? resolved.toLowerCase() : resolved
}

interface LockState {
  activeReaders: number
  writerActive: boolean
  readerQueue: Array<() => void>
  writerQueue: Array<() => void>
}

type HeldMode = 'read' | 'write'

/**
 * Fair, reentrancy-safe Reader-Writer lock keyed by normalized resource path.
 *
 * Guarantees:
 * - Multiple concurrent `withRead()` operations execute in parallel.
 * - Writer-preference: queued writers block new readers from barging in.
 * - Atomic lock handoff in `drain()`: `writerActive` / `activeReaders` are
 *   transferred synchronously before resolving queued waiters, preventing
 *   barge-in races between microtask ticks.
 * - Reentrant `withRead` inside `withRead` or `withWrite` inside `withWrite` is safe.
 * - Upgrading `withRead` -> `withWrite` in the same async context throws explicitly.
 */
export class KeyedRWLock {
  private readonly states = new Map<string, LockState>()
  private readonly held = new AsyncLocalStorage<ReadonlyMap<string, HeldMode>>()

  isBusy(resourcePath: string): boolean {
    const key = normalizeFsKey(resourcePath)
    const state = this.states.get(key)
    if (!state) return false
    return state.writerActive || state.activeReaders > 0 || state.writerQueue.length > 0
  }

  async withRead<T>(resourcePath: string, fn: () => T | Promise<T>): Promise<T> {
    const key = normalizeFsKey(resourcePath)
    const currentMode = this.held.getStore()?.get(key)
    if (currentMode === 'read' || currentMode === 'write') {
      return fn()
    }

    const state = this.getOrCreate(key)
    if (state.writerActive || state.writerQueue.length > 0) {
      await new Promise<void>(resolve => state.readerQueue.push(resolve))
    } else {
      state.activeReaders++
    }

    try {
      const nextMap = new Map(this.held.getStore())
      nextMap.set(key, 'read')
      return await this.held.run(nextMap, fn)
    } finally {
      state.activeReaders--
      this.drain(key, state)
    }
  }

  async withWrite<T>(resourcePath: string, fn: () => T | Promise<T>): Promise<T> {
    const key = normalizeFsKey(resourcePath)
    const currentMode = this.held.getStore()?.get(key)
    if (currentMode === 'write') {
      return fn()
    }
    if (currentMode === 'read') {
      throw new Error(`RWLOCK_UPGRADE_FORBIDDEN:${key}`)
    }

    const state = this.getOrCreate(key)
    if (state.writerActive || state.activeReaders > 0 || state.writerQueue.length > 0) {
      await new Promise<void>(resolve => state.writerQueue.push(resolve))
    } else {
      state.writerActive = true
    }

    try {
      const nextMap = new Map(this.held.getStore())
      nextMap.set(key, 'write')
      return await this.held.run(nextMap, fn)
    } finally {
      state.writerActive = false
      this.drain(key, state)
    }
  }

  private getOrCreate(key: string): LockState {
    let state = this.states.get(key)
    if (!state) {
      state = { activeReaders: 0, writerActive: false, readerQueue: [], writerQueue: [] }
      this.states.set(key, state)
    }
    return state
  }

  private drain(key: string, state: LockState): void {
    if (state.writerActive) return

    // Hand off ownership synchronously before waking the waiter so no caller
    // can barge in during the microtask gap.
    if (state.activeReaders === 0 && state.writerQueue.length > 0) {
      state.writerActive = true
      const nextWriter = state.writerQueue.shift()!
      nextWriter()
      return
    }

    if (state.writerQueue.length === 0 && state.readerQueue.length > 0) {
      const readers = state.readerQueue.splice(0, state.readerQueue.length)
      state.activeReaders += readers.length
      for (const wake of readers) wake()
      return
    }

    if (
      state.activeReaders === 0 &&
      !state.writerActive &&
      state.readerQueue.length === 0 &&
      state.writerQueue.length === 0
    ) {
      this.states.delete(key)
    }
  }
}
