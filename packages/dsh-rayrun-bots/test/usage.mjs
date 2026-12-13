/**
 * Token usage normalization checks.
 *
 *   node test/usage.mjs
 */
import assert from 'node:assert/strict'
import { normalizeUsage, usageTotal } from '../lib/usage.js'

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('keeps the documented DSH token fields and drops unknown fields', () => {
  assert.deepEqual(normalizeUsage({
    inputTokens: 5,
    outputTokens: 2,
    cacheReadTokens: 3,
    cacheWriteTokens: 1,
    reasoningTokens: 1,
    ignored: 99,
  }), {
    inputTokens: 5,
    outputTokens: 2,
    cacheReadTokens: 3,
    cacheWriteTokens: 1,
    reasoningTokens: 1,
  })
})

check('requires non-negative safe input and output counts', () => {
  assert.equal(normalizeUsage(null), null)
  assert.equal(normalizeUsage({ totalTokens: 7 }), null)
  assert.equal(normalizeUsage({ inputTokens: 5 }), null)
  assert.equal(normalizeUsage({ inputTokens: -1, outputTokens: 2 }), null)
  assert.equal(normalizeUsage({ inputTokens: 1.5, outputTokens: 2 }), null)
  assert.equal(normalizeUsage({ inputTokens: 5, outputTokens: 2, cacheReadTokens: -1 }), null)
})

check('prefers totalTokens and otherwise sums disjoint counts', () => {
  assert.equal(usageTotal({ inputTokens: 5, outputTokens: 2, totalTokens: 7 }), 7)
  assert.equal(usageTotal({ inputTokens: 5, outputTokens: 2 }), 7)
  assert.equal(usageTotal({ inputTokens: 5, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 1 }), 11)
  assert.equal(usageTotal({ inputTokens: 5, outputTokens: 2, reasoningTokens: 1 }), 7)
  assert.equal(usageTotal({ totalTokens: 7 }), 0)
})

let passed = 0
let failed = 0
for (const { name, fn } of checks) {
  try {
    fn()
    passed += 1
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}\n     ${String(error?.stack ?? error).split('\n').slice(0, 5).join('\n     ')}`)
  }
}
console.log(`${passed}/${checks.length} usage checks passed`)
if (failed > 0) process.exit(1)
