/**
 * Recent receipt checks. The client is one self-contained browser file, so the
 * pure helpers are extracted and executed here rather than regex-matched.
 *
 *   node test/receipts.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const client = readFileSync(path.join(root, 'client.js'), 'utf8')

function functionSource(name) {
  const start = client.indexOf(`function ${name}(`)
  assert.notEqual(start, -1, `missing ${name}`)
  const signatureEnd = client.indexOf(') {', start)
  assert.notEqual(signatureEnd, -1, `missing body for ${name}`)
  const body = signatureEnd + 2
  let depth = 0
  let quote = null
  let escaped = false
  for (let index = body; index < client.length; index += 1) {
    const char = client[index]
    if (quote !== null) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char
      continue
    }
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return client.slice(start, index + 1)
    }
  }
  throw new Error(`unterminated ${name}`)
}

const source = ['receiptTitleOf', 'receiptTimeOf', 'chronological', 'recentReceipts']
  .map(functionSource)
  .join('\n')
const { receiptTitleOf, receiptTimeOf, chronological, recentReceipts } = new Function(
  `${source}\nreturn { receiptTitleOf, receiptTimeOf, chronological, recentReceipts }`,
)()
const appendSessionError = new Function(
  'snippetOf', 'uid', 'clock',
  `${functionSource('appendSessionError')}\nreturn appendSessionError`,
)(
  (value) => String(value).slice(0, 48),
  (prefix) => `${prefix}-test`,
  () => '12:00',
)

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('sorts history and optimistic messages before taking the latest three', () => {
  const receipts = recentReceipts({
    source: 'real',
    messages: [
      { kind: 'bot', text: 'LATEST', at: '2026-12-13T12:00:00.000Z' },
      { kind: 'bot', text: 'OLDER', at: '2026-12-13T10:00:00.000Z' },
      { kind: 'bot', text: 'MIDDLE', at: '2026-12-13T11:00:00.000Z' },
      { kind: 'bot', text: 'OLDEST', at: '2026-12-13T09:00:00.000Z' },
    ],
  })
  assert.deepEqual(receipts.map((receipt) => receipt.title), ['LATEST', 'MIDDLE', 'OLDER'])
})

check('includes failed turns and marks them as failed', () => {
  const receipts = recentReceipts({
    source: 'real',
    messages: [
      { kind: 'bot', text: 'DONE', at: '2026-12-13T10:00:00.000Z' },
      { kind: 'error', text: 'FAILED_TURN', at: '2026-12-13T11:00:00.000Z' },
    ],
  })
  assert.deepEqual(receipts.map((receipt) => receipt.stateKey), ['receipt.failed', 'receipt.done'])
})

check('local errors carry a timestamp', () => {
  const next = appendSessionError({ messages: [] }, 'failed to send', 'E_SEND')
  const entry = next.messages.at(-1)
  assert.equal(entry.kind, 'error')
  assert.equal(entry.code, 'E_SEND')
  assert.match(entry.at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  assert.equal(Number.isNaN(Date.parse(entry.at)), false)
})

check('an older local error does not displace newer replies', () => {
  const receipts = recentReceipts({
    source: 'real',
    messages: [
      { kind: 'error', text: 'SEND_FAILED', at: '2026-12-13T08:00:00.000Z' },
      { kind: 'bot', text: 'OLD', at: '2026-12-13T09:00:00.000Z' },
      { kind: 'bot', text: 'MIDDLE', at: '2026-12-13T10:00:00.000Z' },
      { kind: 'bot', text: 'NEWEST', at: '2026-12-13T11:00:00.000Z' },
    ],
  })
  assert.deepEqual(receipts.map((receipt) => receipt.title), ['NEWEST', 'MIDDLE', 'OLD'])
})

check('strips common Markdown and uses the first non-empty line', () => {
  assert.equal(
    receiptTitleOf('**Bold** [link](https://example.com) `code`'),
    'Bold link code',
  )
  assert.equal(receiptTitleOf('- item'), 'item')
  assert.equal(receiptTitleOf('# Heading'), 'Heading')
  assert.equal(receiptTitleOf('\n\nfirst line\nsecond line'), 'first line')
})

check('formats a date and does not turn an invalid timestamp into now', () => {
  assert.match(receiptTimeOf('2026-12-13T10:00:00.000Z'), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
  assert.equal(receiptTimeOf('not-a-date'), '')
  assert.equal(receiptTimeOf(undefined), '')
})

check('chronological orders timed entries and keeps untimed entries last', () => {
  const entries = [
    { id: 'local', at: '2026-12-13T12:00:00.000Z' },
    { id: 'old', at: '2026-12-13T10:00:00.000Z' },
    { id: 'mid', at: '2026-12-13T11:00:00.000Z' },
    { id: 'approval' },
  ]
  assert.deepEqual(chronological(entries).map((entry) => entry.id), ['old', 'mid', 'local', 'approval'])
})

check('demo bots keep their scripted receipts', () => {
  const receipts = [{ titleKey: 'sample.nora.r1', stateKey: 'receipt.ready', metaKey: 'sample.nora.r1meta' }]
  assert.equal(recentReceipts({ source: 'demo', receipts }), receipts)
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
console.log(`${passed}/${checks.length} receipt checks passed`)
if (failed > 0) process.exit(1)
