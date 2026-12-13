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

function setup({ list, download } = {}) {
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
  })
  return { root, service, calls, tool }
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
  assert.equal(calls[0].path, `${memoryPath('bot-a')}/notes.md`)
  assert.equal(existsSync(path.join(root, 'tmp')), true)
  assert.deepEqual(readdirSync(path.join(root, 'tmp')), [])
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
