/**
 * Per-bot Memory service checks.
 *
 *   node test/memory.mjs
 */
import assert from 'node:assert/strict'
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { LIBRARY_MAX_READ_BYTES, workspaceFilesPath } from '../lib/library.js'
import { createMemoryService, memoryPath } from '../lib/memory.js'
import { openMemorySettingsStore } from '../lib/memory-settings.js'
import {
  applyRetainSupersedes, buildRefreshPagesPrompt, buildRetainedNoticeData, buildRetainPrompt, combineUsage,
  diffMemorySnapshots, redactChangedMemory, snapshotMemory,
} from '../cloud-host/lib/memory-retain.mjs'
import { recallMemory } from '../cloud-host/lib/memory-recall.mjs'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []

function setup({ list, download, sidecar, now, files, sendTurn, exportMaxBytes, computer = 'box', exec, withExec = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-memory-'))
  roots.push(root)
  const calls = []
  const uploads = []
  const execCalls = []
  const store = files === undefined ? null : new Map(Object.entries(files))
  const base = memoryPath('bot-a')
  const missing = () => {
    const error = new Error('file not found')
    error.status = 404
    throw error
  }
  const relativePath = (target) => (String(target).startsWith(`${base}/`)
    ? String(target).slice(base.length + 1)
    : null)
  const tool = {
    async execute(args) {
      calls.push(args)
      if (args.action === 'list') {
        if (list !== undefined) return list(args)
        if (store !== null) {
          const prefix = String(args.path) === `${base}/pages` ? 'pages/' : ''
          const names = [...store.keys()]
            .filter((key) => key.startsWith(prefix))
            .map((key) => key.slice(prefix.length))
            .filter((name) => !name.includes('/'))
            .sort()
          if (names.length === 0) missing()
          return names.map((name) => `- ${name}  ${Buffer.byteLength(store.get(`${prefix}${name}`))} B`).join('\n')
        }
        return '- notes.md  12 B\n- prefs.txt  22 B\nd nested'
      }
      if (args.action === 'upload') {
        uploads.push({ path: args.path, text: args.text })
        if (store !== null) {
          const relative = relativePath(args.path)
          if (relative === null || relative.includes('..')) throw new Error('upload outside memory directory')
          store.set(relative, args.text)
        }
        return 'Uploaded.'
      }
      if (args.action === 'download') {
        if (store !== null) {
          const relative = relativePath(args.path)
          if (relative === null || !store.has(relative)) missing()
          writeFileSync(args.local_path, store.get(relative))
          return `Downloaded ${Buffer.byteLength(store.get(relative))} B.`
        }
        if (args.path.includes('/.meta/')) {
          if (sidecar !== undefined) return sidecar(args)
          missing()
        }
        if (download !== undefined) return download(args)
        writeFileSync(args.local_path, 'remember this')
        return 'Downloaded 13 B.'
      }
      throw new Error(`unexpected action: ${args.action}`)
    },
  }
  const execTool = {
    async execute(args) {
      execCalls.push(args)
      if (exec !== undefined) return exec(args)
      if (args.argv?.[0] === '/usr/bin/realpath') {
        return { exit_code: 0, stdout: args.argv.slice(3).join('\n'), stderr: '' }
      }
      return { exit_code: 0, stdout: '', stderr: '' }
    },
  }
  const service = createMemoryService({
    stateRoot: root,
    getComputer: () => computer,
    getTools: () => ({
      get: (name) => {
        if (name === 'rayrun_files') return tool
        if (name === 'rayrun_exec' && withExec) return execTool
        return undefined
      },
    }),
    ...(now === undefined ? {} : { now }),
    ...(sendTurn === undefined ? {} : { sendTurn }),
    ...(exportMaxBytes === undefined ? {} : { exportMaxBytes }),
  })
  return { root, service, calls, tool, uploads, store, execCalls }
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

check('applies the 200-entry listing limit after filtering hidden entries', async () => {
  const lines = []
  for (let index = 0; index < 200; index += 1) lines.push(`- nested/file-${index}.md  1 B`)
  lines.push('- notes.md  12 B')
  const { service } = setup({ list: async () => lines.join('\n') })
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

check('parses frontmatter with a UTF-8 BOM and CRLF line endings', async () => {
  const note = [
    '\uFEFF---',
    'type: fact',
    'expiredAt: 2026-12-16T00:00:00Z',
    'validUntil: 2099-01-01T00:00:00Z',
    '---',
    'body with CRLF',
    '',
  ].join('\r\n')
  const { service } = setup({ download: fileDownload(note) })
  const file = await service.read('bot-a', 'notes.md')
  assert.deepEqual(file.metadata, {
    type: 'fact',
    expiredAt: '2026-12-16T00:00:00Z',
    validUntil: '2099-01-01T00:00:00Z',
  })
  assert.equal(file.effective, false)
})

check('rejects calendar-invalid timestamps while accepting leap days', async () => {
  for (const value of [
    '2026-02-30T00:00:00Z',
    '2026-02-29T00:00:00Z',
    '2026-12-16T24:00:00Z',
    '2026-12-16T12:60:00Z',
    '2026-12-16T00:00:00+24:00',
  ]) {
    const note = ['---', `validUntil: ${value}`, '---', 'body'].join('\n')
    const { service } = setup({
      download: fileDownload(note),
      now: () => Date.parse('2026-03-01T00:00:00Z'),
    })
    const file = await service.read('bot-a', 'notes.md')
    assert.deepEqual(file.metadata, {}, `frontmatter ${value} should be dropped`)
    assert.equal(file.effective, true, `frontmatter ${value} must not affect effective`)

    const sidecar = setup({ sidecar: sidecarDownload({ validUntil: value }) })
    await assert.rejects(
      sidecar.service.read('bot-a', 'notes.md'),
      (error) => error?.code === 'E_MEMORY_INVALID',
      `sidecar ${value} should be invalid`,
    )
  }
  const leap = setup({
    download: fileDownload(['---', 'validUntil: 2028-02-29T00:00:00Z', '---', 'body'].join('\n')),
    now: () => Date.parse('2028-02-28T23:59:59Z'),
  })
  assert.equal((await leap.service.read('bot-a', 'notes.md')).effective, true)
  const afterLeap = setup({
    download: fileDownload(['---', 'validUntil: 2028-02-29T00:00:00Z', '---', 'body'].join('\n')),
    now: () => Date.parse('2028-02-29T00:00:00Z'),
  })
  assert.equal((await afterLeap.service.read('bot-a', 'notes.md')).effective, false)
})

check('treats an empty sidecar as invalid metadata rather than absent', async () => {
  const empty = setup({ sidecar: sidecarDownload('') })
  await assert.rejects(empty.service.read('bot-a', 'notes.md'), (error) => error?.code === 'E_MEMORY_INVALID')
  const blank = setup({ sidecar: sidecarDownload('  \n') })
  await assert.rejects(blank.service.read('bot-a', 'notes.md'), (error) => error?.code === 'E_MEMORY_INVALID')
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

  const empty = setup({
    download: async (args) => {
      writeFileSync(args.local_path, '')
      return 'Downloaded.'
    },
  })
  await assert.rejects(empty.service.read('bot-a', 'empty.md'), (error) => error?.code === 'E_MEMORY_NOT_FOUND')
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

check('expire writes a sidecar, preserves the note and is idempotent', async () => {
  let current = Date.parse('2026-12-16T12:00:00Z')
  const note = ['---', 'type: fact', 'source: bot', '---', 'remember this'].join('\n')
  const { service, uploads } = setup({
    files: { 'notes.md': note },
    now: () => current,
  })
  const first = await service.expire('bot-a', 'notes.md')
  assert.deepEqual(first, { name: 'notes.md', expiredAt: '2026-12-16T12:00:00.000Z' })
  assert.equal(uploads.length, 1)
  assert.equal(uploads[0].path, `${memoryPath('bot-a')}/.meta/notes.md.json`)
  assert.deepEqual(JSON.parse(uploads[0].text), { expiredAt: '2026-12-16T12:00:00.000Z' })
  assert.equal(uploads[0].text.includes('remember this'), false)
  const read = await service.read('bot-a', 'notes.md')
  assert.equal(read.effective, false)
  assert.equal(read.metadata.expiredAt, '2026-12-16T12:00:00.000Z')
  assert.equal(read.metadata.source, 'bot')
  assert.equal(Buffer.from(read.data, 'base64').toString('utf8'), note)
  current = Date.parse('2026-12-17T00:00:00Z')
  const second = await service.expire('bot-a', 'notes.md')
  assert.deepEqual(second, first)
  assert.equal(uploads.length, 2)
  assert.deepEqual(JSON.parse(uploads[1].text), { expiredAt: '2026-12-16T12:00:00.000Z' })
})

check('expire refuses unknown, invalid and .meta names without writing', async () => {
  const { service, uploads } = setup({ files: { 'notes.md': 'body' } })
  await assert.rejects(service.expire('bot-a', 'missing.md'), (error) => error?.code === 'E_MEMORY_NOT_FOUND')
  await assert.rejects(service.expire('bot-a', '../escape'), (error) => error?.code === 'E_MEMORY_INVALID')
  await assert.rejects(service.expire('bot-a', '.meta'), (error) => error?.code === 'E_MEMORY_INVALID')
  assert.equal(uploads.length, 0)
})

check('supersede marks the frontmatter target via a merged sidecar', async () => {
  const oldNote = ['---', 'type: fact', 'source: bot', '---', 'old body'].join('\n')
  const newNote = ['---', 'type: fact', 'source: bot', 'supersedes: old.md', '---', 'new body'].join('\n')
  const { service, uploads } = setup({
    files: {
      'old.md': oldNote,
      'new.md': newNote,
      '.meta/old.md.json': JSON.stringify({ expiredAt: '2026-12-15T00:00:00Z' }),
    },
  })
  const result = await service.supersede('bot-a', 'new.md')
  assert.deepEqual(result, { name: 'old.md', supersededBy: 'new.md' })
  assert.equal(uploads.length, 1)
  assert.equal(uploads[0].path, `${memoryPath('bot-a')}/.meta/old.md.json`)
  assert.deepEqual(JSON.parse(uploads[0].text), {
    expiredAt: '2026-12-15T00:00:00Z',
    supersededBy: 'new.md',
  })
  assert.equal(uploads[0].text.includes('old body'), false)
  const oldRead = await service.read('bot-a', 'old.md')
  assert.equal(oldRead.effective, false)
  assert.equal(oldRead.metadata.supersededBy, 'new.md')
  assert.equal(oldRead.metadata.expiredAt, '2026-12-15T00:00:00Z')
  assert.equal(oldRead.metadata.source, 'bot')
  const newRead = await service.read('bot-a', 'new.md')
  assert.equal(newRead.effective, true)
  assert.equal(newRead.metadata.supersedes, 'old.md')
})

check('supersede validates frontmatter, target existence and active replacement', async () => {
  const missing = setup({
    files: { 'new.md': ['---', 'supersedes: missing.md', '---', 'new'].join('\n') },
  })
  await assert.rejects(missing.service.supersede('bot-a', 'new.md'), (error) => error?.code === 'E_MEMORY_NOT_FOUND')
  assert.equal(missing.uploads.length, 0)

  const noDecl = setup({ files: { 'old.md': 'old', 'new.md': 'no frontmatter' } })
  await assert.rejects(noDecl.service.supersede('bot-a', 'new.md'), (error) => error?.code === 'E_MEMORY_INVALID')

  const self = setup({ files: { 'self.md': ['---', 'supersedes: self.md', '---', 'x'].join('\n') } })
  await assert.rejects(self.service.supersede('bot-a', 'self.md'), (error) => error?.code === 'E_MEMORY_INVALID')

  const inactive = setup({
    files: {
      'old.md': 'old',
      'new.md': ['---', 'supersedes: old.md', '---', 'new'].join('\n'),
      '.meta/new.md.json': JSON.stringify({ expiredAt: '2026-12-15T00:00:00Z' }),
    },
  })
  await assert.rejects(inactive.service.supersede('bot-a', 'new.md'), (error) => error?.code === 'E_MEMORY_INVALID')

  const corrupt = setup({
    files: {
      'old.md': 'old',
      'new.md': ['---', 'supersedes: old.md', '---', 'new'].join('\n'),
      '.meta/old.md.json': '{not json',
    },
  })
  await assert.rejects(corrupt.service.supersede('bot-a', 'new.md'), (error) => error?.code === 'E_MEMORY_INVALID')

  const already = setup({
    files: {
      'old.md': 'old',
      'new.md': ['---', 'supersedes: old.md', '---', 'new'].join('\n'),
      '.meta/old.md.json': JSON.stringify({ supersededBy: 'first.md' }),
    },
  })
  await assert.rejects(
    already.service.supersede('bot-a', 'new.md'),
    (error) => error?.code === 'E_MEMORY_INVALID' && /already superseded/.test(error.message),
  )
  assert.equal(already.uploads.length, 0)
})

check('lists and reads memory pages read-only without sidecar merge', async () => {
  const pageNote = [
    '---',
    'type: page',
    'source: bot',
    'updatedAt: 2026-12-16T10:00:00Z',
    'validUntil: 2099-01-01T00:00:00Z',
    '---',
    '# Project map',
  ].join('\n')
  const { service, calls } = setup({
    list: async (args) => {
      assert.equal(args.path, `${memoryPath('bot-a')}/pages`)
      return '- guide.md  12 B\n- .meta  0 B\n- nested/ignored.md  1 B'
    },
    download: fileDownload(pageNote),
  })
  assert.deepEqual(await service.listPages('bot-a'), [{ name: 'guide.md', size: 12 }])
  const page = await service.readPage('bot-a', 'guide.md')
  assert.equal(page.name, 'guide.md')
  assert.deepEqual(page.metadata, {
    type: 'page',
    source: 'bot',
    updatedAt: '2026-12-16T10:00:00Z',
    validUntil: '2099-01-01T00:00:00Z',
  })
  assert.equal(page.effective, true)
  assert.equal(Buffer.from(page.data, 'base64').toString('utf8'), pageNote)
  assert.equal(calls.some((call) => call.action === 'download' && call.path.includes('/.meta/')), false)
  assert.equal(calls.some((call) => call.action === 'download' && call.path === `${memoryPath('bot-a')}/pages/guide.md`), true)
  await assert.rejects(service.readPage('bot-a', '../escape'), (error) => error?.code === 'E_MEMORY_INVALID')
})

check('flags secret/PII scan results and redacts recall output', async () => {
  const note = [
    '---',
    'type: fact',
    'source: bot',
    '---',
    'secret token sk-abcdefgh12345678 for user@example.com',
  ].join('\n')
  const { service } = setup({ files: { 'notes.md': note } })
  const read = await service.read('bot-a', 'notes.md')
  assert.deepEqual(read.scan, { flagged: true, kinds: ['pii-email', 'token'] })
  assert.equal(Buffer.from(read.data, 'base64').toString('utf8'), note)
  const recalled = await service.recall('bot-a', 'secret token')
  assert.equal(recalled.status, 'ok')
  assert.equal(recalled.block.includes('sk-abcdefgh12345678'), false)
  assert.equal(recalled.block.includes('user@example.com'), false)
  assert.match(recalled.block, /\[redacted:token\]/)
  assert.match(recalled.block, /\[redacted:pii-email\]/)
})

check('exports notes and pages with metadata while enforcing the byte cap', async () => {
  const files = {
    'notes.md': '---\ntype: fact\nsource: bot\n---\nhello memory',
    'pages/guide.md': '---\ntype: page\nsource: bot\n---\n# Guide',
  }
  const { service } = setup({ files, now: () => Date.parse('2026-12-16T12:00:00Z') })
  const exported = await service.exportMemory('bot-a')
  assert.equal(exported.schema, 1)
  assert.equal(exported.botId, 'bot-a')
  assert.equal(exported.exportedAt, '2026-12-16T12:00:00.000Z')
  assert.deepEqual(exported.notes.map((file) => file.name), ['notes.md'])
  assert.deepEqual(exported.pages.map((file) => file.name), ['guide.md'])
  assert.equal(exported.notes[0].metadata.type, 'fact')
  assert.deepEqual(exported.notes[0].scan, { flagged: false, kinds: [] })
  assert.equal(exported.pages[0].metadata.type, 'page')
  const capped = setup({ files, exportMaxBytes: 10 })
  await assert.rejects(capped.service.exportMemory('bot-a'), (error) => error?.code === 'E_MEMORY_TOO_LARGE')
})

check('remember asks the bot to save a note and rejects secrets', async () => {
  const turns = []
  const { service } = setup({
    sendTurn: (botId, text) => {
      turns.push({ botId, text })
      return { queued: true }
    },
  })
  const result = await service.remember('bot-a', 'The user prefers concise answers.')
  assert.deepEqual(result, { queued: true })
  assert.equal(turns.length, 1)
  assert.equal(turns[0].botId, 'bot-a')
  assert.match(turns[0].text, /User memory request:\nThe user prefers concise answers\./)
  assert.match(turns[0].text, /\/workspace\/\.rayrun\/bots\/bot-a\/memory\//)
  assert.match(turns[0].text, /Memory Contract v0 frontmatter/)
  await assert.rejects(
    service.remember('bot-a', 'key sk-abcdefgh12345678'),
    (error) => error?.code === 'E_MEMORY_INVALID',
  )
  await assert.rejects(service.remember('bot-a', '   '), (error) => error?.code === 'E_MEMORY_INVALID')
  assert.equal(turns.length, 1)
  const noSend = setup()
  await assert.rejects(noSend.service.remember('bot-a', 'x'), (error) => error?.code === 'E_MEMORY_UNAVAILABLE')
})

check('recalls notes through the dependency files for legacy runtimes', async () => {
  const files = {
    'prefs.md': '---\ntype: fact\nsource: user\n---\nThe user prefers dark mode for projects.',
    'old.md': 'project old preference',
    '.meta/old.md.json': JSON.stringify({ supersededBy: 'prefs.md' }),
  }
  const { service } = setup({ files, now: () => Date.parse('2026-12-16T12:00:00Z') })
  const recalled = await service.recall('bot-a', 'project dark mode')
  assert.equal(recalled.status, 'ok')
  assert.match(recalled.block, /source: memory\/prefs\.md/)
  assert.equal(recalled.block.includes('memory/old.md'), false)
  assert.equal((await service.recall('bot-a', 'project', { timeoutMs: 0 })).status, 'unavailable')
  assert.equal((await service.recall('bot-a', 'zzz')).status, 'empty')
})

check('delete removes note content and sidecar and keeps a content-free tombstone', async () => {
  const base = memoryPath('bot-a')
  const removed = []
  const exec = async ({ argv }) => {
    if (argv[0] === '/usr/bin/realpath') return { exit_code: 0, stdout: argv.slice(3).join('\n'), stderr: '' }
    for (const target of argv.slice(3)) removed.push(target)
    return { exit_code: 0, stdout: '', stderr: '' }
  }
  const { service, store, uploads, execCalls } = setup({
    files: {
      'prefs.md': 'secret body that must not survive',
      '.meta/prefs.md.json': JSON.stringify({ expiredAt: '2026-12-16T09:00:00Z' }),
    },
    exec,
    now: () => Date.parse('2026-12-19T12:00:00Z'),
  })
  const result = await service.delete('bot-a', 'prefs.md')
  assert.equal(result.name, 'prefs.md')
  assert.equal(result.deletedAt, '2026-12-19T12:00:00.000Z')
  const tombstonePath = uploads.find((item) => item.path.includes('/.meta/tombstones/'))?.path
  assert.ok(tombstonePath)
  const tombstone = JSON.parse(uploads.find((item) => item.path === tombstonePath).text)
  assert.deepEqual(tombstone, {
    schema: 1,
    kind: 'note',
    name: 'prefs.md',
    size: Buffer.byteLength('secret body that must not survive'),
    deletedAt: '2026-12-19T12:00:00.000Z',
  })
  assert.equal(tombstonePath.includes('secret body'), false)
  const rmCall = execCalls.find((call) => call.argv?.[0] === '/bin/rm')
  assert.equal(rmCall.sandbox, 'box')
  assert.equal(rmCall.argv.includes('command'), false)
  assert.deepEqual(removed, [
    `/workspace/${base}/prefs.md`,
    `/workspace/${base}/.meta/prefs.md.json`,
  ])
  assert.equal(Object.hasOwn(rmCall, 'command'), false)
  assert.equal(store.has('prefs.md'), true) // fake exec does not mutate the store
  await assert.rejects(service.delete('bot-a', 'missing.md'), (error) => error?.code === 'E_MEMORY_NOT_FOUND')
  await assert.rejects(service.delete('bot-a', '../escape.md'), (error) => error?.code === 'E_MEMORY_INVALID')
  assert.equal(execCalls.filter((call) => call.argv?.[0] === '/bin/rm').length, 1)
})

check('delete fails closed without the exec tool or on rm failure', async () => {
  const files = { 'prefs.md': 'keep me', '.meta/prefs.md.json': JSON.stringify({ tags: ['x'] }) }
  const noExec = setup({ files, withExec: false })
  await assert.rejects(noExec.service.delete('bot-a', 'prefs.md'), (error) => error?.code === 'E_MEMORY_UNAVAILABLE')
  assert.equal(noExec.uploads.length, 0)
  assert.equal(noExec.execCalls.length, 0)

  const attempts = []
  const failing = setup({
    files,
    exec: async ({ argv }) => {
      if (argv[0] === '/usr/bin/realpath') return { exit_code: 0, stdout: argv.slice(3).join('\n'), stderr: '' }
      attempts.push(argv)
      return attempts.length === 1
        ? { exit_code: 1, stdout: '', stderr: 'permission denied' }
        : { exit_code: 0, stdout: '', stderr: '' }
    },
  })
  await assert.rejects(
    failing.service.delete('bot-a', 'prefs.md'),
    (error) => error?.code === 'E_MEMORY_UNAVAILABLE' && /permission denied/.test(error.message),
  )
  assert.equal(attempts.length, 2)
  assert.match(attempts[1][3], /\/\.meta\/tombstones\//)

  const cleanupFails = setup({
    files,
    exec: async ({ argv }) => {
      if (argv[0] === '/usr/bin/realpath') return { exit_code: 0, stdout: argv.slice(3).join('\n'), stderr: '' }
      return { exit_code: 1, stdout: '', stderr: 'still denied' }
    },
  })
  await assert.rejects(
    cleanupFails.service.delete('bot-a', 'prefs.md'),
    (error) => error?.code === 'E_MEMORY_UNAVAILABLE'
      && /still denied/.test(error.message)
      && /A deletion record may remain\./.test(error.message),
  )
})

check('deletePage removes only the page file and records a page tombstone', async () => {
  const base = workspaceFilesPath('bot-a', 'memory/pages')
  const removed = []
  const { service, uploads, execCalls } = setup({
    files: {
      'pages/guide.md': '---\ntype: page\n---\n# Guide\n',
      'keep.md': 'note stays',
    },
    exec: async ({ argv }) => {
      if (argv[0] === '/usr/bin/realpath') return { exit_code: 0, stdout: argv.slice(3).join('\n'), stderr: '' }
      for (const target of argv.slice(3)) removed.push(target)
      return { exit_code: 0, stdout: '', stderr: '' }
    },
    now: () => Date.parse('2026-12-19T12:00:00Z'),
  })
  const result = await service.deletePage('bot-a', 'guide.md')
  assert.equal(result.name, 'guide.md')
  const tombstoneUpload = uploads.find((item) => item.path.includes('/.meta/tombstones/pages/'))
  assert.ok(tombstoneUpload)
  assert.equal(JSON.parse(tombstoneUpload.text).kind, 'page')
  assert.equal(JSON.parse(tombstoneUpload.text).name, 'guide.md')
  assert.deepEqual(removed, [`/workspace/${base}/guide.md`])
  assert.equal(execCalls.filter((call) => call.argv?.[0] === '/bin/rm').length, 1)
  await assert.rejects(service.deletePage('bot-a', 'missing.md'), (error) => error?.code === 'E_MEMORY_NOT_FOUND')

  const cleanupFails = setup({
    files: { 'pages/guide.md': 'page' },
    exec: async ({ argv }) => {
      if (argv[0] === '/usr/bin/realpath') return { exit_code: 0, stdout: argv.slice(3).join('\n'), stderr: '' }
      return { exit_code: 1, stdout: '', stderr: 'still denied' }
    },
  })
  await assert.rejects(
    cleanupFails.service.deletePage('bot-a', 'guide.md'),
    (error) => error?.code === 'E_MEMORY_UNAVAILABLE'
      && /still denied/.test(error.message)
      && /A deletion record may remain\./.test(error.message),
  )
})

check('delete and metadata writes refuse symlinked memory paths', async () => {
  const files = { 'prefs.md': 'secret body', '.meta/prefs.md.json': JSON.stringify({ tags: ['x'] }) }
  const symlinked = setup({
    files,
    exec: async ({ argv }) => {
      if (argv[0] === '/usr/bin/realpath') {
        const lines = argv.slice(3).map((line) => line.replace('/bot-a/', '/bot-b/'))
        return { exit_code: 0, stdout: lines.join('\n'), stderr: '' }
      }
      throw new Error('rm must not run when a path is a symlink')
    },
  })
  await assert.rejects(symlinked.service.delete('bot-a', 'prefs.md'), (error) => error?.code === 'E_MEMORY_INVALID')
  await assert.rejects(symlinked.service.expire('bot-a', 'prefs.md'), (error) => error?.code === 'E_MEMORY_INVALID')
  assert.equal(symlinked.uploads.length, 0)
  assert.equal(symlinked.execCalls.some((call) => call.argv?.[0] === '/bin/rm'), false)

  const pageSymlink = setup({
    files: { 'pages/guide.md': 'page' },
    exec: async ({ argv }) => {
      if (argv[0] === '/usr/bin/realpath') {
        const lines = argv.slice(3).map((line) => line.replace('/bot-a/', '/bot-b/'))
        return { exit_code: 0, stdout: lines.join('\n'), stderr: '' }
      }
      throw new Error('rm must not run when a path is a symlink')
    },
  })
  await assert.rejects(pageSymlink.service.deletePage('bot-a', 'guide.md'), (error) => error?.code === 'E_MEMORY_INVALID')
  assert.equal(pageSymlink.uploads.length, 0)
})

check('delete removes a leaf symlink without resolving its dangling target', async () => {
  const removed = []
  const { service, uploads } = setup({
    files: { 'link.md': 'leaf body' },
    exec: async ({ argv }) => {
      if (argv[0] === '/usr/bin/realpath') {
        const paths = argv.slice(3)
        if (paths.some((item) => item.endsWith('/link.md') || item.endsWith('/link.md.json'))) {
          return { exit_code: 1, stdout: '', stderr: 'dangling target' }
        }
        return { exit_code: 0, stdout: paths.join('\n'), stderr: '' }
      }
      for (const target of argv.slice(3)) removed.push(target)
      return { exit_code: 0, stdout: '', stderr: '' }
    },
  })
  const deleted = await service.delete('bot-a', 'link.md')
  assert.equal(deleted.name, 'link.md')
  assert.ok(uploads.some((item) => item.path.includes('/.meta/tombstones/')))
  assert.deepEqual(removed, [
    `/workspace/${memoryPath('bot-a')}/link.md`,
    `/workspace/${memoryPath('bot-a')}/.meta/link.md.json`,
  ])
})

check('recall uses a supplied machine without a second overview lookup', async () => {
  const files = { 'prefs.md': 'The user prefers dark mode for projects.' }
  const { service, calls } = setup({ files, computer: null })
  await assert.rejects(service.list('bot-a'))
  const recalled = await service.recall('bot-a', 'project dark mode', { machine: 'known-box' })
  assert.equal(recalled.status, 'ok')
  assert.match(recalled.block, /source: memory\/prefs\.md/)
  assert.equal(calls.length > 0, true)
  assert.equal(calls.every((call) => call.sandbox === 'known-box'), true)
})

check('retention supersedes old notes with host-written sidecar and redacts changed secrets', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-retain-apply-'))
  roots.push(root)
  const memoryDir = path.join(root, 'memory')
  mkdirSync(path.join(memoryDir, '.meta'), { recursive: true })
  const NOW = Date.parse('2026-12-19T12:00:00Z')
  writeFileSync(path.join(memoryDir, 'old.md'), '---\ntype: fact\nsource: bot\n---\nThe project theme is old-sunrise.\n')
  writeFileSync(path.join(memoryDir, '.meta', 'old.md.json'), JSON.stringify({ confidence: 0.4, tags: ['theme'] }))
  writeFileSync(path.join(memoryDir, 'new.md'), [
    '---',
    'type: fact',
    'source: bot',
    'supersedes: old.md',
    '---',
    'The project theme is new-aurora.',
    '',
  ].join('\n'))
  assert.deepEqual(applyRetainSupersedes({ memoryDir, changed: ['memory/new.md'], now: NOW }), {
    superseded: [{ name: 'old.md', supersededBy: 'new.md' }],
    failed: [],
  })
  assert.deepEqual(JSON.parse(readFileSync(path.join(memoryDir, '.meta', 'old.md.json'), 'utf8')), {
    confidence: 0.4, tags: ['theme'], supersededBy: 'new.md',
  })
  const recalled = recallMemory({ memoryDir, query: 'project theme', now: () => NOW })
  assert.match(recalled.block, /source: memory\/new\.md/)
  assert.equal(recalled.block.includes('old.md'), false)
  assert.equal(recalled.block.includes('old-sunrise'), false)
  // Only changed notes are inspected.
  writeFileSync(path.join(memoryDir, 'other.md'), '---\ntype: fact\nsource: bot\nsupersedes: old.md\n---\nOther.')
  assert.deepEqual(applyRetainSupersedes({ memoryDir, changed: ['memory/new.md'], now: NOW }).superseded.length, 1)
  assert.deepEqual(applyRetainSupersedes({ memoryDir, changed: ['memory/pages/old.md'], now: NOW }).superseded, [])

  writeFileSync(path.join(memoryDir, 'bad-target.md'), '---\nsupersedes: missing.md\n---\nBad.')
  assert.equal(applyRetainSupersedes({ memoryDir, changed: ['memory/bad-target.md'], now: NOW }).failed[0].reason, 'supersedes target does not exist')
  writeFileSync(path.join(memoryDir, 'self.md'), '---\nsupersedes: self.md\n---\nSelf.')
  assert.equal(applyRetainSupersedes({ memoryDir, changed: ['memory/self.md'], now: NOW }).failed[0].reason, 'supersedes target is invalid')
  writeFileSync(path.join(memoryDir, 'meta-target.md'), '---\nsupersedes: .meta\n---\nMeta.')
  assert.equal(applyRetainSupersedes({ memoryDir, changed: ['memory/meta-target.md'], now: NOW }).failed[0].reason, 'supersedes target is invalid')
  writeFileSync(path.join(memoryDir, 'stale.md'), '---\nsupersedes: old.md\nexpiredAt: 2020-01-01T00:00:00Z\n---\nStale.')
  assert.equal(applyRetainSupersedes({ memoryDir, changed: ['memory/stale.md'], now: NOW }).failed[0].reason, 'replacement note is not active')
  writeFileSync(path.join(memoryDir, 'old2.md'), 'old2')
  writeFileSync(path.join(memoryDir, '.meta', 'old2.md.json'), '{broken')
  writeFileSync(path.join(memoryDir, 'corrupt-target.md'), '---\nsupersedes: old2.md\n---\nCorrupt.')
  assert.equal(applyRetainSupersedes({ memoryDir, changed: ['memory/corrupt-target.md'], now: NOW }).failed[0].reason, 'target metadata is invalid')
  assert.equal(readFileSync(path.join(memoryDir, '.meta', 'old2.md.json'), 'utf8'), '{broken')

  writeFileSync(path.join(memoryDir, 'secret.md'), 'The API key is sk-abcdefgh12345678 and email user@example.com.\n')
  mkdirSync(path.join(memoryDir, 'pages'), { recursive: true })
  writeFileSync(path.join(memoryDir, 'pages', 'profile.md'), '---\ntype: page\n---\nBearer abcdefghijk\n')
  const redacted = redactChangedMemory({
    memoryDir,
    changed: ['memory/secret.md', 'memory/pages/profile.md', 'memory/missing.md'],
  })
  assert.deepEqual(redacted.redacted.map((item) => item.file), ['memory/secret.md', 'memory/pages/profile.md'])
  assert.deepEqual(redacted.redacted[0].kinds, ['pii-email', 'token'])
  assert.deepEqual(redacted.redacted[1].kinds, ['bearer'])
  const secretText = readFileSync(path.join(memoryDir, 'secret.md'), 'utf8')
  assert.equal(secretText.includes('sk-abcdefgh12345678'), false)
  assert.equal(secretText.includes('user@example.com'), false)
  assert.match(secretText, /\[redacted:token\]/)
  assert.match(secretText, /\[redacted:pii-email\]/)
  const pageText = readFileSync(path.join(memoryDir, 'pages', 'profile.md'), 'utf8')
  assert.match(pageText, /\[redacted:bearer\]/)
  assert.match(pageText, /type: page/)
})

check('memory settings default off, persist per bot and fail closed on bad input', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-memory-settings-'))
  roots.push(root)
  mkdirSync(path.join(root, 'bots', 'bot-a'), { recursive: true })
  writeFileSync(path.join(root, 'bots', 'bot-a', 'bot.json'), '{}')
  const store = openMemorySettingsStore(root)
  assert.deepEqual(store.get('bot-a'), { schema: 1, botId: 'bot-a', autoRetain: false })
  assert.deepEqual(store.update('bot-a', { autoRetain: true }), { schema: 1, botId: 'bot-a', autoRetain: true })
  assert.equal(store.get('bot-a').autoRetain, true)
  assert.throws(() => store.get('missing'), (error) => error?.code === 'E_BOT_UNKNOWN')
  assert.throws(() => store.update('bot-a', { autoRetain: 'yes' }), (error) => error?.code === 'E_MEMORY_INVALID')
  assert.throws(() => store.update('bot-a', { autoRetain: true, extra: 1 }), (error) => error?.code === 'E_MEMORY_INVALID')
  writeFileSync(path.join(root, 'bots', 'bot-a', 'memory-settings.json'), '{broken')
  assert.throws(() => store.get('bot-a'), (error) => error?.code === 'E_MEMORY_INVALID')

  const service = createMemoryService({
    stateRoot: root,
    getComputer: () => 'box',
    getTools: () => ({ get: () => undefined }),
    supportsAutoRetain: true,
  })
  writeFileSync(path.join(root, 'bots', 'bot-a', 'memory-settings.json'), JSON.stringify({
    schema: 1, botId: 'bot-a', autoRetain: false,
  }))
  assert.deepEqual(await service.getSettings('bot-a'), { settings: { autoRetain: false }, supported: true })
  assert.deepEqual(await service.updateSettings('bot-a', { autoRetain: true }), { settings: { autoRetain: true }, supported: true })
  await assert.rejects(service.updateSettings('bot-a', { autoRetain: 'no' }), (error) => error?.code === 'E_MEMORY_INVALID')
  await assert.rejects(service.updateSettings('bot-a', { other: true }), (error) => error?.code === 'E_MEMORY_INVALID')
  const unsupported = createMemoryService({ stateRoot: root, getComputer: () => 'box', getTools: () => ({ get: () => undefined }) })
  assert.deepEqual(await unsupported.getSettings('bot-a'), { settings: { autoRetain: true }, supported: false })
  await assert.rejects(
    unsupported.updateSettings('bot-a', { autoRetain: true }),
    (error) => error?.code === 'E_MEMORY_UNAVAILABLE',
  )
  assert.deepEqual(await unsupported.updateSettings('bot-a', { autoRetain: false }), { settings: { autoRetain: false }, supported: false })
})

check('refreshPages queues one visible turn and requires a wired runner', async () => {
  const prompts = []
  const { service } = setup({
    sendTurn: (botId, text) => {
      prompts.push({ botId, text })
      return { queued: true }
    },
  })
  assert.deepEqual(await service.refreshPages('bot-a'), { queued: true })
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].botId, 'bot-a')
  assert.match(prompts[0].text, /\/workspace\/\.rayrun\/bots\/bot-a\/memory\//)
  assert.match(prompts[0].text, /memory\/pages\//)
  assert.match(prompts[0].text, /type: page/)
  assert.match(prompts[0].text, /never store secrets/)
  assert.equal(buildRefreshPagesPrompt('bot-a'), prompts[0].text)
  await assert.rejects(setup().service.refreshPages('bot-a'), (error) => error?.code === 'E_MEMORY_UNAVAILABLE')

  const enabledPrompts = []
  const enabled = setup({
    sendTurn: (botId, text) => {
      enabledPrompts.push({ botId, text })
      return { queued: true }
    },
  })
  mkdirSync(path.join(enabled.root, 'bots', 'bot-a'), { recursive: true })
  writeFileSync(path.join(enabled.root, 'bots', 'bot-a', 'bot.json'), '{}')
  writeFileSync(path.join(enabled.root, 'bots', 'bot-a', 'memory-settings.json'), JSON.stringify({
    schema: 1, botId: 'bot-a', autoRetain: true,
  }))
  await assert.rejects(
    enabled.service.refreshPages('bot-a'),
    (error) => error?.code === 'E_MEMORY_INVALID' && /Auto memory is on/.test(error.message),
  )
  assert.equal(enabledPrompts.length, 0)
})

check('retention prompts and snapshots stay content-free and list all changes', async () => {
  const prompt = buildRetainPrompt('bot-a')
  assert.match(prompt, /\/workspace\/\.rayrun\/bots\/bot-a\/memory\//)
  assert.match(prompt, /Do not edit or delete existing notes/)
  assert.match(prompt, /memory\/\.meta\//)
  assert.match(prompt, /memory\/pages\//)
  assert.match(prompt, /Never store secrets/)
  assert.match(prompt, /approval requests or outcomes/)
  assert.throws(() => buildRetainPrompt('../escape'))
  assert.throws(() => buildRefreshPagesPrompt('Bad_Id'))

  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-retain-'))
  roots.push(root)
  const memoryDir = path.join(root, 'memory')
  mkdirSync(path.join(memoryDir, 'pages'), { recursive: true })
  mkdirSync(path.join(memoryDir, '.meta'), { recursive: true })
  writeFileSync(path.join(memoryDir, '.meta', 'hidden.json'), '{}')
  writeFileSync(path.join(memoryDir, 'prefs.md'), 'one')
  writeFileSync(path.join(memoryDir, 'pages', 'profile.md'), 'page')
  const before = snapshotMemory(memoryDir)
  assert.deepEqual([...before.keys()].sort(), ['memory/pages/profile.md', 'memory/prefs.md'])
  writeFileSync(path.join(memoryDir, 'prefs.md'), 'one two')
  writeFileSync(path.join(memoryDir, 'new.md'), 'new')
  writeFileSync(path.join(memoryDir, 'pages', 'profile.md'), 'page two')
  assert.deepEqual(diffMemorySnapshots(before, snapshotMemory(memoryDir)), [
    'memory/new.md', 'memory/pages/profile.md', 'memory/prefs.md',
  ])
  for (let index = 0; index < 12; index += 1) writeFileSync(path.join(memoryDir, `extra-${index}.md`), 'x')
  const allChanged = diffMemorySnapshots(before, snapshotMemory(memoryDir))
  assert.equal(allChanged.length, 15)
  assert.equal(allChanged.slice(0, 10).length, 10)

  assert.deepEqual(
    combineUsage(
      { inputTokens: 5, outputTokens: 2, totalTokens: 7, cacheReadTokens: 4 },
      { inputTokens: 3, outputTokens: 4, totalTokens: 9, cacheReadTokens: 1 },
    ),
    { inputTokens: 8, outputTokens: 6, cacheReadTokens: 5, totalTokens: 16 },
  )
  assert.deepEqual(combineUsage({ inputTokens: 5, outputTokens: 2 }, null), { inputTokens: 5, outputTokens: 2 })
  assert.equal(combineUsage(null, null), null)
  assert.deepEqual(
    combineUsage({ inputTokens: 5, outputTokens: 2, totalTokens: 7 }, { inputTokens: 1, outputTokens: 1 }),
    { inputTokens: 6, outputTokens: 3 },
  )
})


check('retention preserves supersedes links, file modes and invalid UTF-8 files', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-retain-lossless-'))
  roots.push(root)
  const memoryDir = path.join(root, 'memory')
  mkdirSync(memoryDir, { recursive: true })
  writeFileSync(path.join(memoryDir, 'sk-oldname12345.md'), 'old token-like filename body')
  writeFileSync(path.join(memoryDir, 'new.md'), [
    '---',
    'type: fact',
    'source: bot',
    'supersedes: sk-oldname12345.md',
    '---',
    'new body with sk-newtoken123456789',
    '',
  ].join('\n'))
  writeFileSync(path.join(memoryDir, 'note.md'), 'contact user@example.com for updates\n')
  chmodSync(path.join(memoryDir, 'note.md'), 0o644)
  const invalidBytes = Buffer.from([0x66, 0xff, 0xfe, 0x0a])
  writeFileSync(path.join(memoryDir, 'bad.md'), invalidBytes)

  const applied = applyRetainSupersedes({ memoryDir, changed: ['memory/new.md'] })
  assert.deepEqual(applied.superseded, [
    { name: 'sk-oldname12345.md', supersededBy: 'new.md' },
  ])
  const result = redactChangedMemory({
    memoryDir,
    changed: ['memory/new.md', 'memory/note.md', 'memory/bad.md'],
    superseded: applied.superseded,
  })
  assert.deepEqual(result.redacted.map((item) => item.file), ['memory/new.md', 'memory/note.md'])
  assert.deepEqual(result.redacted[0].kinds, ['token'])
  assert.deepEqual(result.redacted[1].kinds, ['pii-email'])
  assert.deepEqual(result.failed, [{ file: 'memory/bad.md', reason: 'file is not valid UTF-8' }])
  const newText = readFileSync(path.join(memoryDir, 'new.md'), 'utf8')
  assert.match(newText, /supersedes: sk-oldname12345\.md/)
  assert.match(newText, /\[redacted:token\]/)
  assert.equal(newText.includes('sk-newtoken123456789'), false)
  const notePath = path.join(memoryDir, 'note.md')
  assert.equal(statSync(notePath).mode & 0o777, 0o644)
  assert.match(readFileSync(notePath, 'utf8'), /\[redacted:pii-email\]/)
  assert.deepEqual(readFileSync(path.join(memoryDir, 'bad.md')), invalidBytes)
})

check('retention refuses symlinked metadata/pages directories and keeps existing supersededBy', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-retain-links-'))
  roots.push(root)
  const memoryDir = path.join(root, 'memory')
  const outside = path.join(root, 'outside')
  mkdirSync(memoryDir, { recursive: true })
  mkdirSync(outside, { recursive: true })
  writeFileSync(path.join(memoryDir, 'old.md'), 'old')
  writeFileSync(path.join(memoryDir, 'new.md'), '---\nsupersedes: old.md\n---\nnew')
  symlinkSync(outside, path.join(memoryDir, '.meta'))
  const linked = applyRetainSupersedes({ memoryDir, changed: ['memory/new.md'] })
  assert.deepEqual(linked.superseded, [])
  assert.equal(linked.failed[0].reason, 'replacement metadata is invalid')
  assert.deepEqual(readdirSync(outside), [])

  rmSync(path.join(memoryDir, '.meta'))
  mkdirSync(path.join(memoryDir, '.meta'))
  writeFileSync(path.join(memoryDir, '.meta', 'old.md.json'), JSON.stringify({ supersededBy: 'first.md' }))
  const existing = applyRetainSupersedes({ memoryDir, changed: ['memory/new.md'] })
  assert.deepEqual(existing.superseded, [])
  assert.equal(existing.failed[0].reason, 'target is already superseded')
  assert.deepEqual(JSON.parse(readFileSync(path.join(memoryDir, '.meta', 'old.md.json'), 'utf8')), {
    supersededBy: 'first.md',
  })

  const pagesOutside = path.join(root, 'pages-outside')
  mkdirSync(pagesOutside)
  writeFileSync(path.join(pagesOutside, 'guide.md'), 'contact user@example.com\n')
  symlinkSync(pagesOutside, path.join(memoryDir, 'pages'))
  const pageRedaction = redactChangedMemory({ memoryDir, changed: ['memory/pages/guide.md'] })
  assert.deepEqual(pageRedaction.redacted, [])
  assert.equal(pageRedaction.failed[0].reason, 'parent directory is invalid')
  assert.match(readFileSync(path.join(pagesOutside, 'guide.md'), 'utf8'), /user@example\.com/)
})

check('retained notice data stays within the 1 KiB routine limit', () => {
  const files = Array.from({ length: 12 }, (_, index) => `memory/${'a'.repeat(185)}-${index}.md`)
  const redacted = files.map((file) => ({ file, kinds: ['token'] }))
  const redactionFailed = files.map((file) => ({ file, reason: 'redaction write failed' }))
  const data = buildRetainedNoticeData({ files, redacted, redactionFailed })
  assert.ok(Buffer.byteLength(JSON.stringify(data), 'utf8') <= 1024)
  assert.deepEqual(data.files, [files[0]])
  assert.ok(data.redactionFailed.length > 0)
  assert.ok(data.redacted.length > 0)
  assert.ok(data.redacted.every((item) => files.includes(item.file)))
  assert.equal(data.files.length + data.filesMore, files.length)
  assert.equal(data.redacted.length + data.redactedMore, redacted.length)
  assert.equal(data.redactionFailed.length + data.redactionFailedMore, redactionFailed.length)
})

check('retention records invalid names, invalid supersedes and unverified links', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-retain-invalid-'))
  roots.push(root)
  const memoryDir = path.join(root, 'memory')
  mkdirSync(memoryDir, { recursive: true })
  const longName = `${'l'.repeat(201)}.md`
  writeFileSync(path.join(memoryDir, longName), 'token sk-longfilename123456')
  const longResult = redactChangedMemory({ memoryDir, changed: [`memory/${longName}`] })
  assert.deepEqual(longResult.failed, [{ file: `memory/${longName}`, reason: 'file name is invalid' }])

  writeFileSync(path.join(memoryDir, 'bad-supersede.md'), [
    '---', 'type: fact', 'supersedes: ../escape.md', '---', 'body',
  ].join('\n'))
  const invalidSupersede = applyRetainSupersedes({ memoryDir, changed: ['memory/bad-supersede.md'] })
  assert.deepEqual(invalidSupersede.failed, [{ file: 'bad-supersede.md', reason: 'supersedes metadata is invalid' }])

  writeFileSync(path.join(memoryDir, 'missing-link.md'), [
    '---', 'type: fact', 'supersedes: sk-missingtoken123456.md', '---', 'body',
  ].join('\n'))
  assert.equal(
    applyRetainSupersedes({ memoryDir, changed: ['memory/missing-link.md'] }).failed[0].reason,
    'supersedes target does not exist',
  )
  const missingRedact = redactChangedMemory({ memoryDir, changed: ['memory/missing-link.md'] })
  assert.deepEqual(missingRedact.redacted, [{ file: 'memory/missing-link.md', kinds: ['token'] }])
  assert.match(readFileSync(path.join(memoryDir, 'missing-link.md'), 'utf8'), /\[redacted:token\]\.md/)

  writeFileSync(path.join(memoryDir, 'quoted.md'), [
    '---', 'type: fact', '"supersedes": sk-quotedtoken123456.md', '---', 'body',
  ].join('\n'))
  const quotedRedact = redactChangedMemory({ memoryDir, changed: ['memory/quoted.md'] })
  assert.deepEqual(quotedRedact.redacted, [{ file: 'memory/quoted.md', kinds: ['token'] }])

  writeFileSync(path.join(memoryDir, 'sk-precreated123456.md'), 'target exists')
  writeFileSync(path.join(memoryDir, 'inactive-link.md'), [
    '---', 'type: fact', 'supersedes: sk-precreated123456.md',
    'expiredAt: 2020-01-01T00:00:00Z', '---', 'body',
  ].join('\n'))
  const inactiveApplied = applyRetainSupersedes({ memoryDir, changed: ['memory/inactive-link.md'] })
  assert.equal(inactiveApplied.superseded.length, 0)
  const inactiveRedact = redactChangedMemory({
    memoryDir,
    changed: ['memory/inactive-link.md'],
    superseded: inactiveApplied.superseded,
  })
  assert.deepEqual(inactiveRedact.redacted, [{ file: 'memory/inactive-link.md', kinds: ['token'] }])
  assert.match(readFileSync(path.join(memoryDir, 'inactive-link.md'), 'utf8'), /supersedes: \[redacted:token\]\.md/)

  if (process.platform !== 'win32') {
    writeFileSync(path.join(memoryDir, 'back\\slash.md'), 'body sk-backslashtoken123456')
    const backslash = redactChangedMemory({ memoryDir, changed: ['memory/back\\slash.md'] })
    assert.deepEqual(backslash.redacted, [{ file: 'memory/back\\slash.md', kinds: ['token'] }])
    assert.match(readFileSync(path.join(memoryDir, 'back\\slash.md'), 'utf8'), /\[redacted:token\]/)
  }

  writeFileSync(path.join(memoryDir, 'sk-commenttarget123456.md'), 'comment target')
  writeFileSync(path.join(memoryDir, 'commented.md'), [
    '---', 'type: fact', 'supersedes: sk-commenttarget123456.md # keep',
    '---', 'body sk-abcdefgh12345678',
  ].join('\n'))
  const commented = applyRetainSupersedes({ memoryDir, changed: ['memory/commented.md'] })
  assert.deepEqual(commented.superseded, [
    { name: 'sk-commenttarget123456.md', supersededBy: 'commented.md' },
  ])
  const commentedRedact = redactChangedMemory({
    memoryDir,
    changed: ['memory/commented.md'],
    superseded: commented.superseded,
  })
  assert.deepEqual(commentedRedact.redacted, [{ file: 'memory/commented.md', kinds: ['token'] }])
  const commentedText = readFileSync(path.join(memoryDir, 'commented.md'), 'utf8')
  assert.match(commentedText, /supersedes: sk-commenttarget123456\.md # keep/)
  assert.equal(commentedText.includes('sk-abcdefgh12345678'), false)

  writeFileSync(path.join(memoryDir, 'bad-utf8.md'), Buffer.from([0xff, 0xfe]))
  assert.equal(
    applyRetainSupersedes({ memoryDir, changed: ['memory/bad-utf8.md'] }).failed[0].reason,
    'note is not valid UTF-8',
  )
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
