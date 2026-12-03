/**
 * Uninstall cleanup checks. The function runs in the DSH page, so the test
 * replaces the global fetch and inspects the same-origin RPC bodies.
 *
 *   node test/cleanup.mjs
 */
import assert from 'node:assert/strict'
import { stopUsedComputers } from '../cleanup.mjs'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const originalFetch = globalThis.fetch
let calls = []

function reply(value, ok = true) {
  return { ok, status: ok ? 200 : 500, json: async () => value }
}

function routes(map) {
  calls = []
  globalThis.fetch = async (path, options) => {
    const body = JSON.parse(options.body)
    calls.push({ path, body })
    const handler = map[body.action]
    if (!handler) return reply({ ok: false, error: { code: 'E_TEST', message: `unexpected ${body.action}` } }, false)
    return handler(body)
  }
}

check('stops only Running computers named by the bots, once each', async () => {
  routes({
    'bots.list': () => reply({ ok: true, computers: { a: 'box-a', b: 'box-b', c: 'box-a' } }),
    overview: () => reply({
      ok: true,
      machines: [
        { name: 'box-a', id: '1', status: 'Running' },
        { name: 'box-b', id: '2', status: 'Stopped' },
        { name: 'other', id: '3', status: 'Running' },
      ],
    }),
    'machine.action': () => reply({ ok: true }),
  })
  const result = await stopUsedComputers()
  assert.deepEqual(result, {
    names: ['box-a', 'box-b'],
    stopped: ['box-a'],
    skipped: [{ name: 'box-b', status: 'Stopped' }],
  })
  const actions = calls.filter((call) => call.body.action === 'machine.action')
  assert.deepEqual(actions.map((call) => call.body), [{ action: 'machine.action', id: '1', verb: 'stop' }])
  assert.equal(calls.some((call) => call.body.action === 'machine.destroy'), false)
  assert.equal(calls.some((call) => String(call.body.verb) === 'destroy'), false)
})

check('does not query machines when no bot has a computer', async () => {
  routes({ 'bots.list': () => reply({ ok: true, computers: {} }) })
  const result = await stopUsedComputers()
  assert.deepEqual(result, { names: [], stopped: [], skipped: [] })
  assert.deepEqual(calls.map((call) => call.body.action), ['bots.list'])
})

check('fails closed when the roster RPC is rejected', async () => {
  routes({ 'bots.list': () => reply({ ok: false, error: { code: 'E_DENIED', message: 'no token' } }, false) })
  await assert.rejects(stopUsedComputers(), /E_DENIED/)
  assert.equal(calls.length, 1)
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
  globalThis.fetch = originalFetch
}
console.log(`${checks.length - failed}/${checks.length} uninstall cleanup checks passed`)
if (failed) process.exitCode = 1
