/**
 * Contract checks for the Rayrun Bot RPC surface.
 *
 * Drives the real `/plugins/rayrun-bots` handler with a fake Harness context, so
 * the route shape, response envelope, body cap and origin gate are tested where
 * they actually run — not on a copy of the logic.
 *
 *   node test/rpc-contract.mjs
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { apply } from '../index.js'
import { ATTACHMENT_MAX_BYTES } from '../lib/attachments.js'
import { openApprovalStore } from '../lib/approvals.js'
import { openBotStore } from '../lib/bots.js'
import { openSessionStore } from '../lib/sessions.js'

// Startup ensures the primary bot. Keep that write out of the developer's ~/.dsh.
const TEST_DSH_HOME = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-rpc-home-'))
process.env.DSH_HOME = TEST_DSH_HOME
process.on('exit', () => rmSync(TEST_DSH_HOME, { recursive: true, force: true }))

const NAME = 'rayrun-bots'
const ROUTE = '/plugins/rayrun-bots'
const MAX_BODY = 64 * 1024
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const DEPENDENCY_UNKNOWN = { name: 'dsh-rayrun-computer', required: '>=1.0.0 <2.0.0', version: null, status: 'unknown', code: null }
const RUNTIME_UNAVAILABLE = { name: 'rayrun-agent', available: false }

/** Mount the host half on a fake context and return the registered route. */
function hostFor({ origin = 'http://127.0.0.1:59999', profileDir, runtime, tools, options = {} } = {}) {
  const routes = []
  const child = {
    effect(fn) {
      fn()
      return () => {}
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {}
      },
      getOrigin: () => origin,
    },
  }
  const ctx = {
    logger: { info() {} },
    get(name) {
      if (name === 'profileContext' && profileDir !== undefined) return { dir: profileDir }
      if (name === 'tools' && tools !== undefined) return tools
      return undefined
    },
    inject(deps, callback) {
      if (Array.isArray(deps) && deps.includes('webServer')) callback(child)
      return () => {}
    },
  }
  apply(ctx, { runtime, ...options })
  assert.equal(routes.length, 1, 'the host route is registered once')
  return { handler: routes[0].handler, route: routes[0] }
}

/** Call the handler and capture status, headers and body. */
async function request(handler, { method = 'POST', action, body, path = ROUTE, headers = {} } = {}) {
  const text = body ?? (method === 'GET' ? '' : JSON.stringify(action === undefined ? {} : { action }))
  const req = Readable.from(text === '' ? [] : [Buffer.from(text)])
  req.method = method
  req.url = method === 'GET' ? `${path}?action=${encodeURIComponent(action ?? 'health')}` : path
  req.headers = headers
  const res = {
    status: 0,
    headers: {},
    body: '',
    writeHead(status, responseHeaders) {
      this.status = status
      this.headers = responseHeaders ?? {}
    },
    end(chunk) {
      this.body = String(chunk ?? '')
    },
  }
  await handler(req, res)
  let json = null
  try {
    json = JSON.parse(res.body)
  } catch {
    json = null
  }
  return { status: res.status, headers: res.headers, text: res.body, json }
}

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('the host route is a prefix registration on the plugin path', () => {
  const { route } = hostFor()
  assert.equal(route.kind, 'prefix')
  assert.equal(route.path, ROUTE)
})

check('GET health reports the loaded bundle, uncached and without secrets', async () => {
  const reply = await request(hostFor().handler, { method: 'GET', action: 'health' })
  assert.equal(reply.status, 200)
  assert.match(reply.headers['Content-Type'], /^application\/json/)
  assert.equal(reply.headers['Cache-Control'], 'no-store')
  assert.deepEqual(reply.json, {
    ok: true,
    plugin: NAME,
    version: VERSION,
    ready: false,
    dependency: DEPENDENCY_UNKNOWN,
    runtime: RUNTIME_UNAVAILABLE,
  })
  assert.doesNotMatch(reply.text, /Bearer\s|RAYRUN_TOKEN|sk-[A-Za-z0-9]{16,}/)
})

check('POST health answers the same envelope', async () => {
  const reply = await request(hostFor().handler, { action: 'health' })
  assert.equal(reply.status, 200)
  assert.deepEqual(reply.json, {
    ok: true,
    plugin: NAME,
    version: VERSION,
    ready: false,
    dependency: DEPENDENCY_UNKNOWN,
    runtime: RUNTIME_UNAVAILABLE,
  })
})

check('health reports the runtime available when rayrun_agent is registered', async () => {
  const tools = {
    get(name) {
      return name === 'rayrun_agent' ? { execute: async () => ({ finished: true, text: 'ok' }) } : undefined
    },
  }
  const reply = await request(hostFor({ tools }).handler, { method: 'GET', action: 'health' })
  assert.equal(reply.status, 200)
  assert.deepEqual(reply.json.runtime, { name: 'rayrun-agent', available: true })
})

check('health selects the detached runtime for dependency 1.1.0', async () => {
  const profileDir = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-detached-profile-'))
  const packageDir = path.join(profileDir, 'node_modules', 'dsh-rayrun-computer')
  mkdirSync(packageDir, { recursive: true })
  writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: 'dsh-rayrun-computer', version: '1.1.0' }))
  try {
    const reply = await request(hostFor({ profileDir }).handler, { method: 'GET', action: 'health' })
    assert.equal(reply.status, 200)
    assert.deepEqual(reply.json.runtime, { name: 'rayrun-detached', available: true })
  } finally {
    rmSync(profileDir, { recursive: true, force: true })
  }
})

check('health selects the cloud host by default for dependency 1.2.2', async () => {
  const profileDir = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-cloud-profile-'))
  const packageDir = path.join(profileDir, 'node_modules', 'dsh-rayrun-computer')
  mkdirSync(packageDir, { recursive: true })
  writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: 'dsh-rayrun-computer', version: '1.2.2' }))
  try {
    const tools = { get: (name) => (name === 'rayrun_files' ? { execute() {} } : undefined) }
    const reply = await request(hostFor({ profileDir, tools }).handler, { method: 'GET', action: 'health' })
    assert.equal(reply.status, 200)
    assert.deepEqual(reply.json.runtime, { name: 'rayrun-cloud-host', available: true })
    assert.equal(reply.json.ready, true)
  } finally {
    rmSync(profileDir, { recursive: true, force: true })
  }
})

check('health falls back to detached for dependency 1.2.1', async () => {
  const profileDir = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-cloud-profile-'))
  const packageDir = path.join(profileDir, 'node_modules', 'dsh-rayrun-computer')
  mkdirSync(packageDir, { recursive: true })
  writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: 'dsh-rayrun-computer', version: '1.2.1' }))
  try {
    const reply = await request(hostFor({ profileDir }).handler, { method: 'GET', action: 'health' })
    assert.equal(reply.status, 200)
    assert.deepEqual(reply.json.runtime, { name: 'rayrun-detached', available: true })
  } finally {
    rmSync(profileDir, { recursive: true, force: true })
  }
})

check('cloudHost: false keeps the detached runtime on dependency 1.2.0', async () => {
  const profileDir = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-detached-profile-'))
  const packageDir = path.join(profileDir, 'node_modules', 'dsh-rayrun-computer')
  mkdirSync(packageDir, { recursive: true })
  writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: 'dsh-rayrun-computer', version: '1.2.0' }))
  try {
    const reply = await request(
      hostFor({ profileDir, options: { cloudHost: false } }).handler,
      { method: 'GET', action: 'health' },
    )
    assert.equal(reply.status, 200)
    assert.deepEqual(reply.json.runtime, { name: 'rayrun-detached', available: true })
  } finally {
    rmSync(profileDir, { recursive: true, force: true })
  }
})

check('health reports a missing cloud-computer dependency', async () => {
  const profileDir = path.join(tmpdir(), `rayrun-bots-missing-${randomUUID()}`)
  const reply = await request(hostFor({ profileDir }).handler, { method: 'GET', action: 'health' })
  assert.equal(reply.status, 200)
  assert.equal(reply.json.dependency.status, 'missing')
  assert.equal(reply.json.dependency.code, 'E_DEP_MISSING')
})

check('health reports an installed 1.x cloud-computer dependency', async () => {
  const profileDir = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-profile-'))
  const packageDir = path.join(profileDir, 'node_modules', 'dsh-rayrun-computer')
  mkdirSync(packageDir, { recursive: true })
  writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: 'dsh-rayrun-computer', version: '1.0.0' }))
  try {
    const reply = await request(hostFor({ profileDir }).handler, { method: 'GET', action: 'health' })
    assert.equal(reply.status, 200)
    assert.equal(reply.json.dependency.status, 'ok')
    assert.equal(reply.json.dependency.version, '1.0.0')
    assert.equal(reply.json.dependency.code, null)
  } finally {
    rmSync(profileDir, { recursive: true, force: true })
  }
})

check('unknown actions are refused on GET and POST', async () => {
  const get = await request(hostFor().handler, { method: 'GET', action: 'shell.exec' })
  assert.equal(get.status, 404)
  assert.equal(get.json.ok, false)
  assert.equal(get.json.error.code, 'E_INTERNAL')
  const post = await request(hostFor().handler, { action: 'shell.exec' })
  assert.equal(post.status, 404)
  assert.equal(post.json.error.code, 'E_INTERNAL')
})

check('a method other than GET or POST is refused', async () => {
  const reply = await request(hostFor().handler, { method: 'DELETE' })
  assert.equal(reply.status, 405)
  assert.equal(reply.json.error.code, 'E_INTERNAL')
})

check('a path outside the plugin route is refused', async () => {
  const reply = await request(hostFor().handler, { method: 'GET', action: 'health', path: '/plugins/rayrun-other' })
  assert.equal(reply.status, 404)
  assert.match(reply.json.error.message, /Unknown Rayrun Bot route/)
})

