/**
 * Durable session and fake-runtime checks.
 *
 *   node test/session-runtime.mjs
 */
import assert from 'node:assert/strict'
import { appendFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { openBotStore } from '../lib/bots.js'
import { ERROR_CODES } from '../lib/errors.js'
import {
  DEFAULT_DETACHED_POLL_MS, HISTORY_MAX_LIMIT, MESSAGE_MAX_BYTES, QUEUE_MAX, openSessionRunner, openSessionStore,
} from '../lib/sessions.js'

const errors = []
const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []

check('detached polling defaults to one second', () => {
  assert.equal(DEFAULT_DETACHED_POLL_MS, 1000)
})

function setup(handler) {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages', instructions: 'Reply briefly.' })
  const runtime = { contract: 1, name: 'fake', available: true, run: handler }
  const runner = openSessionRunner({ stateRoot: root, runtime, getBot: bots.get })
  return { root, bots, bot, runner, runtime }
}

function expectCode(fn, code) {
  assert.throws(fn, (error) => {
    assert.equal(error.code, code)
    return true
  })
}

async function until(fn, message, { tries = 300, delay = 10 } = {}) {
  for (let index = 0; index < tries; index += 1) {
    const value = await fn()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
  throw new Error(message)
}

check('a send persists the user message and the fake reply, then returns to idle', async () => {
  let seen
  const { bot, runner } = setup(async ({ bot: current, text, history, messageSeq }) => {
    seen = { current, text, history, messageSeq }
    return { text: 'pong' }
  })
  const sent = runner.send(bot.id, 'ping')
  assert.equal(sent.message.role, 'user')
  assert.equal(sent.message.text, 'ping')
  assert.ok(['queued', 'running'].includes(sent.session.state))

  await runner.settled(bot.id)
  assert.equal(seen.current.id, bot.id)
  assert.equal(seen.text, 'ping')
  assert.equal(seen.messageSeq, sent.message.seq)
  assert.deepEqual(seen.history.map((message) => message.role), ['user'])

  const status = runner.status(bot.id)
  assert.equal(status.state, 'idle')
  assert.equal(status.lastSeq, 2)
  const { messages } = runner.history(bot.id)
  assert.deepEqual(messages.map((message) => [message.role, message.text]), [['user', 'ping'], ['bot', 'pong']])
})

check('token usage is persisted and summarized across the transcript', async () => {
  const { bot, runner } = setup(async ({ text }) => ({
    text: `reply:${text}`,
    usage: text === 'first'
      ? { inputTokens: 5, outputTokens: 2, totalTokens: 7 }
      : { inputTokens: 3, outputTokens: 1, cacheReadTokens: 2 },
  }))
  runner.send(bot.id, 'first')
  await runner.settled(bot.id)
  const first = runner.history(bot.id)
  assert.deepEqual(first.messages[1].usage, { inputTokens: 5, outputTokens: 2, totalTokens: 7 })
  assert.deepEqual(first.usage, { totalTokens: 7, lastTokens: 7 })

  runner.send(bot.id, 'second')
  await runner.settled(bot.id)
  const second = runner.history(bot.id)
  assert.deepEqual(second.messages[3].usage, { inputTokens: 3, outputTokens: 1, cacheReadTokens: 2 })
  assert.deepEqual(second.usage, { totalTokens: 13, lastTokens: 6 })
})

check('malformed runtime usage is dropped instead of failing the turn', async () => {
  const { bot, runner } = setup(async () => ({ text: 'pong', usage: { totalTokens: 7 } }))
  runner.send(bot.id, 'ping')
  await runner.settled(bot.id)
  const history = runner.history(bot.id)
  assert.equal(history.messages[1].usage, undefined)
  assert.deepEqual(history.usage, { totalTokens: 0, lastTokens: null })
})

check('a routine origin is persisted and passed to the runtime', async () => {
  let seen
  const { bot, runner } = setup(async (input) => {
    seen = input
    return { text: 'routine reply' }
  })
  const sent = runner.send(bot.id, 'scheduled prompt', { origin: 'routine' })
  assert.equal(sent.message.origin, 'routine')
  assert.equal(sent.session.state, 'queued')
  await runner.settled(bot.id)
  assert.equal(seen.origin, 'routine')
  const { messages } = runner.history(bot.id)
  assert.equal(messages[0].origin, 'routine')
  expectCode(() => runner.send(bot.id, 'bad origin', { origin: 'shell' }), ERROR_CODES.sessionInvalid)
})

check('history returns only messages after the cursor and validates its bounds', async () => {
  const { bot, runner } = setup(async () => ({ text: 'pong' }))
  const sent = runner.send(bot.id, 'ping')
  await runner.settled(bot.id)

  const all = runner.history(bot.id)
  const cursor = runner.history(bot.id, { after: sent.message.seq })
  const lastOne = runner.history(bot.id, { tail: true, limit: 1 })
  assert.deepEqual(all.messages.map((message) => message.text), ['ping', 'pong'])
  assert.deepEqual(cursor.messages.map((message) => message.text), ['pong'])
  assert.deepEqual(lastOne.messages.map((message) => message.text), ['pong'])
  expectCode(() => runner.history(bot.id, { after: -1 }), ERROR_CODES.sessionInvalid)
  expectCode(() => runner.history(bot.id, { limit: HISTORY_MAX_LIMIT + 1 }), ERROR_CODES.sessionInvalid)
  expectCode(() => runner.history(bot.id, { tail: 'yes' }), ERROR_CODES.sessionInvalid)
})

check('a second send queues behind the running turn and order is preserved', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const calls = []
  const { bot, runner } = setup(async ({ text }) => {
    calls.push(text)
    if (text === 'one') await gate
    return { text: `re:${text}` }
  })

  runner.send(bot.id, 'one')
  const second = runner.send(bot.id, 'two')
  assert.equal(second.session.state, 'queued')
  assert.equal(second.session.pending, 1)
  assert.equal(Object.hasOwn(second.session, 'queue'), false)
  assert.equal(runner.status(bot.id).pending, 1)

  release()
  await runner.settled(bot.id)
  assert.deepEqual(calls, ['one', 'two'])
  // The transcript is chronological: the second user message is recorded when
  // it is accepted, even though the first turn is still running.
  assert.deepEqual(
    runner.history(bot.id).messages.map((message) => message.text),
    ['one', 'two', 're:one', 're:two'],
  )
})

check('a second turn continues after a runner restart', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })

  const first = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-1',
      available: true,
      async run({ text }) { return { text: `one:${text}` } },
    },
    getBot: bots.get,
  })
  first.send(bot.id, 'first')
  await first.settled(bot.id)

  let secondSeen
  const second = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-2',
      available: true,
      async run({ text, history }) {
        secondSeen = { text, history: history.map((message) => message.text) }
        return { text: 'two' }
      },
    },
    getBot: bots.get,
  })
  second.send(bot.id, 'second')
  await second.settled(bot.id)

  assert.equal(secondSeen.text, 'second')
  assert.deepEqual(secondSeen.history, ['first', 'one:first', 'second'])
  assert.deepEqual(
    second.history(bot.id).messages.map((message) => message.text),
    ['first', 'one:first', 'second', 'two'],
  )
  assert.equal(second.status(bot.id).state, 'idle')
})

