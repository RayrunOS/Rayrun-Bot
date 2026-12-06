/**
 * Input checks for the S3 NSIS prototype.
 *
 * The installer packages an already-built portable directory (Electron, the
 * bundled DSH runtime, and the pinned plugin tarballs). This module only
 * validates that layout; it does not download, sign, or install anything.
 */
import { existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { MANAGED_PLUGINS } from '../profile.mjs'

export const CRITICAL_FILES = [
  'Rayrun Bot.exe',
  'resources/app/main.mjs',
  'resources/app/package.json',
  'resources/app/preload.cjs',
  'resources/app/profile.mjs',
  'resources/app/icon.png',
  'resources/app/icon.ico',
  'resources/app/update/check.mjs',
  'resources/app/update/config.json',
  'resources/app/update/config.mjs',
  'resources/app/update/consumer.mjs',
  'resources/app/update/kernel.mjs',
  'resources/app/update/kernel/manifest.mjs',
  'resources/app/update/scheduler.mjs',
  'resources/app/update/public-key.pem',
  'resources/dsh/resources/runtime/cli/bin/dsh.cmd',
]

export const SECRET_NAME = /(^\.env($|\.))|(\.(key|pem|p12|pfx)$)|(^id_(rsa|ed25519)$)|token/i
const PUBLIC_FILES = new Set(['resources/app/update/public-key.pem'])

const SCAN_DIRS = [
  { path: '', recurse: false },
  { path: 'resources/app', recurse: true },
  { path: 'resources/plugins', recurse: true },
]

function pinName(spec) {
  const at = spec.indexOf('@')
  return at > 0 ? spec.slice(0, at) : spec
}

function pinVersion(spec) {
  const at = spec.indexOf('@')
  return at > 0 ? spec.slice(at + 1) : null
}

function fail(message) {
  const error = new Error(message)
  error.code = 'E_INSTALLER_INPUT'
  throw error
}

function fileEntry(source, relative) {
  const full = path.join(source, relative)
  if (!existsSync(full)) fail(`missing ${relative}.`)
  const info = statSync(full)
  if (!info.isFile()) fail(`${relative} is not a file.`)
  if (info.size === 0) fail(`${relative} is empty.`)
  return { path: relative, size: info.size }
}

/** Tarballs that must accompany the pinned plugin versions in profile.mjs. */
export function expectedPluginFiles(plugins = MANAGED_PLUGINS) {
  return plugins.map((spec) => {
    const name = pinName(spec)
    const version = pinVersion(spec)
    if (!version) fail(`plugin pin ${spec} has no version.`)
    return { name, version, path: `resources/plugins/${name}-${version}.tgz` }
  })
}

function findSecretNames(directory, relative, recurse) {
  let entries
  try {
    entries = readdirSync(directory, { withFileTypes: true })
  } catch {
    return []
  }
  const found = []
  for (const entry of entries) {
    const next = relative ? `${relative}/${entry.name}` : entry.name
    if (SECRET_NAME.test(entry.name) && !PUBLIC_FILES.has(next)) found.push(next)
    if (recurse && entry.isDirectory()) {
      found.push(...findSecretNames(path.join(directory, entry.name), next, true))
    }
  }
  return found
}

/**
 * Validate a portable app directory and return the build plan.
 * `plugins` is injectable for tests; production uses MANAGED_PLUGINS.
 */
export function validatePortableSource(source, { plugins = MANAGED_PLUGINS } = {}) {
  if (typeof source !== 'string' || source.trim() === '') fail('source directory is required.')
  const root = path.resolve(source)
  if (!existsSync(root)) fail(`source ${root} does not exist.`)
  if (!statSync(root).isDirectory()) fail(`source ${root} is not a directory.`)

  const critical = CRITICAL_FILES.map((relative) => fileEntry(root, relative))
  const pluginFiles = expectedPluginFiles(plugins)
  const tarballs = pluginFiles.map((plugin) => ({
    ...plugin,
    ...fileEntry(root, plugin.path),
  }))

  for (const { path: relative, recurse } of SCAN_DIRS) {
    const directory = relative ? path.join(root, relative) : root
    const secrets = findSecretNames(directory, relative, recurse)
    if (secrets.length > 0) fail(`refusing secret-like file(s): ${secrets.join(', ')}.`)
  }

  return { source: root, critical, plugins: tarballs }
}

/** Arguments for makensis; kept separate so the build can be checked offline. */
export function buildArguments({ source, outFile, version, scriptPath, compressor, definePrefix }) {
  if (typeof version !== 'string' || version.trim() === '') fail('version is required.')
  const prefix = definePrefix ?? (process.platform === 'win32' ? '/' : '-')
  const root = path.resolve(source)
  const args = [
    `${prefix}DSOURCE=${root}`,
    `${prefix}DSOURCEGLOB=${path.join(root, '*.*')}`,
    `${prefix}DOUT=${path.resolve(outFile)}`,
    `${prefix}DAPPVERSION=${version.trim()}`,
    `${prefix}DAPPICON=${path.join(root, 'resources', 'app', 'icon.ico')}`,
  ]
  if (compressor !== undefined) {
    if (compressor !== 'zlib' && compressor !== 'lzma' && compressor !== 'bzip2') {
      fail(`unsupported compressor ${compressor}.`)
    }
    args.push(`${prefix}DCOMPRESSOR=${compressor}`)
  }
  args.push(path.resolve(scriptPath))
  return args
}