check('a malformed JSON body is refused', async () => {
  const reply = await request(hostFor().handler, { body: '{oops' })
  assert.equal(reply.status, 400)
  assert.match(reply.json.error.message, /not valid JSON/)
})

check(`a body over the ${MAX_BODY / 1024} KB cap is refused before parsing`, async () => {
  const reply = await request(hostFor().handler, {
    body: JSON.stringify({ action: 'health', pad: 'x'.repeat(MAX_BODY) }),
  })
  assert.equal(reply.status, 413)
  assert.match(reply.json.error.message, /too large/)
})

check('a cross-origin POST is refused', async () => {
  const reply = await request(hostFor().handler, {
    action: 'health',
    headers: { origin: 'http://evil.example', host: '127.0.0.1:53109' },
  })
  assert.equal(reply.status, 403)
  assert.equal(reply.json.ok, false)
  assert.equal(reply.json.error.code, 'E_INTERNAL')
  assert.match(reply.json.error.message, /Cross-origin/)
})

check('a same-origin POST is accepted', async () => {
  const reply = await request(hostFor().handler, {
    action: 'health',
    headers: { origin: 'http://127.0.0.1:53109', host: '127.0.0.1:53109' },
  })
  assert.equal(reply.status, 200)
  assert.equal(reply.json.ok, true)
})

check('a hand-made POST without an Origin header is accepted', async () => {
  const reply = await request(hostFor().handler, { action: 'health' })
  assert.equal(reply.status, 200)
})

check('without a Host header the Origin is compared with the bind origin', async () => {
  const sameOriginReply = await request(hostFor({ origin: 'http://127.0.0.1:59999' }).handler, {
    action: 'health',
    headers: { origin: 'http://127.0.0.1:59999' },
  })
  assert.equal(sameOriginReply.status, 200)
  const crossOriginReply = await request(hostFor({ origin: 'http://127.0.0.1:59999' }).handler, {
    action: 'health',
    headers: { origin: 'http://evil.example' },
  })
  assert.equal(crossOriginReply.status, 403)
})

check('update.check reads npm dist-tags through the host and is same-origin gated', async () => {
  const originalFetch = globalThis.fetch
  let seen
  globalThis.fetch = async (url, options) => {
    seen = { url, options }
    return {
      ok: true,
      status: 200,
      async text() { return JSON.stringify({ alpha: '99.0.0-alpha.1', latest: '99.0.0' }) },
    }
  }
  try {
    const reply = await request(hostFor().handler, { action: 'update.check' })
    assert.equal(reply.status, 200)
    assert.equal(reply.json.ok, true)
    assert.equal(reply.json.updateAvailable, true)
    assert.equal(reply.json.latest, '99.0.0-alpha.1')
    assert.match(reply.json.command, /dsh-rayrun-bots@99\.0\.0-alpha\.1/)
    assert.equal(seen.url, 'https://registry.npmjs.org/-/package/dsh-rayrun-bots/dist-tags')
    assert.equal(seen.options.headers.authorization, undefined)
    const cross = await request(hostFor({ origin: 'http://127.0.0.1:59999' }).handler, {
      action: 'update.check',
      headers: { origin: 'http://evil.example' },
    })
    assert.equal(cross.status, 403)
  } finally {
    globalThis.fetch = originalFetch
  }
})

check('computer.update fails closed without explicit confirmation', async () => {
  const reply = await request(hostFor().handler, {
    body: JSON.stringify({
      action: 'computer.update',
      machine: 'box',
    }),
  })
  assert.equal(reply.status, 409)
  assert.equal(reply.json.ok, false)
  assert.equal(reply.json.error.code, 'E_COMPUTER_UPDATE')
  assert.match(reply.json.error.message, /explicit confirmation/)
})

check('the error envelope keeps its shape', async () => {
  const reply = await request(hostFor().handler, { action: 'shell.exec' })
  assert.deepEqual(Object.keys(reply.json).sort(), ['error', 'ok'])
  assert.deepEqual(Object.keys(reply.json.error).sort(), ['code', 'message', 'status'])
  assert.equal(typeof reply.json.error.code, 'string')
  assert.equal(typeof reply.json.error.message, 'string')
})

check('no reply carries a credential shape', async () => {
  const { handler } = hostFor()
  const replies = [
    await request(handler, { method: 'GET', action: 'health' }),
    await request(handler, { action: 'health' }),
    await request(handler, { method: 'GET', action: 'nope' }),
    await request(handler, { action: 'nope' }),
  ]
  for (const reply of replies) {
    assert.doesNotMatch(reply.text, /Bearer\s|RAYRUN_TOKEN|sk-[A-Za-z0-9]{16,}|api[_-]?key\s*[:=]/i)
  }
})

/** Run one roster check against an isolated DSH home. */
async function withState(fn) {
  const home = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-state-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    return await fn(home)
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  }
}

function post(action, payload, headers = {}) {
  return { action, body: JSON.stringify({ action, ...payload }), headers }
}

function uploadPath(botId, name) {
  return `${ROUTE}/attachments?botId=${encodeURIComponent(botId)}&name=${encodeURIComponent(name)}`
}

const FAKE_RUNTIME = {
  contract: 1,
  name: 'fake',
  available: true,
  async run({ text }) {
    return { text: `echo:${text}` }
  },
}

/** Poll the same host until the session satisfies the predicate. */
async function waitForSession(handler, botId, predicate) {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const reply = await request(handler, post('session.history', { botId }))
    assert.equal(reply.status, 200)
    if (predicate(reply.json)) return reply
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`session ${botId} did not settle`)
}

check('the roster starts with the primary and persists a created worker', () => withState(async (home) => {
  const { handler } = hostFor()
  const empty = await request(handler, { action: 'bots.list' })
  assert.equal(empty.status, 200)
  assert.equal(empty.json.primaryBotId, 'superagent')
  assert.equal(
    empty.json.primaryCreatedAt,
    JSON.parse(readFileSync(path.join(home, 'state', 'rayrun-bot', 'superagent.json'), 'utf8')).createdAt,
  )
  assert.equal(empty.json.primaryIntroSeen, false)
  assert.deepEqual(empty.json.bots.map((bot) => bot.id), ['superagent'])
  assert.deepEqual(empty.json.routines, { superagent: [] })
  assert.deepEqual(empty.json.computers, { superagent: null })

  const dismissed = await request(handler, post('bots.dismissPrimaryIntro'))
  assert.equal(dismissed.status, 200)
  assert.equal(dismissed.json.primaryIntroSeen, true)
  assert.equal(typeof dismissed.json.primaryIntroSeenAt, 'string')
  assert.equal(
    (await request(handler, { action: 'bots.list' })).json.primaryIntroSeen,
    true,
  )
  assert.equal(
    (await request(handler, post('bots.dismissPrimaryIntro'))).json.primaryIntroSeenAt,
    dismissed.json.primaryIntroSeenAt,
  )

  const created = await request(handler, post('bots.create', {
    name: 'Weekly Watch',
    label: 'Watches the weekly numbers',
    instructions: 'You are Weekly Watch.',
  }))
  assert.equal(created.status, 200)
  assert.equal(created.json.ok, true)
  assert.equal(created.json.bot.id, 'weekly-watch')
  assert.equal(created.json.bot.revision, 1)
  assert.equal(
    JSON.parse(readFileSync(path.join(home, 'state', 'rayrun-bot', 'bots', 'weekly-watch', 'bot.json'), 'utf8')).name,
    'Weekly Watch',
  )

  const roster = await request(hostFor().handler, { action: 'bots.list' })
  assert.equal(roster.status, 200)
  assert.deepEqual(roster.json.bots.map((bot) => bot.id), ['superagent', 'weekly-watch'])
  assert.deepEqual(roster.json.bots[1], created.json.bot)

  const fetched = await request(hostFor().handler, post('bots.get', { id: 'weekly-watch' }))
  assert.equal(fetched.status, 200)
  assert.deepEqual(fetched.json.bot, created.json.bot)

  const updated = await request(hostFor().handler, post('bots.update', {
    id: 'weekly-watch',
    patch: {
      name: '小溪',
      label: 'Watches and reports',
      avatar: { kind: 'monogram', letter: '溪', hue: 200 },
    },
  }))
  assert.equal(updated.status, 200)
  assert.equal(updated.json.bot.name, '小溪')
  assert.equal(updated.json.bot.label, 'Watches and reports')
  assert.deepEqual(updated.json.bot.avatar, { kind: 'monogram', letter: '溪', hue: 200 })
  assert.equal(updated.json.bot.revision, 2)

  const deleted = await request(hostFor().handler, post('bots.delete', { id: 'weekly-watch' }))
  assert.equal(deleted.status, 200)
  assert.deepEqual(deleted.json, { ok: true, deleted: 'weekly-watch' })
  assert.deepEqual(
    (await request(hostFor().handler, { action: 'bots.list' })).json.bots.map((bot) => bot.id),
    ['superagent'],
  )
}))

check('the ninth worker is refused with a stable limit error', () => withState(async () => {
  const { handler } = hostFor()
  const createdIds = []
  for (let index = 0; index < 8; index += 1) {
    const created = await request(handler, post('bots.create', {
      name: `Worker ${index}`,
      label: 'Does work',
      instructions: 'Work.',
    }))
    assert.equal(created.status, 200)
    createdIds.push(created.json.bot.id)
  }
  const full = await request(handler, post('bots.create', {
    name: 'Worker Eight',
    label: 'Does work',
    instructions: 'Work.',
  }))
  assert.equal(full.status, 409)
  assert.equal(full.json.error.code, 'E_BOT_LIMIT')
  assert.match(full.json.error.message, /full \(8 workers\)/)

  const archived = await request(handler, post('bots.archive', { id: createdIds[0] }))
  assert.equal(archived.status, 200)
  const freed = await request(handler, post('bots.create', {
    name: 'Freed Slot',
    label: 'Does work',
    instructions: 'Work.',
  }))
  assert.equal(freed.status, 200)
}))