check('a detached turn survives a runner restart and is collected later', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const localDir = path.join(root, 'bots', bot.id, 'workspace')
  const first = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached',
      available: true,
      detached: true,
      async start() {
        return { taskId: 'task-1', sandbox: 'box', localDir, timeoutSeconds: 900 }
      },
      async status() { return { running: true } },
      async collect() { return { running: true } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  first.send(bot.id, 'first')
  await until(() => first.status(bot.id)?.detached?.taskId === 'task-1', 'detached task did not attach')
  assert.equal(first.status(bot.id).computer, 'box')
  first.close()

  const second = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached-2',
      available: true,
      detached: true,
      async start() { throw new Error('the resumed turn must not start again') },
      async status() { return { running: false } },
      async collect() { return { text: 'done' } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  await second.settled(bot.id)
  const status = second.status(bot.id)
  assert.equal(status.state, 'idle')
  assert.equal(status.detached, undefined)
  assert.equal(status.computer, 'box')
  assert.deepEqual(second.history(bot.id).messages.map((message) => message.text), ['first', 'done'])
  second.close()
})

check('delegation progress is visible while a detached turn runs and clears after', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Progress Bot', label: 'Shows progress' })
  const localDir = path.join(root, 'bots', bot.id, 'workspace')
  let running = true
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached-progress',
      available: true,
      detached: true,
      async start() { return { taskId: 'task-progress', sandbox: 'box', localDir, timeoutSeconds: 900 } },
      async status() {
        return running
          ? { running: true, progress: { phase: 'worker', targetBotId: 'writer', targetBotName: 'Writer' } }
          : { running: false }
      },
      async collect() { return { text: 'done' } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  void runner.send(bot.id, 'delegate please')
  await until(() => runner.status(bot.id)?.progress?.targetBotName === 'Writer', 'progress did not appear')
  assert.equal(runner.history(bot.id).session.progress.targetBotName, 'Writer')
  running = false
  await runner.settled(bot.id)
  assert.equal(runner.status(bot.id).progress, undefined)
  assert.equal(runner.history(bot.id).session.progress, undefined)
  runner.close()
})

check('a delegation conversation is mirrored into the worker session once', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const primary = bots.create({ name: 'Lead', label: 'Leads' })
  const worker = bots.create({ name: 'Docs', label: 'Writes docs', instructions: 'Write docs.' })
  const store = openSessionStore(root)
  const record = {
    id: 'delegation-mirror-1',
    primaryBotId: primary.id,
    targetBotId: worker.id,
    task: 'Plan the API docs update.',
    reply: 'I will update the reference and examples.',
    state: 'done',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:02.000Z',
  }
  assert.deepEqual(store.importDelegation(record), { imported: true, messages: [
    { seq: 1, at: record.createdAt, role: 'user', text: record.task, from: 'superagent', fromName: 'Lead', delegationId: record.id },
    { seq: 2, at: record.updatedAt, role: 'bot', text: record.reply, delegationId: record.id },
  ] })
  const history = store.history(worker.id)
  assert.equal(history.session.state, 'idle')
  assert.equal(history.messages.length, 2)
  assert.equal(history.messages[0].from, 'superagent')
  assert.equal(history.messages[0].fromName, 'Lead')
  assert.equal(history.messages[1].text, record.reply)
  assert.deepEqual(store.importDelegation(record), { imported: false, skipped: 'duplicate' })
  assert.equal(store.history(worker.id).messages.length, 2)
})

