/**
 * Host-side Rayrun RPC caller checks (injected fetch, no network).
 *
 *   node test/rayrun-rpc.mjs
 */
import assert from 'node:assert/strict'
import { DEFAULT_COMPUTER, createRayrunRpc } from '../lib/rayrun-rpc.js'
import { ERROR_CODES } from '../lib/errors.js'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const ORIGIN = 'http://127.0.0.1:1234'

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      if (body === undefined) throw new Error('not JSON')
      return body
    },
  }
}

function fakeFetch({ status = 200, body = { ok: true }, error, calls = [] } = {}) {
  return async (url, options) => {
    calls.push({ url, options })
    if (error) throw error
    return response(status, body)
  }
}

function rpcWith(options) {
  return createRayrunRpc({ getOrigin: () => ORIGIN, fetchImpl: fakeFetch(options) })
}

check('posts one action to the dependency RPC on the DSH origin', async () => {
  const calls = []
  const rpc = rpcWith({ body: { ok: true, machines: [] }, calls })
  const body = await rpc.call('overview', { extra: 1 }, { timeoutMs: 5000 })
  assert.deepEqual(body, { ok: true, machines: [] })
  assert.equal(calls.length, 1)
  assert.equal(String(calls[0].url), `${ORIGIN}/plugins/rayrun/rpc`)
  assert.equal(calls[0].options.method, 'POST')
  assert.deepEqual(calls[0].options.headers, {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  })
  assert.equal(calls[0].options.headers.authorization, undefined)
  assert.deepEqual(JSON.parse(calls[0].options.body), { action: 'overview', extra: 1 })
  assert.ok(calls[0].options.signal, 'the call must carry an abort signal')
})

check('refuses without an origin or a fetch implementation', async () => {
  const calls = []
  const fetchImpl = fakeFetch({ calls })
  await assert.rejects(
    createRayrunRpc({ getOrigin: () => undefined, fetchImpl }).call('overview'),
    (error) => error.code === ERROR_CODES.runtimeUnavailable,
  )
  await assert.rejects(
    createRayrunRpc({ getOrigin: () => ORIGIN, fetchImpl: null }).call('overview'),
    (error) => error.code === ERROR_CODES.runtimeUnavailable,
  )
  assert.equal(calls.length, 0)
})

check('maps a timeout and an unreachable dependency', async () => {
  for (const name of ['TimeoutError', 'AbortError']) {
    const timeout = Object.assign(new Error('slow'), { name })
    await assert.rejects(
      rpcWith({ error: timeout }).call('overview'),
      (error) => error.code === ERROR_CODES.internal && /timed out/.test(error.message),
    )
  }
  await assert.rejects(
    rpcWith({ error: new TypeError('fetch failed') }).call('overview'),
    (error) => error.code === ERROR_CODES.depMissing,
  )
})

check('maps HTTP-only failures from the dependency status', async () => {
  for (const [status, code] of [
    [401, ERROR_CODES.tokenRequired],
    [402, ERROR_CODES.balanceLow],
    [404, ERROR_CODES.depMissing],
    [409, ERROR_CODES.machineBusy],
    [502, ERROR_CODES.internal],
  ]) {
    await assert.rejects(
      rpcWith({ status, body: { ok: false, error: { message: 'nope' } } }).call('overview'),
      (error) => error.code === code,
      `status ${status}`,
    )
  }
  await assert.rejects(
    rpcWith({ status: 502, body: undefined }).call('overview'),
    (error) => error.code === ERROR_CODES.internal,
    'an unreadable body must fail closed',
  )
})

check('maps dependency error codes and preserves E_ codes', async () => {
  for (const [raw, code] of [
    ['token_required', ERROR_CODES.tokenRequired],
    ['key_required', ERROR_CODES.keyRequired],
    ['model_credential_required', ERROR_CODES.keyRequired],
    ['guestd_outdated', ERROR_CODES.guestdOutdated],
    ['workspace_locked', ERROR_CODES.machineBusy],
    ['insufficient_balance', ERROR_CODES.balanceLow],
  ]) {
    await assert.rejects(
      rpcWith({ status: 400, body: { ok: false, error: { code: raw, message: 'x' } } }).call('overview'),
      (error) => error.code === code,
      raw,
    )
  }
  await assert.rejects(
    rpcWith({ status: 400, body: { ok: false, error: { code: 'E_WORKER_NO_REPLY', message: 'x' } } }).call('overview'),
    (error) => error.code === 'E_WORKER_NO_REPLY',
  )
  await assert.rejects(
    rpcWith({ status: 400, body: { ok: false, error: { code: 'weird', message: 'x' } } }).call('overview'),
    (error) => error.code === ERROR_CODES.internal,
  )
})

check('resolveMachine requires a connected account and picks the preferred computer', async () => {
  assert.equal(DEFAULT_COMPUTER, 'rayrun-bot')
  async function machineFor(machines, configured = true) {
    return rpcWith({ body: { ok: true, connection: { configured }, machines } }).resolveMachine()
  }

  const preferred = await machineFor([
    { id: 'other', name: 'other', status: 'Running' },
    { id: 'preferred', name: 'rayrun-bot', status: 'Running' },
  ])
  assert.equal(preferred.id, 'preferred')

  const desktop = await machineFor([
    { id: 'terminated', name: 'rayrun-bot', status: 'Terminated' },
    { id: 'plain', name: 'plain', status: 'Running' },
    { id: 'desktop', name: 'desk', status: 'Running', remote_desktop: true, desktop_url: 'https://desk' },
  ])
  assert.equal(desktop.id, 'desktop')

  const first = await machineFor([{ id: 'only', name: 'only', status: 'Running' }])
  assert.equal(first.id, 'only')

  await assert.rejects(machineFor([]), (error) => error.code === ERROR_CODES.machineStopped)
  await assert.rejects(
    machineFor([{ id: 'box', name: 'box', status: 'Running' }], false),
    (error) => error.code === ERROR_CODES.tokenRequired,
  )
  await assert.rejects(
    machineFor([{ status: 'Running' }]),
    (error) => error.code === ERROR_CODES.machineStopped,
  )
})

let failed = 0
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
console.log(`${checks.length - failed}/${checks.length} rayrun rpc checks passed`)
if (failed) process.exitCode = 1