check('pin and unread flags round-trip through the roster', () => withState(async () => {
  const { handler } = hostFor()
  const created = await request(handler, post('bots.create', {
    name: 'Weekly Watch', label: 'Watches', instructions: 'Watch.',
  }))
  const botId = created.json.bot.id
  const pinned = await request(handler, post('bots.pin', { id: botId }))
  assert.equal(pinned.status, 200)
  assert.equal(typeof pinned.json.bot.pinnedAt, 'string')
  const listed = await request(handler, { action: 'bots.list' })
  assert.equal(listed.json.bots.find((bot) => bot.id === botId).pinnedAt, pinned.json.bot.pinnedAt)

  const unread = await request(handler, post('bots.markUnread', { id: botId }))
  assert.equal(unread.status, 200)
  assert.equal(typeof unread.json.bot.unreadAt, 'string')
  const read = await request(handler, post('bots.markRead', { id: botId }))
  assert.equal(read.status, 200)
  assert.equal(read.json.bot.unreadAt, undefined)
  const unpinned = await request(handler, post('bots.unpin', { id: botId }))
  assert.equal(unpinned.status, 200)
  assert.equal(unpinned.json.bot.pinnedAt, undefined)
}))

check('an archived worker cannot be edited or sent to, and restore clears it', () => withState(async () => {
  const { handler } = hostFor()
  const created = await request(handler, post('bots.create', {
    name: 'Weekly Watch', label: 'Watches', instructions: 'Watch.',
  }))
  const botId = created.json.bot.id
  const archived = await request(handler, post('bots.archive', { id: botId }))
  assert.equal(archived.status, 200)
  assert.equal(typeof archived.json.bot.deletedAt, 'string')
  const list = await request(handler, { action: 'bots.list' })
  assert.equal(list.json.bots.find((bot) => bot.id === botId).deletedAt, archived.json.bot.deletedAt)

  const update = await request(handler, post('bots.update', { id: botId, patch: { name: 'New name' } }))
  assert.equal(update.status, 409)
  assert.equal(update.json.error.code, 'E_BOT_ARCHIVED')
  const send = await request(handler, post('session.send', { botId, text: 'hello' }))
  assert.equal(send.status, 409)
  assert.equal(send.json.error.code, 'E_BOT_ARCHIVED')
  const routine = await request(handler, post('routines.create', {
    botId, title: 'Inbox', prompt: 'Summarize.', everyMinutes: 5,
  }))
  assert.equal(routine.status, 409)
  assert.equal(routine.json.error.code, 'E_BOT_ARCHIVED')
  const pinned = await request(handler, post('bots.pin', { id: botId }))
  assert.equal(pinned.status, 409)
  assert.equal(pinned.json.error.code, 'E_BOT_ARCHIVED')
  const primary = await request(handler, post('bots.archive', { id: 'superagent' }))
  assert.equal(primary.status, 409)
  assert.equal(primary.json.error.code, 'E_PRIMARY_BOT_PROTECTED')

  const restored = await request(handler, post('bots.restore', { id: botId }))
  assert.equal(restored.status, 200)
  assert.equal(restored.json.bot.deletedAt, undefined)
  const again = await request(handler, post('bots.update', { id: botId, patch: { name: 'New name' } }))
  assert.equal(again.status, 200)
}))

check('the primary is pinned, protected and rebuilt after deletion', () => withState(async (home) => {
  const { handler } = hostFor()
  const created = await request(handler, post('bots.create', {
    name: 'Worker', label: 'Works', instructions: 'Work.',
  }))
  assert.equal(created.status, 200)

  const denied = await request(handler, post('bots.delete', { id: 'superagent' }))
  assert.equal(denied.status, 409)
  assert.equal(denied.json.error.code, 'E_PRIMARY_BOT_PROTECTED')
  assert.equal(existsSync(path.join(home, 'state', 'rayrun-bot', 'bots', 'superagent', 'bot.json')), true)

  const removed = await request(handler, post('bots.delete', { id: created.json.bot.id }))
  assert.equal(removed.status, 200)

  // Deleting the bot directory out of band is a deletion; the next list rebuilds it.
  rmSync(path.join(home, 'state', 'rayrun-bot', 'bots', 'superagent'), { recursive: true, force: true })
  const roster = await request(handler, { action: 'bots.list' })
  assert.equal(roster.json.primaryBotId, 'superagent')
  assert.deepEqual(roster.json.bots.map((bot) => bot.id), ['superagent'])
}))

check('an existing roster gains a primary without touching workers', () => withState(async (home) => {
  const stateRoot = path.join(home, 'state', 'rayrun-bot')
  const worker = openBotStore(stateRoot).create({ name: 'Existing Worker', label: 'Exists', instructions: 'Work.' })
  const { handler } = hostFor()
  const roster = await request(handler, { action: 'bots.list' })
  assert.equal(roster.json.primaryBotId, 'superagent')
  assert.deepEqual(roster.json.bots.map((bot) => bot.id).sort(), ['existing-worker', 'superagent'])
  const stored = JSON.parse(readFileSync(path.join(stateRoot, 'bots', worker.id, 'bot.json'), 'utf8'))
  assert.equal(stored.revision, 1)
}))

check('a corrupt primary record fails closed', () => withState(async (home) => {
  const stateRoot = path.join(home, 'state', 'rayrun-bot')
  mkdirSync(stateRoot, { recursive: true })
  writeFileSync(path.join(stateRoot, 'superagent.json'), '{not json')
  const reply = await request(hostFor().handler, { action: 'bots.list' })
  assert.equal(reply.status, 500)
  assert.equal(reply.json.error.code, 'E_SUPERAGENT_INVALID')
}))

check('startup creates the primary before any RPC', () => withState(async (home) => {
  hostFor()
  assert.equal(existsSync(path.join(home, 'state', 'rayrun-bot', 'superagent.json')), true)
}))

check('routines are per-bot, host-owned and validated', () => withState(async () => {
  const { handler } = hostFor()
  const created = await request(handler, post('bots.create', {
    name: 'Routine Bot', label: 'Runs routines', instructions: 'Follow routines.',
  }))
  const botId = created.json.bot.id

  const empty = await request(handler, post('routines.list', { botId }))
  assert.equal(empty.status, 200)
  assert.deepEqual(empty.json, { ok: true, routines: [] })

  const made = await request(handler, post('routines.create', {
    botId,
    title: 'Morning inbox',
    prompt: 'Summarize the inbox.',
    everyMinutes: 15,
  }))
  assert.equal(made.status, 200)
  assert.equal(made.json.routine.title, 'Morning inbox')
  assert.equal(made.json.routine.enabled, true)
  assert.equal(made.json.routines.length, 1)
  assert.equal(made.json.routine.nextAt > made.json.routine.createdAt, true)
  assert.equal(
    JSON.parse(readFileSync(path.join(
      process.env.DSH_HOME, 'state', 'rayrun-bot', 'bots', botId, 'routines.json',
    ), 'utf8')).routines.length,
    1,
  )

  const roster = await request(handler, { action: 'bots.list' })
  assert.equal(roster.status, 200)
  assert.deepEqual(roster.json.routines[botId], made.json.routines)
  const fetched = await request(handler, post('bots.get', { id: botId }))
  assert.deepEqual(fetched.json.routines, made.json.routines)

  const paused = await request(handler, post('routines.update', {
    botId, id: made.json.routine.id, patch: { enabled: false },
  }))
  assert.equal(paused.status, 200)
  assert.equal(paused.json.routine.enabled, false)
  const resumed = await request(handler, post('routines.update', {
    botId, id: made.json.routine.id, patch: { enabled: true },
  }))
  assert.equal(resumed.status, 200)
  assert.equal(resumed.json.routine.enabled, true)

  const invalid = await request(handler, post('routines.create', {
    botId, title: 'Bad', prompt: 'Bad.', everyMinutes: 0,
  }))
  assert.equal(invalid.status, 400)
  assert.equal(invalid.json.error.code, 'E_ROUTINE_INVALID')
  const hostField = await request(handler, post('routines.update', {
    botId, id: made.json.routine.id, patch: { nextAt: '2026-11-24T10:00:00.000Z' },
  }))
  assert.equal(hostField.status, 400)
  assert.equal(hostField.json.error.code, 'E_ROUTINE_INVALID')
  const unknown = await request(handler, post('routines.update', {
    botId, id: 'routine-missing', patch: { title: 'Nope' },
  }))
  assert.equal(unknown.status, 404)
  assert.equal(unknown.json.error.code, 'E_ROUTINE_UNKNOWN')

  const synced = await request(handler, post('routines.sync', { botId }))
  assert.equal(synced.status, 200)
  assert.deepEqual(synced.json, {
    ok: true, uploaded: false, imported: 0, skipped: 'cloud_host_disabled',
  })

  const removed = await request(handler, post('routines.remove', { botId, id: made.json.routine.id }))
  assert.equal(removed.status, 200)
  assert.deepEqual(removed.json.routines, [])
  const missingBot = await request(handler, post('routines.list', { botId: 'missing' }))
  assert.equal(missingBot.status, 404)
  assert.equal(missingBot.json.error.code, 'E_BOT_UNKNOWN')
}))