check('a detached collect mirrors the delegation into the worker session', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const primary = bots.create({ name: 'Lead', label: 'Leads' })
  const worker = bots.create({ name: 'Docs', label: 'Writes docs' })
  const localDir = path.join(root, 'bots', primary.id, 'workspace')
  const record = {
    id: 'delegation-mirror-2',
    primaryBotId: primary.id,
    targetBotId: worker.id,
    task: 'Write the release notes.',
    reply: 'Release notes are ready.',
    state: 'done',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:02.000Z',
  }
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached-delegation',
      available: true,
      detached: true,
      async start() { return { taskId: 'task-delegation', sandbox: 'box', localDir, timeoutSeconds: 900 } },
      async status() { return { running: false } },
      async collect() { return { text: 'Done.', delegations: [record] } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(primary.id, 'delegate the release notes')
  await until(() => runner.status(primary.id)?.state === 'idle', 'delegation mirror turn did not finish')
  const history = runner.history(worker.id)
  assert.equal(history.messages.length, 2)
  assert.equal(history.messages[0].from, 'superagent')
  assert.equal(history.messages[0].fromName, 'Lead')
  assert.equal(history.messages[1].text, record.reply)
  runner.close()
})

check('a busy worker mirror is announced on the primary reply', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const primary = bots.create({ name: 'Lead', label: 'Leads' })
  const worker = bots.create({ name: 'Docs', label: 'Writes docs' })
  const localDir = path.join(root, 'bots', primary.id, 'workspace')
  const record = {
    id: 'delegation-mirror-busy-1',
    primaryBotId: primary.id,
    targetBotId: worker.id,
    task: 'Write the release notes.',
    reply: 'Release notes are ready.',
    state: 'done',
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:02.000Z',
  }
  openSessionStore(root).enqueue(worker.id, 'A local worker turn is already queued.')
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached-busy-delegation',
      available: true,
      detached: true,
      async start() { return { taskId: 'task-busy-delegation', sandbox: 'box', localDir, timeoutSeconds: 900 } },
      async status() { return { running: false } },
      async collect() { return { text: 'Done.', delegations: [record] } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(primary.id, 'delegate while the worker is busy')
  await until(() => runner.status(primary.id)?.state === 'idle', 'busy delegation turn did not finish')
  const last = runner.history(primary.id).messages.at(-1)
  assert.deepEqual(last.notices, [{
    code: 'delegation-mirror-busy',
    data: { id: worker.id, name: 'Docs' },
  }])
  assert.equal(runner.history(worker.id).messages.length, 1)
  runner.close()
})

