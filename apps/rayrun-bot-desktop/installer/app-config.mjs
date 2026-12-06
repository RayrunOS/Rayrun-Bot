/**
 * Bake the installer version and update endpoint into resources/app.
 *
 * The portable directory is built before the installer, so these files are
 * patched here to keep app.getVersion() and the NSIS DisplayVersion identical.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

function fail(message) {
  throw new Error(message)
}

function readJson(file, label) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    fail(`${label} is not valid JSON.`)
  }
}

function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

export function applyAppVersion(source, version) {
  if (typeof source !== 'string' || source === '') fail('source is required.')
  if (typeof version !== 'string' || !VERSION.test(version)) fail('version is not a semver label.')
  const file = path.join(source, 'resources', 'app', 'package.json')
  if (!existsSync(file)) fail('resources/app/package.json is missing.')
  const pkg = readJson(file, 'resources/app/package.json')
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) fail('package.json must be an object.')
  pkg.version = version
  writeJson(file, pkg)
}

export function applyUpdateUrl(source, manifestUrl) {
  if (typeof source !== 'string' || source === '') fail('source is required.')
  if (manifestUrl === undefined || manifestUrl === null || manifestUrl === '') return
  let parsed
  try {
    parsed = new URL(manifestUrl)
  } catch {
    fail('update URL is invalid.')
  }
  if (parsed.protocol !== 'https:') fail('update URL must be https.')
  if (parsed.username || parsed.password) fail('update URL must not contain credentials.')
  const file = path.join(source, 'resources', 'app', 'update', 'config.json')
  let config = {}
  if (existsSync(file)) config = readJson(file, 'resources/app/update/config.json')
  if (!config || typeof config !== 'object' || Array.isArray(config)) fail('update config must be an object.')
  config.manifestUrl = manifestUrl
  writeJson(file, config)
}