check('roster errors carry stable codes and statuses', () => withState(async () => {
  const { handler } = hostFor()
  const invalid = await request(handler, post('bots.create', { name: '', label: 'x' }))
  assert.equal(invalid.status, 400)
  assert.equal(invalid.json.error.code, 'E_BOT_INVALID')

  const unknown = await request(handler, post('bots.get', { id: 'missing' }))
  assert.equal(unknown.status, 404)
  assert.equal(unknown.json.error.code, 'E_BOT_UNKNOWN')

  const created = await request(handler, post('bots.create', {
    id: 'weekly', name: 'Weekly Watch', label: 'Watches', instructions: 'Watch.',
  }))
  assert.equal(created.status, 200)
  const duplicate = await request(handler, post('bots.create', {
    id: 'weekly', name: 'Other', label: 'Other.', instructions: 'Other.',
  }))
  assert.equal(duplicate.status, 409)
  assert.equal(duplicate.json.error.code, 'E_BOT_EXISTS')

  const traversal = await request(handler, post('bots.get', { id: '../etc/passwd' }))
  assert.equal(traversal.status, 400)
  assert.equal(traversal.json.error.code, 'E_BOT_INVALID')
}))

check('a cross-origin roster write is refused before it touches state', () => withState(async (home) => {
  const { handler } = hostFor()
  const reply = await request(handler, post('bots.create', {
    name: 'Weekly Watch', label: 'Watches', instructions: 'Watch.',
  }, { origin: 'http://evil.example', host: '127.0.0.1:53109' }))
  assert.equal(reply.status, 403)
  assert.equal(reply.json.error.code, 'E_INTERNAL')
  assert.equal(existsSync(path.join(home, 'state', 'rayrun-bot', 'bots', 'weekly-watch')), false)
  const malformed = await request(handler, post('bots.create', {
    name: 'Weekly Watch', label: 'Watches', instructions: 'Watch.',
  }, { origin: 'not a url', host: '127.0.0.1:53109' }))
  assert.equal(malformed.status, 403)
  assert.equal(malformed.json.error.code, 'E_INTERNAL')
  assert.equal(existsSync(path.join(home, 'state', 'rayrun-bot', 'bots', 'weekly-watch')), false)
  const dismissed = await request(handler, post('bots.dismissPrimaryIntro', {}, {
    origin: 'http://evil.example', host: '127.0.0.1:53109',
  }))
  assert.equal(dismissed.status, 403)
  const roster = await request(handler, { action: 'bots.list' })
  assert.equal(roster.json.primaryIntroSeen, false)
  assert.deepEqual(roster.json.bots.map((bot) => bot.id), ['superagent'])
}))

check('roster replies expose no credential shape', () => withState(async () => {
  const { handler } = hostFor()
  const created = await request(handler, post('bots.create', {
    name: 'Weekly Watch', label: 'Watches', instructions: 'Watch.',
  }))
  const replies = [
    created,
    await request(handler, { action: 'bots.list' }),
    await request(handler, post('bots.get', { id: 'weekly-watch' })),
  ]
  for (const reply of replies) {
    assert.doesNotMatch(reply.text, /Bearer\s|RAYRUN_TOKEN|sk-[A-Za-z0-9]{16,}|api[_-]?key\s*[:=]/i)
  }
}))

check('an injected runtime with a broken contract is refused at startup', () => {
  assert.throws(
    () => hostFor({ runtime: { name: 'broken', available: true } }),
    /runtime\.run must be a function/,
  )
  assert.throws(
    () => hostFor({ runtime: { name: '', available: true, run() {} } }),
    /runtime\.name must be a non-empty string/,
  )
  assert.throws(
    () => hostFor({ runtime: { name: 'broken', available: true, contract: 2, run() {} } }),
    /Unsupported runtime contract/,
  )
})

check('session.send fails closed without a wired runtime and writes no session', () => withState(async (home) => {
  const { handler } = hostFor()
  const created = await request(handler, post('bots.create', {
    name: 'Echo Bot', label: 'Echoes', instructions: 'Echo.',
  }))
  const botId = created.json.bot.id
  const reply = await request(handler, post('session.send', { botId, text: 'hello' }))
  assert.equal(reply.status, 503)
  assert.equal(reply.json.error.code, 'E_RUNTIME_UNAVAILABLE')
  assert.equal(existsSync(path.join(home, 'state', 'rayrun-bot', 'bots', botId, 'session.json')), false)
}))

check('session.send returns only after a detached task is attached', () => withState(async (home) => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const runtime = {
    contract: 1,
    name: 'fake-detached',
    available: true,
    detached: true,
    async start() {
      await gate
      return {
        taskId: 'task-http',
        sandbox: 'box',
        localDir: path.join(home, 'bots', 'http-acceptance', 'workspace'),
        timeoutSeconds: 900,
      }
    },
    async status() { return { running: false } },
    async collect() { return { text: 'accepted' } },
  }
  const { handler } = hostFor({ runtime })
  const created = await request(handler, post('bots.create', {
    name: 'HTTP Acceptance', label: 'Acceptance', instructions: 'Reply.',
  }))
  const botId = created.json.bot.id
  let settled = false
  const pending = request(handler, post('session.send', { botId, text: 'hello' })).then((value) => {
    settled = true
    return value
  })
  await new Promise((resolve) => setTimeout(resolve, 30))
  assert.equal(settled, false, 'session.send responded before the cloud task attached')
  release()
  const sent = await pending
  assert.equal(sent.status, 200)
  assert.equal(sent.json.session.detached.taskId, 'task-http')
  assert.equal(sent.json.message.text, 'hello')
}))

check('session.send queues a turn and history returns the fake reply', () => withState(async () => {
  const { handler } = hostFor({ runtime: FAKE_RUNTIME })
  const created = await request(handler, post('bots.create', {
    name: 'Echo Bot', label: 'Echoes', instructions: 'Echo.',
  }))
  const botId = created.json.bot.id

  const sent = await request(handler, post('session.send', { botId, text: 'hello' }))
  assert.equal(sent.status, 200)
  assert.equal(sent.json.ok, true)
  assert.equal(sent.json.message.role, 'user')
  assert.equal(sent.json.message.text, 'hello')
  assert.ok(['queued', 'running'].includes(sent.json.session.state))

  const settled = await waitForSession(
    handler,
    botId,
    (json) => json.session?.state === 'idle' && json.messages.length === 2,
  )
  assert.deepEqual(
    settled.json.messages.map((message) => [message.role, message.text]),
    [['user', 'hello'], ['bot', 'echo:hello']],
  )

  const status = await request(handler, post('session.status', { botId }))
  assert.equal(status.status, 200)
  assert.equal(status.json.session.state, 'idle')

  const cursor = await request(handler, post('session.history', { botId, after: sent.json.message.seq }))
  assert.equal(cursor.status, 200)
  assert.deepEqual(cursor.json.messages.map((message) => message.text), ['echo:hello'])

  const tail = await request(handler, post('session.history', { botId, tail: true, limit: 1 }))
  assert.equal(tail.status, 200)
  assert.deepEqual(tail.json.messages.map((message) => message.text), ['echo:hello'])
}))

check('cloud bot creation records createdBy/reason and rejects reserved or secret definitions', () => withState(async (home) => {
  let senderId = ''
  let turn = 0
  const secretLike = ['sk-', '1234567890abcdef'].join('')
  const creations = [
    { id: 'docs-refresh', name: 'Docs Refresh', label: 'Updates documentation', instructions: 'Only edit docs.', reason: 'The docs need a persistent owner.' },
    { id: 'superagent-helper', name: 'Helper', label: 'Helps', instructions: 'Help.', reason: 'Help.' },
    { id: 'secret-bot', name: 'Secret Bot', label: 'Secrets', instructions: `Use ${secretLike}.`, reason: 'Help.' },
  ]
  const runtime = {
    contract: 1,
    name: 'fake-detached-create',
    available: true,
    detached: true,
    async start() {
      turn += 1
      return { taskId: `task-create-${turn}`, sandbox: 'box', localDir: path.join(home, 'bots', senderId, 'workspace'), timeoutSeconds: 900 }
    },
    async status() { return { running: false } },
    async collect() {
      return { text: `turn-${turn}`, bots: [creations.shift()] }
    },
  }
  const { handler } = hostFor({ runtime })
  const sender = await request(handler, post('bots.create', {
    name: 'Creator', label: 'Creates bots', instructions: 'Create.',
  }))
  senderId = sender.json.bot.id
  for (const [index, text] of ['one', 'two', 'three'].entries()) {
    const sent = await request(handler, post('session.send', { botId: senderId, text }))
    assert.equal(sent.status, 200)
    const settled = await waitForSession(
      handler,
      senderId,
      (json) => json.session?.state === 'idle' && json.messages.some((message) => message.text.includes(`turn-${index + 1}`)),
    )
    assert.ok(settled.json.messages.some((message) => message.text.includes(`turn-${index + 1}`)))
  }
  const bots = openBotStore(path.join(home, 'state', 'rayrun-bot'))
  const docs = bots.get('docs-refresh')
  assert.equal(docs.createdBy, 'superagent')
  assert.equal(docs.reason, 'The docs need a persistent owner.')
  assert.throws(() => bots.get('superagent-helper'), (error) => error.code === 'E_BOT_UNKNOWN')
  assert.throws(() => bots.get('secret-bot'), (error) => error.code === 'E_BOT_UNKNOWN')
  const history = await request(handler, post('session.history', { botId: senderId, tail: true }))
  const notices = history.json.messages.flatMap((message) => (Array.isArray(message.notices) ? message.notices : []))
  assert.deepEqual(notices.find((notice) => notice.code === 'teammate-created')?.data, {
    name: 'Docs Refresh', id: 'docs-refresh', label: 'Updates documentation',
  })
  const failed = notices.filter((notice) => notice.code === 'teammate-create-failed')
  assert.equal(failed.length, 2)
  assert.ok(history.json.messages.every((message) => !String(message.text).includes('Could not create the requested teammate')))
}))

