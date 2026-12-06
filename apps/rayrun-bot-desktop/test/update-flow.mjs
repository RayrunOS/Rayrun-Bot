/**
 * Update endpoint, manifest description and Windows helper checks.
 * No network, Electron, or installer execution.
 *
 *   node apps/rayrun-bot-desktop/test/update-flow.mjs
 */
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { signManifest } from '../../../tools/update-poc/manifest.mjs'
import { checkForUpdate, describeUpdate, fetchManifest } from '../update/check.mjs'
import { DEFAULT_UPDATE_MANIFEST_URL, readUpdateConfig } from '../update/config.mjs'
import { buildHelperScript, helperPath, taskCreateArgs, taskRunArgs } from '../update/scheduler.mjs'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const other = generateKeyPairSync('ed25519')
const pinnedKey = publicKey.export({ type: 'spki', format: 'pem' })
const roots = []

function tempRoot() {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-update-flow-'))
  roots.push(root)
  return root
}

function makeConfigRoot() {
  const root = tempRoot()
  mkdirSync(path.join(root, 'update'), { recursive: true })
  writeFileSync(path.join(root, 'update', 'config.json'), JSON.stringify({
    manifestUrl: 'https://updates.example/app/latest.json',
  }))
  writeFileSync(path.join(root, 'update', 'public-key.pem'), pinnedKey)
  return root
}

function manifest(overrides = {}) {
  return signManifest({
    schema: 1,
    app: 'rayrun-bot',
    version: '0.2.0',
    minVersion: '0.1.0',
    files: [{ path: 'RayrunBot-setup.exe', sha256: 'a'.repeat(64), size: 18 }],
    ...overrides,
  }, privateKey)
}

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('reads the baked update endpoint and keeps env overrides', () => {
  const root = makeConfigRoot()
  const config = readUpdateConfig({ root, env: {} })
  assert.equal(config.manifestUrl, 'https://updates.example/app/latest.json')
  assert.equal(config.publicKey, pinnedKey)
  const overridden = readUpdateConfig({
    root,
    env: { RAYRUN_UPDATE_MANIFEST_URL: 'https://override.example/latest.json' },
  })
  assert.equal(overridden.manifestUrl, 'https://override.example/latest.json')
  assert.equal(DEFAULT_UPDATE_MANIFEST_URL, 'https://rayrunos.com/rayrun-bot/updates/latest.json')
})

check('fails closed on a broken config or missing key', () => {
  const root = makeConfigRoot()
  writeFileSync(path.join(root, 'update', 'config.json'), '{')
  assert.throws(() => readUpdateConfig({ root, env: {} }), /not valid JSON/)
  const missing = tempRoot()
  assert.equal(readUpdateConfig({ root: missing, env: {} }).publicKey, null)
  const bad = makeConfigRoot()
  writeFileSync(path.join(bad, 'update', 'config.json'), JSON.stringify({ manifestUrl: 42 }))
  assert.throws(() => readUpdateConfig({ root: bad, env: {} }), /manifestUrl/)
})

check('fetches and verifies a signed manifest', async () => {
  const signed = manifest()
  const fetched = await fetchManifest({
    manifestUrl: 'https://updates.example/latest.json',
    publicKey: pinnedKey,
    fetchImpl: async () => new Response(JSON.stringify(signed)),
  })
  assert.equal(fetched.version, '0.2.0')
  await assert.rejects(() => fetchManifest({
    manifestUrl: 'http://updates.example/latest.json',
    publicKey: pinnedKey,
    fetchImpl: async () => new Response(JSON.stringify(signed)),
  }), /https/)
  await assert.rejects(() => fetchManifest({
    manifestUrl: 'https://updates.example/latest.json',
    publicKey: other.publicKey.export({ type: 'spki', format: 'pem' }),
    fetchImpl: async () => new Response(JSON.stringify(signed)),
  }), /signature/)
  await assert.rejects(() => fetchManifest({
    manifestUrl: 'https://updates.example/latest.json',
    publicKey: pinnedKey,
    fetchImpl: async () => new Response('x'.repeat(70 * 1024)),
  }), /too large/)
})

check('describes available, required and up-to-date manifests', () => {
  const signed = manifest()
  assert.equal(describeUpdate(signed, { currentVersion: '0.1.0' }).status, 'available')
  assert.equal(describeUpdate(signed, { currentVersion: '0.2.0' }).status, 'up-to-date')
  assert.equal(describeUpdate(signed, { currentVersion: '0.0.9' }).status, 'required')
  assert.equal(describeUpdate(signed, { currentVersion: '0.0.9' }).size, 18)
  assert.throws(() => describeUpdate(signed, { currentVersion: '0.1.0', app: 'other' }), /not for other/)
})

check('writes a scheduled update helper outside the app process tree', () => {
  const stateDir = tempRoot()
  const helper = helperPath(stateDir)
  const script = buildHelperScript({
    installer: 'C:\\Users\\O\'Brien\\update\\RayrunBot-setup.exe',
    exe: 'C:\\Program Files\\Rayrun Bot\\Rayrun Bot.exe',
  })
  assert.match(script, /schtasks \/Delete \/TN "RayrunBotUpdate" \/F/)
  assert.match(script, /timeout \/t 5 \/nobreak/)
  assert.match(script, /"C:\\Users\\O'Brien\\update\\RayrunBot-setup\.exe" \/S/)
  assert.match(script, /start "" "C:\\Program Files\\Rayrun Bot\\Rayrun Bot\.exe"/)
  assert.equal(helper, path.join(stateDir, 'apply-update.cmd'))
  const create = taskCreateArgs({ helper })
  assert.deepEqual(create.slice(0, 4), ['/Create', '/TN', 'RayrunBotUpdate', '/TR'])
  assert.equal(create[4], helper)
  assert.ok(create.includes('/IT'))
  assert.deepEqual(taskRunArgs(), ['/Run', '/TN', 'RayrunBotUpdate'])
  assert.throws(() => buildHelperScript({ installer: 'a\r\nb', exe: 'x' }), /unsupported/)
  assert.throws(() => taskCreateArgs({ helper: 'a"b' }), /unsupported/)
})

check('the old checkForUpdate export still describes the same manifest', async () => {
  const signed = manifest()
  const result = await checkForUpdate({
    manifestUrl: 'https://updates.example/latest.json',
    publicKey: pinnedKey,
    currentVersion: '0.1.0',
    fetchImpl: async () => new Response(JSON.stringify(signed)),
  })
  assert.equal(result.status, 'available')
  assert.equal(result.version, '0.2.0')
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
console.log(`${checks.length - failed}/${checks.length} update flow checks passed`)
if (failed) process.exitCode = 1
