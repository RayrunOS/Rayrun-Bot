/**
 * DSH web launcher checks: token URL parsing, launcher-option placement, the
 * managed DSH_HOME environment, and fail-closed startup.
 *
 *   node test/host.mjs
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { startDshWeb } from '../host.mjs'
import { redactToken } from '../log.mjs'
import { fakeDsh } from './helpers/fake-dsh.mjs'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []

function setup(mode = 'ok') {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-shell-host-'))
  roots.push(root)
  return { root, ...fakeDsh(root, mode) }
}

async function exited(child) {
  for (let i = 0; i < 100; i += 1) {
    if (child.exitCode !== null || child.signalCode !== null) return true
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  return false
}

check('parses the token URL and puts launcher options before app options', async () => {
  const { root, fake, env, calls } = setup()
  const dshHome = path.join(root, 'dsh-home')
  const host = await startDshWeb({
    command: fake,
    args: ['--patch', path.join(root, 'managed-patch.yml')],
    env: { ...env, DSH_HOME: dshHome },
    timeoutMs: 5000,
  })
  assert.equal(host.url, 'http://127.0.0.1:43210/?token=fake-token')
  const calls_ = calls()
  assert.equal(calls_.length, 1)
  assert.deepEqual(calls_[0].argv, ['web', '--patch', path.join(root, 'managed-patch.yml'), '--no-open', '--host', '127.0.0.1', '--port', '0'])
  assert.equal(calls_[0].dshHome, dshHome)
  host.stop()
  assert.equal(await exited(host.child), true, 'stop must end the DSH process')
})

check('fails closed when DSH exits before printing a URL', async () => {
  const { fake, env } = setup('exit-before-url')
  await assert.rejects(
    startDshWeb({ command: fake, env, timeoutMs: 5000 }),
    /exited before ready.*fake web failed/s,
  )
})

check('fails closed when DSH never becomes ready', async () => {
  const { fake, env } = setup('never-ready')
  await assert.rejects(startDshWeb({ command: fake, env, timeoutMs: 300 }), /startup timed out/)
})

check('rejects without a command', async () => {
  await assert.rejects(startDshWeb({ command: '' }), /RAYRUN_DSH_CMD is not set/)
})

check('redacts a token query value from log lines', () => {
  assert.equal(
    redactToken('did-fail-load http://127.0.0.1:1234/?token=secret&x=1'),
    'did-fail-load http://127.0.0.1:1234/?token=<redacted>&x=1',
  )
  assert.equal(redactToken('a line without a query'), 'a line without a query')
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
console.log(`${checks.length - failed}/${checks.length} DSH web launcher checks passed`)
if (failed) process.exitCode = 1