check('cloud teammate updates are applied and invalid ones fail closed', () => withState(async (home) => {
  let senderId = ''
  let targetId = ''
  let turn = 0
  const secretLike = ['sk-', '1234567890abcdef'].join('')
  const updates = []
  const runtime = {
    contract: 1,
    name: 'fake-detached-update',
    available: true,
    detached: true,
    async start() {
      turn += 1
      return { taskId: `task-update-${turn}`, sandbox: 'box', localDir: path.join(home, 'bots', senderId, 'workspace'), timeoutSeconds: 900 }
    },
    async status() { return { running: false } },
    async collect() { return { text: `update-${turn}`, updates: [updates.shift()] } },
  }
  const { handler } = hostFor({ runtime })
  const sender = await request(handler, post('bots.create', {
    name: 'Sender', label: 'Sends updates', instructions: 'Send.',
  }))
  senderId = sender.json.bot.id
  const target = await request(handler, post('bots.create', {
    name: 'Docs', label: 'Writes docs', instructions: 'Write docs.',
  }))
  targetId = target.json.bot.id
  updates.push(
    { botId: targetId, patch: { name: '小溪' } },
    { botId: targetId, patch: { name: 'System' } },
    { botId: targetId, patch: { instructions: `Use ${secretLike}.` } },
    { botId: targetId, patch: { avatar: { kind: 'monogram', letter: 'X', hue: 42 } } },
  )
  for (const [index, text] of ['one', 'two', 'three', 'four'].entries()) {
    const sent = await request(handler, post('session.send', { botId: senderId, text }))
    assert.equal(sent.status, 200)
    await waitForSession(
      handler,
      senderId,
      (json) => json.session?.state === 'idle' && json.messages.some((message) => message.text.includes(`update-${index + 1}`)),
    )
  }
  const bots = openBotStore(path.join(home, 'state', 'rayrun-bot'))
  assert.equal(bots.get(targetId).name, '小溪')
  assert.deepEqual(bots.get(targetId).avatar, { kind: 'monogram', letter: 'X', hue: 42 })
  const history = await request(handler, post('session.history', { botId: senderId, tail: true }))
  const notices = history.json.messages.flatMap((message) => (Array.isArray(message.notices) ? message.notices : []))
  assert.deepEqual(notices.find((notice) => notice.code === 'teammate-updated')?.data, {
    name: '小溪', id: targetId, label: 'Writes docs',
  })
  assert.deepEqual(notices.find((notice) => notice.data?.avatar)?.data.avatar, {
    kind: 'monogram', letter: 'X', hue: 42,
  })
  const failed = notices.filter((notice) => notice.code === 'teammate-update-failed')
  assert.equal(failed.length, 2)
  assert.ok(history.json.messages.every((message) => !String(message.text).includes('Could not update the teammate')))
}))

check('session errors carry stable codes and a cross-origin send writes nothing', () => withState(async () => {
  const { handler } = hostFor({ runtime: FAKE_RUNTIME })
  const unknown = await request(handler, post('session.send', { botId: 'missing', text: 'x' }))
  assert.equal(unknown.status, 404)
  assert.equal(unknown.json.error.code, 'E_BOT_UNKNOWN')

  const created = await request(handler, post('bots.create', {
    name: 'Echo Bot', label: 'Echoes', instructions: 'Echo.',
  }))
  const botId = created.json.bot.id
  const empty = await request(handler, post('session.send', { botId, text: '   ' }))
  assert.equal(empty.status, 400)
  assert.equal(empty.json.error.code, 'E_SESSION_INVALID')

  const cross = await request(handler, post('session.send', { botId, text: 'hello' }, {
    origin: 'http://evil.example', host: '127.0.0.1:53109',
  }))
  assert.equal(cross.status, 403)

  const history = await request(handler, post('session.history', { botId }))
  assert.equal(history.status, 200)
  assert.equal(history.json.session, null)
  assert.deepEqual(history.json.messages, [])
}))

check('an unknown session action is refused before any state is touched', () => withState(async (home) => {
  const reply = await request(hostFor().handler, { action: 'session.foo' })
  assert.equal(reply.status, 404)
  assert.match(reply.json.error.message, /Unknown action/)
  assert.equal(existsSync(path.join(home, 'state', 'rayrun-bot', 'bots', 'superagent', 'session.json')), false)
}))

check('resumes a persisted detached task without a page RPC', () => withState(async (home) => {
  const stateRoot = path.join(home, 'state', 'rayrun-bot')
  const bot = openBotStore(stateRoot).create({ id: 'auto-recover', name: 'Auto Recover', label: 'Recovery' })
  const store = openSessionStore(stateRoot)
  store.enqueue(bot.id, 'hello')
  store.shift(bot.id)
  store.attach(bot.id, {
    taskId: 'task-recover',
    sandbox: 'box',
    localDir: path.join(stateRoot, 'bots', bot.id, 'workspace'),
    timeoutSeconds: 900,
  })
  let collected = false
  const runtime = {
    contract: 1,
    name: 'fake-detached-recovery',
    available: true,
    detached: true,
    async start() { throw new Error('start must not be called during recovery') },
    async status() { return { running: false } },
    async collect() {
      collected = true
      return { text: 'recovered' }
    },
  }
  const { handler } = hostFor({ runtime })
  for (let attempt = 0; attempt < 40 && store.status(bot.id).state !== 'idle'; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  assert.equal(collected, true, 'recovery did not start from the host mount')
  assert.equal(store.status(bot.id).state, 'idle')
  assert.deepEqual(
    store.history(bot.id).messages.map((message) => message.text),
    ['hello', 'recovered'],
  )
  const roster = await request(handler, { action: 'bots.list' })
  assert.equal(roster.json.computers[bot.id], 'box')
}))

check('session replies expose no credential shape', () => withState(async () => {
  const { handler } = hostFor({ runtime: FAKE_RUNTIME })
  const created = await request(handler, post('bots.create', {
    name: 'Echo Bot', label: 'Echoes', instructions: 'Echo.',
  }))
  const botId = created.json.bot.id
  const sent = await request(handler, post('session.send', { botId, text: 'hello' }))
  const settled = await waitForSession(handler, botId, (json) => json.session?.state === 'idle')
  const status = await request(handler, post('session.status', { botId }))
  for (const reply of [sent, settled, status]) {
    assert.doesNotMatch(reply.text, /Bearer\s|RAYRUN_TOKEN|sk-[A-Za-z0-9]{16,}|api[_-]?key\s*[:=]/i)
  }
}))

check('approvals RPC lists, gets and refuses an unsupported local action', () => withState(async (home) => {
  const { handler } = hostFor()
  const created = await request(handler, post('bots.create', {
    name: 'Approval Bot', label: 'Needs approvals', instructions: 'Ask first.',
  }))
  const botId = created.json.bot.id
  const root = path.join(home, 'state', 'rayrun-bot')
  const store = openApprovalStore(root)
  const pending = store.createRequest({
    botId,
    actionId: 'act-1',
    action: { kind: 'send-message', target: '#weekly', text: 'hello' },
    risk: ['outside', 'irreversible'],
    origin: 'chat',
  })

  const listed = await request(handler, post('approvals.list', { botId }))
  assert.equal(listed.status, 200)
  assert.equal(listed.json.approvals.length, 1)
  assert.equal(listed.json.approvals[0].state, 'pending')
  assert.equal(Object.hasOwn(listed.json.approvals[0], 'nonce'), false)
  assert.equal(Object.hasOwn(listed.json.approvals[0], 'actionHash'), false)

  const got = await request(handler, post('approvals.get', { botId, id: pending.id }))
  assert.equal(got.status, 200)
  assert.equal(got.json.approval.id, pending.id)

  const cross = await request(handler, post('approvals.decide', {
    botId, id: pending.id, decision: 'approve',
  }, { origin: 'http://evil.example', host: '127.0.0.1:53109' }))
  assert.equal(cross.status, 403)
  const still = await request(handler, post('approvals.get', { botId, id: pending.id }))
  assert.equal(still.json.approval.state, 'pending')

  const decided = await request(handler, post('approvals.decide', { botId, id: pending.id, decision: 'approve' }))
  assert.equal(decided.status, 200)
  assert.equal(decided.json.approval.state, 'approved')
  assert.equal(decided.json.execution.available, true)
  assert.equal(decided.json.execution.mode, 'local')
  assert.equal(decided.json.execution.state, 'refused')
  assert.equal(decided.json.execution.code, 'E_APPROVAL_UNSUPPORTED')
  assert.equal(decided.json.idempotent, false)

  const again = await request(handler, post('approvals.decide', { botId, id: pending.id, decision: 'approve' }))
  assert.equal(again.status, 200)
  assert.equal(again.json.idempotent, true)

  const replay = await request(handler, post('approvals.decide', { botId, id: pending.id, decision: 'deny' }))
  assert.equal(replay.status, 409)
  assert.equal(replay.json.error.code, 'E_APPROVAL_REPLAY')

  const denyMe = store.createRequest({
    botId,
    actionId: 'act-deny',
    action: { kind: 'rayrun.machine.stop', machine: 'box' },
    risk: ['outside'],
    origin: 'chat',
  })
  const denied = await request(handler, post('approvals.decide', { botId, id: denyMe.id, decision: 'deny' }))
  assert.equal(denied.status, 200)
  assert.equal(denied.json.approval.state, 'denied')
  assert.equal(denied.json.execution.state, 'not_executed')
  assert.equal(denied.json.execution.reason, 'denied')

  const unknown = await request(handler, post('approvals.get', { botId, id: 'missing' }))
  assert.equal(unknown.status, 404)
  assert.equal(unknown.json.error.code, 'E_APPROVAL_UNKNOWN')

  const unknownBot = await request(handler, post('approvals.list', { botId: 'missing' }))
  assert.equal(unknownBot.status, 404)
  assert.equal(unknownBot.json.error.code, 'E_BOT_UNKNOWN')

  const expired = store.createRequest({
    botId,
    actionId: 'act-2',
    action: { kind: 'publish', target: '#weekly' },
    risk: ['outside'],
    origin: 'background',
  }, { now: Date.now() - 31 * 60 * 1000 })
  const expiredReply = await request(handler, post('approvals.decide', { botId, id: expired.id, decision: 'approve' }))
  assert.equal(expiredReply.status, 410)
  assert.equal(expiredReply.json.error.code, 'E_APPROVAL_EXPIRED')

  const invalid = await request(handler, post('approvals.decide', { botId, id: pending.id, decision: 'maybe' }))
  assert.equal(invalid.status, 400)
  assert.equal(invalid.json.error.code, 'E_APPROVAL_INVALID')

  const audit = readFileSync(path.join(root, 'logs', 'audit.log'), 'utf8')
  assert.doesNotMatch(audit, /send-message|#weekly|publish/)
  for (const reply of [listed, got, decided, again]) {
    assert.doesNotMatch(reply.text, /Bearer\s|RAYRUN_TOKEN|sk-[A-Za-z0-9]{16,}|api[_-]?key\s*[:=]/i)
  }
}))

check('approvals.sync imports proposals through the default cloudHost wiring', () => withState(async () => {
  const profileDir = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-cloud-wiring-'))
  const packageDir = path.join(profileDir, 'node_modules', 'dsh-rayrun-computer')
  mkdirSync(packageDir, { recursive: true })
  writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: 'dsh-rayrun-computer', version: '1.2.2' }))
  const files = new Map()
  const tool = {
    async execute(args) {
      if (args.action === 'list') {
        const prefix = `${args.path}/`
        const entries = [...files.keys()].filter((key) => key.startsWith(prefix))
        if (entries.length === 0) return `${args.path}: empty`
        return entries.map((key) => `- ${key.slice(prefix.length)}`).join('\n')
      }
      if (args.action === 'download') {
        if (!files.has(args.path)) {
          const error = new Error('file not found')
          error.status = 404
          throw error
        }
        return files.get(args.path)
      }
      if (args.action === 'upload') {
        files.set(args.path, args.text)
        return 'Uploaded'
      }
      throw new Error(`unexpected file action: ${args.action}`)
    },
  }
  const tools = { get: (name) => (name === 'rayrun_files' ? tool : undefined) }
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      return {
        ok: true,
        connection: { configured: true },
        machines: [{ id: 'box-id', name: 'box', status: 'Running' }],
      }
    },
  })
  try {
    const { handler } = hostFor({ profileDir, tools, options: { cloudHost: {} } })
    const created = await request(handler, post('bots.create', {
      name: 'Cloud Bot', label: 'Asks first', instructions: 'Ask first.',
    }))
    const botId = created.json.bot.id
    files.set(`.rayrun/bots/${botId}/proposals/p1.json`, JSON.stringify({
      schema: 1,
      id: 'p1',
      botId,
      actionId: 'act-1',
      action: { kind: 'rayrun.machine.stop', machine: 'box' },
      origin: 'chat',
    }))
    const synced = await request(handler, post('approvals.sync', { botId }))
    assert.equal(synced.status, 200)
    assert.equal(synced.json.ok, true)
    assert.deepEqual(synced.json.imported, ['p1'])
    assert.equal(synced.json.rejected, 0)
    const listed = await request(handler, post('approvals.list', { botId }))
    assert.equal(listed.json.approvals[0].state, 'pending')

    const decided = await request(handler, post('approvals.decide', { botId, id: 'p1', decision: 'approve' }))
    assert.equal(decided.status, 200)
    assert.equal(decided.json.approval.state, 'approved')
    assert.equal(decided.json.execution.state, 'failed')
    const uploadedPath = `.rayrun/bots/${botId}/approval-results/p1.json`
    let uploaded = null
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (files.has(uploadedPath)) {
        uploaded = JSON.parse(files.get(uploadedPath))
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.ok(uploaded, 'the decision result was not written back to the cloud')
    assert.equal(uploaded.state, 'approved')
    assert.equal(uploaded.execution.state, 'failed')
    assert.equal(uploaded.execution.code, 'E_APPROVAL_EXECUTION')
    assert.doesNotMatch(files.get(uploadedPath), /Bearer|sk-[A-Za-z0-9]|token/i)
  } finally {
    globalThis.fetch = originalFetch
    rmSync(profileDir, { recursive: true, force: true })
  }
}))

