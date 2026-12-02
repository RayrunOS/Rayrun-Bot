/**
 * Local staging for user attachments.
 *
 * The browser uploads one file to the same-origin host route; this module
 * validates it, writes it under `$DSH_HOME/state/rayrun-bot/attachments/`, and
 * returns only display metadata. The queue and transcript keep `{id,name,size}`;
 * the runtime resolves the staged file by id, uploads it to the bot's cloud
 * workspace, and the turn removes it afterwards. Files are never executed and
 * the stored name is sanitized so a display name cannot escape the directory.
 */
import {
  readFileSync, readdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { assertBotId } from './bot-schema.js'
import { ERROR_CODES } from './errors.js'
import { ensureDirectory, writeJsonAtomic } from './local-store.js'

export const ATTACHMENT_MAX_FILES = 5
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024
export const ATTACHMENT_MAX_TOTAL_BYTES = 25 * 1024 * 1024
export const ATTACHMENT_ID = /^att-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ATTACHMENT_NAME_MAX = 200
const STORED_NAME_MAX = 120
const STORED_NAME = /^[A-Za-z0-9._-]{1,120}$/
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  throw error
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A display name is kept verbatim; the stored name is ASCII and path-safe. */
function storedNameFor(name) {
  const base = String(name).replace(/\\/g, '/').split('/').pop().trim()
  const safe = base
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+/, '')
    .slice(0, STORED_NAME_MAX)
  return safe === '' ? 'file' : safe
}

function attachmentsRoot(root) {
  return path.join(path.resolve(root), 'attachments')
}

export function attachmentDirectory(root, botId, id) {
  return path.join(attachmentsRoot(root), assertBotId(botId), id)
}

function validateName(name) {
  if (typeof name !== 'string') fail(ERROR_CODES.attachmentInvalid, 'attachment name must be a string.')
  const value = name.trim()
  if (value === '' || value.length > ATTACHMENT_NAME_MAX || CONTROL.test(value)) {
    fail(ERROR_CODES.attachmentInvalid, `attachment name must be 1-${ATTACHMENT_NAME_MAX} printable characters.`)
  }
  return value
}

function readMeta(root, botId, id) {
  const directory = attachmentDirectory(root, botId, id)
  let value
  try {
    value = JSON.parse(readFileSync(path.join(directory, 'meta.json'), 'utf8'))
  } catch {
    fail(ERROR_CODES.attachmentUnknown, `Unknown attachment: ${id}.`)
  }
  if (!isObject(value) || value.schema !== 1 || value.id !== id || value.botId !== botId) {
    fail(ERROR_CODES.attachmentUnknown, `Invalid attachment metadata: ${id}.`)
  }
  if (typeof value.name !== 'string' || value.name.trim() === '' || value.name.length > ATTACHMENT_NAME_MAX) {
    fail(ERROR_CODES.attachmentUnknown, `Invalid attachment name: ${id}.`)
  }
  if (typeof value.storedName !== 'string' || !STORED_NAME.test(value.storedName)
    || value.storedName === '.' || value.storedName === '..') {
    fail(ERROR_CODES.attachmentUnknown, `Invalid attachment file name: ${id}.`)
  }
  if (!Number.isInteger(value.size) || value.size < 1 || value.size > ATTACHMENT_MAX_BYTES) {
    fail(ERROR_CODES.attachmentUnknown, `Invalid attachment size: ${id}.`)
  }
  return { ...value, directory }
}

/** Validate one uploaded body and write it to a private staging directory. */
export function stageAttachment(root, botId, { name, bytes } = {}) {
  const bot = assertBotId(botId)
  const displayName = validateName(name)
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    fail(ERROR_CODES.attachmentInvalid, 'The attachment is empty.')
  }
  if (bytes.length > ATTACHMENT_MAX_BYTES) {
    fail(ERROR_CODES.attachmentTooLarge, `Each attachment must be at most ${ATTACHMENT_MAX_BYTES} bytes.`)
  }
  const id = `att-${randomUUID()}`
  const directory = attachmentDirectory(root, bot, id)
  ensureDirectory(directory)
  const storedName = storedNameFor(displayName)
  try {
    writeFileSync(path.join(directory, storedName), bytes, { mode: 0o600, flag: 'wx' })
    writeJsonAtomic(path.join(directory, 'meta.json'), {
      schema: 1,
      id,
      botId: bot,
      name: displayName,
      storedName,
      size: bytes.length,
      createdAt: new Date().toISOString(),
    })
  } catch (error) {
    try { rmSync(directory, { recursive: true, force: true }) } catch { /* best effort */ }
    throw error
  }
  return { id, name: displayName, size: bytes.length }
}

/** Resolve staged ids for one bot; metadata only plus the local path. */
export function resolveAttachments(root, botId, ids) {
  if (ids === undefined) return []
  if (!Array.isArray(ids) || ids.length > ATTACHMENT_MAX_FILES) {
    fail(ERROR_CODES.attachmentInvalid, `At most ${ATTACHMENT_MAX_FILES} attachments are allowed.`)
  }
  const bot = assertBotId(botId)
  const seen = new Set()
  let total = 0
  return ids.map((id) => {
    if (typeof id !== 'string' || !ATTACHMENT_ID.test(id) || seen.has(id)) {
      fail(ERROR_CODES.attachmentInvalid, 'attachmentIds must be unique attachment ids.')
    }
    seen.add(id)
    const meta = readMeta(root, bot, id)
    const localPath = path.join(meta.directory, meta.storedName)
    let stat
    try {
      stat = statSync(localPath)
    } catch {
      fail(ERROR_CODES.attachmentUnknown, `The attachment file is missing: ${id}.`)
    }
    if (!stat.isFile() || stat.size !== meta.size) {
      fail(ERROR_CODES.attachmentUnknown, `The attachment file does not match its metadata: ${id}.`)
    }
    total += meta.size
    if (total > ATTACHMENT_MAX_TOTAL_BYTES) {
      fail(ERROR_CODES.attachmentTooLarge, `Attachments must total at most ${ATTACHMENT_MAX_TOTAL_BYTES} bytes.`)
    }
    return {
      id: meta.id,
      name: meta.name,
      size: meta.size,
      storedName: meta.storedName,
      localPath,
    }
  })
}

/** Display metadata for the queue and transcript. */
export function publicAttachments(list) {
  return (Array.isArray(list) ? list : []).map(({ id, name, size }) => ({ id, name, size }))
}

/** Remove staged files after a turn attempt; never fails the turn. */
export function removeAttachments(root, botId, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return
  for (const id of ids) {
    if (typeof id !== 'string' || !ATTACHMENT_ID.test(id)) continue
    try {
      rmSync(attachmentDirectory(root, botId, id), { recursive: true, force: true })
    } catch {
      // Cleanup is best effort; a later prune removes leftovers.
    }
  }
}

/** Drop staging directories left behind by a crashed host. */
export function pruneAttachments(root, { maxAgeMs = 24 * 60 * 60 * 1000, now = Date.now() } = {}) {
  const base = attachmentsRoot(root)
  let bots
  try {
    bots = readdirSync(base, { withFileTypes: true })
  } catch {
    return
  }
  for (const bot of bots) {
    if (!bot.isDirectory()) continue
    let ids
    try {
      ids = readdirSync(path.join(base, bot.name), { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of ids) {
      if (!entry.isDirectory()) continue
      const directory = path.join(base, bot.name, entry.name)
      try {
        if (now - statSync(directory).mtimeMs > maxAgeMs) {
          rmSync(directory, { recursive: true, force: true })
        }
      } catch {
        // A disappearing directory is already gone.
      }
    }
  }
}
