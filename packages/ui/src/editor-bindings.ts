import { IncrementalProseCounter } from '../../core/src/prose-counter.ts'
import type { createPagekinRpcRouter } from '../../core/src/pagekin-engine.ts'
import type { ProjectSessionContext, RouteDefinition } from '../../core/src/ipc-router.ts'

type PagekinRouter = ReturnType<typeof createPagekinRpcRouter>
type PagekinRoutes = PagekinRouter extends { dispatch: <K extends infer _>(...args: any[]) => any }
  ? Record<string, RouteDefinition<any, any>>
  : never

export interface PreloadBridgeLike {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>
}

/**
 * Type-safe frontend RPC client with zero production console.log overhead.
 * Replaces Pagekin V1's `src/services/ipc-client.ts`.
 */
export function createTypedRpcClient(
  bridge: PreloadBridgeLike,
  getSession: () => ProjectSessionContext | null,
) {
  return {
    call<TInput, TOutput>(channel: string, input: TInput): Promise<TOutput> {
      const session = getSession()
      return bridge.invoke(channel, input, session) as Promise<TOutput>
    },
  }
}

export interface LineChangeDelta {
  startLine: number
  deleteCount: number
  newLines: string[]
}

/**
 * Bridges CodeMirror 6 document line-range edits directly into
 * `IncrementalProseCounter` so live word-count updates run in O(changed lines).
 */
export class CodeMirrorProseTracker {
  private readonly counter: IncrementalProseCounter

  constructor(initialContent: string = '') {
    this.counter = new IncrementalProseCounter(initialContent)
  }

  get wordCount(): number {
    return this.counter.total
  }

  applyLineDelta(delta: LineChangeDelta): number {
    return this.counter.replaceLines(delta.startLine, delta.deleteCount, delta.newLines)
  }

  reset(content: string): number {
    return this.counter.reset(content)
  }
}
