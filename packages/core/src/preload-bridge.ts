import { RpcSecurityError } from './ipc-router.ts'

export interface PreloadIpcTransport {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>
  on(channel: string, listener: (...args: unknown[]) => void): () => void
  send(channel: string, ...args: unknown[]): void
}

/**
 * Generates an allowlist-enforced Electron preload bridge.
 *
 * Fixes V1 `electron/preload.ts`, which exposed raw `ipcRenderer.invoke/on/send`
 * to the renderer without validating channel names.
 */
export function createAllowlistedPreloadAPI(
  transport: PreloadIpcTransport,
  invokeAllowlist: ReadonlySet<string>,
  eventAllowlist: ReadonlySet<string> = new Set(),
) {
  return {
    invoke(channel: string, ...args: unknown[]): Promise<unknown> {
      if (!invokeAllowlist.has(channel)) {
        return Promise.reject(new RpcSecurityError('IPC_CHANNEL_NOT_ALLOWED', `Blocked invoke channel: ${channel}`))
      }
      return transport.invoke(channel, ...args)
    },

    on(channel: string, callback: (...args: unknown[]) => void): () => void {
      if (!eventAllowlist.has(channel)) {
        throw new RpcSecurityError('IPC_EVENT_NOT_ALLOWED', `Blocked event channel: ${channel}`)
      }
      return transport.on(channel, callback)
    },

    send(channel: string, ...args: unknown[]): void {
      if (!invokeAllowlist.has(channel)) {
        throw new RpcSecurityError('IPC_CHANNEL_NOT_ALLOWED', `Blocked send channel: ${channel}`)
      }
      transport.send(channel, ...args)
    },
  }
}
