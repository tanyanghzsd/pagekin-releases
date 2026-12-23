import { PagekinCoreEngine, createPagekinRpcRouter } from '../../core/src/pagekin-engine.ts'
import type { ProjectSessionContext } from '../../core/src/ipc-router.ts'

export interface IpcMainLike {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void
}

export interface MainShellOptions {
  dbPath?: string
  projectRoot?: string
  slowCallThresholdMs?: number
  onSlowCall?: (channel: string, durationMs: number) => void
  getActiveSession: () => ProjectSessionContext | null
}

/**
 * Minimal, hardened Electron Main Shell (~55 LOC).
 *
 * Replaces Pagekin V1's scattered `electron/main.ts` + `ipc-handlers.ts` +
 * `ipc-slow-call-log.ts` + 63 controller files with a single allowlisted
 * RPC dispatcher, built-in slow-call telemetry, and clean shutdown.
 */
export function createMainShell(ipcMain: IpcMainLike, options: MainShellOptions) {
  const engine = new PagekinCoreEngine({
    ...(options.dbPath !== undefined ? { dbPath: options.dbPath } : {}),
    ...(options.projectRoot !== undefined ? { projectRoot: options.projectRoot } : {}),
  })
  const router = createPagekinRpcRouter(engine)
  const thresholdMs = options.slowCallThresholdMs ?? 100

  for (const channel of router.allowlist) {
    ipcMain.handle(channel, async (_event, input: unknown, explicitSession?: ProjectSessionContext | null) => {
      const started = performance.now()
      try {
        const session = explicitSession !== undefined ? explicitSession : options.getActiveSession()
        return await router.dispatch(channel as any, input as any, session)
      } finally {
        const elapsed = performance.now() - started
        if (elapsed > thresholdMs) {
          options.onSlowCall?.(channel, elapsed)
        }
      }
    })
  }

  return {
    engine,
    router,
    dispose(): void {
      engine.close()
    },
  }
}
