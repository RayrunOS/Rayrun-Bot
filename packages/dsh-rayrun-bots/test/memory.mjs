/**
 * Per-bot Memory service checks.
 *
 *   node test/memory.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { LIBRARY_MAX_READ_BYTES } from '../lib/library.js'
import { createMemoryService, memoryPath } from '../lib/memory.js'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []

function setup({ list, download, sidecar, now } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-memory-'))
  roots.push(root)
  const calls = []
  const tool = {
    async execute(args) {
      calls.push(args)
      if (args.action === 'list') {
        if (list !== undefined) return list(args)
        return '- notes.md  12 B\n- prefs.txt  22 B\nd nested'
      }
      if (args.action === 'download') {
        if (args.path.includes('/.meta/')) {
          if (sidecar !== undefined) return sidecar(args)
          const error = new Error('file not found')
          error.status = 404
          throw error
        }
        if (download !== undefined) return download(args)
        writeFileSync(args.local_path, 'remember this')
        return 'Downloaded 13 B.'
      }
      throw new Error(`unexpected action: ${args.action}`)
    },
  }
  const service = createMemoryService({
    stateRoot: root,
    getComputer: () => 'box',
    getTools: () => ({ get: (name) => (name === 'rayrun_files' ? tool : undefined) }),
    ...(now === undefined ? {} : { now }),
  })
  return { root, service, calls, tool }
}

function fileDownload(content) {
  return async (args) => {
    writeFileSync(args.local_path, content)
    return `Downloaded ${Buffer.byteLength(content)} B.`
  }
}

function sidecarDownload(value) {
  return async (args) => {
    writeFileSync(args.local_path, typeof value === 'string' ? value : JSON.stringify(value))
    return 'Downloaded.'
  }
}

check('lists only files from the bot memory directory and sorts them', async () => {
  const { service, calls } = setup()
  assert.deepEqual(await service.list('bot-a'), [
    { name: 'notes.md', size: 12 },
    { name: 'prefs.txt', size: 22 },
  ])
  assert.equal(calls[0].action, 'list')
  assert.equal(calls[0].sandbox, 'box')
  assert.equal(calls[0].path, memoryPath('bot-a'))
})

check('treats a missing memory directory as empty', async () => {
  const { service } = setup({
    list: async () => {
      const error = new Error('file not found')
      error.status = 404
      throw error
    },
  })
  assert.deepEqual(await service.list('bot-a'), [])
})

check('downloads one memory file, returns base64 and removes the temp copy', async () => {
  const { root, service, calls } = setup({
    download: async (args) => {
      writeFileSync(args.local_path, 'remember this')
      return 'Downloaded 13 B.'
    },
  })
  const file = await service.read('bot-a', 'notes.md')
  assert.equal(file.name, 'notes.md')
  assert.equal(file.size, 13)
  assert.equal(file.encoding, 'base64')
  assert.equal(Buffer.from(file.data, 'base64').toString('utf8'), 'remember this')
  assert.deepEqual(file.metadata, {})
  assert.equal(file.effective, true)
  assert.equal(calls[0].path, `${memoryPath('bot-a')}/notes.md`)
  assert.equal(existsSync(path.join(root, 'tmp')), true)
  assert.deepEqual(readdirSync(path.join(root, 'tmp')), [])
})

check('hides the .meta sidecar directory and nested entries from listings', async () => {
  const { service } = setup({
    list: async () => '- notes.md  12 B\n- .meta  0 B\n- nested/note.md  3 B',
  })
  assert.deepEqual(await service.list('bot-a'), [{ name: 'notes.md', size: 12 }])
})

check('reads frontmatter metadata and lets the sidecar win on conflicts', async () => {
  const note = [
    '---',
    'type: fact',
    'createdAt: 2026-12-13T10:00:00Z',
    'updatedAt: 2026-12-13T10:00:00Z',
    'source: user',
    'confidence: 0.8',
    'validUntil: 2026-12-31T00:00:00Z',
    'tags: [project, "preference"] # comment',
    '---',
    'remember this',
  ].join('\n')
  const { service, calls } = setup({
    download: fileDownload(note),
    sidecar: sidecarDownload({
      confidence: 0.3,
      expiredAt: '2026-12-14T00:00:00Z',
      supersededBy: 'newer.md',
      body: 'must be ignored',
    }),
  })
  const file = await service.read('bot-a', 'notes.md')
  assert.deepEqual(file.metadata, {
    type: 'fact',
    createdAt: '2026-12-13T10:00:00Z',
    updatedAt: '2026-12-13T10:00:00Z',
    source: 'user',
    confidence: 0.3,
    validUntil: '2026-12-31T00:00:00Z',
    expiredAt: '2026-12-14T00:00:00Z',
    supersededBy: 'newer.md',
    tags: ['project', 'preference'],
  })
  assert.equal(file.effective, false)
  assert.equal(Buffer.from(file.data, 'base64').toString('utf8'), note)
  assert.equal(calls.some((call) => call.path === `${memoryPath('bot-a')}/.meta/notes.md.json`), true)
})

check('evaluates validUntil against the current time', async () => {
  const note = ['---', 'validUntil: 2026-12-31T00:00:00Z', '---', 'remember this'].join('\n')
  const before = setup({
    download: fileDownload(note),
    now: () => Date.parse('2026-12-30T23:59:59Z'),
  })
  assert.equal((await before.service.read('bot-a', 'notes.md')).effective, true)
  const at = setup({
    download: fileDownload(note),
    now: () => Date.parse('2026-12-31T00:00:00Z'),
  })
  assert.equal((await at.service.read('bot-a', 'notes.md')).effective, false)
})

check('drops invalid frontmatter fields without failing the read', async () => {
  const note = [
    '---',
    'type: unknown',
    'confidence: 2',
    'validUntil: not-a-time',
    'source: ftp://example.com',
    'supersededBy: ../escape',
    'tags: not-a-list',
    '---',
    'plain body',
  ].join('\n')
  const { service } = setup({ download: fileDownload(note) })
  const file = await service.read('bot-a', 'notes.md')
  assert.deepEqual(file.metadata, {})
  assert.equal(file.effective, true)
  assert.equal(Buffer.from(file.data, 'base64').toString('utf8'), note)
})

check('fails closed when memory metadata is corrupt or unavailable', async () => {
  const corrupt = setup({ sidecar: sidecarDownload('{not json') })
  await assert.rejects(corrupt.service.read('bot-a', 'notes.md'), (error) => error?.code === 'E_MEMORY_INVALID')

  const invalidField = setup({ sidecar: sidecarDownload({ confidence: 2 }) })
  await assert.rejects(invalidField.service.read('bot-a', 'notes.md'), (error) => error?.code === 'E_MEMORY_INVALID')

  const huge = setup({
    sidecar: async (args) => {
      writeFileSync(args.local_path, Buffer.alloc(64 * 1024 + 1, 32))
      return 'Downloaded.'
    },
  })
  await assert.rejects(huge.service.read('bot-a', 'notes.md'), (error) => error?.code === 'E_MEMORY_INVALID')

  const broken = setup({
    sidecar: async () => {
      throw new Error('network down')
    },
  })
  await assert.rejects(broken.service.read('bot-a', 'notes.md'), (error) => error?.code === 'E_MEMORY_UNAVAILABLE')
})

check('uses memory-specific errors for invalid names, missing and oversized files', async () => {
  const { service } = setup()
  await assert.rejects(service.read('bot-a', '../escape'), (error) => error?.code === 'E_MEMORY_INVALID')

  const missing = setup({
    download: async () => {
      const error = new Error('file not found')
      error.status = 404
      throw error
    },
  })
  await assert.rejects(missing.service.read('bot-a', 'missing.md'), (error) => error?.code === 'E_MEMORY_NOT_FOUND')

  const huge = setup({
    download: async (args) => {
      writeFileSync(args.local_path, Buffer.alloc(LIBRARY_MAX_READ_BYTES + 1, 1))
      return 'Downloaded.'
    },
  })
  await assert.rejects(huge.service.read('bot-a', 'huge.bin'), (error) => error?.code === 'E_MEMORY_TOO_LARGE')
})

check('refuses without the dependency file tool', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-memory-'))
  roots.push(root)
  const service = createMemoryService({
    stateRoot: root,
    getComputer: () => 'box',
    getTools: () => ({ get: () => undefined }),
  })
  await assert.rejects(service.list('bot-a'), (error) => error?.code === 'E_MEMORY_UNAVAILABLE')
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
console.log(`${checks.length - failed}/${checks.length} memory checks passed`)
if (failed) process.exitCode = 1