check('a detached bot creation is applied and announced', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const localDir = path.join(root, 'bots', bot.id, 'workspace')
  const created = []
  const runner = openSessionRunner({
    stateRoot: root,
    createBot: (input) => {
      created.push(input)
      return bots.create(
        { id: input.id, name: input.name, label: input.label, instructions: input.instructions },
        { createdBy: bot.id, reason: input.reason },
      )
    },
    runtime: {
      contract: 1,
      name: 'fake-detached-create',
      available: true,
      detached: true,
      async start() { return { taskId: 'task-create', sandbox: 'box', localDir, timeoutSeconds: 900 } },
      async status() { return { running: false } },
      async collect() {
        return {
          text: 'I created a teammate.',
          bots: [{ id: 'docs-refresh', name: 'Docs Refresh', label: 'Updates documentation', instructions: 'Only edit docs.', reason: 'The docs need a persistent owner.' }],
        }
      },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(bot.id, 'create a docs teammate')
  await until(() => runner.status(bot.id)?.state === 'idle', 'bot creation turn did not finish')
  assert.equal(created.length, 1)
  assert.equal(created[0].reason, 'The docs need a persistent owner.')
  assert.equal(bots.get('docs-refresh').name, 'Docs Refresh')
  assert.equal(bots.get('docs-refresh').createdBy, bot.id)
  assert.equal(bots.get('docs-refresh').reason, 'The docs need a persistent owner.')
  const messages = runner.history(bot.id).messages
  const last = messages.at(-1)
  assert.equal(last.text, 'I created a teammate.')
  assert.deepEqual(last.notices, [{
    code: 'teammate-created',
    data: { name: 'Docs Refresh', id: 'docs-refresh', label: 'Updates documentation' },
  }])
  runner.close()
})

check('a detached teammate update is applied and announced', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const sender = bots.create({ name: 'Sender', label: 'Sends work' })
  const target = bots.create({ name: 'Docs', label: 'Writes docs', instructions: 'Write docs.' })
  const localDir = path.join(root, 'bots', sender.id, 'workspace')
  const updates = []
  const runner = openSessionRunner({
    stateRoot: root,
    updateBot: (input) => {
      updates.push(input)
      return bots.update(input.botId, input.patch)
    },
    runtime: {
      contract: 1,
      name: 'fake-detached-update',
      available: true,
      detached: true,
      async start() { return { taskId: 'task-update', sandbox: 'box', localDir, timeoutSeconds: 900 } },
      async status() { return { running: false } },
      async collect() {
        return {
          text: 'I updated a teammate.',
          updates: [{ botId: target.id, patch: { name: '小溪' } }],
        }
      },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(sender.id, 'rename docs')
  await until(() => runner.status(sender.id)?.state === 'idle', 'teammate update turn did not finish')
  assert.deepEqual(updates, [{ botId: target.id, patch: { name: '小溪' } }])
  assert.equal(bots.get(target.id).name, '小溪')
  const last = runner.history(sender.id).messages.at(-1)
  assert.equal(last.text, 'I updated a teammate.')
  assert.deepEqual(last.notices, [{
    code: 'teammate-updated',
    data: { name: '小溪', id: target.id, label: 'Writes docs' },
  }])
  runner.close()
})

check('sendAccepted waits for a detached task to attach', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const localDir = path.join(root, 'bots', bot.id, 'workspace')
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached',
      available: true,
      detached: true,
      async start() {
        await gate
        return { taskId: 'task-accepted', sandbox: 'box', localDir, timeoutSeconds: 900 }
      },
      async status() { return { running: true } },
      async collect() { return { running: true } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  let settled = false
  const pending = runner.sendAccepted(bot.id, 'ping').then((value) => {
    settled = true
    return value
  }, (error) => {
    settled = true
    throw error
  })
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(settled, false, 'sendAccepted settled before the cloud task attached')
  assert.equal(runner.status(bot.id).detached, undefined)
  release()
  const sent = await pending
  assert.equal(sent.session.detached.taskId, 'task-accepted')
  assert.equal(sent.message.text, 'ping')
  runner.close()
})

check('sendAccepted rejects when the detached start fails', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const failedBot = bots.create({ name: 'Failed Bot', label: 'Fails' })
  const failed = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached',
      available: true,
      detached: true,
      async start() {
        const error = new Error('The cloud computer is stopped.')
        error.code = ERROR_CODES.machineStopped
        throw error
      },
      async status() { return { running: false } },
      async collect() { return { text: 'unused' } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  await assert.rejects(failed.sendAccepted(failedBot.id, 'ping'), (error) => {
    assert.equal(error.code, ERROR_CODES.machineStopped)
    return true
  })
  assert.equal(failed.status(failedBot.id).state, 'failed')
  failed.close()
})

check('a detached collect forwards host notices onto the bot message', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const localDir = path.join(root, 'bots', bot.id, 'workspace')
  const notices = [{ code: 'memory-retained', data: { files: ['memory/prefs.md'] } }]
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached-notice',
      available: true,
      detached: true,
      async start() {
        return { taskId: 'task-notice', sandbox: 'box', localDir, timeoutSeconds: 900 }
      },
      async status() { return { running: false } },
      async collect() { return { running: false, text: 'reply', notices } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(bot.id, 'hello')
  await runner.settled(bot.id)
  const last = runner.history(bot.id).messages.at(-1)
  assert.equal(last.role, 'bot')
  assert.equal(last.text, 'reply')
  assert.deepEqual(last.notices, notices)
  runner.close()
})

check('a detached turn drains a queued turn in order', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const localDir = path.join(root, 'bots', bot.id, 'workspace')
  const tasks = []
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached-queue',
      available: true,
      detached: true,
      async start({ text }) {
        const taskId = `task-${tasks.length + 1}`
        tasks.push({ taskId, text, done: false })
        return { taskId, sandbox: 'box', localDir, timeoutSeconds: 900 }
      },
      async status({ detached }) {
        const task = tasks.find((item) => item.taskId === detached.taskId)
        return { running: task ? !task.done : false }
      },
      async collect({ detached }) {
        const task = tasks.find((item) => item.taskId === detached.taskId)
        return task?.done
          ? {
            text: `reply:${task.text}`,
            usage: task.text === 'first'
              ? { inputTokens: 1, outputTokens: 1 }
              : { inputTokens: 3, outputTokens: 1 },
          }
          : { running: true }
      },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(bot.id, 'first')
  await until(
    () => runner.status(bot.id)?.detached?.taskId === 'task-1',
    'first detached task did not attach',
  )
  runner.send(bot.id, 'second')
  assert.equal(runner.status(bot.id).pending, 1)
  assert.equal(runner.status(bot.id).state, 'queued')

  tasks[0].done = true
  await until(
    () => tasks.length === 2 && runner.status(bot.id)?.detached?.taskId === 'task-2',
    'queued detached task did not start after the first completed',
  )
  tasks[1].done = true
  await runner.settled(bot.id)

  assert.equal(runner.status(bot.id).state, 'idle')
  const history = runner.history(bot.id)
  assert.deepEqual(history.messages.map((message) => message.text), ['first', 'second', 'reply:first', 'reply:second'])
  assert.deepEqual(history.messages[3].usage, { inputTokens: 3, outputTokens: 1 })
  assert.deepEqual(history.usage, { totalTokens: 6, lastTokens: 4 })
  runner.close()
})

check('a detached task only completes while its id is still current', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const store = openSessionStore(root)
  store.enqueue(bot.id, 'first')
  store.shift(bot.id)
  store.attach(bot.id, {
    taskId: 'task-a',
    sandbox: 'box',
    localDir: path.join(root, 'workspace'),
    timeoutSeconds: 900,
  })
  assert.equal(store.status(bot.id).detached.taskId, 'task-a')
  assert.equal(store.finishDetached(bot.id, 'task-b', 'late'), null)
  assert.equal(store.status(bot.id).state, 'running')
  const done = store.finishDetached(bot.id, 'task-a', 'done')
  assert.equal(done.session.state, 'idle')
  assert.equal(store.status(bot.id).detached, undefined)
  assert.deepEqual(store.history(bot.id).messages.map((message) => message.text), ['first', 'done'])
})

check('a detached start failure fails closed without a detached state', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached',
      available: true,
      detached: true,
      async start() {
        const error = new Error('No cloud computer.')
        error.code = ERROR_CODES.machineStopped
        throw error
      },
      async status() { return { running: false } },
      async collect() { return { text: 'never' } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(bot.id, 'first')
  await runner.settled(bot.id)
  const status = runner.status(bot.id)
  assert.equal(status.state, 'failed')
  assert.equal(status.error.code, ERROR_CODES.machineStopped)
  assert.equal(status.detached, undefined)
  assert.equal(runner.history(bot.id).messages.at(-1).role, 'system')
  runner.close()
})

check('a detached worker-no-reply failure fails without polling again', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  let collects = 0
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached-no-reply',
      available: true,
      detached: true,
      async start() {
        return {
          taskId: 'task-no-reply',
          sandbox: 'box',
          localDir: path.join(root, 'bots', bot.id, 'workspace'),
          timeoutSeconds: 900,
        }
      },
      async status() { return { running: false } },
      async collect() {
        collects += 1
        const error = new Error('The cloud worker ended without writing reply.md.')
        error.code = ERROR_CODES.workerNoReply
        throw error
      },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(bot.id, 'first')
  await runner.settled(bot.id)
  const status = runner.status(bot.id)
  assert.equal(status.state, 'failed')
  assert.equal(status.error.code, ERROR_CODES.workerNoReply)
  assert.equal(status.detached, undefined)
  assert.equal(collects, 1)
  runner.close()
})

check('a runtime failure fails closed, redacts credentials and resumes on the next send', async () => {
  let calls = 0
  const secret = 'sk-abcdefghijklmnopqrstuvwxyz012345'
  const { bot, runner } = setup(async ({ text }) => {
    calls += 1
    if (calls === 1) {
      const error = new Error(`No token. Bearer ${secret} and RAYRUN_TOKEN=also-secret`)
      error.code = ERROR_CODES.tokenRequired
      throw error
    }
    return { text: `ok:${text}` }
  })

  runner.send(bot.id, 'first')
  await runner.settled(bot.id)
  const failed = runner.status(bot.id)
  assert.equal(failed.state, 'failed')
  assert.equal(failed.error.code, ERROR_CODES.tokenRequired)

  const system = runner.history(bot.id).messages.at(-1)
  assert.equal(system.role, 'system')
  assert.equal(system.code, ERROR_CODES.tokenRequired)
  assert.doesNotMatch(system.text, new RegExp(secret))
  assert.doesNotMatch(system.text, /also-secret/)
  assert.match(system.text, /\[redacted\]/)

  runner.send(bot.id, 'second')
  await runner.settled(bot.id)
  assert.equal(runner.status(bot.id).state, 'idle')
  assert.deepEqual(
    runner.history(bot.id).messages.map((message) => message.text),
    ['first', system.text, 'second', 'ok:second'],
  )
})

check('an unavailable runtime refuses before anything is queued', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: { contract: 1, name: 'off', available: false, async run() { return { text: 'never' } } },
    getBot: bots.get,
  })

  expectCode(() => runner.send(bot.id, 'hello'), ERROR_CODES.runtimeUnavailable)
  assert.equal(runner.status(bot.id), null)
  assert.deepEqual(runner.history(bot.id).messages, [])
  assert.equal(existsSync(path.join(root, 'bots', bot.id, 'session.json')), false)
})

