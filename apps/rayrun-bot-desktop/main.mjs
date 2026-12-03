import { appendFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, shell } from 'electron'
import { stopUsedComputers } from './cleanup.mjs'
import { startDshWeb } from './host.mjs'
import { redactToken } from './log.mjs'
import { MANAGED_PLUGINS, bundledPluginSources, ensureManagedProfile, findDshCommand } from './profile.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
app.disableHardwareAcceleration()

const shellRoot = process.platform === 'win32' && process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, 'RayrunBot')
  : app.getPath('userData')
const logPath = path.join(shellRoot, 'shell-window.log')
const log = (...parts) => {
  try {
    mkdirSync(shellRoot, { recursive: true })
    appendFileSync(logPath, `${new Date().toISOString()} ${parts.map(redactToken).join(' ')}\n`)
  } catch {}
}

let host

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

  window.on('page-title-updated', (event) => {
    event.preventDefault()
    window.setTitle('Rayrun Bot')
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
  return window
}

function bundledDshPath() {
  return process.platform === 'win32' && process.resourcesPath
    ? path.join(process.resourcesPath, 'dsh', 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd')
    : null
}

function managedPluginSpecs() {
  return bundledPluginSources(process.resourcesPath) ?? MANAGED_PLUGINS
}

async function boot() {
  if (process.argv.includes('--uninstall-cleanup')) return runUninstallCleanup()
  const window = createWindow()
  const command = findDshCommand({ bundled: bundledDshPath() })
  if (!command) {
    log('no DSH runtime; set RAYRUN_DSH_CMD or use a package with resources/dsh')
    await showFailure(window)
    return
  }
  log('DSH command', command)

  try {
    const { dshHome, patchFile, firstRun } = await ensureManagedProfile({
      shellRoot,
      command,
      log,
      installSpecs: managedPluginSpecs(),
    })
    host = await startDshWeb({
      command,
      args: ['--patch', patchFile],
      env: { ...process.env, DSH_HOME: dshHome },
      log,
    })
    log('DSH web ready', firstRun ? '(first run)' : '')
    await window.loadURL(host.url)
    if (firstRun) {
      // The token URL redirects to the bare page and drops its query, so open
      // Setup on a second load, after the first one set the auth cookie.
      const setupUrl = new URL(host.url)
      setupUrl.search = 'setup=1'
      await window.loadURL(setupUrl.toString())
    }
  } catch (error) {
    log('DSH web failed', String(error?.message ?? error))
    await showFailure(window)
  }
}

async function runUninstallCleanup() {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  })
  let host
  let timer
  let done = false
  const finish = (code, message) => {
    if (done) return
    done = true
    clearTimeout(timer)
    if (message) log('uninstall cleanup', message)
    host?.stop()
    app.exit(code)
  }
  timer = setTimeout(() => finish(1, 'timed out'), 120_000)
  try {
    const command = findDshCommand({ bundled: bundledDshPath() })
    if (!command) throw new Error('no DSH runtime is available')
    const { dshHome, patchFile } = await ensureManagedProfile({ shellRoot, command, log, install: false })
    host = await startDshWeb({
      command,
      args: ['--patch', patchFile],
      env: { ...process.env, DSH_HOME: dshHome },
      log,
    })
    await window.loadURL(host.url)
    const result = await window.webContents.executeJavaScript(`(${stopUsedComputers.toString()})()`)
    finish(0, JSON.stringify(result))
  } catch (error) {
    finish(1, `failed: ${String(error?.message ?? error)}`)
  }
}

async function showFailure(window) {
  try {
    await window.loadFile(path.join(root, 'index.html'), { query: { failed: '1' } })
  } catch (error) {
    log('failure page failed', String(error))
  }
}

app.whenReady().then(boot)

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void boot()
})

app.on('before-quit', () => {
  host?.stop()
})

app.on('window-all-closed', () => {
  host?.stop()
  if (process.platform !== 'darwin') app.quit()
})
