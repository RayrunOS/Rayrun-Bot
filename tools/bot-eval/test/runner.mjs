/**
 * Fake-layer eval runner checks. No model, network or Rayrun.
 *
 *   node tools/bot-eval/test/runner.mjs
 */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { runSuite, validateSuite } from '../run.mjs'
import { evaluateReply, summarizeResults } from '../live-memory.mjs'

const checks = []
const check = (name, fn) => checks.push({ name, fn })

function suite(id, { content = 'ok', expected = 'ok' } = {}) {
  return {
    id,
    version: 1,
    prompt: 'Write library/result.txt.',
    reply: 'Wrote library/result.txt.',
    async fake({ workspace }) {
      const library = path.join(workspace, 'library')
      mkdirSync(library, { recursive: true })
      writeFileSync(path.join(library, 'result.txt'), content)
    },
    expect: {
      files: ['library/result.txt'],
      contains: { 'library/result.txt': [expected] },
      replyIncludes: ['Wrote'],
      maxApprovals: 0,
    },
    runs: 2,
  }
}

check('a passing fake suite reports pass@1 and per-check results', async () => {
  const summary = await runSuite(suite('fake-pass'), { runs: 2 })
  assert.equal(summary.runs, 2)
  assert.equal(summary.passed, 2)
  assert.equal(summary.passAt1, 1)
  assert.equal(summary.results[0].checks.every((item) => item.ok), true)
  assert.equal(summary.results[0].fake, true)
})

check('a failing artifact check fails the run without throwing', async () => {
  const summary = await runSuite(suite('fake-fail', { content: 'other', expected: 'expected' }), { runs: 1 })
  assert.equal(summary.passed, 0)
  assert.equal(summary.results[0].verdict, 'fail')
  assert.equal(summary.results[0].checks.some((item) => item.ok === false), true)
})

check('suite validation rejects missing fields and invalid run counts', async () => {
  assert.throws(() => validateSuite({ id: 'x', version: 1, prompt: 'p' }), /fake function/)
  assert.throws(() => validateSuite({ id: 'x', version: 1, fake() {}, prompt: '' }), /prompt/)
  await assert.rejects(() => runSuite(suite('fake-runs'), { runs: 0 }), /runs/)
})

check('artifact paths cannot escape the workspace', async () => {
  const bad = suite('fake-escape')
  bad.expect = { files: ['../outside.txt'] }
  const summary = await runSuite(bad, { runs: 1 })
  assert.equal(summary.passed, 0)
  assert.match(summary.results[0].checks[0].detail, /escapes the workspace/)
})

check('memory recall fake suites pass and record baseline metrics', async () => {
  const ids = [
    'memory-preference-v1',
    'memory-stale-supersede-v1',
    'memory-conflict-v1',
    'memory-correction-v1',
    'memory-unavailable-v1',
  ]
  for (const id of ids) {
    const suiteModule = await import(new URL(`../../../evals/suites/${id}.mjs`, import.meta.url))
    const summary = await runSuite(suiteModule.default, { runs: 1 })
    assert.equal(summary.passed, 1, `${id}: ${JSON.stringify(summary.results[0]?.checks?.filter((item) => !item.ok))}`)
    assert.equal(summary.results[0].fake, true)
  }
})

check('live memory reply checks are case-insensitive and catch forbidden values', () => {
  const ok = evaluateReply('  OBSIDIAN-BLUE ', { includes: ['obsidian-blue'], forbidden: ['light-mode'] })
  assert.deepEqual(ok, { ok: true, missing: [], forbiddenFound: [] })
  const failed = evaluateReply('light-mode and us-east', { includes: ['eu-central'], forbidden: ['us-east'] })
  assert.equal(failed.ok, false)
  assert.deepEqual(failed.missing, ['eu-central'])
  assert.deepEqual(failed.forbiddenFound, ['us-east'])
})

check('live memory summary reports pass^k and latency/token distributions', () => {
  const make = (scenario, run, ok, wall, input, output) => ({
    scenario,
    run,
    verdict: { ok },
    approvals: 0,
    sendRpcMs: 10,
    turnWallMs: wall,
    messageLatencyMs: wall - 5,
    recallEstimate: { status: 'ok', blockBytes: 400, estimatedTokens: 100 },
    usage: { inputTokens: input, outputTokens: output, totalTokens: input + output, cacheReadTokens: 0 },
  })
  const summary = summarizeResults([
    make('preference', 1, true, 100, 10, 5),
    make('preference', 2, false, 200, 20, 5),
    make('preference', 3, true, 300, 30, 5),
    make('unknown', 1, true, 50, 7, 3),
  ])
  assert.equal(summary.runs, 4)
  assert.equal(summary.passed, 3)
  assert.equal(summary.passPowK, false)
  assert.equal(summary.scenarios.preference.runs, 3)
  assert.equal(summary.scenarios.preference.passed, 2)
  assert.equal(summary.scenarios.preference.passPowK, false)
  assert.equal(summary.scenarios.preference.metrics.turnWallMs.p50, 200)
  assert.equal(summary.scenarios.preference.metrics.turnWallMs.p95, 300)
  assert.equal(summary.scenarios.preference.metrics.totalTokens.p50, 25)
  assert.equal(summary.scenarios.preference.metrics.totalTokens.p95, 35)
  assert.equal(summary.scenarios.unknown.passPowK, true)
  assert.equal(summary.scenarios.unknown.metrics.turnWallMs.p50, 50)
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
console.log(`${checks.length - failed}/${checks.length} bot eval runner checks passed`)
if (failed) process.exitCode = 1
