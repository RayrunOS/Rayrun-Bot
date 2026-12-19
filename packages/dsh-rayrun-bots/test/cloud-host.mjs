/**
 * Multi-bot cloud host checks (plain Node, no framework).
 *
 *   node test/cloud-host.mjs
 */
import assert from 'node:assert/strict'
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createCloudHost } from '../cloud-host/lib/host.mjs'
import { recallMemory } from '../cloud-host/lib/memory-recall.mjs'

const checks = []
const roots = []
const check = (name, fn) => checks.push({ name, fn })

function makeHost({ agent, credentialPresent = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-cloud-host-'))
  roots.push(root)
  const host = createCloudHost({
    root,
    logPath: path.join(root, 'host.log'),
    credentialPresent,
    agent,
  })
  host.recover()
  return { root, host }
}

function inbox(host, botId, name, task) {
  const paths = host.pathsFor(botId)
  mkdirSync(paths.inbox, { recursive: true })
  writeFileSync(path.join(paths.inbox, name), JSON.stringify(task))
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

function messages(host, botId) {
  const file = host.pathsFor(botId).transcript
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

check('processes one task and writes per-bot transcript, outbox and global state', async () => {
  const { host } = makeHost()
  inbox(host, 'bot-a', '0001.json', { id: 't1', text: 'hello' })
  const result = await host.processNext()
  assert.deepEqual(result, { botId: 'bot-a', taskId: 't1', reply: 'echo:hello' })

  const transcript = messages(host, 'bot-a')
  assert.deepEqual(transcript.map((message) => [message.role, message.text]), [
    ['user', 'hello'],
    ['bot', 'echo:hello'],
  ])
  assert.equal(transcript[0].taskId, 't1')
  assert.equal(transcript[1].replyTo, 't1')

  assert.equal(readJson(path.join(host.pathsFor('bot-a').outbox, 't1.json')).reply, 'echo:hello')
  assert.ok(existsSync(path.join(host.pathsFor('bot-a').done, 't1.json')))

  const state = readJson(host.paths.state)
  assert.equal(state.state, 'running')
  assert.equal(state.queueDepth, 0)
  assert.equal(state.processed, 1)
  assert.equal(state.hasCredential, true)
  assert.equal(state.lastBot, 'bot-a')
  assert.equal(state.lastTask, 't1')
  assert.equal(state.bots.length, 1)
  assert.equal(state.bots[0].botId, 'bot-a')
})

check('writes token usage from the agent to the outbox and results', async () => {
  const usage = { inputTokens: 5, outputTokens: 2, totalTokens: 7 }
  const { host } = makeHost({ agent: async () => ({ text: 'done', usage }) })
  inbox(host, 'bot-a', '0001.json', { id: 'u1', text: 'hello' })
  await host.processNext()
  assert.deepEqual(readJson(path.join(host.pathsFor('bot-a').outbox, 'u1.json')).usage, usage)
  assert.deepEqual(readJson(path.join(host.pathsFor('bot-a').results, 'u1.json')).usage, usage)
})

check('runs an opt-in retention turn, sums usage and emits a chat notice', async () => {
  const calls = []
  const { host } = makeHost({
    agent: async (input) => {
      calls.push(input)
      if (calls.length === 1) {
        return { text: 'hello reply', usage: { inputTokens: 5, outputTokens: 2, totalTokens: 7 } }
      }
      const root = host.pathsFor('bot-a').root
      mkdirSync(path.join(root, 'memory', 'pages'), { recursive: true })
      writeFileSync(path.join(root, 'memory', 'prefs.md'), 'theme')
      writeFileSync(path.join(root, 'memory', 'pages', 'profile.md'), '# Profile')
      return { text: 'No memory changes.', usage: { inputTokens: 3, outputTokens: 4, totalTokens: 9 } }
    },
  })
  inbox(host, 'bot-a', '0001.json', { id: 'm1', text: 'hello', retain: true })
  const result = await host.processNext()
  assert.equal(result.reply, 'hello reply')
  assert.equal(calls.length, 2)
  assert.equal(calls[0].approvalDisabled, undefined)
  assert.equal(calls[1].approvalDisabled, true)
  assert.match(calls[1].text, /Memory retention for this bot/)
  assert.match(calls[1].text, /\/workspace\/\.rayrun\/bots\/bot-a\/memory\//)
  assert.match(calls[1].text, /memory\/pages\//)
  const transcript = messages(host, 'bot-a')
  assert.deepEqual(transcript.map((message) => [message.role, message.text]), [
    ['user', 'hello'],
    ['bot', 'hello reply'],
  ])
  assert.equal(transcript[1].notices.length, 1)
  assert.deepEqual(transcript[1].notices[0], {
    code: 'memory-retained',
    data: { files: ['memory/pages/profile.md', 'memory/prefs.md'] },
  })
  const outbox = readJson(path.join(host.pathsFor('bot-a').outbox, 'm1.json'))
  assert.deepEqual(outbox.usage, { inputTokens: 8, outputTokens: 6, totalTokens: 16 })
  assert.deepEqual(outbox.notices, transcript[1].notices)
})

check('retention supersedes old notes and redacts secrets in changed files', async () => {
  let calls = 0
  const { host } = makeHost({
    agent: async () => {
      calls += 1
      if (calls === 1) return 'main reply'
      const memoryDir = path.join(host.pathsFor('bot-a').root, 'memory')
      mkdirSync(memoryDir, { recursive: true })
      writeFileSync(path.join(memoryDir, 'new.md'), [
        '---',
        'type: fact',
        'source: bot',
        'supersedes: old.md',
        '---',
        'The project theme is new-aurora with token sk-abcdefgh12345678.',
        '',
      ].join('\n'))
      return 'No memory changes.'
    },
  })
  const memoryDir = path.join(host.pathsFor('bot-a').root, 'memory')
  mkdirSync(memoryDir, { recursive: true })
  writeFileSync(path.join(memoryDir, 'old.md'), '---\ntype: fact\nsource: bot\n---\nThe project theme is old-sunrise.\n')
  inbox(host, 'bot-a', '0001.json', { id: 'm5', text: 'hello', retain: true })
  await host.processNext()
  assert.deepEqual(JSON.parse(readFileSync(path.join(memoryDir, '.meta', 'old.md.json'), 'utf8')), {
    supersededBy: 'new.md',
  })
  const newText = readFileSync(path.join(memoryDir, 'new.md'), 'utf8')
  assert.equal(newText.includes('sk-abcdefgh12345678'), false)
  assert.match(newText, /\[redacted:token\]/)
  const outbox = readJson(path.join(host.pathsFor('bot-a').outbox, 'm5.json'))
  assert.deepEqual(outbox.notices[0], {
    code: 'memory-retained',
    data: {
      files: ['memory/new.md'],
      redacted: [{ file: 'memory/new.md', kinds: ['token'] }],
    },
  })
  const recalled = recallMemory({ memoryDir, query: 'project theme', now: () => Date.now() })
  assert.match(recalled.block, /new-aurora/)
  assert.equal(recalled.block.includes('old-sunrise'), false)
  assert.equal(recalled.block.includes('old.md'), false)
})

check('retention supersedes token-like filenames and reports redaction failures', async () => {
  let calls = 0
  const { host } = makeHost({
    agent: async () => {
      calls += 1
      if (calls === 1) return 'main reply'
      const memoryDir = path.join(host.pathsFor('bot-a').root, 'memory')
      mkdirSync(memoryDir, { recursive: true })
      writeFileSync(path.join(memoryDir, 'new.md'), [
        '---',
        'type: fact',
        'source: bot',
        'supersedes: sk-oldname12345.md',
        '---',
        'The replacement token is sk-abcdefgh12345678.',
        '',
      ].join('\n'))
      writeFileSync(path.join(memoryDir, 'bad.md'), Buffer.from([0xff, 0xfe, 0x0a]))
      return 'No memory changes.'
    },
  })
  const memoryDir = path.join(host.pathsFor('bot-a').root, 'memory')
  mkdirSync(memoryDir, { recursive: true })
  writeFileSync(path.join(memoryDir, 'sk-oldname12345.md'), 'old body')
  inbox(host, 'bot-a', '0001.json', { id: 'm6', text: 'hello', retain: true })
  await host.processNext()
  assert.deepEqual(JSON.parse(readFileSync(path.join(memoryDir, '.meta', 'sk-oldname12345.md.json'), 'utf8')), {
    supersededBy: 'new.md',
  })
  const newText = readFileSync(path.join(memoryDir, 'new.md'), 'utf8')
  assert.match(newText, /supersedes: sk-oldname12345\.md/)
  assert.match(newText, /\[redacted:token\]/)
  assert.deepEqual(readFileSync(path.join(memoryDir, 'bad.md')), Buffer.from([0xff, 0xfe, 0x0a]))
  const outbox = readJson(path.join(host.pathsFor('bot-a').outbox, 'm6.json'))
  assert.equal(JSON.stringify(outbox.notices[0].data).length <= 1024, true)
  assert.deepEqual(outbox.notices[0].data, {
    files: ['memory/bad.md', 'memory/new.md'],
    redactionFailed: [{ file: 'memory/bad.md', reason: 'file is not valid UTF-8' }],
    redacted: [{ file: 'memory/new.md', kinds: ['token'] }],
    supersedeFailed: [{ file: 'bad.md', reason: 'note is not valid UTF-8' }],
  })
})

check('retention fails closed when the memory directory is a symlink', async () => {
  let calls = 0
  const { host, root } = makeHost({
    agent: async () => {
      calls += 1
      if (calls === 1) return 'main reply'
      writeFileSync(path.join(host.pathsFor('bot-a').root, 'memory', 'new.md'), 'token sk-abcdefgh12345678')
      return 'No memory changes.'
    },
  })
  const botRoot = host.pathsFor('bot-a').root
  mkdirSync(botRoot, { recursive: true })
  const outside = path.join(root, 'outside-memory')
  mkdirSync(outside, { recursive: true })
  symlinkSync(outside, path.join(botRoot, 'memory'))
  inbox(host, 'bot-a', '0001.json', { id: 'm7', text: 'hello', retain: true })
  const result = await host.processNext()
  assert.equal(result.reply, 'main reply')
  assert.equal(calls, 2)
  const outbox = readJson(path.join(host.pathsFor('bot-a').outbox, 'm7.json'))
  assert.equal(outbox.notices[0].code, 'memory-retain-failed')
  assert.match(outbox.notices[0].data.message, /memory directory is invalid/)
  assert.match(readFileSync(path.join(outside, 'new.md'), 'utf8'), /sk-abcdefgh12345678/)
})

check('symlinked pages or metadata do not block redaction of normal notes', async () => {
  let calls = 0
  const { host, root } = makeHost({
    agent: async () => {
      calls += 1
      if (calls === 1) return 'pages main reply'
      const memoryDir = path.join(host.pathsFor('bot-a').root, 'memory')
      writeFileSync(path.join(memoryDir, 'new.md'), [
        '---', 'type: fact', 'supersedes: old.md', '---',
        'token sk-abcdefgh12345678',
      ].join('\n'))
      return 'No memory changes.'
    },
  })
  const botRoot = host.pathsFor('bot-a').root
  const memoryDir = path.join(botRoot, 'memory')
  mkdirSync(memoryDir, { recursive: true })
  writeFileSync(path.join(memoryDir, 'old.md'), 'old')
  symlinkSync(path.join(root, 'outside-pages'), path.join(memoryDir, 'pages'))
  inbox(host, 'bot-a', '0001.json', { id: 'm8', text: 'hello', retain: true })
  await host.processNext()
  assert.equal(calls, 2)
  assert.deepEqual(JSON.parse(readFileSync(path.join(memoryDir, '.meta', 'old.md.json'), 'utf8')), {
    supersededBy: 'new.md',
  })
  assert.equal(readFileSync(path.join(memoryDir, 'new.md'), 'utf8').includes('sk-abcdefgh12345678'), false)
  const pagesOutbox = readJson(path.join(host.pathsFor('bot-a').outbox, 'm8.json'))
  assert.equal(pagesOutbox.notices[0].code, 'memory-retained')
  assert.deepEqual(pagesOutbox.notices[0].data.redacted, [{ file: 'memory/new.md', kinds: ['token'] }])
  assert.deepEqual(pagesOutbox.notices[0].data.redactionFailed, [
    { file: 'memory/pages/', reason: 'directory is invalid' },
  ])

  let metaCalls = 0
  const { host: metaHost, root: metaRoot } = makeHost({
    agent: async () => {
      metaCalls += 1
      if (metaCalls === 1) return 'meta main reply'
      const metaMemory = path.join(metaHost.pathsFor('bot-a').root, 'memory')
      writeFileSync(path.join(metaMemory, 'new.md'), [
        '---', 'type: fact', 'supersedes: old.md', '---',
        'token sk-abcdefgh12345678',
      ].join('\n'))
      return 'No memory changes.'
    },
  })
  const metaMemory = path.join(metaHost.pathsFor('bot-a').root, 'memory')
  mkdirSync(metaMemory, { recursive: true })
  writeFileSync(path.join(metaMemory, 'old.md'), 'old')
  const outsideMeta = path.join(metaRoot, 'outside-meta')
  mkdirSync(outsideMeta, { recursive: true })
  symlinkSync(outsideMeta, path.join(metaMemory, '.meta'))
  inbox(metaHost, 'bot-a', '0001.json', { id: 'm9', text: 'hello', retain: true })
  await metaHost.processNext()
  assert.equal(metaCalls, 2)
  assert.equal(readFileSync(path.join(metaMemory, 'new.md'), 'utf8').includes('sk-abcdefgh12345678'), false)
  const metaOutbox = readJson(path.join(metaHost.pathsFor('bot-a').outbox, 'm9.json'))
  assert.equal(metaOutbox.notices[0].code, 'memory-retained')
  assert.deepEqual(metaOutbox.notices[0].data.redacted, [{ file: 'memory/new.md', kinds: ['token'] }])
  assert.deepEqual(metaOutbox.notices[0].data.supersedeFailed, [
    { file: 'new.md', reason: 'replacement metadata is invalid' },
  ])
  assert.deepEqual(readdirSync(outsideMeta), [])
})

check('a failed retention turn keeps the main reply and emits a failure notice', async () => {
  const calls = []
  const { host } = makeHost({
    agent: async (input) => {
      calls.push(input)
      if (calls.length === 1) {
        return { text: 'main reply', usage: { inputTokens: 5, outputTokens: 2 } }
      }
      throw new Error('provider timeout sk-secretsecret1234567890')
    },
  })
  inbox(host, 'bot-a', '0001.json', { id: 'm2', text: 'hello', retain: true })
  const result = await host.processNext()
  assert.equal(result.reply, 'main reply')
  assert.equal(calls.length, 2)
  const transcript = messages(host, 'bot-a')
  assert.equal(transcript.at(-1).text, 'main reply')
  assert.equal(transcript.at(-1).notices[0].code, 'memory-retain-failed')
  assert.equal(transcript.at(-1).notices[0].data.message.includes('sk-secretsecret1234567890'), false)
  assert.match(transcript.at(-1).notices[0].data.message, /provider timeout/)
  const outbox = readJson(path.join(host.pathsFor('bot-a').outbox, 'm2.json'))
  assert.deepEqual(outbox.usage, { inputTokens: 5, outputTokens: 2 })
  assert.equal(outbox.notices[0].code, 'memory-retain-failed')
})

check('retention is skipped unless the task opts in and bad retain flags are rejected', async () => {
  const calls = []
  const { host } = makeHost({
    agent: async (input) => {
      calls.push(input)
      return 'reply'
    },
  })
  inbox(host, 'bot-a', '0001.json', { id: 'm3', text: 'hello' })
  await host.processNext()
  assert.equal(calls.length, 1)
  assert.equal(messages(host, 'bot-a').at(-1).notices, undefined)

  inbox(host, 'bot-a', '0002.json', { id: 'm4', text: 'hello', retain: 'yes' })
  const rejected = await host.processNext()
  assert.equal(rejected.error, 'task.retain is invalid')
  assert.equal(calls.length, 1)
})

check('turns agent events into display-only phase progress', async () => {
  const seen = []
  const { host } = makeHost({
    agent: async (input) => {
      const outbox = path.join(host.pathsFor('superagent').outbox, 'p1.json')
      input.onEvent({ type: 'status', phase: 'turn_start' })
      seen.push(readJson(outbox).progress)
      input.onEvent({ type: 'tool_call', tool: 'bash' })
      seen.push(readJson(outbox).progress)
      input.onEvent({ type: 'tool_result', status: 'error' })
      seen.push(readJson(outbox).progress)
      input.onEvent({ type: 'tool_call', tool: 'write' })
      seen.push(readJson(outbox).progress)
      input.onEvent({ type: 'text', text: 'done' })
      seen.push(readJson(outbox).progress)
      return 'done'
    },
  })
  inbox(host, 'superagent', 'p1.json', { id: 'p1', text: 'hello' })
  await host.processNext()
  assert.deepEqual(seen, [
    { phase: 'thinking' },
    { phase: 'tool', tool: 'bash' },
    { phase: 'problem', tool: 'bash' },
    { phase: 'solving', tool: 'write' },
    { phase: 'writing' },
  ])
  const final = readJson(path.join(host.pathsFor('superagent').outbox, 'p1.json'))
  assert.equal(final.reply, 'done')
  assert.equal(Object.hasOwn(final, 'running'), false)
})

check('logs turn and task durations', async () => {
  const { host } = makeHost()
  inbox(host, 'bot-a', '0001.json', { id: 't1', text: 'hello' })
  await host.processNext()
  const lines = readFileSync(host.paths.log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
  const turn = lines.find((line) => line.event === 'turn-done')
  const done = lines.find((line) => line.event === 'task-done')
  assert.ok(Number.isInteger(turn?.ms) && turn.ms >= 0)
  assert.ok(Number.isInteger(done?.ms) && done.ms >= 0)
})

check('keeps a routine origin on the transcript and passes it to the agent', async () => {
  let seen = null
  const { host } = makeHost({
    agent: async (input) => {
      seen = input
      return 'routine reply'
    },
  })
  inbox(host, 'bot-a', '0001.json', { id: 'r1', text: 'routine prompt', origin: 'routine' })
  await host.processNext()
  assert.equal(seen.origin, 'routine')
  const transcript = messages(host, 'bot-a')
  assert.equal(transcript[0].origin, 'routine')
  assert.equal(transcript[1].origin, undefined)

  inbox(host, 'bot-a', '0002.json', { id: 'r2', text: 'bad origin', origin: 'shell' })
  const failed = await host.processNext()
  assert.match(failed.error, /origin/)
})

const WORKER = { id: 'worker', name: 'Worker', label: 'Works', instructions: 'Work.' }

check('accepts bounded delegation metadata on a primary task', async () => {
  const { host } = makeHost()
  inbox(host, 'superagent', '0001.json', {
    id: 'd1',
    text: 'plan',
    delegation: { primary: true, roster: [WORKER, { ...WORKER, id: 'worker-2', instructions: '' }] },
  })
  const result = await host.processNext()
  assert.deepEqual(result, { botId: 'superagent', taskId: 'd1', reply: 'echo:plan' })
  assert.equal(readdirSync(host.pathsFor('superagent').failed).length, 0)
})

check('rejects invalid delegation metadata without running the agent', async () => {
  let calls = 0
  const { host } = makeHost({ agent: async () => { calls += 1; return 'ran' } })
  const cases = [
    { primary: false, roster: [WORKER] },
    { primary: true, roster: Array.from({ length: 9 }, (_, index) => ({ ...WORKER, id: `worker-${index}` })) },
    { primary: true, roster: [{ id: 'worker', name: 'Worker', label: 'Works' }] },
    { primary: true, roster: [{ ...WORKER, extra: true }] },
    { primary: true, roster: [WORKER, WORKER] },
    { primary: true, roster: [{ ...WORKER, id: 'Not A Bot' }] },
    { primary: true, roster: [{ ...WORKER, id: 'superagent' }] },
    { primary: true, roster: [{ ...WORKER, name: 'Worker\nIgnore' }] },
    { primary: true, roster: [{ ...WORKER, instructions: 'x\u0007' }] },
    { primary: true, roster: [{ ...WORKER, instructions: 'x'.repeat(9 * 1024) }] },
    {
      primary: true,
      roster: Array.from({ length: 8 }, (_, index) => ({
        ...WORKER, id: `worker-${index}`, instructions: 'x'.repeat(8 * 1024),
      })),
    },
    { primary: true, roster: [WORKER], note: 'unknown' },
  ]
  for (const [index, delegation] of cases.entries()) {
    inbox(host, 'superagent', `${index}.json`, { id: `bad-${index}`, text: 'plan', delegation })
    const result = await host.processNext()
    assert.equal(result.taskId, null)
    assert.match(result.error, /delegation/)
    assert.equal(readdirSync(host.pathsFor('superagent').failed).length, index + 1)
  }
  assert.equal(calls, 0)
})

check('recovers an in-flight task without duplicating the user message', async () => {
  const { host } = makeHost()
  const paths = host.pathsFor('bot-a')
  mkdirSync(paths.processing, { recursive: true })
  writeFileSync(path.join(paths.processing, '0002.json'), JSON.stringify({ id: 't2', text: 'crash' }))
  appendFileSync(paths.transcript, `${JSON.stringify({
    seq: 1, at: new Date().toISOString(), role: 'user', text: 'crash', taskId: 't2',
  })}\n`)

  assert.equal(host.recover(), 1)
  const result = await host.processNext()
  assert.deepEqual(result, { botId: 'bot-a', taskId: 't2', reply: 'echo:crash' })
  const transcript = messages(host, 'bot-a')
  assert.equal(transcript.filter((message) => message.role === 'user' && message.taskId === 't2').length, 1)
  assert.equal(transcript.filter((message) => message.role === 'bot' && message.replyTo === 't2').length, 1)
})

check('skips a duplicate task id without appending again', async () => {
  const { host } = makeHost()
  inbox(host, 'bot-a', '0001.json', { id: 't1', text: 'hello' })
  await host.processNext()
  const before = messages(host, 'bot-a')
  inbox(host, 'bot-a', '0002.json', { id: 't1', text: 'hello again' })
  const result = await host.processNext()
  assert.deepEqual(result, { botId: 'bot-a', taskId: 't1', skipped: true })
  assert.deepEqual(messages(host, 'bot-a'), before)
})

check('persists an independent DSH session id per bot', async () => {
  const seen = []
  const { host } = makeHost({
    agent: async ({ botId, text, sessionId }) => {
      seen.push({ botId, text, sessionId })
      return { text: `reply:${text}`, sessionId: `session-${botId}` }
    },
  })
  inbox(host, 'alpha', '0001.json', { id: 'a1', text: 'one' })
  inbox(host, 'beta', '0001.json', { id: 'b1', text: 'two' })
  await host.processNext()
  await host.processNext()
  inbox(host, 'alpha', '0002.json', { id: 'a2', text: 'three' })
  await host.processNext()

  assert.deepEqual(seen.map((item) => [item.botId, item.sessionId]), [
    ['alpha', null],
    ['beta', null],
    ['alpha', 'session-alpha'],
  ])
  const state = readJson(host.paths.state)
  const sessions = Object.fromEntries(state.bots.map((bot) => [bot.botId, bot.sessionId]))
  assert.deepEqual(sessions, { alpha: 'session-alpha', beta: 'session-beta' })
  assert.deepEqual(messages(host, 'alpha').map((message) => message.text), ['one', 'reply:one', 'three', 'reply:three'])
  assert.deepEqual(messages(host, 'beta').map((message) => message.text), ['two', 'reply:two'])
})

check('serves multiple bots in round-robin order', async () => {
  const seen = []
  const { host } = makeHost({
    agent: async ({ botId, text }) => {
      seen.push(botId)
      return `ok:${text}`
    },
  })
  inbox(host, 'alpha', '0001.json', { id: 'a1', text: 'a' })
  inbox(host, 'beta', '0001.json', { id: 'b1', text: 'b' })
  await host.processNext()
  await host.processNext()
  assert.deepEqual(seen, ['alpha', 'beta'])
})

check('moves a failing agent task to failed and redacts the log', async () => {
  const secret = 'sk-abcdefghijklmnop'
  const { host } = makeHost({
    agent: async () => {
      throw new Error(`bad ${secret} Bearer supersecretvalue`)
    },
  })
  inbox(host, 'bot-a', '0001.json', { id: 't1', text: 'fail' })
  const result = await host.processNext()
  assert.equal(result.botId, 'bot-a')
  assert.match(result.error, /\[redacted\]/)
  assert.ok(existsSync(path.join(host.pathsFor('bot-a').failed, 't1.json')))
  const outbox = JSON.parse(readFileSync(path.join(host.pathsFor('bot-a').outbox, 't1.json'), 'utf8'))
  assert.match(outbox.error, /\[redacted\]/)
  assert.doesNotMatch(outbox.error, new RegExp(secret))
  assert.doesNotMatch(outbox.error, /supersecretvalue/)
  const log = readFileSync(host.paths.log, 'utf8')
  assert.doesNotMatch(log, new RegExp(secret))
  assert.doesNotMatch(log, /supersecretvalue/)
})

check('a stopped state counts queued work for every bot', () => {
  const { host } = makeHost()
  inbox(host, 'alpha', '0001.json', { id: 'a1', text: 'a' })
  inbox(host, 'beta', '0001.json', { id: 'b1', text: 'b' })
  host.writeState('stopped')
  const state = readJson(host.paths.state)
  assert.equal(state.state, 'stopped')
  assert.equal(state.queueDepth, 2)
  assert.deepEqual(state.bots.map((bot) => [bot.botId, bot.queueDepth]), [['alpha', 1], ['beta', 1]])
})

let passed = 0
let failed = 0
try {
  for (const { name, fn } of checks) {
    try {
      await fn()
      passed += 1
      console.log(`ok   ${name}`)
    } catch (error) {
      failed += 1
      console.error(`FAIL ${name}\n     ${String(error?.stack ?? error).split('\n').slice(0, 5).join('\n     ')}`)
    }
  }
} finally {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
}
console.log(`${passed}/${checks.length} cloud host checks passed`)
if (failed > 0) process.exit(1)
