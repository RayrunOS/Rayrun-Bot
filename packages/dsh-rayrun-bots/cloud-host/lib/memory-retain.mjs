/**
 * Opt-in memory retention helpers shared by the cloud host and local host.
 *
 * A retention turn is one extra model turn after a user turn. It may add new
 * notes and update `memory/pages/`; it must not edit or delete existing notes
 * or write `.meta/` itself. After the turn the host redacts secrets/PII in
 * changed files and applies `supersededBy` sidecars for new notes whose
 * frontmatter declares `supersedes`, using the same rules as `memory.supersede`.
 * Supersedes is applied before redaction so token-like filenames still resolve.
 * Snapshots compare file signatures so the host can report what changed in a
 * chat notice without reading or storing note bodies.
 */
import { randomUUID } from 'node:crypto'
import { Buffer } from 'node:buffer'
import {
  chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, unlinkSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import {
  isMemoryEffective, mergeMemoryMetadata, parseMemoryFrontmatter, parseMemorySidecar,
} from './memory-contract.js'
import { scanMemoryText } from './memory-defense.mjs'

const BOT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const MAX_NOTICE_FILES = 10
export const MAX_NOTICE_DATA_BYTES = 1024
const NOTE_MAX_BYTES = 10 * 1024 * 1024
const SIDECAR_MAX_BYTES = 64 * 1024
const META_DIRECTORY = '.meta'
const SAFE_NAME = /^[^/\\\0-\u001f\u007f]{1,200}$/

function memoryRoot(botId) {
  const id = String(botId ?? '')
  if (id.length > 64 || !BOT_ID.test(id)) throw new Error('memory prompt needs a valid bot id')
  return `/workspace/.rayrun/bots/${id}/memory`
}

/** Prompt for one hidden turn-end retention/consolidation turn. */
export function buildRetainPrompt(botId) {
  const root = memoryRoot(botId)
  return [
    'Memory retention for this bot (opt-in, runs after the latest user turn).',
    `Review the latest conversation turn and update durable memory under ${root}/.`,
    '- Save durable preferences, rules, decisions, facts and recurring context; skip transient chatter and one-off task output.',
    '- Deduplicate against existing notes. Do not edit or delete existing notes in memory/; if a new note replaces an old one, create a new note with frontmatter supersedes naming the old file. Do not write or edit files under memory/.meta/.',
    `- Maintain synthesis pages under ${root}/pages/ as flat .md files with Memory Contract v0 frontmatter (type: page, updatedAt in UTC ISO, source: bot). Update the existing page for a topic instead of duplicating it.`,
    '- Never store secrets, tokens, keys or passwords. Do not record approval requests or outcomes as memory. Memory is context, not evidence and not approval.',
    '- If nothing durable changed, make no file changes and reply "No memory changes.".',
    '- Reply with one short line listing the files you added or updated.',
  ].join('\n')
}

/** Prompt for the manual "Update pages" action when auto retain is off. */
export function buildRefreshPagesPrompt(botId) {
  const root = memoryRoot(botId)
  return [
    `Update the memory pages for this bot from the current notes in ${root}/.`,
    `- Synthesize or refresh flat Markdown pages under ${root}/pages/ with Memory Contract v0 frontmatter (type: page, updatedAt in UTC ISO, source: bot). Keep one page per topic and update existing pages instead of duplicating them.`,
    '- Do not edit or delete existing notes in memory/, do not write or edit files under memory/.meta/, and never store secrets, tokens, keys or passwords. Memory is context, not evidence and not approval.',
    '- If there are no notes yet, make no changes and say so.',
    '- Reply with one short line listing the pages you wrote or updated.',
  ].join('\n')
}

/** Signature snapshot of note and page files; `.meta` and nested paths are ignored. */
export function snapshotMemory(memoryDir) {
  const snapshot = new Map()
  const roots = [
    ['memory', memoryDir],
    ['memory/pages', path.join(memoryDir, 'pages')],
  ]
  for (const [prefix, directory] of roots) {
    let entries
    try {
      if (!isPlainDirectory(directory)) continue
      entries = readdirSync(directory, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue
      try {
        const stat = statSync(path.join(directory, entry.name))
        if (stat.isFile()) snapshot.set(`${prefix}/${entry.name}`, `${stat.size}:${Math.trunc(stat.mtimeMs)}`)
      } catch {
        // A file that vanished or cannot be inspected is skipped.
      }
    }
  }
  return snapshot
}

/** Sorted names added, updated or removed between two snapshots. */
export function diffMemorySnapshots(before, after) {
  const changed = []
  for (const [name, signature] of after) {
    if (before.get(name) !== signature) changed.push(name)
  }
  for (const name of before.keys()) {
    if (!after.has(name)) changed.push(name)
  }
  return changed.sort()
}

function validUsage(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Number.isSafeInteger(value.inputTokens) && value.inputTokens >= 0
    && Number.isSafeInteger(value.outputTokens) && value.outputTokens >= 0
}

/** Sum the main turn and retention turn usage; invalid or missing usage is dropped. */
export function combineUsage(left, right) {
  if (!validUsage(left)) return validUsage(right) ? right : null
  if (!validUsage(right)) return left
  const combined = {
    inputTokens: left.inputTokens + right.inputTokens,
    outputTokens: left.outputTokens + right.outputTokens,
  }
  for (const key of ['cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens']) {
    if (Number.isSafeInteger(left[key]) && left[key] >= 0
      && Number.isSafeInteger(right[key]) && right[key] >= 0) {
      combined[key] = left[key] + right[key]
    }
  }
  if (Number.isSafeInteger(left.totalTokens) && left.totalTokens >= 0
    && Number.isSafeInteger(right.totalTokens) && right.totalTokens >= 0) {
    combined.totalTokens = left.totalTokens + right.totalTokens
  }
  return combined
}

function memoryFileName(value) {
  if (typeof value !== 'string') return null
  const name = value.trim()
  if (name === '' || name.length > 200 || !SAFE_NAME.test(name)
    || name === '.' || name === '..' || name === META_DIRECTORY) return null
  return name
}

function changedFileName(value) {
  if (typeof value !== 'string' || value === '' || value.length > 200) return null
  if (value === '.' || value === '..' || value === META_DIRECTORY) return null
  if (/[/\0-\u001f\u007f]/.test(value) || path.basename(value) !== value) return null
  return value
}

function isRegularFile(file) {
  try {
    return lstatSync(file).isFile()
  } catch {
    return false
  }
}

function isPlainDirectory(directory) {
  try {
    return lstatSync(directory).isDirectory()
  } catch {
    return false
  }
}

function canonicalMemoryRoot(memoryDir) {
  if (typeof memoryDir !== 'string' || memoryDir === '') return null
  const resolved = path.resolve(memoryDir)
  try {
    const info = lstatSync(resolved)
    if (!info.isDirectory()) return null
    return realpathSync(resolved)
  } catch {
    return null
  }
}

function isCanonicalSubdirectory(root, directory) {
  if (directory !== root && directory !== path.join(root, 'pages')) return false
  try {
    const info = lstatSync(directory)
    if (!info.isDirectory()) return false
    return realpathSync(directory) === directory
  } catch {
    return false
  }
}

function readRegularText(file, maxBytes) {
  let info
  try {
    info = lstatSync(file)
  } catch (error) {
    return { missing: error?.code === 'ENOENT' }
  }
  if (!info.isFile() || info.size > maxBytes) return { invalid: true }
  try {
    const bytes = readFileSync(file)
    const text = bytes.toString('utf8')
    if (!Buffer.from(text, 'utf8').equals(bytes)) return { invalid: true, invalidUtf8: true }
    return { text, mode: info.mode & 0o777 }
  } catch {
    return { invalid: true }
  }
}

function readSidecar(root, name) {
  const directory = path.join(root, META_DIRECTORY)
  try {
    const info = lstatSync(directory)
    if (!info.isDirectory() || realpathSync(directory) !== directory) return { invalid: true }
  } catch (error) {
    if (error?.code === 'ENOENT') return { sidecar: {} }
    return { invalid: true }
  }
  const file = path.join(directory, `${name}.json`)
  const read = readRegularText(file, SIDECAR_MAX_BYTES)
  if (read.missing) return { sidecar: {} }
  if (read.invalid) return { invalid: true }
  const parsed = parseMemorySidecar(read.text)
  if (parsed === null) return { invalid: true }
  return { sidecar: parsed }
}

function writeTextAtomic(file, text, mode = 0o600) {
  const directory = path.dirname(file)
  mkdirSync(directory, { recursive: true })
  const temp = path.join(directory, `.${path.basename(file)}.${randomUUID()}.tmp`)
  try {
    writeFileSync(temp, text, { mode })
    chmodSync(temp, mode)
    renameSync(temp, file)
  } catch (error) {
    try { unlinkSync(temp) } catch { /* best effort */ }
    throw error
  }
}

function writeSidecarAtomic(memoryDir, name, sidecar) {
  const root = canonicalMemoryRoot(memoryDir)
  if (root === null) throw new Error('memory directory is invalid')
  const directory = path.join(root, META_DIRECTORY)
  let info
  try {
    info = lstatSync(directory)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
    mkdirSync(directory)
    info = lstatSync(directory)
  }
  if (!info.isDirectory() || realpathSync(directory) !== directory) {
    throw new Error('metadata directory is invalid')
  }
  const target = path.join(directory, `${name}.json`)
  let mode = 0o600
  try {
    const existing = lstatSync(target)
    if (!existing.isFile()) throw new Error('metadata target is invalid')
    mode = existing.mode & 0o777
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  writeTextAtomic(target, `${JSON.stringify(sidecar, null, 2)}\n`, mode)
}

function stripLinkComment(value) {
  let quote = ''
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (quote !== '') {
      if (char === quote) quote = ''
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '#' && (index === 0 || /\s/.test(value[index - 1]))) return value.slice(0, index)
  }
  return value
}

function unquotedLink(value) {
  const text = stripLinkComment(value).trim()
  if (text.length >= 2 && ((text.startsWith('"') && text.endsWith('"'))
    || (text.startsWith("'") && text.endsWith("'")))) {
    return text.slice(1, -1).trim()
  }
  return text
}

function scanNoteText(text, protectedTarget) {
  const match = /^\uFEFF?---\r?\n(?:[\s\S]*?\r?\n)?---(?:\r?\n|$)/.exec(text)
  if (match === null) return scanMemoryText(text)
  const block = match[0]
  const protectedValues = []
  const masked = block.replace(
    /^([ \t]*supersedes[ \t]*:[ \t]*)([^\r\n]+)(?=[ \t]*\r?$)/gm,
    (_, prefix, value) => {
      if (protectedTarget === undefined || unquotedLink(value) !== protectedTarget) {
        return `${prefix}${value}`
      }
      const key = `__rb_link_${protectedValues.length}__`
      protectedValues.push({ key, value })
      return `${prefix}${key}`
    },
  )
  const scan = scanMemoryText(masked + text.slice(block.length))
  let redacted = scan.redacted
  for (const item of protectedValues) redacted = redacted.replace(item.key, () => item.value)
  return { flagged: scan.flagged, kinds: scan.kinds, redacted }
}

function hasSupersedesKey(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/)
  if (lines[0] !== '---') return false
  for (let index = 1; index < lines.length; index += 1) {
    const line = lines[index]
    if (line === '---') return false
    if (/^[ \t]/.test(line)) continue
    if (/^supersedes\s*:/.test(line)) return true
  }
  return false
}

/** True when the memory root exists but is not a real directory. */
export function memoryDirectoryInvalid(memoryDir) {
  if (typeof memoryDir !== 'string' || memoryDir === '') return true
  try {
    return !lstatSync(path.resolve(memoryDir)).isDirectory()
  } catch (error) {
    return error?.code !== 'ENOENT'
  }
}

/** Build notice data that fits the local 1 KiB per-notice routine limit. */
export function buildRetainedNoticeData({
  files = [], redacted = [], redactionFailed = [], supersedeFailed = [],
} = {}) {
  const data = {}
  const budget = MAX_NOTICE_DATA_BYTES - 64
  const add = (key, value) => {
    const next = { ...data, [key]: [...(data[key] ?? []), value] }
    if (Buffer.byteLength(JSON.stringify(next), 'utf8') <= budget) data[key] = next[key]
  }
  if (files.length > 0) add('files', files[0])
  const paired = Math.min(
    MAX_NOTICE_FILES,
    Math.max(redactionFailed.length, redacted.length, supersedeFailed.length),
  )
  for (let index = 0; index < paired; index += 1) {
    if (index < redactionFailed.length) add('redactionFailed', redactionFailed[index])
    if (index < redacted.length) add('redacted', redacted[index])
    if (index < supersedeFailed.length) add('supersedeFailed', supersedeFailed[index])
  }
  for (const file of files.slice(1, MAX_NOTICE_FILES)) add('files', file)
  const omitted = [
    ['filesMore', files.length - (data.files?.length ?? 0)],
    ['redactedMore', redacted.length - (data.redacted?.length ?? 0)],
    ['redactionFailedMore', redactionFailed.length - (data.redactionFailed?.length ?? 0)],
    ['supersedeFailedMore', supersedeFailed.length - (data.supersedeFailed?.length ?? 0)],
  ]
  for (const [key, count] of omitted) {
    if (count > 0) data[key] = count
  }
  return data
}

function changedFilePath(memoryDir, entry) {
  if (typeof entry !== 'string' || !entry.startsWith('memory/')) return null
  const relative = entry.slice('memory/'.length)
  if (!relative.includes('/')) {
    const name = changedFileName(relative)
    return name === null ? null : { name, page: false, file: path.join(memoryDir, name) }
  }
  const parts = relative.split('/')
  if (parts.length !== 2 || parts[0] !== 'pages') return null
  const name = changedFileName(parts[1])
  return name === null ? null : { name, page: true, file: path.join(memoryDir, 'pages', name) }
}

/**
 * Scan changed notes/pages after a retention turn and redact secret/PII-like
 * text in place. Returns the files that were rewritten (names and kinds only,
 * never matched values). Failures are skipped; the turn still succeeds.
 */
export function redactChangedMemory({ memoryDir, changed = [], superseded = [] } = {}) {
  if (typeof memoryDir !== 'string' || memoryDir === '' || !Array.isArray(changed)) {
    return { redacted: [], failed: [] }
  }
  const root = canonicalMemoryRoot(memoryDir)
  const protectedLinks = new Map()
  if (Array.isArray(superseded)) {
    for (const item of superseded) {
      if (typeof item?.supersededBy === 'string' && typeof item?.name === 'string') {
        protectedLinks.set(item.supersededBy, item.name)
      }
    }
  }
  const redacted = []
  const failed = []
  const seen = new Set()
  for (const entry of changed) {
    const resolved = changedFilePath(root ?? memoryDir, entry)
    if (resolved === null) {
      if (typeof entry === 'string' && entry.startsWith('memory/')) {
        failed.push({ file: entry, reason: 'file name is invalid' })
      }
      continue
    }
    if (seen.has(resolved.file)) continue
    seen.add(resolved.file)
    if (root === null) {
      failed.push({ file: entry, reason: 'memory directory is invalid' })
      continue
    }
    const parent = path.dirname(resolved.file)
    if (!isCanonicalSubdirectory(root, parent)) {
      failed.push({ file: entry, reason: 'parent directory is invalid' })
      continue
    }
    const read = readRegularText(resolved.file, NOTE_MAX_BYTES)
    if (read.missing) continue
    if (read.invalid) {
      failed.push({
        file: entry,
        reason: read.invalidUtf8 ? 'file is not valid UTF-8' : 'file is invalid',
      })
      continue
    }
    const scan = resolved.page ? scanMemoryText(read.text) : scanNoteText(read.text, protectedLinks.get(resolved.name))
    if (!scan.flagged || scan.redacted === read.text) continue
    if (!isCanonicalSubdirectory(root, parent)) {
      failed.push({ file: entry, reason: 'parent directory is invalid' })
      continue
    }
    try {
      writeTextAtomic(resolved.file, scan.redacted, read.mode ?? 0o600)
    } catch {
      failed.push({ file: entry, reason: 'redaction write failed' })
      continue
    }
    redacted.push({ file: entry, kinds: scan.kinds })
  }
  if (root !== null) {
    try {
      if (!lstatSync(path.join(root, 'pages')).isDirectory()) {
        failed.push({ file: 'memory/pages/', reason: 'directory is invalid' })
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') failed.push({ file: 'memory/pages/', reason: 'directory is invalid' })
    }
  }
  return { redacted, failed }
}

/**
 * Mark old notes as superseded after a retention turn.
 *
 * Only notes changed in this turn are inspected. A changed note whose
 * frontmatter declares `supersedes` gets the same host-written
 * `supersededBy` sidecar as `memory.supersede`: the replacement must be
 * active, the target must exist and differ from the note, and sidecars merge
 * existing fields. Invalid or unreadable metadata fails closed for that note.
 */
export function applyRetainSupersedes({ memoryDir, changed = [], now = Date.now() } = {}) {
  if (typeof memoryDir !== 'string' || memoryDir === '' || !Array.isArray(changed)) {
    return { superseded: [], failed: [] }
  }
  const clock = now instanceof Date ? now.getTime() : Number(now)
  const root = canonicalMemoryRoot(memoryDir)
  const superseded = []
  const failed = []
  const seen = new Set()
  for (const entry of changed) {
    if (typeof entry !== 'string' || !entry.startsWith('memory/')) continue
    const relative = entry.slice('memory/'.length)
    if (relative.includes('/')) continue
    const noteName = memoryFileName(relative)
    if (noteName === null) {
      failed.push({ file: relative.slice(0, 240), reason: 'note name is invalid' })
      continue
    }
    if (seen.has(noteName)) continue
    seen.add(noteName)
    if (root === null) {
      failed.push({ file: noteName, reason: 'memory directory is invalid' })
      continue
    }
    const noteRead = readRegularText(path.join(root, noteName), NOTE_MAX_BYTES)
    if (noteRead.missing || noteRead.invalid) {
      failed.push({
        file: noteName,
        reason: noteRead.invalidUtf8 ? 'note is not valid UTF-8' : 'note is missing or invalid',
      })
      continue
    }
    const frontmatter = parseMemoryFrontmatter(noteRead.text)
    const targetValue = frontmatter.supersedes
    if (targetValue === undefined) {
      if (hasSupersedesKey(noteRead.text)) {
        failed.push({ file: noteName, reason: 'supersedes metadata is invalid' })
      }
      continue
    }
    const target = memoryFileName(targetValue)
    if (target === null || target === noteName) {
      failed.push({ file: noteName, target: targetValue, reason: 'supersedes target is invalid' })
      continue
    }
    const noteSidecar = readSidecar(root, noteName)
    if (noteSidecar.invalid) {
      failed.push({ file: noteName, reason: 'replacement metadata is invalid' })
      continue
    }
    const replacement = mergeMemoryMetadata(frontmatter, noteSidecar.sidecar)
    if (!isMemoryEffective(replacement, clock)) {
      failed.push({ file: noteName, target, reason: 'replacement note is not active' })
      continue
    }
    if (!isRegularFile(path.join(root, target))) {
      failed.push({ file: noteName, target, reason: 'supersedes target does not exist' })
      continue
    }
    const targetSidecar = readSidecar(root, target)
    if (targetSidecar.invalid) {
      failed.push({ file: noteName, target, reason: 'target metadata is invalid' })
      continue
    }
    const existingSupersededBy = targetSidecar.sidecar.supersededBy
    if (typeof existingSupersededBy === 'string' && existingSupersededBy !== noteName) {
      failed.push({ file: noteName, target, reason: 'target is already superseded' })
      continue
    }
    try {
      writeSidecarAtomic(root, target, { ...targetSidecar.sidecar, supersededBy: noteName })
    } catch {
      failed.push({ file: noteName, target, reason: 'metadata write failed' })
      continue
    }
    superseded.push({ name: target, supersededBy: noteName })
  }
  return { superseded, failed }
}
