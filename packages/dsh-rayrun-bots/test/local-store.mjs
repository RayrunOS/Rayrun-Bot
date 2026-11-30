/**
 * Local state root and atomic JSON write checks.
 *
 *   node test/local-store.mjs
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { resolveStateRoot, writeJsonAtomic, writeJsonOnce } from '../lib/local-store.js'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []

function setup() {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-local-store-'))
  roots.push(root)
  return root
}

const expected = (...parts) => path.join(...parts, 'state', 'rayrun-bot')

check('resolves DSH_HOME, then the profile directory, then ~/.dsh', () => {
  const home = path.join(path.sep, 'home', 'user')
  assert.equal(
    resolveStateRoot({ env: { DSH_HOME: ' /srv/dsh ' }, profileDir: path.join(home, '.dsh', 'profiles', 'web'), home }),
    expected(path.join(path.sep, 'srv', 'dsh')),
  )
  assert.equal(
    resolveStateRoot({ env: {}, profileDir: path.join(home, '.dsh', 'profiles', 'web'), home }),
    expected(path.join(home, '.dsh')),
  )
  assert.equal(
    resolveStateRoot({ env: {}, profileDir: path.join(path.sep, 'tmp', 'not-a-profile'), home }),
    expected(home, '.dsh'),
  )
  assert.equal(resolveStateRoot({ env: {}, home }), expected(home, '.dsh'))
  assert.equal(resolveStateRoot({ env: { DSH_HOME: '   ' }, home }), expected(home, '.dsh'))
})

check('writes a private atomic file and replaces it on the next write', () => {
  const root = setup()
  const file = path.join(root, 'state.json')
  writeJsonAtomic(file, { a: 1 })
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { a: 1 })
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
  writeJsonAtomic(file, { a: 2 })
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { a: 2 })
  assert.deepEqual(readdirSync(root).filter((name) => name.includes('.tmp-')), [])
})

check('writes a file once and refuses to replace it', () => {
  const root = setup()
  const file = path.join(root, 'claim.json')
  writeJsonOnce(file, { b: 1 })
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { b: 1 })
  assert.throws(() => writeJsonOnce(file, { b: 2 }), (error) => error?.code === 'EEXIST')
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { b: 1 })
  assert.deepEqual(readdirSync(root).filter((name) => name.includes('.tmp-')), [])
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
console.log(`${checks.length - failed}/${checks.length} local store checks passed`)
if (failed) process.exitCode = 1