check('invalid messages are refused before a session is written', () => {
  const { bot, runner } = setup(async () => ({ text: 'never' }))
  expectCode(() => runner.send(bot.id, ''), ERROR_CODES.sessionInvalid)
  expectCode(() => runner.send(bot.id, '   '), ERROR_CODES.sessionInvalid)
  expectCode(() => runner.send(bot.id, 'x'.repeat(MESSAGE_MAX_BYTES + 1)), ERROR_CODES.sessionInvalid)
  expectCode(() => runner.send(bot.id, 'bad\u0000text'), ERROR_CODES.sessionInvalid)
  assert.equal(runner.status(bot.id), null)
})

check('the queue cap refuses overflow without dropping queued turns', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const { bot, runner } = setup(async ({ text }) => {
    if (text === 'first') await gate
    return { text: `re:${text}` }
  })

  runner.send(bot.id, 'first')
  for (let index = 0; index < QUEUE_MAX; index += 1) runner.send(bot.id, `q${index}`)
  expectCode(() => runner.send(bot.id, 'overflow'), ERROR_CODES.queueFull)
  assert.equal(runner.status(bot.id).pending, QUEUE_MAX)

  release()
  await runner.settled(bot.id)
  const { messages } = runner.history(bot.id)
  assert.equal(messages.length, (QUEUE_MAX + 1) * 2)
  assert.equal(messages.at(-1).text, `re:q${QUEUE_MAX - 1}`)
})

