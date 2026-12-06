/**
 * Cross-surface secret canary checks.
 *
 * One canary is injected into a session failure, an approval execution failure
 * and a cloud-host failure. Every file written under the run root must be free
 * of it; the visible error text must be redacted instead.
 *
 *   node test/secret-canary.mjs
 */
import assert from 'node:assert/strict'
import {
  mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { openApprovalStore } from '../lib/approvals.js'
import { createApprovalActionExecutor } from '../lib/approval-actions.js'
import { openApprovalExecutor } from '../lib/approval-executor.js'
import { openBotStore } from '../lib/bots.js'
import { ERROR_CODES } from '../lib/errors.js'
import { openSessionRunner } from '../lib/sessions.js'
import { createCloudHost } from '../cloud-host/lib/host.mjs'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []
const CANARY = 'sk-canary0123456789abcdefghijklmnop'

function setup(prefix) {
  const root = mkdtempSync(path.join(tmpdir(), `rayrun-bots-${prefix}-`))
  roots.push(root)
  return root
}

function filesUnder(root, directory = root) {
  const found = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) found.push(...filesUnder(root, full))
    else if (entry.isFile()) found.push(full)
  }
  return found
}

function assertNoCanary(root) {
  for (const file of filesUnder(root)) {
    const text = readFileSync(file, 'utf8')
    assert.doesNotMatch(text, new RegExp(CANARY), path.relative(root, file))
  }
}

check('a session failure never persists the provider canary', async () => {
  const root = setup('canary-session')
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Canary Bot', label: 'Fails safely', instructions: 'Fail.' })
  const runtime = {
    contract: 1,
    name: 'fake',
    available: true,
    async run() {
      const error = new Error(`provider rejected Bearer ${CANARY}`)
      error.code = ERROR_CODES.tokenRequired
      throw error
    },
  }
  const runner = openSessionRunner({ stateRoot: root, runtime, getBot: bots.get })
  runner.send(bot.id, 'hello')
  await runner.settled(bot.id)
  assert.equal(runner.status(bot.id).state, 'failed')
  const system = runner.history(bot.id).messages.at(-1)
  assert.match(system.text, /\[redacted\]/)
  assert.doesNotMatch(system.text, new RegExp(CANARY))
  assertNoCanary(root)
})

check('an approval execution failure never persists the canary', async () => {
  const root = setup('canary-approval')
  const bots = openBotStore(root)
  const bot = bots.create({ name: 'Canary Watch', label: 'Watches' })
  const store = openApprovalStore(root)
  const created = store.createRequest({
    botId: bot.id,
    actionId: 'act-canary',
    action: { kind: 'rayrun.machine.stop', machine: 'box' },
    risk: ['outside'],
    origin: 'chat',
  })
  store.decide(bot.id, created.id, 'approve')
  const rpc = {
    async call(action) {
      if (action === 'overview') return { ok: true, machines: [{ id: 'box-id', name: 'box', status: 'Running' }] }
      const error = new Error(`machine action failed with Bearer ${CANARY}`)
      error.code = ERROR_CODES.internal
      throw error
    },
  }
  const executor = openApprovalExecutor({
    stateRoot: root,
    execute: createApprovalActionExecutor({ rpc }),
  })
  const result = await executor.run(bot.id, created.id)
  assert.equal(result.state, 'failed')
  assert.ok(result.error)
  assert.doesNotMatch(result.error, new RegExp(CANARY))
  assertNoCanary(root)
})

check('a cloud-host failure never persists the canary', async () => {
  const root = setup('canary-cloud')
  const host = createCloudHost({
    root,
    logPath: path.join(root, 'host.log'),
    credentialPresent: true,
    agent: async () => {
      throw new Error(`agent failed with Bearer ${CANARY}`)
    },
  })
  host.recover()
  const paths = host.pathsFor('bot-a')
  mkdirSync(paths.inbox, { recursive: true })
  writeFileSync(path.join(paths.inbox, '0001.json'), JSON.stringify({ id: 't1', text: 'fail' }))
  const result = await host.processNext()
  assert.equal(result.botId, 'bot-a')
  assert.match(result.error, /\[redacted\]/)
  assert.doesNotMatch(result.error, new RegExp(CANARY))
  assertNoCanary(root)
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
console.log(`${checks.length - failed}/${checks.length} secret canary checks passed`)
if (failed) process.exitCode = 1
