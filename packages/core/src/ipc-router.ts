/**
 * Declarative, type-safe IPC/RPC router with automatic allowlist & session enforcement.
 *
 * Replaces:
 * - `src/shared/ipc-channels.ts` (1,446 lines of manual channel interfaces)
 * - `electron/preload.ts` (raw unguarded `ipcRenderer.invoke/on/send` exposure)
 * - `src/services/ipc-client.ts` (fragile `channel.startsWith(...)` prefix matching)
 * - 63 separate controller boilerplate files
 */

export type RouteScope = 'global' | 'project'

export interface ProjectSessionContext {
  readonly projectId: string
  readonly leaseId: string
}

export interface RouteDefinition<TInput = unknown, TOutput = unknown> {
  readonly scope: RouteScope
  readonly handler: (input: TInput, session: ProjectSessionContext | null) => Promise<TOutput> | TOutput
}

export type RouteRegistry = Record<string, RouteDefinition<any, any>>

export class RpcSecurityError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.code = code
    this.name = 'RpcSecurityError'
  }
}

export class RpcRouter<TRoutes extends RouteRegistry> {
  private readonly routes: TRoutes
  readonly allowlist: ReadonlySet<string>

  constructor(routes: TRoutes) {
    this.routes = routes
    this.allowlist = new Set(Object.keys(routes))
  }

  /**
   * Preload-safe invoke gate: rejects any channel not explicitly declared in the contract.
   */
  isAllowed(channel: string): channel is keyof TRoutes & string {
    return Object.prototype.hasOwnProperty.call(this.routes, channel)
  }

  async dispatch<K extends keyof TRoutes & string>(
    channel: K,
    input: TRoutes[K] extends RouteDefinition<infer TIn, any> ? TIn : never,
    session: ProjectSessionContext | null = null,
  ): Promise<TRoutes[K] extends RouteDefinition<any, infer TOut> ? TOut : never> {
    if (!this.isAllowed(channel)) {
      throw new RpcSecurityError('IPC_CHANNEL_NOT_ALLOWED', `Channel "${String(channel)}" is not in the RPC allowlist`)
    }

    const route = this.routes[channel]!
    if (route.scope === 'project' && (!session || !session.projectId || !session.leaseId)) {
      throw new RpcSecurityError('GENERATION_PROJECT_SESSION_REQUIRED', `Channel "${channel}" requires an active ProjectSessionContext`)
    }

    return (await route.handler(input, session)) as TRoutes[K] extends RouteDefinition<any, infer TOut> ? TOut : never
  }
}

/**
 * Helper to define a route with full type inference.
 */
export function defineRoute<TInput, TOutput>(
  scope: RouteScope,
  handler: (input: TInput, session: ProjectSessionContext | null) => Promise<TOutput> | TOutput,
): RouteDefinition<TInput, TOutput> {
  return { scope, handler }
}
