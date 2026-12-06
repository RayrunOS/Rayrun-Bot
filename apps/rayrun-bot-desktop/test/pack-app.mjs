/**
 * Packaged resources/app checks. No Electron or network.
 *
 *   node apps/rayrun-bot-desktop/test/pack-app.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { packApp } from '../installer/pack-app.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(here, '..')
const roots = []

function tempRoot() {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-pack-app-'))
  roots.push(root)
  return root
}

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('copies the shell, update modules, pinned key and kernel', () => {
  const out = path.join(tempRoot(), 'resources', 'app')
  packApp({ source: appRoot, out })
  for (const file of ['main.mjs', 'preload.cjs', 'host.mjs', 'index.html', 'package.json', 'icon.png', 'icon.ico']) {
    assert.equal(existsSync(path.join(out, file)), true, file)
  }
  const main = readFileSync(path.join(out, 'main.mjs'), 'utf8')
  assert.match(main, /rayrun_bot_shell/)
  assert.match(main, /ipcMain\.on\('rayrun:uninstall'/)
  assert.match(main, /Uninstall\.exe/)
  assert.match(main, /Uninstall Rayrun Bot\.cmd/)
  assert.match(main, /Download and install/)
  assert.match(main, /Roll back last update/)
  assert.match(main, /readUpdateConfig/)
  assert.match(readFileSync(path.join(out, 'preload.cjs'), 'utf8'), /requestUninstall/)
  assert.match(readFileSync(path.join(out, 'index.html'), 'utf8'), /icon\.png/)
  assert.match(readFileSync(path.join(out, 'update', 'config.json'), 'utf8'), /rayrunos\.com\/rayrun-bot\/updates/)
  for (const file of ['check.mjs', 'config.mjs', 'config.json', 'consumer.mjs', 'kernel.mjs', 'scheduler.mjs', 'public-key.pem']) {
    assert.equal(existsSync(path.join(out, 'update', file)), true, file)
  }
  assert.equal(existsSync(path.join(out, 'update', 'kernel', 'manifest.mjs')), true)
  assert.equal(existsSync(path.join(out, 'update', 'fixtures')), false)
})

check('the packed update check loads its bundled kernel without tools/', async () => {
  const out = path.join(tempRoot(), 'resources', 'app')
  packApp({ source: appRoot, out })
  const { checkForUpdate } = await import(pathToFileURL(path.join(out, 'update', 'check.mjs')).href)
  const manifest = JSON.parse(readFileSync(path.join(appRoot, 'update', 'fixtures', 'test-manifest.json'), 'utf8'))
  const publicKey = readFileSync(path.join(out, 'update', 'public-key.pem'), 'utf8')
  const result = await checkForUpdate({
    manifestUrl: 'https://updates.example/test-manifest.json',
    publicKey,
    currentVersion: '0.0.0',
    fetchImpl: async () => new Response(JSON.stringify(manifest)),
  })
  assert.equal(result.status, 'available')
  assert.equal(result.version, '0.0.1')
})

check('refuses an incomplete source directory', () => {
  const source = tempRoot()
  const out = path.join(tempRoot(), 'resources', 'app')
  assert.throws(() => packApp({ source, out }), /missing .*main\.mjs/)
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
console.log(`${checks.length - failed}/${checks.length} pack-app checks passed`)
if (failed) process.exitCode = 1
