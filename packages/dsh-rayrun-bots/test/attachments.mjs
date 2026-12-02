/**
 * Local attachment staging checks.
 *
 *   node test/attachments.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_FILES, attachmentDirectory, pruneAttachments,
  publicAttachments, removeAttachments, resolveAttachments, stageAttachment,
} from '../lib/attachments.js'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []

function setup() {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-attachments-'))
  roots.push(root)
  return root
}

check('stages a private file and resolves only its public metadata', () => {
  const root = setup()
  const bytes = Buffer.from('hello attachment')
  const staged = stageAttachment(root, 'bot-a', { name: '../notes/plan.txt', bytes })
  assert.match(staged.id, /^att-/)
  assert.equal(staged.name, '../notes/plan.txt')
  assert.equal(staged.size, bytes.length)
  const resolved = resolveAttachments(root, 'bot-a', [staged.id])
  assert.equal(resolved.length, 1)
  assert.equal(resolved[0].name, '../notes/plan.txt')
  assert.equal(resolved[0].size, bytes.length)
  assert.equal(resolved[0].storedName, 'plan.txt')
  assert.equal(readFileSync(resolved[0].localPath, 'utf8'), 'hello attachment')
  if (process.platform !== 'win32') assert.equal(statSync(resolved[0].localPath).mode & 0o777, 0o600)
  assert.deepEqual(publicAttachments(resolved), [{ id: staged.id, name: '../notes/plan.txt', size: bytes.length }])
  assert.deepEqual(resolveAttachments(root, 'bot-a', undefined), [])
})

check('sanitizes names that have no safe basename', () => {
  const root = setup()
  const staged = stageAttachment(root, 'bot-a', { name: '..', bytes: Buffer.from('x') })
  const [resolved] = resolveAttachments(root, 'bot-a', [staged.id])
  assert.equal(resolved.storedName, 'file')
  assert.ok(resolved.localPath.startsWith(attachmentDirectory(root, 'bot-a', staged.id)))
})

check('rejects empty, oversized, malformed and too many attachments', () => {
  const root = setup()
  assert.throws(
    () => stageAttachment(root, 'bot-a', { name: 'empty.txt', bytes: Buffer.alloc(0) }),
    (error) => error?.code === 'E_ATTACHMENT_INVALID',
  )
  assert.throws(
    () => stageAttachment(root, 'bot-a', { name: 'big.bin', bytes: Buffer.alloc(ATTACHMENT_MAX_BYTES + 1) }),
    (error) => error?.code === 'E_ATTACHMENT_TOO_LARGE',
  )
  assert.throws(
    () => stageAttachment(root, 'bot-a', { name: '', bytes: Buffer.from('x') }),
    (error) => error?.code === 'E_ATTACHMENT_INVALID',
  )
  assert.throws(
    () => stageAttachment(root, 'bad id!', { name: 'x.txt', bytes: Buffer.from('x') }),
    (error) => error?.code === 'E_BOT_INVALID',
  )
  const ids = []
  for (let i = 0; i < ATTACHMENT_MAX_FILES + 1; i += 1) {
    ids.push(stageAttachment(root, 'bot-a', { name: `f${i}.txt`, bytes: Buffer.from(String(i)) }).id)
  }
  assert.throws(
    () => resolveAttachments(root, 'bot-a', ids),
    (error) => error?.code === 'E_ATTACHMENT_INVALID',
  )
})

check('rejects unknown, duplicated, cross-bot and missing files', () => {
  const root = setup()
  const staged = stageAttachment(root, 'bot-a', { name: 'a.txt', bytes: Buffer.from('a') })
  assert.throws(
    () => resolveAttachments(root, 'bot-a', ['att-00000000-0000-4000-8000-000000000000']),
    (error) => error?.code === 'E_ATTACHMENT_UNKNOWN',
  )
  assert.throws(
    () => resolveAttachments(root, 'bot-a', [staged.id, staged.id]),
    (error) => error?.code === 'E_ATTACHMENT_INVALID',
  )
  assert.throws(
    () => resolveAttachments(root, 'bot-b', [staged.id]),
    (error) => error?.code === 'E_ATTACHMENT_UNKNOWN',
  )
  const [resolved] = resolveAttachments(root, 'bot-a', [staged.id])
  rmSync(resolved.localPath)
  assert.throws(
    () => resolveAttachments(root, 'bot-a', [staged.id]),
    (error) => error?.code === 'E_ATTACHMENT_UNKNOWN',
  )
})

check('rejects a total above the per-message cap', () => {
  const root = setup()
  const ids = []
  for (let i = 0; i < 3; i += 1) {
    ids.push(stageAttachment(root, 'bot-a', {
      name: `large-${i}.bin`,
      bytes: Buffer.alloc(9 * 1024 * 1024, i + 1),
    }).id)
  }
  assert.throws(
    () => resolveAttachments(root, 'bot-a', ids),
    (error) => error?.code === 'E_ATTACHMENT_TOO_LARGE',
  )
})

check('removes staged files and prunes old leftovers', () => {
  const root = setup()
  const staged = stageAttachment(root, 'bot-a', { name: 'old.txt', bytes: Buffer.from('old') })
  const old = attachmentDirectory(root, 'bot-a', staged.id)
  const stamp = new Date(Date.now() - 48 * 60 * 60 * 1000)
  utimesSync(old, stamp, stamp)
  pruneAttachments(root, { now: Date.now(), maxAgeMs: 24 * 60 * 60 * 1000 })
  assert.equal(existsSync(old), false)

  // A corrupt metadata file fails closed instead of being treated as empty.
  const second = stageAttachment(root, 'bot-a', { name: 'keep.txt', bytes: Buffer.from('keep') })
  writeFileSync(path.join(attachmentDirectory(root, 'bot-a', second.id), 'meta.json'), '{')
  assert.throws(
    () => resolveAttachments(root, 'bot-a', [second.id]),
    (error) => error?.code === 'E_ATTACHMENT_UNKNOWN',
  )
  removeAttachments(root, 'bot-a', [second.id])
  assert.equal(existsSync(attachmentDirectory(root, 'bot-a', second.id)), false)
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
console.log(`${checks.length - failed}/${checks.length} attachment checks passed`)
if (failed) process.exitCode = 1
