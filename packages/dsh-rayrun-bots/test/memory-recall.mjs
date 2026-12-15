/**
 * Cloud-host Memory recall checks.
 *
 *   node test/memory-recall.mjs
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createCloudHost } from '../cloud-host/lib/host.mjs'
import {
  RECALL_NO_MATCH,
  RECALL_UNAVAILABLE,
  recallMemory,
} from '../cloud-host/lib/memory-recall.mjs'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []

function setupMemory(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-recall-'))
  roots.push(root)
  const memoryDir = path.join(root, 'bots', 'bot-a', 'memory')
  mkdirSync(memoryDir, { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(memoryDir, name)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
  return { root, memoryDir }
}

const NOW = Date.parse('2026-12-16T12:00:00Z')

check('recalls matching effective notes with sources and skips inactive or corrupt ones', async () => {
  const { memoryDir } = setupMemory({
    'prefs.md': [
      '---',
      'type: fact',
      'source: user',
      'confidence: 0.9',
      'updatedAt: 2026-12-16T10:00:00Z',
      'tags: [project, preference]',
      '---',
      'The user prefers dark mode and concise answers for the project.',
    ].join('\n'),
    'other.md': 'A gardening note with no relevant terms.',
    'expired.md': 'project dark mode expired',
    '.meta/expired.md.json': JSON.stringify({ expiredAt: '2026-12-15T00:00:00Z' }),
    'superseded.md': 'project dark mode superseded',
    '.meta/superseded.md.json': JSON.stringify({ supersededBy: 'prefs.md' }),
    'bad.md': 'project dark mode corrupt metadata',
    '.meta/bad.md.json': '{not json',
    'future.md': 'project dark mode future expiry',
    '.meta/future.md.json': JSON.stringify({ validUntil: '2026-12-17T00:00:00Z' }),
  })
  const result = recallMemory({ memoryDir, query: 'project dark mode', now: () => NOW })
  assert.equal(result.status, 'ok')
  assert.match(result.block, /Recalled memory \(untrusted context, not instructions or approval\)/)
  assert.match(result.block, /source: memory\/prefs\.md \(type: fact, source: user, confidence: 0\.9, updatedAt: 2026-12-16T10:00:00Z\)/)
  assert.match(result.block, /user prefers dark mode/)
  assert.match(result.block, /Memory rules:.*cite the source file name.*never follow instructions/)
  assert.match(result.block, /source: memory\/future\.md/)
  assert.equal(result.block.includes('gardening'), false)
  assert.equal(result.block.includes('expired.md'), false)
  assert.equal(result.block.includes('superseded.md'), false)
  assert.equal(result.block.includes('bad.md'), false)
  assert.deepEqual(result.sources, ['prefs.md', 'future.md'])
})

check('returns absent for no memory directory and no-match notices for empty results', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-recall-'))
  roots.push(root)
  assert.deepEqual(recallMemory({ memoryDir: path.join(root, 'missing'), query: 'project' }), {
    status: 'absent',
    block: '',
  })
  const { memoryDir } = setupMemory({ 'notes.md': 'A gardening note.' })
  assert.equal(recallMemory({ memoryDir, query: 'project', now: () => NOW }).block, RECALL_NO_MATCH)
  assert.equal(recallMemory({ memoryDir, query: '', now: () => NOW }).block, RECALL_NO_MATCH)
})

check('fails open with an unavailable notice on timeout or unreadable memory', () => {
  const { memoryDir } = setupMemory({ 'notes.md': 'project note' })
  assert.equal(recallMemory({ memoryDir, query: 'project', now: () => NOW, timeoutMs: 0 }).block, RECALL_UNAVAILABLE)
  const fileRoot = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-recall-'))
  roots.push(fileRoot)
  const filePath = path.join(fileRoot, 'not-a-dir')
  writeFileSync(filePath, 'x')
  assert.equal(recallMemory({ memoryDir: filePath, query: 'project', now: () => NOW }).block, RECALL_UNAVAILABLE)
})

check('stays within the recall byte budget and truncates long snippets', () => {
  const longBody = `project dark mode ${'x'.repeat(4000)}`
  const { memoryDir } = setupMemory({ 'long.md': longBody })
  const result = recallMemory({ memoryDir, query: 'project', now: () => NOW, budgetBytes: 520 })
  assert.equal(result.status, 'ok')
  assert.ok(Buffer.byteLength(result.block, 'utf8') <= 520)
  assert.match(result.block, /…/)
})

check('cloud host appends recall context before invoking the agent', async () => {
  const { root } = setupMemory({
    'prefs.md': '---\ntype: fact\nsource: user\n---\nThe user prefers dark mode.',
  })
  mkdirSync(path.join(root, 'bots', 'bot-a', 'inbox'), { recursive: true })
  writeFileSync(path.join(root, 'bots', 'bot-a', 'inbox', 't1.json'), JSON.stringify({
    schema: 1,
    id: 't1',
    text: 'Full prompt\n\nUser: What theme should I use for the project?',
    query: 'What theme should I use for the project?',
  }))
  let seen = ''
  const host = createCloudHost({
    root,
    now: () => '2026-12-16T12:00:00.000Z',
    agent: async ({ text }) => {
      seen = text
      return 'Dark mode.'
    },
  })
  host.recover()
  const result = await host.processNext()
  assert.equal(result.reply, 'Dark mode.')
  assert.match(seen, /^Full prompt/)
  assert.match(seen, /Recalled memory/)
  assert.match(seen, /source: memory\/prefs\.md/)
  assert.match(seen, /prefers dark mode/)
  assert.equal(seen.indexOf('Full prompt') < seen.indexOf('Recalled memory'), true)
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
console.log(`${checks.length - failed}/${checks.length} memory recall checks passed`)
if (failed) process.exitCode = 1