check('approvals.sync fails closed when the cloudHost bridge is not enabled', () => withState(async () => {
  const { handler } = hostFor()
  const created = await request(handler, post('bots.create', {
    name: 'No Bridge Bot', label: 'No cloud host', instructions: 'Ask first.',
  }))
  const botId = created.json.bot.id
  const synced = await request(handler, post('approvals.sync', { botId }))
  assert.equal(synced.status, 503)
  assert.equal(synced.json.error.code, 'E_RUNTIME_UNAVAILABLE')
}))

check('approvals are isolated per bot across list, get and decide', () => withState(async (home) => {
  const { handler } = hostFor()
  const first = await request(handler, post('bots.create', {
    name: 'First Approval Bot', label: 'First', instructions: 'Ask first.',
  }))
  const second = await request(handler, post('bots.create', {
    name: 'Second Approval Bot', label: 'Second', instructions: 'Ask first.',
  }))
  const store = openApprovalStore(path.join(home, 'state', 'rayrun-bot'))
  const pending = store.createRequest({
    botId: first.json.bot.id,
    actionId: 'act-isolated',
    action: { kind: 'send-message', target: '#weekly', text: 'hello' },
    risk: ['outside'],
    origin: 'chat',
  })

  const listed = await request(handler, post('approvals.list', { botId: second.json.bot.id }))
  assert.equal(listed.status, 200)
  assert.deepEqual(listed.json.approvals, [])

  const got = await request(handler, post('approvals.get', { botId: second.json.bot.id, id: pending.id }))
  assert.notEqual(got.status, 200)
  assert.match(got.json.error.code, /APPROVAL_UNKNOWN|NOT_FOUND/i)

  const decided = await request(handler, post('approvals.decide', {
    botId: second.json.bot.id,
    id: pending.id,
    decision: 'approve',
  }))
  assert.notEqual(decided.status, 200)

  const stillPending = await request(handler, post('approvals.get', {
    botId: first.json.bot.id,
    id: pending.id,
  }))
  assert.equal(stillPending.status, 200)
  assert.equal(stillPending.json.approval.state, 'pending')
}))

check('a host proposal can approve a typed action and fails closed without Rayrun', () => withState(async () => {
  const { handler } = hostFor()
  const created = await request(handler, post('bots.create', {
    name: 'Local Action Bot', label: 'Stops a computer', instructions: 'Ask first.',
  }))
  const botId = created.json.bot.id
  const proposal = {
    botId,
    actionId: 'act-local-1',
    requestedAction: { kind: 'rayrun.machine.stop', machine: 'box' },
    origin: 'chat',
  }

  const browser = await request(handler, post('approvals.propose', proposal, {
    origin: 'http://127.0.0.1:59999',
    host: '127.0.0.1:59999',
  }))
  assert.equal(browser.status, 403)

  const proposed = await request(handler, post('approvals.propose', proposal))
  assert.equal(proposed.status, 200)
  assert.equal(proposed.json.approval.state, 'pending')
  assert.deepEqual(proposed.json.approval.risk, ['outside'])

  const decided = await request(handler, post('approvals.decide', {
    botId, id: proposed.json.approval.id, decision: 'approve',
  }))
  assert.equal(decided.status, 200)
  assert.equal(decided.json.approval.state, 'approved')
  assert.equal(decided.json.execution.available, true)
  assert.equal(decided.json.execution.state, 'failed')
  assert.equal(decided.json.execution.code, 'E_APPROVAL_EXECUTION')

  const got = await request(handler, post('approvals.get', { botId, id: proposed.json.approval.id }))
  assert.equal(got.status, 200)
  assert.equal(got.json.approval.execution.state, 'failed')
}))


