/**
 * Memory Contract v0 metadata for one bot's cloud Memory.
 *
 * A note may start with a flat YAML-style frontmatter block between `---`
 * lines. User actions (expire/supersede) are stored by the host in
 * `memory/.meta/<name>.json`; reading merges both and lets the sidecar win on
 * conflicting fields. This module only parses and validates metadata: it never
 * writes notes or sidecars, never stores bodies or secrets, and memory stays
 * untrusted context rather than evidence or an approval.
 */

export const MEMORY_METADATA_FIELDS = Object.freeze([
  'type', 'createdAt', 'updatedAt', 'source', 'confidence',
  'validUntil', 'expiredAt', 'supersedes', 'supersededBy', 'tags',
])

const TYPES = new Set(['fact', 'experience', 'observation', 'page'])
const SOURCES = new Set(['user', 'bot', 'routine'])
const TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|([+-])(\d{2}):(\d{2}))$/
const CONTROL = /[\u0000-\u001f\u007f]/
const MAX_REF = 200
const MAX_SOURCE = 500
const MAX_TAG = 64
const MAX_TAGS = 32

function daysInMonth(year, month) {
  if (month === 2) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31
}

/** Parse a strict calendar ISO timestamp to epoch milliseconds; invalid is undefined. */
function parseTimestamp(value) {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  const match = TIMESTAMP.exec(text)
  if (match === null) return undefined
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fraction, zone, sign, offsetHourText, offsetMinuteText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const hour = Number(hourText)
  const minute = Number(minuteText)
  const second = Number(secondText)
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return undefined
  if (hour > 23 || minute > 59 || second > 59) return undefined
  let offsetMinutes = 0
  if (zone !== 'Z') {
    const offsetHour = Number(offsetHourText)
    const offsetMinute = Number(offsetMinuteText)
    if (offsetHour > 23 || offsetMinute > 59) return undefined
    offsetMinutes = (sign === '-' ? -1 : 1) * (offsetHour * 60 + offsetMinute)
  }
  const milliseconds = fraction === undefined ? 0 : Number(fraction.padEnd(3, '0'))
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  date.setUTCHours(hour, minute, second, milliseconds)
  const time = date.getTime() - offsetMinutes * 60_000
  return Number.isFinite(time) ? time : undefined
}

function normalizeField(key, value) {
  switch (key) {
    case 'type':
      if (typeof value === 'string' && TYPES.has(value.trim())) return value.trim()
      return undefined
    case 'createdAt':
    case 'updatedAt':
    case 'validUntil':
    case 'expiredAt': {
      if (typeof value !== 'string') return undefined
      const text = value.trim()
      if (parseTimestamp(text) === undefined) return undefined
      return text
    }
    case 'source': {
      if (typeof value !== 'string') return undefined
      const text = value.trim()
      if (text === '' || text.length > MAX_SOURCE || CONTROL.test(text)) return undefined
      if (SOURCES.has(text)) return text
      try {
        const url = new URL(text)
        if (url.protocol === 'http:' || url.protocol === 'https:') return text
      } catch { /* not a URL */ }
      return undefined
    }
    case 'confidence': {
      const number = typeof value === 'number'
        ? value
        : typeof value === 'string' && value.trim() !== '' ? Number(value.trim()) : NaN
      return Number.isFinite(number) && number >= 0 && number <= 1 ? number : undefined
    }
    case 'supersedes':
    case 'supersededBy': {
      if (typeof value !== 'string') return undefined
      const text = value.trim()
      if (text === '' || text.length > MAX_REF || text === '.' || text === '..'
        || /[\\/]/.test(text) || CONTROL.test(text)) {
        return undefined
      }
      return text
    }
    case 'tags': {
      if (!Array.isArray(value) || value.length > MAX_TAGS) return undefined
      const tags = []
      for (const item of value) {
        if (typeof item !== 'string') return undefined
        const tag = item.trim()
        if (tag === '' || tag.length > MAX_TAG || CONTROL.test(tag)) return undefined
        tags.push(tag)
      }
      return tags
    }
    default:
      return undefined
  }
}