check('a running turn is recovered as interrupted and never replayed', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })

  const store = openSessionStore(root)
  store.enqueue(bot.id, 'unfinished')
  store.shift(bot.id)

  const reopened = openSessionStore(root)
  reopened.recover()
  const status = reopened.status(bot.id)
  assert.equal(status.state, 'interrupted')
  assert.equal(status.error.code, ERROR_CODES.hostDown)
  const last = reopened.history(bot.id).messages.at(-1)
  assert.equal(last.role, 'system')
  assert.equal(last.code, ERROR_CODES.hostDown)
  assert.match(last.text, /interrupted/)
})

check('a missing transcript is refused, not treated as an empty history', async () => {
  const { root, bot, runner } = setup(async () => ({ text: 'pong' }))
  runner.send(bot.id, 'ping')
  await runner.settled(bot.id)
  rmSync(path.join(root, 'bots', bot.id, 'transcript.jsonl'))
  expectCode(() => runner.history(bot.id), ERROR_CODES.sessionInvalid)
})

check('corrupt session or transcript state fails closed', async () => {
  const first = setup(async () => ({ text: 'pong' }))
  first.runner.send(first.bot.id, 'ping')
  await first.runner.settled(first.bot.id)
  writeFileSync(path.join(first.root, 'bots', first.bot.id, 'session.json'), '{not json')
  expectCode(() => first.runner.status(first.bot.id), ERROR_CODES.sessionInvalid)

  const second = setup(async () => ({ text: 'pong' }))
  second.runner.send(second.bot.id, 'ping')
  await second.runner.settled(second.bot.id)
  appendFileSync(path.join(second.root, 'bots', second.bot.id, 'transcript.jsonl'), '{not json\n')
  expectCode(() => second.runner.history(second.bot.id), ERROR_CODES.sessionInvalid)

  const third = setup(async () => ({ text: 'pong' }))
  third.runner.send(third.bot.id, 'ping')
  await third.runner.settled(third.bot.id)
  appendFileSync(
    path.join(third.root, 'bots', third.bot.id, 'transcript.jsonl'),
    `${JSON.stringify({ seq: 4, at: new Date().toISOString(), role: 'user', text: 'gap' })}\n`,
  )
  expectCode(() => third.runner.history(third.bot.id), ERROR_CODES.sessionInvalid)

  const fourth = setup(async () => ({ text: 'pong' }))
  fourth.runner.send(fourth.bot.id, 'ping')
  await fourth.runner.settled(fourth.bot.id)
  appendFileSync(
    path.join(fourth.root, 'bots', fourth.bot.id, 'transcript.jsonl'),
    `${JSON.stringify({
      seq: 3,
      at: new Date().toISOString(),
      role: 'bot',
      text: 'too many notices',
      notices: Array.from({ length: 5 }, () => ({ code: 'teammate-created', data: {} })),
    })}\n`,
  )
  expectCode(() => fourth.runner.history(fourth.bot.id), ERROR_CODES.sessionInvalid)
})

