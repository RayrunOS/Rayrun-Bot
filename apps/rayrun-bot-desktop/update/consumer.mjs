/**
 * Installer update consumer prototype.
 *
 * The caller supplies a signed release manifest and an approved installer
 * runner. This module verifies the manifest and SHA-256, downloads over HTTPS,
 * records the current/previous installer, and can run the previous installer
 * to roll back. It never downloads a manifest, never runs an installer without
 * an injected runner, and never stores a token or password.
 */
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { validateManifest } from '../../../tools/update-poc/manifest.mjs'

const SHA256 = /^[0-9a-fA-F]{64}$/
const APP = 'rayrun-bot'
const STATE_FILE = 'state.json'

function fail(message) {
  throw new Error(message)
}

function statePath(stateDir) {
  return join(stateDir, STATE_FILE)
}

function validInstaller(entry, name) {
  if (entry === null) return null
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) fail(`${name} must be an object.`)
  if (typeof entry.version !== 'string' || entry.version === '') fail(`${name}.version is missing.`)
  if (entry.installer !== null && typeof entry.installer !== 'string') fail(`${name}.installer must be a string or null.`)
  return entry
}

export function readUpdateState(stateDir) {
  const path = statePath(stateDir)
  if (!existsSync(path)) return null
  let state
  try {
    state = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    fail('update state is not valid JSON.')
  }
  if (!state || state.schema !== 1 || state.app !== APP) fail('update state has an unsupported schema.')
  validInstaller(state.current ?? null, 'current')
  validInstaller(state.previous ?? null, 'previous')
  return state
}

function writeUpdateState(stateDir, state) {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  const path = statePath(stateDir)
  const temporary = `${path}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
  renameSync(temporary, path)
}

function stateVersion(state, fallback) {
  const version = state?.current?.version ?? fallback
  if (typeof version !== 'string' || version === '') fail('the installed version is required.')
  return version
}

export function verifyRelease({ manifest, publicKey, currentVersion, app = APP }) {
  return validateManifest(manifest, {
    app,
    installedVersion: currentVersion,
    publicKey,
  })
}

function approvedRunner(runner) {
  if (typeof runner !== 'function') fail('an approved installer runner is required.')
  return runner
}

function runInstaller(runner, file) {
  const result = runner(file)
  const status = typeof result === 'number' ? result : result?.status
  if (status !== 0) fail(`installer exited ${String(status)}.`)
  return result
}

/** Stream a signed manifest's installer to disk over HTTPS and verify its hash. */
export async function downloadInstaller({
  url,
  destination,
  expectedSha256,
  fetchImpl = fetch,
}) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    fail('installer URL is invalid.')
  }
  if (parsed.protocol !== 'https:') fail('installer URL must be https.')
  if (!SHA256.test(String(expectedSha256 ?? ''))) fail('installer SHA-256 is invalid.')
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 })
  const temporary = `${destination}.partial-${process.pid}-${Date.now()}`
  let response
  try {
    response = await fetchImpl(parsed)
    if (!response?.ok) fail(`installer download failed (${response?.status ?? 'no response'}).`)
    if (!response.body) fail('installer download has no body.')
    const hash = createHash('sha256')
    const meter = new Transform({
      transform(chunk, _encoding, callback) {
        hash.update(chunk)
        callback(null, chunk)
      },
    })
    await pipeline(
      Readable.fromWeb(response.body),
      meter,
      createWriteStream(temporary, { mode: 0o600 }),
    )
    const actual = hash.digest('hex')
    if (actual !== String(expectedSha256).toLowerCase()) {
      fail('installer SHA-256 does not match the signed manifest.')
    }
    renameSync(temporary, destination)
    return { destination, sha256: actual }
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
}

/** Download, verify and run one installer after the caller has user approval. */
export async function applyInstallerUpdate({
  manifest,
  publicKey,
  baseUrl,
  stateDir,
  runner,
  fetchImpl = fetch,
  currentVersion,
}) {
  const install = approvedRunner(runner)
  const state = readUpdateState(stateDir)
  const installedVersion = stateVersion(state, currentVersion)
  verifyRelease({ manifest, publicKey, currentVersion: installedVersion })
  if (manifest.files.length !== 1) fail('an installer manifest must contain exactly one file.')
  const file = manifest.files[0]
  const destination = join(stateDir, 'downloads', file.path)
  await downloadInstaller({
    url: new URL(file.path, baseUrl).toString(),
    destination,
    expectedSha256: file.sha256,
    fetchImpl,
  })
  runInstaller(install, destination)
  const next = {
    schema: 1,
    app: APP,
    current: { version: manifest.version, installer: destination },
    previous: state?.current ?? (currentVersion ? { version: currentVersion, installer: null } : null),
  }
  writeUpdateState(stateDir, next)
  return next
}

/** Run the previous installer and move it back to current. */
export function rollbackInstaller({ stateDir, runner }) {
  const install = approvedRunner(runner)
  const state = readUpdateState(stateDir)
  if (!state?.previous) fail('there is no previous installer to roll back to.')
  if (!state.previous.installer || !existsSync(state.previous.installer)) {
    fail('the previous installer is not available.')
  }
  runInstaller(install, state.previous.installer)
  const next = {
    schema: 1,
    app: APP,
    current: state.previous,
    previous: state.current,
  }
  writeUpdateState(stateDir, next)
  return next
}
