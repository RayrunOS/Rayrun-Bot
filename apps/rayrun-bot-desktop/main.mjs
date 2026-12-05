import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron'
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

async function checkForUpdates() {
  const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const show = (options) => (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
  const manifestUrl = process.env.RAYRUN_UPDATE_MANIFEST_URL
  const keyFile = process.env.RAYRUN_UPDATE_PUBLIC_KEY_FILE || path.join(root, 'update', 'public-key.pem')
  if (!manifestUrl || !existsSync(keyFile)) {
    await show({
      type: 'info',
      title: 'Updates',
      message: 'Update checks are not configured',
      detail: 'Set RAYRUN_UPDATE_MANIFEST_URL and provide update/public-key.pem.',
    })
    return
  }
  try {
    // Dynamic import keeps a portable directory without the update kernel
    // usable; the check reports the packaging gap when clicked.
    const { checkForUpdate, formatSize } = await import('./update/check.mjs')
    const result = await checkForUpdate({
      manifestUrl,
      publicKey: readFileSync(keyFile, 'utf8'),
      currentVersion: app.getVersion(),
    })
    if (result.status === 'up-to-date') {
      await show({
        type: 'info',
        title: 'Updates',
        message: 'Rayrun Bot is up to date',
        detail: `Current version ${result.currentVersion}. Signature verified.`,
      })
      return
    }
    const required = result.status === 'required'
    await show({
      type: 'info',
      title: 'Updates',
      message: required ? `Version ${result.version} is required` : `Version ${result.version} is available`,
      detail: `Current version ${result.currentVersion}; minimum ${result.minVersion}; installer ${result.fileName} (${formatSize(result.size)}). Signature verified. This check does not download or install.`,
    })
  } catch (error) {
    log('update check failed', String(error?.message ?? error))
    await show({
      type: 'error',
      title: 'Update check failed',
      message: 'Could not check for updates',
      detail: String(error?.message ?? error),
    })
  }
}

function buildMenu() {
  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'Help', submenu: [{ label: 'Check for updates', accelerator: 'Alt+Shift+U', click: () => { void checkForUpdates() } }] },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function uninstallTarget() {
  const directory = path.dirname(app.getPath('exe'))
  for (const name of ['Uninstall.exe', 'Uninstall Rayrun Bot.cmd']) {
    const candidate = path.join(directory, name)
    if (existsSync(candidate)) return candidate
  }
  return null
}

async function requestUninstall(window) {
  if (process.platform !== 'win32') {
    await dialog.showMessageBox(window, {
      type: 'error',
      title: 'Uninstall Rayrun Bot',
      message: 'Uninstall is not available on this platform.',
      detail: 'Use the Windows app or remove the app folder manually.',
    })
    return
  }
  const target = uninstallTarget()
  if (!target) {
    await dialog.showMessageBox(window, {
      type: 'error',
      title: 'Uninstall Rayrun Bot',
      message: 'Uninstaller not found',
      detail: 'This build is running from a source checkout or an incomplete portable folder.',
    })
    return
  }
  const { response } = await dialog.showMessageBox(window, {
    type: 'warning',
    buttons: ['Cancel', 'Uninstall'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    title: 'Uninstall Rayrun Bot',
    message: 'Uninstall Rayrun Bot?',
    detail: 'This stops the cloud computers used by this app\'s bots (stop only; it never destroys them). Your bots and sessions under %LOCALAPPDATA%\\RayrunBot are kept. The app and its shortcuts are removed.',
  })
  if (response !== 1) return
  log('uninstall requested', target)
  const script = [
    `Wait-Process -Id ${process.pid} -Timeout 20 -ErrorAction SilentlyContinue`,
    `Start-Process -FilePath '${String(target).replace(/'/g, "''")}' -WindowStyle Normal`,
  ].join('; ')
  try {
    const helper = spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', script], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    })
    helper.on('error', (error) => log('uninstall helper failed', String(error?.message ?? error)))
    helper.unref()
  } catch (error) {
    log('uninstall helper failed', String(error?.message ?? error))
    await dialog.showMessageBox(window, {
      type: 'error',
      title: 'Uninstall Rayrun Bot',
      message: 'Could not start the uninstaller',
      detail: String(error?.message ?? error),
    })
    return
  }
  app.quit()
}

ipcMain.on('rayrun:uninstall', (event) => {
  const window = BrowserWindow.fromWebContents(event.sender)
  if (window) void requestUninstall(window)
})

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    title: 'Rayrun Bot',
    icon: path.join(root, 'icon.png'),
    backgroundColor: '#0b1220',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(root, 'preload.cjs'),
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

async function markAppShell(window, url) {
  try {
    await window.webContents.session.cookies.set({
      url: new URL(url).origin,
      name: 'rayrun_bot_shell',
      value: 'app',
      path: '/',
    })
  } catch (error) {
    log('app shell marker failed', String(error?.message ?? error))
  }
}

async function boot() {
  if (process.argv.includes('--uninstall-cleanup')) return runUninstallCleanup()
  buildMenu()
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
    await markAppShell(window, host.url)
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
