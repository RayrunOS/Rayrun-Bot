/**
 * Managed DSH home for the native shell.
 *
 * The shell owns its DSH_HOME under the app data directory and keeps the
 * user's own ~/.dsh profile untouched. On first use it installs the two pinned
 * plugins into the web profile, preferring tarballs shipped under
 * resources/plugins so a portable package works offline. On every start it
 * writes an overlay that turns off DSH's own DeepSeek sign-in wizard because
 * the Bots setup screen collects the Rayrun token and DeepSeek credential.
 *
 * Pins mirror docs/version-matrix.md. `command` is the bundled or overridden
 * DSH CLI.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { killTree, spawnCommand } from './process-tree.mjs'

export const MANAGED_PLUGINS = [
  'dsh-rayrun-computer@1.3.2',
  'dsh-rayrun-bots@0.1.1-alpha.8',
]

export const MANAGED_PATCH = [
  '# Managed by Rayrun Bot: DSH must not run its own DeepSeek sign-in wizard.',
  '# The Bots setup screen collects the Rayrun token and DeepSeek credential.',
  '- id: ui-settings-models',
  '  config:',
  '    credentialOnboarding: false',
  '',
].join('\n')

export function managedPaths(shellRoot) {
  return {
    dshHome: path.join(shellRoot, 'dsh-home'),
    patchFile: path.join(shellRoot, 'managed-patch.yml'),
  }
}

/**
 * Resolve the DSH CLI: the explicit override, then the bundled runtime. There is
 * no fallback to an installed DeepSeek Harness; without either source the shell
 * fails closed.
 */
export function findDshCommand({ env = process.env, exists = existsSync, bundled = null } = {}) {
  const override = String(env.RAYRUN_DSH_CMD ?? '').trim()
  if (override) return override
  if (bundled && exists(bundled)) return bundled
  return null
}

function pinName(spec) {
  const at = spec.indexOf('@')
  return at > 0 ? spec.slice(0, at) : spec
}

function pinVersion(spec) {
  const at = spec.indexOf('@')
  return at > 0 ? spec.slice(at + 1) : null
}

/** Tarballs shipped in resources/plugins, in MANAGED_PLUGINS order, or null. */
export function bundledPluginSources(resourcesPath, exists = existsSync) {
  if (!resourcesPath) return null
  const directory = path.join(resourcesPath, 'plugins')
  const sources = MANAGED_PLUGINS.map((spec) => path.join(directory, `${pinName(spec)}-${pinVersion(spec)}.tgz`))
  return sources.every((file) => exists(file)) ? sources : null
}

/** Whether the web profile has each pinned plugin installed at the pinned version. */
export function profileHasPlugins(dshHome, plugins = MANAGED_PLUGINS) {
  const profile = path.join(dshHome, 'profiles', 'web')
  let manifest
  try {
    manifest = JSON.parse(readFileSync(path.join(profile, 'package.json'), 'utf8'))
  } catch {
    return false
  }
  const dependencies = manifest?.dependencies ?? {}
  return plugins.every((spec) => {
    const name = pinName(spec)
    const version = pinVersion(spec)
    if (typeof dependencies[name] !== 'string') return false
    try {
      const installed = JSON.parse(readFileSync(path.join(profile, 'node_modules', name, 'package.json'), 'utf8'))
      return !version || installed?.version === version
    } catch {
      return false
    }
  })
}

export async function ensureManagedProfile({
  shellRoot,
  command,
  env = process.env,
  log = () => {},
  timeoutMs = 600_000,
  installSpecs = MANAGED_PLUGINS,
  install = true,
}) {
  if (!shellRoot) throw new Error('the shell state directory is not set')
  if (!command) throw new Error('RAYRUN_DSH_CMD is not set')

  const { dshHome, patchFile } = managedPaths(shellRoot)
  mkdirSync(dshHome, { recursive: true })
  const firstRun = !profileHasPlugins(dshHome)
  if (firstRun) {
    if (!install) throw new Error('managed DSH profile is missing the pinned plugins')
    log('installing managed plugins', installSpecs.join(' '))
    await runDsh(command, ['plugin', '--profile', 'web', 'add', ...installSpecs], {
      env: { ...env, DSH_HOME: dshHome },
      log,
      timeoutMs,
    })
    if (!profileHasPlugins(dshHome)) throw new Error('managed DSH profile is missing the pinned plugins after installation')
  }

  writePatch(patchFile)
  log('managed DSH home ready', dshHome)
  return { dshHome, patchFile, firstRun }
}

function writePatch(file) {
  const temporary = `${file}.tmp-${process.pid}`
  writeFileSync(temporary, MANAGED_PATCH, { mode: 0o600 })
  renameSync(temporary, file)
}

function runDsh(command, args, { env, log, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const child = spawnCommand(command, args, {
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    let settled = false
    let timer
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) {
        killTree(child, log)
        reject(error)
      } else {
        resolve(value)
      }
    }
    timer = setTimeout(() => finish(new Error(`dsh ${args[0]} timed out after ${timeoutMs}ms`)), timeoutMs)
    const collect = (chunk) => {
      const text = String(chunk)
      output = (output + text).slice(-64 * 1024)
      log('dsh', text.trim())
    }
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', collect)
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', collect)
    child.on('error', (error) => finish(error))
    child.on('exit', (code, signal) => {
      if (code === 0) {
        finish(undefined, { output })
        return
      }
      const tail = output.trim().slice(-2000)
      finish(new Error(`dsh ${args[0]} failed (code ${String(code)}, signal ${String(signal)})${tail ? `: ${tail}` : ''}`))
    })
  })
}
