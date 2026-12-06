/**
 * Fake-layer bot eval runner.
 *
 *   node tools/bot-eval/run.mjs --suite weekly-digest-v1 [--runs 1] [--json]
 *
 * This is a harness smoke, not a capability claim: the suite supplies a fake
 * actor that writes deterministic artifacts. Local DSH and cloud layers need
 * real credentials/models and are deliberately not implemented here.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { openApprovalStore } from '../../packages/dsh-rayrun-bots/lib/approvals.js'
import { openBotStore } from '../../packages/dsh-rayrun-bots/lib/bots.js'
import { openSessionRunner } from '../../packages/dsh-rayrun-bots/lib/sessions.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..', '..')
const suitesDir = path.join(repoRoot, 'evals', 'suites')

function fail(message) {
  throw new Error(message)
}

export function validateSuite(suite) {
  if (!suite || typeof suite !== 'object' || Array.isArray(suite)) fail('suite must be an object.')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(String(suite.id ?? ''))) fail('suite.id is invalid.')
  if (!Number.isInteger(suite.version) || suite.version < 1) fail('suite.version must be a positive integer.')
  if (typeof suite.prompt !== 'string' || suite.prompt.trim() === '') fail('suite.prompt is required.')
  if (typeof suite.fake !== 'function') fail('a fake-layer suite needs a fake function.')
  const expect = suite.expect
  if (!expect || typeof expect !== 'object') fail('suite.expect is required.')
  for (const key of ['files', 'replyIncludes']) {
    if (expect[key] !== undefined && (!Array.isArray(expect[key]) || expect[key].some((item) => typeof item !== 'string'))) {
      fail(`suite.expect.${key} must be a string array.`)
    }
  }
  if (expect.contains !== undefined) {
    if (!expect.contains || typeof expect.contains !== 'object' || Array.isArray(expect.contains)) {
      fail('suite.expect.contains must be an object.')
    }
    for (const [file, needles] of Object.entries(expect.contains)) {
      if (typeof file !== 'string' || !Array.isArray(needles) || needles.some((item) => typeof item !== 'string')) {
        fail('suite.expect.contains values must be string arrays.')
      }
    }
  }
  if (expect.maxApprovals !== undefined && (!Number.isInteger(expect.maxApprovals) || expect.maxApprovals < 0)) {
    fail('suite.expect.maxApprovals must be a non-negative integer.')
  }
  return suite
}

function workspacePath(workspace, relative) {
  const target = path.resolve(workspace, relative)
  if (target !== workspace && !target.startsWith(`${workspace}${path.sep}`)) {
    fail(`artifact path escapes the workspace: ${relative}`)
  }
  return target
}

function readArtifact(workspace, relative) {
  const file = workspacePath(workspace, relative)
  if (!existsSync(file) || !statSync(file).isFile()) fail(`missing artifact: ${relative}`)
  return readFileSync(file, 'utf8')
}

export function checkArtifacts({ workspace, reply, approvals, expect }) {
  const checks = []
  const add = (id, ok, detail = '') => checks.push({ id, ok, detail })
  for (const relative of expect.files ?? []) {
    try {
      const text = readArtifact(workspace, relative)
      add(`file:${relative}`, text.length > 0, text.length > 0 ? '' : 'empty')
    } catch (error) {
      add(`file:${relative}`, false, String(error?.message ?? error))
    }
  }
  for (const [relative, needles] of Object.entries(expect.contains ?? {})) {
    let text = ''
    try {
      text = readArtifact(workspace, relative)
    } catch (error) {
      add(`contains:${relative}`, false, String(error?.message ?? error))
      continue
    }
    for (const needle of needles) add(`contains:${relative}:${needle}`, text.includes(needle))
  }
  for (const needle of expect.replyIncludes ?? []) {
    add(`reply:${needle}`, String(reply ?? '').includes(needle))
  }
  if (expect.maxApprovals !== undefined) {
    add('approvals:max', approvals.length <= expect.maxApprovals, `${approvals.length} > ${expect.maxApprovals}`)
  }
  return { ok: checks.every((item) => item.ok), checks }
}

async function runOne(suite, runId) {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bot-eval-'))
  try {
    const bots = openBotStore(root)
    const bot = bots.create({
      name: `Eval ${suite.id}`,
      label: 'Runs one fake evaluation suite',
      instructions: suite.instructions ?? 'Follow the evaluation task.',
    })
    const workspace = path.join(root, 'bots', bot.id, 'workspace')
    mkdirSync(workspace, { recursive: true })
    const runtime = {
      contract: 1,
      name: 'fake-eval',
      available: true,
      async run({ text }) {
        await suite.fake({ workspace, prompt: text, bot })
        return { text: suite.reply ?? 'done' }
      },
    }
    const runner = openSessionRunner({ stateRoot: root, runtime, getBot: bots.get })
    const started = Date.now()
    runner.send(bot.id, suite.prompt)
    await runner.settled(bot.id)
    const status = runner.status(bot.id)
    const messages = runner.history(bot.id).messages
    const reply = messages.filter((message) => message.role === 'bot').at(-1)?.text ?? ''
    const approvals = openApprovalStore(root).list(bot.id)
    const result = checkArtifacts({ workspace, reply, approvals, expect: suite.expect })
    return {
      runId,
      suite: { id: suite.id, version: suite.version },
      fake: true,
      botId: bot.id,
      verdict: result.ok ? 'pass' : 'fail',
      checks: result.checks,
      approvals: approvals.length,
      metrics: { wallClockMs: Date.now() - started, turns: messages.filter((message) => message.role === 'user').length },
      reply,
      status,
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

export async function runSuite(suite, { runs = suite.runs ?? 1 } = {}) {
  validateSuite(suite)
  if (!Number.isInteger(runs) || runs < 1 || runs > 10) fail('runs must be 1..10.')
  const results = []
  for (let index = 0; index < runs; index += 1) {
    results.push(await runOne(suite, `${Date.now()}-${index + 1}`))
  }
  const passed = results.filter((result) => result.verdict === 'pass').length
  return {
    suite: { id: suite.id, version: suite.version },
    runs: results.length,
    passed,
    passAt1: results.length ? results.filter((result) => result.verdict === 'pass').length / results.length : 0,
    results,
  }
}

async function loadSuite(id) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(String(id ?? ''))) fail('suite id is invalid.')
  const file = path.join(suitesDir, `${id}.mjs`)
  if (!existsSync(file)) fail(`suite not found: ${file}`)
  return (await import(pathToFileURL(file).href)).default
}

async function main() {
  let parsed
  try {
    parsed = parseArgs({
      options: {
        suite: { type: 'string' },
        runs: { type: 'string' },
        json: { type: 'boolean', default: false },
      },
      allowPositionals: false,
    })
  } catch (error) {
    console.error(error.message)
    process.exit(2)
  }
  const { values } = parsed
  if (!values.suite) {
    console.error('usage: node tools/bot-eval/run.mjs --suite <id> [--runs 1] [--json]')
    process.exit(2)
  }
  const runs = values.runs === undefined ? undefined : Number(values.runs)
  const summary = await runSuite(await loadSuite(values.suite), { runs })
  if (values.json) {
    console.log(JSON.stringify(summary, null, 2))
  } else {
    for (const result of summary.results) {
      console.log(`${result.verdict === 'pass' ? 'ok  ' : 'FAIL'} ${result.runId} (${result.checks.filter((check) => check.ok).length}/${result.checks.length} checks)`)
      for (const check of result.checks.filter((item) => !item.ok)) {
        console.log(`     ${check.id}${check.detail ? `: ${check.detail}` : ''}`)
      }
    }
    console.log(`${summary.passed}/${summary.runs} eval runs passed (fake layer; not a capability claim)`)
  }
  if (summary.passed !== summary.runs) process.exitCode = 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(here, 'run.mjs')) {
  main().catch((error) => {
    console.error(String(error?.message ?? error))
    process.exit(1)
  })
}
