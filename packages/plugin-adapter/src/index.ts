import { PagekinCoreEngine, createPagekinRpcRouter } from '../../core/src/pagekin-engine.ts'
import type { ProjectSessionContext } from '../../core/src/ipc-router.ts'

/**
 * Thin DSH Plugin Adapter over `@pagekin/core`.
 *
 * In Pagekin V1, `plugins/dsh-ai-novel-writer/` duplicated the entire domain
 * store and workbench across 78 files (30,073 LOC). In V2, the plugin is a
 * stateless ~50-line adapter delegating directly to `PagekinCoreEngine`.
 */
export class DshNovelPluginAdapter {
  private readonly engine: PagekinCoreEngine
  private readonly router: ReturnType<typeof createPagekinRpcRouter>

  constructor(dbPath?: string, projectRoot?: string) {
    this.engine = new PagekinCoreEngine({
      ...(dbPath !== undefined ? { dbPath } : {}),
      ...(projectRoot !== undefined ? { projectRoot } : {}),
    })
    this.router = createPagekinRpcRouter(this.engine)
  }

  get rpc() {
    return this.router
  }

  createSession(projectId: string, leaseId: string): ProjectSessionContext {
    return { projectId, leaseId }
  }

  dispose(): void {
    this.engine.close()
  }
}
