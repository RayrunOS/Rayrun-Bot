/**
 * Fake-layer eval runner checks. No model, network or Rayrun.
 *
 *   node tools/bot-eval/test/runner.mjs
 */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { runSuite, validateSuite } from '../run.mjs'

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
