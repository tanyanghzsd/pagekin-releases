import { contextBridge, ipcRenderer } from 'electron'
import { createAllowlistedPreloadAPI } from '../../core/src/preload-bridge.ts'

// Must match routes declared in `createPagekinRpcRouter` + `session:activate`
const INVOKE_ALLOWLIST = new Set<string>([
  'project:create',
  'project:get',
  'chapter:upsert',
  'chapter:list',
  'chapter:save-draft',
  'chapter:finalize',
  'character:upsert',
  'character:list',
  'kb:upsert-doc',
  'kb:search',
  'prose:count',
  'session:activate',
])

const api = createAllowlistedPreloadAPI(
  {
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    on: (channel, callback) => {
      const listener = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => callback(...args)
      ipcRenderer.on(channel, listener)
      return () => ipcRenderer.removeListener(channel, listener)
    },
    send: (channel, ...args) => ipcRenderer.send(channel, ...args),
  },
  INVOKE_ALLOWLIST,
)

contextBridge.exposeInMainWorld('aiNovelAPI', api)