check('attachments upload, attach to a turn, and are removed after it', () => withState(async (home) => {
  let seen
  const runtime = {
    ...FAKE_RUNTIME,
    async run(input) {
      seen = input
      return { text: 'ok' }
    },
  }
  const { handler } = hostFor({ runtime })
  const created = await request(handler, post('bots.create', {
    name: 'Attach Bot', label: 'Reads files', instructions: 'Read the attachment.',
  }))
  const botId = created.json.bot.id
  const uploaded = await request(handler, { path: uploadPath(botId, 'Notes.txt'), body: 'hello file' })
  assert.equal(uploaded.status, 200)
  assert.equal(uploaded.json.attachment.name, 'Notes.txt')
  assert.equal(uploaded.json.attachment.size, 10)
  const directory = path.join(home, 'state', 'rayrun-bot', 'attachments', botId, uploaded.json.attachment.id)
  assert.ok(existsSync(directory), 'the upload was staged under the state root')

  const sent = await request(handler, post('session.send', {
    botId,
    text: '',
    attachmentIds: [uploaded.json.attachment.id],
  }))
  assert.equal(sent.status, 200)
  assert.deepEqual(sent.json.message.attachments, [
    { id: uploaded.json.attachment.id, name: 'Notes.txt', size: 10 },
  ])
  const settled = await waitForSession(handler, botId, (json) => (
    json.session?.state === 'idle' && json.messages?.some((message) => message.role === 'bot')
  ))
  const user = settled.json.messages.find((message) => message.role === 'user')
  assert.deepEqual(user.attachments, sent.json.message.attachments)
  assert.equal(seen.attachments.length, 1)
  assert.equal(seen.attachments[0].name, 'Notes.txt')
  assert.ok(seen.attachments[0].localPath.startsWith(directory))
  for (let attempt = 0; attempt < 50 && existsSync(directory); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.equal(existsSync(directory), false, 'staged files are removed after the turn')
}))

check('attachments fail closed on upload errors and unsupported runtimes', () => withState(async () => {
  const { handler } = hostFor({ runtime: { ...FAKE_RUNTIME, supportsAttachments: false } })
  const created = await request(handler, post('bots.create', {
    name: 'No Files', label: 'Refuses files', instructions: 'Refuse.',
  }))
  const botId = created.json.bot.id

  const unknown = await request(handler, { path: uploadPath('missing-bot', 'x.txt'), body: 'x' })
  assert.equal(unknown.status, 404)
  assert.equal(unknown.json.error.code, 'E_BOT_UNKNOWN')

  const tooLarge = await request(handler, {
    path: uploadPath(botId, 'big.bin'),
    body: 'x'.repeat(ATTACHMENT_MAX_BYTES + 1),
  })
  assert.equal(tooLarge.status, 413)
  assert.equal(tooLarge.json.error.code, 'E_ATTACHMENT_TOO_LARGE')

  const invalid = await request(handler, { path: uploadPath(botId, ''), body: 'x' })
  assert.equal(invalid.status, 400)
  assert.equal(invalid.json.error.code, 'E_ATTACHMENT_INVALID')

  const cross = await request(handler, {
    path: uploadPath(botId, 'x.txt'),
    body: 'x',
    headers: { origin: 'http://evil.example', host: '127.0.0.1:53109' },
  })
  assert.equal(cross.status, 403)

  const uploaded = await request(handler, { path: uploadPath(botId, 'x.txt'), body: 'x' })
  assert.equal(uploaded.status, 200)
  const sent = await request(handler, post('session.send', {
    botId,
    text: 'read it',
    attachmentIds: [uploaded.json.attachment.id],
  }))
  assert.equal(sent.status, 409)
  assert.equal(sent.json.error.code, 'E_ATTACHMENTS_UNSUPPORTED')

  await request(handler, post('bots.archive', { id: botId }))
  const archived = await request(handler, { path: uploadPath(botId, 'x.txt'), body: 'x' })
  assert.equal(archived.status, 409)
  assert.equal(archived.json.error.code, 'E_BOT_ARCHIVED')
}))

check('library lists and reads files from the bot workspace', () => withState(async (home) => {
  const libraryTool = {
    async execute(args) {
      if (args.action === 'list') return '- notes.md  12 B\n- image.png  2048 B\nd nested'
      if (args.action === 'download') {
        writeFileSync(args.local_path, 'hello library')
        return 'Downloaded.'
      }
      throw new Error(`unexpected library action: ${args.action}`)
    },
  }
  const runtime = {
    ...FAKE_RUNTIME,
    detached: true,
    async start() {
      return {
        taskId: 'task-library',
        sandbox: 'box',
        localDir: path.join(home, 'bots', 'library-bot', 'workspace'),
        timeoutSeconds: 900,
      }
    },
    async status() { return { running: false } },
    async collect() { return { text: 'done' } },
  }
  const { handler } = hostFor({
    runtime,
    tools: { get: (name) => (name === 'rayrun_files' ? libraryTool : undefined) },
  })
  const created = await request(handler, post('bots.create', {
    name: 'Library Bot', label: 'Keeps artifacts', instructions: 'Save artifacts.',
  }))
  const botId = created.json.bot.id
  await request(handler, post('session.send', { botId, text: 'make a note' }))
  await waitForSession(handler, botId, (json) => json.session?.state === 'idle')

  const listed = await request(handler, post('library.list', { botId }))
  assert.equal(listed.status, 200)
  assert.deepEqual(listed.json.entries, [
    { name: 'image.png', size: 2048 },
    { name: 'notes.md', size: 12 },
  ])

  const read = await request(handler, post('library.read', { botId, name: 'notes.md' }))
  assert.equal(read.status, 200)
  assert.equal(read.json.file.name, 'notes.md')
  assert.equal(read.json.file.encoding, 'base64')
  assert.equal(Buffer.from(read.json.file.data, 'base64').toString('utf8'), 'hello library')

  const invalid = await request(handler, post('library.read', { botId, name: '../escape' }))
  assert.equal(invalid.status, 400)
  assert.equal(invalid.json.error.code, 'E_LIBRARY_INVALID')
}))

check('library fails closed for a missing file and a missing tool', () => withState(async (home) => {
  const libraryTool = {
    async execute(args) {
      if (args.action === 'list') return '- notes.md  12 B'
      const error = new Error('file not found')
      error.status = 404
      throw error
    },
  }
  const runtime = {
    ...FAKE_RUNTIME,
    detached: true,
    async start() {
      return {
        taskId: 'task-library-missing',
        sandbox: 'box',
        localDir: path.join(home, 'bots', 'missing-bot', 'workspace'),
        timeoutSeconds: 900,
      }
    },
    async status() { return { running: false } },
    async collect() { return { text: 'done' } },
  }
  const { handler } = hostFor({
    runtime,
    tools: { get: (name) => (name === 'rayrun_files' ? libraryTool : undefined) },
  })
  const created = await request(handler, post('bots.create', {
    name: 'Missing Library', label: 'Missing files', instructions: 'Save artifacts.',
  }))
  const botId = created.json.bot.id
  await request(handler, post('session.send', { botId, text: 'work' }))
  await waitForSession(handler, botId, (json) => json.session?.state === 'idle')

  const missing = await request(handler, post('library.read', { botId, name: 'missing.md' }))
  assert.equal(missing.status, 404)
  assert.equal(missing.json.error.code, 'E_LIBRARY_NOT_FOUND')

  const noTool = hostFor({ runtime: FAKE_RUNTIME, tools: { get: () => undefined } })
  const list = await request(noTool.handler, post('library.list', { botId }))
  assert.equal(list.status, 503)
  assert.equal(list.json.error.code, 'E_LIBRARY_UNAVAILABLE')
}))

check('memory lists, reads, expires, supersedes files and lists pages', () => withState(async (home) => {
  const files = new Map([
    ['old.md', 'old note'],
    ['notes.md', 'remember this'],
    ['new.md', '---\ntype: fact\nsource: bot\nsupersedes: old.md\n---\nnew note'],
  ])
  const pageFiles = new Map([
    ['guide.md', '---\ntype: page\nsource: bot\nexpiredAt: 2026-12-16T00:00:00Z\n---\n# Guide\n'],
  ])
  const uploads = []
  let botId = ''
  const relativeOf = (target) => (String(target).startsWith(`.rayrun/bots/${botId}/memory/`)
    ? String(target).slice(`.rayrun/bots/${botId}/memory/`.length)
    : null)
  const memoryTool = {
    async execute(args) {
      if (args.action === 'list') {
        const source = String(args.path).endsWith('/memory/pages') ? pageFiles : files
        const names = [...source.keys()].filter((name) => !name.includes('/')).sort()
        return `${names.map((name) => `- ${name}  ${Buffer.byteLength(source.get(name))} B`).join('\n')}\nd .meta`
      }
      if (args.action === 'upload') {
        uploads.push({ path: args.path, text: args.text })
        const relative = relativeOf(args.path)
        files.set(relative, args.text)
        return 'Uploaded.'
      }
      if (args.action === 'download') {
        const relative = relativeOf(args.path)
        const source = relative !== null && relative.startsWith('pages/') ? pageFiles : files
        const key = source === pageFiles && relative !== null ? relative.slice('pages/'.length) : relative
        if (key === null || !source.has(key)) {
          const error = new Error('file not found')
          error.status = 404
          throw error
        }
        writeFileSync(args.local_path, source.get(key))
        return `Downloaded ${Buffer.byteLength(source.get(key))} B.`
      }
      throw new Error(`unexpected memory action: ${args.action}`)
    },
  }
  const removed = []
  const memoryExec = {
    async execute(args) {
      if (args.argv[0] === '/usr/bin/realpath') {
        return { exit_code: 0, stdout: args.argv.slice(3).join('\n'), stderr: '' }
      }
      for (const target of args.argv.slice(3)) {
        removed.push(target)
        const relative = target.startsWith(`/workspace/.rayrun/bots/${botId}/memory/`)
          ? target.slice(`/workspace/.rayrun/bots/${botId}/memory/`.length)
          : null
        if (relative === null) continue
        if (relative.startsWith('pages/')) pageFiles.delete(relative.slice('pages/'.length))
        else files.delete(relative)
      }
      return { exit_code: 0, stdout: '', stderr: '' }
    },
  }
  const runtime = {
    ...FAKE_RUNTIME,
    detached: true,
    async start() {
      return {
        taskId: 'task-memory',
        sandbox: 'box',
        localDir: path.join(home, 'bots', 'memory-bot', 'workspace'),
        timeoutSeconds: 900,
      }
    },
    async status() { return { running: false } },
    async collect() { return { text: 'done' } },
  }
  const { handler } = hostFor({
    runtime,
    tools: {
      get: (name) => (name === 'rayrun_files' ? memoryTool : name === 'rayrun_exec' ? memoryExec : undefined),
    },
  })
  const created = await request(handler, post('bots.create', {
    name: 'Memory Bot', label: 'Keeps notes', instructions: 'Save notes.',
  }))
  botId = created.json.bot.id
  await request(handler, post('session.send', { botId, text: 'remember' }))
  await waitForSession(handler, botId, (json) => json.session?.state === 'idle')

  const listed = await request(handler, post('memory.list', { botId }))
  assert.equal(listed.status, 200)
  assert.deepEqual(listed.json.entries, [
    { name: 'new.md', size: Buffer.byteLength(files.get('new.md')) },
    { name: 'notes.md', size: Buffer.byteLength(files.get('notes.md')) },
    { name: 'old.md', size: Buffer.byteLength(files.get('old.md')) },
  ])

  const read = await request(handler, post('memory.read', { botId, name: 'notes.md' }))
  assert.equal(read.status, 200)
  assert.equal(read.json.file.name, 'notes.md')
  assert.equal(Buffer.from(read.json.file.data, 'base64').toString('utf8'), 'remember this')
  assert.deepEqual(read.json.file.metadata, {})
  assert.equal(read.json.file.effective, true)

  const expired = await request(handler, post('memory.expire', { botId, name: 'notes.md' }))
  assert.equal(expired.status, 200)
  assert.equal(expired.json.name, 'notes.md')
  assert.equal(Number.isFinite(Date.parse(expired.json.expiredAt)), true)
  assert.equal(uploads.length, 1)
  assert.equal(uploads[0].path, `.rayrun/bots/${botId}/memory/.meta/notes.md.json`)
  assert.deepEqual(JSON.parse(uploads[0].text), { expiredAt: expired.json.expiredAt })
  const afterExpire = await request(handler, post('memory.read', { botId, name: 'notes.md' }))
  assert.equal(afterExpire.status, 200)
  assert.equal(afterExpire.json.file.effective, false)
  assert.equal(afterExpire.json.file.metadata.expiredAt, expired.json.expiredAt)

  const superseded = await request(handler, post('memory.supersede', { botId, name: 'new.md' }))
  assert.equal(superseded.status, 200)
  assert.deepEqual(superseded.json, { ok: true, name: 'old.md', supersededBy: 'new.md' })
  assert.equal(uploads.length, 2)
  assert.equal(uploads[1].path, `.rayrun/bots/${botId}/memory/.meta/old.md.json`)
  assert.deepEqual(JSON.parse(uploads[1].text), { supersededBy: 'new.md' })
  const oldRead = await request(handler, post('memory.read', { botId, name: 'old.md' }))
  assert.equal(oldRead.status, 200)
  assert.equal(oldRead.json.file.effective, false)
  assert.equal(oldRead.json.file.metadata.supersededBy, 'new.md')
  const newRead = await request(handler, post('memory.read', { botId, name: 'new.md' }))
  assert.equal(newRead.status, 200)
  assert.deepEqual(newRead.json.file.metadata, { type: 'fact', source: 'bot', supersedes: 'old.md' })
  assert.equal(newRead.json.file.effective, true)

  const pagesListed = await request(handler, post('memory.pages.list', { botId }))
  assert.equal(pagesListed.status, 200)
  assert.deepEqual(pagesListed.json.entries, [
    { name: 'guide.md', size: Buffer.byteLength(pageFiles.get('guide.md')) },
  ])
  const pageRead = await request(handler, post('memory.pages.read', { botId, name: 'guide.md' }))
  assert.equal(pageRead.status, 200)
  assert.equal(pageRead.json.file.name, 'guide.md')
  assert.deepEqual(pageRead.json.file.metadata, { type: 'page', source: 'bot', expiredAt: '2026-12-16T00:00:00Z' })
  assert.equal(pageRead.json.file.effective, false)
  assert.equal(Buffer.from(pageRead.json.file.data, 'base64').toString('utf8'), pageFiles.get('guide.md'))
  const pageInvalid = await request(handler, post('memory.pages.read', { botId, name: '../escape' }))
  assert.equal(pageInvalid.status, 400)
  assert.equal(pageInvalid.json.error.code, 'E_MEMORY_INVALID')

  const exported = await request(handler, post('memory.export', { botId }))
  assert.equal(exported.status, 200)
  assert.equal(exported.json.export.schema, 1)
  assert.equal(exported.json.export.botId, botId)
  assert.deepEqual(exported.json.export.notes.map((file) => file.name), ['new.md', 'notes.md', 'old.md'])
  assert.deepEqual(exported.json.export.pages.map((file) => file.name), ['guide.md'])
  assert.equal(exported.json.export.notes.every((file) => file.scan && file.scan.flagged === false), true)

  const remembered = await request(handler, post('memory.remember', { botId, text: 'Remember that the user likes apples.' }))
  assert.equal(remembered.status, 200)
  assert.equal(remembered.json.queued, true)
  await waitForSession(handler, botId, (json) => json.session?.state === 'idle')
  const secretRemember = await request(handler, post('memory.remember', { botId, text: 'key sk-abcdefgh12345678' }))
  assert.equal(secretRemember.status, 400)
  assert.equal(secretRemember.json.error.code, 'E_MEMORY_INVALID')

  const settingsDefault = await request(handler, post('memory.settings.get', { botId }))
  assert.equal(settingsDefault.status, 200)
  assert.deepEqual(settingsDefault.json, { ok: true, settings: { autoRetain: false }, supported: false })
  const settingsRejected = await request(handler, post('memory.settings.update', { botId, autoRetain: true }))
  assert.equal(settingsRejected.status, 503)
  assert.equal(settingsRejected.json.error.code, 'E_MEMORY_UNAVAILABLE')
  const settingsInvalid = await request(handler, post('memory.settings.update', { botId, autoRetain: 'yes' }))
  assert.equal(settingsInvalid.status, 400)
  assert.equal(settingsInvalid.json.error.code, 'E_MEMORY_INVALID')
  const settingsOff = await request(handler, post('memory.settings.update', { botId, autoRetain: false }))
  assert.equal(settingsOff.status, 200)
  assert.deepEqual(settingsOff.json, { ok: true, settings: { autoRetain: false }, supported: false })
  const supportedHost = hostFor({
    runtime,
    tools: {
      get: (name) => (name === 'rayrun_files' ? memoryTool : name === 'rayrun_exec' ? memoryExec : undefined),
    },
    options: { cloudHost: { machine: 'box' } },
  })
  const settingsOn = await request(supportedHost.handler, post('memory.settings.update', { botId, autoRetain: true }))
  assert.equal(settingsOn.status, 200)
  assert.deepEqual(settingsOn.json, { ok: true, settings: { autoRetain: true }, supported: true })
  const settingsRead = await request(supportedHost.handler, post('memory.settings.get', { botId }))
  assert.deepEqual(settingsRead.json, { ok: true, settings: { autoRetain: true }, supported: true })
  const settingsAgain = await request(supportedHost.handler, post('memory.settings.update', { botId, autoRetain: false }))
  assert.equal(settingsAgain.status, 200)

  const refreshed = await request(handler, post('memory.refreshPages', { botId }))
  assert.equal(refreshed.status, 200)
  assert.equal(refreshed.json.queued, true)
  await waitForSession(handler, botId, (json) => json.session?.state === 'idle')
  const historyAfterRefresh = await request(handler, post('session.history', { botId }))
  assert.equal(historyAfterRefresh.json.messages.some((message) => (
    message.role === 'user' && message.text.includes('Update the memory pages for this bot')
  )), true)

  const deleted = await request(handler, post('memory.delete', { botId, name: 'notes.md' }))
  assert.equal(deleted.status, 200)
  assert.equal(deleted.json.name, 'notes.md')
  assert.equal(Number.isFinite(Date.parse(deleted.json.deletedAt)), true)
  assert.equal(files.has('notes.md'), false)
  assert.equal(files.has('.meta/notes.md.json'), false)
  const noteTombstone = [...files.keys()].find((key) => key.startsWith('.meta/tombstones/'))
  assert.ok(noteTombstone)
  assert.deepEqual(JSON.parse(files.get(noteTombstone)), {
    schema: 1,
    kind: 'note',
    name: 'notes.md',
    size: Buffer.byteLength('remember this'),
    deletedAt: deleted.json.deletedAt,
  })
  assert.equal(files.get(noteTombstone).includes('remember this'), false)
  const deleteAgain = await request(handler, post('memory.delete', { botId, name: 'notes.md' }))
  assert.equal(deleteAgain.status, 404)
  assert.equal(deleteAgain.json.error.code, 'E_MEMORY_NOT_FOUND')

  const pageDeleted = await request(handler, post('memory.pages.delete', { botId, name: 'guide.md' }))
  assert.equal(pageDeleted.status, 200)
  assert.equal(pageDeleted.json.name, 'guide.md')
  assert.equal(pageFiles.has('guide.md'), false)
  const pageTombstone = [...files.keys()].find((key) => key.startsWith('.meta/tombstones/pages/'))
  assert.ok(pageTombstone)
  assert.equal(JSON.parse(files.get(pageTombstone)).kind, 'page')

  const missing = await request(handler, post('memory.expire', { botId, name: 'missing.md' }))
  assert.equal(missing.status, 404)
  assert.equal(missing.json.error.code, 'E_MEMORY_NOT_FOUND')

  const invalid = await request(handler, post('memory.read', { botId, name: '../escape' }))
  assert.equal(invalid.status, 400)
  assert.equal(invalid.json.error.code, 'E_MEMORY_INVALID')

  const noTool = hostFor({ runtime: FAKE_RUNTIME, tools: { get: () => undefined } })
  const unavailable = await request(noTool.handler, post('memory.list', { botId }))
  assert.equal(unavailable.status, 503)
  assert.equal(unavailable.json.error.code, 'E_MEMORY_UNAVAILABLE')

  const noExec = hostFor({
    runtime,
    tools: { get: (name) => (name === 'rayrun_files' ? memoryTool : undefined) },
  })
  const noExecDelete = await request(noExec.handler, post('memory.delete', { botId, name: 'old.md' }))
  assert.equal(noExecDelete.status, 503)
  assert.equal(noExecDelete.json.error.code, 'E_MEMORY_UNAVAILABLE')
  assert.equal(files.has('old.md'), true)
}))

let failed = 0
for (const { name, fn } of checks) {
  try {
    await fn()
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL ${name}`)
    console.log(`     ${error?.message ?? error}`)
  }
}
console.log(`${checks.length - failed}/${checks.length} checks passed`)
if (failed) process.exitCode = 1
