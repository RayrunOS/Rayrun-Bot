/**
 * Read-only update check. No network or Electron.
 *
 *   node apps/rayrun-bot-desktop/test/update-check.mjs
 */
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createReleaseManifest } from '../../../tools/update-poc/release.mjs'
import { validateManifest } from '../../../tools/update-poc/manifest.mjs'
import { checkForUpdate, formatSize, MAX_MANIFEST_BYTES } from '../update/check.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(here, '..')
const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const roots = []

function tempRoot() {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-update-check-'))
  roots.push(root)
  return root
}

function manifestFor(version = '1.1.0', minVersion = '1.0.0') {
  const root = tempRoot()
  const file = path.join(root, 'RayrunBot-setup.exe')
  writeFileSync(file, 'installer')
  return createReleaseManifest({ file, version, minVersion, key: privateKey })
}

function response(manifest) {
  return async () => new Response(JSON.stringify(manifest))
}

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('reports an available signed update with size', async () => {
  const manifest = manifestFor()
  const result = await checkForUpdate({
    manifestUrl: 'https://updates.example/rayrun-bot.json',
    publicKey,
    currentVersion: '1.0.0',
    fetchImpl: response(manifest),
  })
  assert.equal(result.status, 'available')
  assert.equal(result.version, '1.1.0')
  assert.equal(result.minVersion, '1.0.0')
  assert.equal(result.fileName, 'RayrunBot-setup.exe')
  assert.equal(result.size, 'installer'.length)
  assert.equal(result.signatureValid, true)
})

check('formats installer sizes without rounding bytes up to a kibibyte', () => {
  assert.equal(formatSize(0), '0 B')
  assert.equal(formatSize(18), '18 B')
  assert.equal(formatSize(1023), '1023 B')
  assert.equal(formatSize(1024), '1 KiB')
  assert.equal(formatSize(1536), '2 KiB')
  assert.equal(formatSize(1024 * 1024), '1.0 MiB')
  assert.equal(formatSize(1.5 * 1024 * 1024), '1.5 MiB')
  assert.equal(formatSize(-1), 'size unknown')
  assert.equal(formatSize(1.5), 'size unknown')
  assert.equal(formatSize(Number.MAX_SAFE_INTEGER + 1), 'size unknown')
})

check('reports up to date and a required minimum', async () => {
  const manifest = manifestFor()
  assert.equal((await checkForUpdate({
    manifestUrl: 'https://updates.example/rayrun-bot.json',
    publicKey,
    currentVersion: '1.1.0',
    fetchImpl: response(manifest),
  })).status, 'up-to-date')
  assert.equal((await checkForUpdate({
    manifestUrl: 'https://updates.example/rayrun-bot.json',
    publicKey,
    currentVersion: '0.9.0',
    fetchImpl: response(manifest),
  })).status, 'required')
})

check('rejects a bad signature, non-HTTPS URL, oversized manifest and HTTP failure', async () => {
  const manifest = manifestFor()
  await assert.rejects(() => checkForUpdate({
    manifestUrl: 'https://updates.example/rayrun-bot.json',
    publicKey,
    currentVersion: '1.0.0',
    fetchImpl: response({ ...manifest, files: [{ ...manifest.files[0], sha256: '0'.repeat(64) }] }),
  }), /signature/)
  await assert.rejects(() => checkForUpdate({
    manifestUrl: 'http://updates.example/rayrun-bot.json',
    publicKey,
    currentVersion: '1.0.0',
    fetchImpl: response(manifest),
  }), /https/)
  await assert.rejects(() => checkForUpdate({
    manifestUrl: 'https://updates.example/rayrun-bot.json',
    publicKey,
    currentVersion: '1.0.0',
    fetchImpl: async () => new Response('x'.repeat(MAX_MANIFEST_BYTES + 1)),
  }), /too large/)
  await assert.rejects(() => checkForUpdate({
    manifestUrl: 'https://updates.example/rayrun-bot.json',
    publicKey,
    currentVersion: '1.0.0',
    fetchImpl: async () => new Response('nope', { status: 500 }),
  }), /fetch failed/)
})

check('the pinned key verifies the checked-in fixture manifest', async () => {
  const key = readFileSync(path.join(appRoot, 'update', 'public-key.pem'), 'utf8')
  const fixture = JSON.parse(readFileSync(path.join(appRoot, 'update', 'fixtures', 'test-manifest.json'), 'utf8'))
  assert.doesNotThrow(() => validateManifest(fixture, { app: 'rayrun-bot', publicKey: key }))
  const result = await checkForUpdate({
    manifestUrl: 'https://updates.example/test-manifest.json',
    publicKey: key,
    currentVersion: '0.0.0',
    fetchImpl: async () => new Response(JSON.stringify(fixture)),
  })
  assert.equal(result.status, 'available')
  assert.equal(result.version, '0.0.1')
})

check('the shell menu requires explicit confirmation before download and install', () => {
  const main = readFileSync(path.join(appRoot, 'main.mjs'), 'utf8')
  assert.match(main, /Check for updates/)
  assert.match(main, /Alt\+Shift\+U/)
  assert.match(main, /readUpdateConfig/)
  assert.match(main, /fetchManifest/)
  assert.match(main, /describeUpdate/)
  assert.match(main, /applyInstallerUpdate/)
  assert.match(main, /schtasks\.exe/)
  assert.match(main, /buildHelperScript/)
  assert.match(main, /Roll back last update/)
  assert.match(main, /rollbackInstaller/)
  assert.match(main, /buttons: \['Cancel', 'Download and install'\]/)
  assert.match(main, /defaultId: 0/)
  assert.match(main, /cancelId: 0/)
  assert.match(main, /if \(response !== 1\) return/)
})

let failed = 0
try {
  for (const { name, fn } of checks) {
    try {
      await fn()
      console.log(`ok   ${name}`)
    } catch (error) {
      failed += 1
      console.log(`FAIL ${name}`)
      console.log(`     ${error?.stack ?? error}`)
    }
  }
} finally {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
}
console.log(`${checks.length - failed}/${checks.length} update check checks passed`)
if (failed) process.exitCode = 1