/** Validate a metadata object, dropping absent fields and reporting invalid ones. */
export function normalizeMemoryMetadata(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { metadata: {}, invalid: ['metadata'] }
  }
  const metadata = {}
  const invalid = []
  for (const key of MEMORY_METADATA_FIELDS) {
    if (!Object.hasOwn(value, key)) continue
    const raw = value[key]
    if (raw === null || raw === undefined) continue
    const normalized = normalizeField(key, raw)
    if (normalized === undefined) invalid.push(key)
    else metadata[key] = normalized
  }
  return { metadata, invalid }
}

function stripComment(value) {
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

function unquote(value) {
  const text = value.trim()
  if (text.length >= 2 && ((text.startsWith('"') && text.endsWith('"'))
    || (text.startsWith("'") && text.endsWith("'")))) {
    return text.slice(1, -1)
  }
  return text
}

function parseInlineList(value) {
  if (!value.startsWith('[') || !value.endsWith(']')) return undefined
  const inner = value.slice(1, -1).trim()
  if (inner === '') return []
  const parts = []
  let current = ''
  let quote = ''
  for (const char of inner) {
    if (quote !== '') {
      if (char === quote) quote = ''
      else current += char
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === ',') {
      parts.push(current.trim())
      current = ''
      continue
    }
    current += char
  }
  if (quote !== '') return undefined
  parts.push(current.trim())
  return parts.filter((part) => part !== '')
}

function decodeNoteText(content) {
  const decoded = Buffer.isBuffer(content) ? content.toString('utf8') : String(content ?? '')
  return decoded.startsWith('\uFEFF') ? decoded.slice(1) : decoded
}

function frontmatterEnd(lines) {
  if (lines[0] !== '---') return -1
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index] === '---') return index
  }
  return -1
}

/** Parse optional frontmatter into validated metadata; no frontmatter is valid. */
export function parseMemoryFrontmatter(content) {
  const lines = decodeNoteText(content).split(/\r?\n/)
  const end = frontmatterEnd(lines)
  if (end === -1) return {}
  const fields = {}
  for (const raw of lines.slice(1, end)) {
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue
    // Nested YAML is not part of the contract.
    if (/^[ \t]/.test(raw)) continue
    const match = /^([A-Za-z][A-Za-z0-9]*)\s*:(.*)$/.exec(raw)
    if (match === null || !MEMORY_METADATA_FIELDS.includes(match[1])) continue
    const value = stripComment(match[2]).trim()
    if (value === '') continue
    fields[match[1]] = match[1] === 'tags' ? parseInlineList(value) : unquote(value)
  }
  return normalizeMemoryMetadata(fields).metadata
}

/** Return the note body without its optional frontmatter block. */
export function memoryNoteBody(content) {
  const lines = decodeNoteText(content).split(/\r?\n/)
  const end = frontmatterEnd(lines)
  if (end === -1) return lines.join('\n')
  return lines.slice(end + 1).join('\n')
}

/** Parse a host-written sidecar; invalid JSON or fields return null. */
export function parseMemorySidecar(content) {
  let value
  try {
    value = JSON.parse(String(content))
  } catch {
    return null
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const { metadata, invalid } = normalizeMemoryMetadata(value)
  return invalid.length === 0 ? metadata : null
}

/** Merge frontmatter and sidecar metadata; sidecar fields win conflicts. */
export function mergeMemoryMetadata(frontmatter, sidecar) {
  return { ...(frontmatter ?? {}), ...(sidecar ?? {}) }
}

/** Contract v0 effective rule: not superseded, not expired, before validUntil. */
export function isMemoryEffective(metadata, now = Date.now()) {
  if (metadata === null || typeof metadata !== 'object') return true
  if (metadata.supersededBy !== undefined) return false
  if (metadata.expiredAt !== undefined) return false
  if (metadata.validUntil !== undefined) {
    const deadline = parseTimestamp(metadata.validUntil)
    const time = now instanceof Date ? now.getTime() : Number(now)
    if (deadline === undefined || !Number.isFinite(time) || time >= deadline) return false
  }
  return true
}
