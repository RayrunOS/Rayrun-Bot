/**
 * Installer update consumer checks. No network, no installer execution.
 *
 *   node apps/rayrun-bot-desktop/test/update-consumer.mjs
 */
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createReleaseManifest } from '../../../tools/update-poc/release.mjs'
import {
  applyInstallerUpdate,
  downloadInstaller,
  readUpdateState,
  rollbackInstaller,
  verifyRelease,
} from '../update/consumer.mjs'

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
const other = generateKeyPairSync('ed25519')
const roots = []

function tempRoot() {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-update-consumer-'))
  roots.push(root)
  return root
}

function sha256(content) {
  return createHash('sha256').update(content).digest('hex')
}

function fixture({ version = '1.1.0', minVersion = '1.0.0', content = 'installer' } = {}) {
  const root = tempRoot()
  const file = path.join(root, 'RayrunBot-setup.exe')
  writeFileSync(file, content)
  const manifest = createReleaseManifest({ file, version, minVersion, key: privateKey })
  return { root, file, manifest }
}

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('verifies the signed manifest and installed version', () => {
  const { manifest } = fixture()
  assert.doesNotThrow(() => verifyRelease({
    manifest,
    publicKey,
    currentVersion: '1.0.0',
  }))
  assert.throws(() => verifyRelease({
    manifest,
    publicKey,
    currentVersion: '1.1.0',
  }), /not newer/)
  assert.throws(() => verifyRelease({
    manifest,
    publicKey: other.publicKey,
    currentVersion: '1.0.0',
  }), /signature/)
  assert.throws(() => verifyRelease({
    manifest: { ...manifest, files: [{ ...manifest.files[0], sha256: '0'.repeat(64) }] },
    publicKey,
    currentVersion: '1.0.0',
  }), /signature/)
})

check('downloads over HTTPS and rejects a hash mismatch', async () => {
  const root = tempRoot()
  const destination = path.join(root, 'downloads', 'RayrunBot-setup.exe')
  const result = await downloadInstaller({
    url: 'https://updates.example/RayrunBot-setup.exe',
    destination,
    expectedSha256: sha256('installer'),
    fetchImpl: async () => new Response('installer'),
  })
  assert.equal(readFileSync(destination, 'utf8'), 'installer')
  assert.equal(result.sha256, sha256('installer'))
  await assert.rejects(() => downloadInstaller({
    url: 'http://updates.example/RayrunBot-setup.exe',
    destination,
    expectedSha256: sha256('installer'),
    fetchImpl: async () => new Response('installer'),
  }), /https/)
  await assert.rejects(() => downloadInstaller({
    url: 'https://updates.example/RayrunBot-setup.exe',
    destination,
    expectedSha256: sha256('different'),
    fetchImpl: async () => new Response('installer'),
  }), /SHA-256/)
  assert.equal(existsSync(destination), true)
})

check('requires an approved runner and records current/previous state', async () => {
  const { manifest } = fixture()
  const root = tempRoot()
  const calls = []
  const state = await applyInstallerUpdate({
    manifest,
    publicKey,
    baseUrl: 'https://updates.example/',
    stateDir: root,
    runner: (file) => {
      calls.push(file)
      return 0
    },
    currentVersion: '1.0.0',
    fetchImpl: async () => new Response('installer'),
  })
  assert.equal(state.current.version, '1.1.0')
  assert.equal(state.previous.version, '1.0.0')
  assert.equal(state.previous.installer, null)
  assert.equal(calls.length, 1)
  assert.equal(existsSync(state.current.installer), true)
  assert.equal(readUpdateState(root).current.version, '1.1.0')
})

check('does not write state when the installer fails', async () => {
  const { manifest } = fixture()
  const root = tempRoot()
  await assert.rejects(() => applyInstallerUpdate({
    manifest,
    publicKey,
    baseUrl: 'https://updates.example/',
    stateDir: root,
    runner: () => 1,
    currentVersion: '1.0.0',
    fetchImpl: async () => new Response('installer'),
  }), /installer exited 1/)
  assert.equal(existsSync(path.join(root, 'state.json')), false)
})

check('refuses to run without an injected runner', async () => {
  const { manifest } = fixture()
  const root = tempRoot()
  await assert.rejects(() => applyInstallerUpdate({
    manifest,
    publicKey,
    baseUrl: 'https://updates.example/',
    stateDir: root,
    currentVersion: '1.0.0',
    fetchImpl: async () => new Response('installer'),
  }), /approved installer runner/)
})

check('rolls back by running the previous installer and swapping state', () => {
  const root = tempRoot()
  const previous = path.join(root, 'previous.exe')
  const current = path.join(root, 'current.exe')
  writeFileSync(previous, 'previous')
  writeFileSync(current, 'current')
  writeFileSync(path.join(root, 'state.json'), JSON.stringify({
    schema: 1,
    app: 'rayrun-bot',
    current: { version: '1.1.0', installer: current },
    previous: { version: '1.0.0', installer: previous },
  }))
  const calls = []
  const state = rollbackInstaller({
    stateDir: root,
    runner: (file) => {
      calls.push(file)
      return 0
    },
  })
  assert.deepEqual(calls, [previous])
  assert.equal(state.current.version, '1.0.0')
  assert.equal(state.previous.version, '1.1.0')
  assert.equal(readUpdateState(root).current.version, '1.0.0')
})

check('fails closed when there is no previous installer', () => {
  const root = tempRoot()
  mkdirSync(root, { recursive: true })
  assert.throws(() => rollbackInstaller({ stateDir: root, runner: () => 0 }), /no previous installer/)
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
console.log(`${checks.length - failed}/${checks.length} update consumer checks passed`)
if (failed) process.exitCode = 1
