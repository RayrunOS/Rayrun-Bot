import { appendFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, shell } from 'electron'

const root = path.dirname(fileURLToPath(import.meta.url))
app.disableHardwareAcceleration()
const logPath = path.join(app.getPath('userData'), 'shell-window.log')
const log = (...parts) => {
  try {
    appendFileSync(logPath, `${new Date().toISOString()} ${parts.join(' ')}\n`)
  } catch {}
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    title: 'Rayrun Bot',
    backgroundColor: '#0b1220',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })

  window.once('ready-to-show', () => {
    log('ready-to-show')
    window.show()
  })
  window.webContents.on('did-fail-load', (_event, code, description, url) => {
    log('did-fail-load', String(code), description, url)
  })
  window.webContents.on('did-finish-load', () => log('did-finish-load'))
  window.webContents.on('console-message', (_event, level, message) => log('console', String(level), message))
  window.loadFile(path.join(root, 'index.html')).catch((error) => log('loadFile', String(error)))
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
