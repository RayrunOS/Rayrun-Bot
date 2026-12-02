/**
 * Per-bot Library service checks.
 *
 *   node test/library.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  LIBRARY_MAX_READ_BYTES, createLibraryService, libraryPath, parseLibraryListing, validateLibraryName,
} from '../lib/library.js'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []

function setup({ list, download } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-library-'))
  roots.push(root)
  const calls = []
  const tool = {
    async execute(args) {
      calls.push(args)
      if (args.action === 'list') {
        if (list !== undefined) return list(args)
        return '- notes.md  12 B\n- image.png  2048 B\nd subdir'
      }
      if (args.action === 'download') {
        if (download !== undefined) return download(args)
        writeFileSync(args.local_path, 'hello library')
        return 'Downloaded 13 B.'
      }
      throw new Error(`unexpected action: ${args.action}`)
    },
  }
  const service = createLibraryService({
    stateRoot: root,
    getComputer: () => 'box',
    getTools: () => ({ get: (name) => (name === 'rayrun_files' ? tool : undefined) }),
  })
  return { root, service, calls, tool }
}

const bytes = (text) => Buffer.from(text, 'utf8')

check('lists only files from the bot library and sorts them', async () => {
  const { service, calls } = setup()
  const entries = await service.list('bot-a')
  assert.deepEqual(entries, [
    { name: 'image.png', size: 2048 },
    { name: 'notes.md', size: 12 },
  ])
  assert.equal(calls[0].action, 'list')
  assert.equal(calls[0].sandbox, 'box')
  assert.equal(calls[0].path, libraryPath('bot-a'))
})

check('treats a missing library directory as empty', async () => {
  const { service } = setup({
    list: async () => {
      const error = new Error('file not found')
      error.status = 404
      throw error
    },
  })
  assert.deepEqual(await service.list('bot-a'), [])
})

check('parses the dependency listing format defensively', () => {
  assert.deepEqual(parseLibraryListing('- a.txt  12 B\n- b c.md  3 B\nd dir\nnot a file'), [
    { name: 'a.txt', size: 12 },
    { name: 'b c.md', size: 3 },
  ])
  assert.deepEqual(parseLibraryListing('path: empty'), [])
  assert.deepEqual(parseLibraryListing('- no-size.txt'), [{ name: 'no-size.txt', size: null }])
})

check('validates a plain library file name', () => {
  assert.equal(validateLibraryName('report 2026.md'), 'report 2026.md')
  for (const value of ['', '.', '..', 'a/b', '..\\x', '/etc/passwd', 'a\u0000b']) {
    assert.throws(() => validateLibraryName(value), (error) => error?.code === 'E_LIBRARY_INVALID')
  }
})

check('downloads one file, returns base64 and removes the temp copy', async () => {
  const { root, service, calls } = setup({
    download: async (args) => {
      writeFileSync(args.local_path, bytes('hello library'))
      return 'Downloaded 13 B.'
    },
  })
  const file = await service.read('bot-a', 'notes.md')
  assert.equal(file.name, 'notes.md')
  assert.equal(file.size, 13)
  assert.equal(file.encoding, 'base64')
  assert.equal(Buffer.from(file.data, 'base64').toString('utf8'), 'hello library')
  assert.equal(calls[0].path, `${libraryPath('bot-a')}/notes.md`)
  assert.equal(existsSync(path.join(root, 'tmp')), true)
  assert.deepEqual(readdirSync(path.join(root, 'tmp')), [])
})

check('fails closed for missing, oversized and invalid files', async () => {
  const missing = setup({
    download: async () => {
      const error = new Error('file not found')
      error.status = 404
      throw error
    },
  })
  await assert.rejects(missing.service.read('bot-a', 'missing.txt'), (error) => error?.code === 'E_LIBRARY_NOT_FOUND')

  const huge = setup({
    download: async (args) => {
      writeFileSync(args.local_path, Buffer.alloc(LIBRARY_MAX_READ_BYTES + 1, 1))
      return 'Downloaded.'
    },
  })
  await assert.rejects(huge.service.read('bot-a', 'huge.bin'), (error) => error?.code === 'E_LIBRARY_TOO_LARGE')

  const empty = setup({
    download: async (args) => {
      writeFileSync(args.local_path, bytes(''))
      return 'Downloaded.'
    },
  })
  await assert.rejects(empty.service.read('bot-a', 'empty.txt'), (error) => error?.code === 'E_LIBRARY_NOT_FOUND')

  const { service } = setup()
  await assert.rejects(service.read('bot-a', '../escape'), (error) => error?.code === 'E_LIBRARY_INVALID')
})

check('refuses without the dependency tool', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-library-'))
  roots.push(root)
  const service = createLibraryService({
    stateRoot: root,
    getComputer: () => 'box',
    getTools: () => ({ get: () => undefined }),
  })
  await assert.rejects(service.list('bot-a'), (error) => error?.code === 'E_LIBRARY_UNAVAILABLE')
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
console.log(`${checks.length - failed}/${checks.length} library checks passed`)
if (failed) process.exitCode = 1
