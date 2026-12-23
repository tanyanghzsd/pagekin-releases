import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, ipcMain } from 'electron'
import { createMainShell } from './main-shell.ts'
import type { ProjectSessionContext } from '../../core/src/ipc-router.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null
let activeSession: ProjectSessionContext | null = null

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    title: 'Pagekin Next (V2)',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  // Block untrusted external navigations and popups
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault()
    }
  })

  void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

void app.whenReady().then(() => {
  const dbPath = path.join(app.getPath('userData'), 'pagekin-next.db')
  const shell = createMainShell(ipcMain, {
    dbPath,
    projectRoot: app.getPath('userData'),
    getActiveSession: () => activeSession,
    onSlowCall: (ch, ms) => console.warn(`[pagekin-next] slow IPC ${ch}: ${ms.toFixed(1)}ms`),
  })

  // Allow renderer to bind active project session after project:create
  ipcMain.handle('session:activate', (_event, session: ProjectSessionContext) => {
    activeSession = session
    return { ok: true }
  })

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  app.on('will-quit', () => {
    shell.dispose()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