check('a detached start records the computer image and keeps it after the reply', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const localDir = path.join(root, 'bots', bot.id, 'workspace')
  let seen = null
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached',
      available: true,
      detached: true,
      async start(input) {
        seen = input
        return {
          taskId: 'task-1',
          sandbox: 'rayrun-bot',
          localDir,
          timeoutSeconds: 900,
          image: 'deepseek-harness@1',
        }
      },
      async status() { return { running: false } },
      async collect() { return { text: 'pong' } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(bot.id, 'hello')
  await until(() => runner.status(bot.id)?.state === 'idle', 'image was not kept on the idle session')
  const status = runner.status(bot.id)
  assert.equal(status.image, 'deepseek-harness@1')
  assert.equal(status.computer, 'rayrun-bot')
  assert.equal(status.detached, undefined)
  const reloaded = openSessionStore(root)
  assert.equal(reloaded.image(bot.id), 'deepseek-harness@1')
  assert.equal(reloaded.computer(bot.id), 'rayrun-bot')
  assert.equal(seen.rememberedImage, null)
  assert.equal(seen.rememberedComputer, null)
  runner.close()
})

check('a refused image is stored and offered to the next precheck for the same computer', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-session-'))
  roots.push(root)
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Echo Bot', label: 'Echoes messages' })
  const seen = []
  const runner = openSessionRunner({
    stateRoot: root,
    runtime: {
      contract: 1,
      name: 'fake-detached',
      available: true,
      detached: true,
      async start(input) {
        seen.push(input)
        const error = new Error('The cloud computer image "dsh-bot@1" runs a shell oneshot.')
        error.code = ERROR_CODES.imageUnsupported
        error.image = 'dsh-bot@1'
        error.computer = 'rayrun-bot-a3-20261125'
        throw error
      },
      async status() { return { running: false } },
      async collect() { return { text: 'unused' } },
    },
    getBot: bots.get,
    detachedPollMs: 10,
  })
  runner.send(bot.id, 'hello')
  await until(() => runner.status(bot.id)?.state === 'failed', 'the refused image was not stored')
  await runner.settled(bot.id)
  const failed = runner.status(bot.id)
  assert.equal(failed.image, 'dsh-bot@1')
  assert.equal(failed.computer, 'rayrun-bot-a3-20261125')
  assert.equal(failed.error.code, ERROR_CODES.imageUnsupported)
  runner.send(bot.id, 'again')
  await until(() => seen.length === 2, 'the next turn did not reach precheck')
  await runner.settled(bot.id)
  assert.equal(seen[1].rememberedImage, 'dsh-bot@1')
  assert.equal(seen[1].rememberedComputer, 'rayrun-bot-a3-20261125')
  assert.equal(runner.status(bot.id).image, 'dsh-bot@1')
  runner.close()
})

check('deleting a bot removes its session and transcript', async () => {
  const { root, bots, bot, runner } = setup(async () => ({ text: 'pong' }))
  runner.send(bot.id, 'ping')
  await runner.settled(bot.id)
  assert.equal(existsSync(path.join(root, 'bots', bot.id, 'transcript.jsonl')), true)

  bots.remove(bot.id)
  assert.equal(existsSync(path.join(root, 'bots', bot.id)), false)
  assert.equal(runner.status(bot.id), null)
})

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

for (const root of roots) rmSync(root, { recursive: true, force: true })

console.log(`${checks.length - failed}/${checks.length} session checks passed`)
if (failed) process.exitCode = 1
