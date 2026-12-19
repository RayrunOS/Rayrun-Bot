/**
 * Durable per-bot session state and transcript.
 *
 * A turn is queued here before a runtime adapter runs it, so a message is not
 * lost when the page closes or the host restarts. The transcript is append-only
 * JSONL; the session file is written atomically. Both live beside `bot.json`,
 * so deleting a bot removes its session too. Corrupt state fails closed with
 * `E_SESSION_INVALID` instead of being skipped.
 *
 * The transcript is chronological: a user message is appended when it is
 * accepted, even if an earlier turn is still running. The runtime receives the
 * turn to answer as `text`; `history` is context and may include later queued
 * messages.
 *
 * The runtime adapter executes one turn; the transcript stays local until a
 * cloud session mirror exists. `session.json` and `transcript.jsonl` are the
 * only copy of a bot's conversation.
 */
import { Buffer } from 'node:buffer'
import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { assertBotId } from './bot-schema.js'
import { ATTACHMENT_ID, ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_FILES, removeAttachments, resolveAttachments } from './attachments.js'
import { ERROR_CODES } from './errors.js'
import { writeJsonAtomic } from './local-store.js'
import { ROUTINE_SYNTHETIC_SEQ_BASE, readRoutineResults } from './routine-results.js'
import { normalizeUsage, usageTotal } from './usage.js'

export const SESSION_SCHEMA_VERSION = 1
export const MESSAGE_MAX_BYTES = 16 * 1024
const NOTICE_CODE = /^[a-z][a-z0-9-]{0,63}$/
const NOTICE_MAX_BYTES = 4 * 1024
export const QUEUE_MAX = 32
export const HISTORY_DEFAULT_LIMIT = 200
export const HISTORY_MAX_LIMIT = 500
export const SESSION_STATES = Object.freeze(['idle', 'queued', 'running', 'failed', 'interrupted'])
export const SESSION_ORIGINS = Object.freeze(['chat', 'routine'])

/** Control characters that would break one-line JSON or terminal output. */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const DETACHED_TASK = /^[A-Za-z0-9._-]{1,80}$/
const DELEGATION_ID = /^delegation-[A-Za-z0-9-]{1,80}$/
const DETACHED_TIMEOUT_MAX = 3600
const IMAGE_MAX = 128
/** Credential shapes that must never enter the transcript through an error line. */
const SECRET = /(Bearer\s+)[A-Za-z0-9._~+/=-]+|(sk-)[A-Za-z0-9_-]{16,}|((?:RAYRUN_TOKEN|DEEPSEEK_API_KEY|DEEPSEEK_KEY)\s*[=:]\s*)\S+/gi

/** A rejected session operation. `field` names the offending input when known. */
export class SessionError extends Error {
  constructor(code, message, { field } = {}) {
    super(message)
    this.name = 'SessionError'
    this.code = code
    if (field) this.field = field
  }
}

const fail = (message, options) => { throw new SessionError(ERROR_CODES.sessionInvalid, message, options) }
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Keep credential-shaped text out of a persisted error line. */
function redact(value) {
  return String(value ?? '')
    .replace(SECRET, (match, bearer, sk, assignment) => {
      if (bearer) return `${bearer}[redacted]`
      if (sk) return `${sk}[redacted]`
      return `${assignment}[redacted]`
    })
    .slice(0, 1000)
}

function isoOf(value, field) {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    fail(`${field} must be an ISO 8601 timestamp.`, { field })
  }
  return value
}

function isoNow(now) {
  const date = new Date(now)
  if (Number.isNaN(date.getTime())) fail('now must be a valid date.', { field: 'now' })
  return date.toISOString()
}

function textOf(value, field = 'text') {
  if (typeof value !== 'string') fail(`${field} must be a string.`, { field })
  const result = value.trim()
  if (result === '') fail(`${field} is required.`, { field })
  if (CONTROL.test(result)) fail(`${field} contains control characters.`, { field })
  if (Buffer.byteLength(result, 'utf8') > MESSAGE_MAX_BYTES) {
    fail(`${field} exceeds ${MESSAGE_MAX_BYTES} bytes.`, { field })
  }
  return result
}

/** Public attachment references persisted with a user message or queue item. */
function attachmentRefs(value, field) {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > ATTACHMENT_MAX_FILES) {
    fail(`${field} must be an array of at most ${ATTACHMENT_MAX_FILES} attachments.`, { field })
  }
  return value.map((item) => {
    if (!isObject(item) || typeof item.id !== 'string' || !ATTACHMENT_ID.test(item.id)) {
      fail(`${field}.id is invalid.`, { field })
    }
    if (typeof item.name !== 'string' || item.name.trim() === '' || [...item.name].length > 200 || CONTROL.test(item.name)) {
      fail(`${field}.name is invalid.`, { field })
    }
    if (!Number.isInteger(item.size) || item.size < 1 || item.size > ATTACHMENT_MAX_BYTES) {
      fail(`${field}.size is invalid.`, { field })
    }
    return { id: item.id, name: item.name, size: item.size }
  })
}

/** A user turn may be empty only when it carries attachments. */
function userTextOf(value, field, attachments) {
  if (typeof value !== 'string') fail(`${field} must be a string.`, { field })
  const result = value.trim()
  const hasAttachments = Array.isArray(attachments) && attachments.length > 0
  if (result === '' && !hasAttachments) fail(`${field} is required.`, { field })
  if (CONTROL.test(result)) fail(`${field} contains control characters.`, { field })
  if (Buffer.byteLength(result, 'utf8') > MESSAGE_MAX_BYTES) {
    fail(`${field} exceeds ${MESSAGE_MAX_BYTES} bytes.`, { field })
  }
  return result
}

function imageValue(value, field) {
  const image = textOf(value, field)
  if ([...image].length > IMAGE_MAX) fail(`${field} is too long.`, { field })
  return image
}

function originOf(value, field) {
  if (value === undefined || value === 'chat') return undefined
  if (!SESSION_ORIGINS.includes(value)) fail(`${field} is invalid.`, { field })
  return value
}

/** Sum usage across the whole transcript, not just the requested page. */
function summarizeUsage(messages) {
  let totalTokens = 0
  let lastTokens = null
  for (const message of messages) {
    if (message.role !== 'bot' || message.usage === undefined) continue
    const total = usageTotal(message.usage)
    totalTokens += total
    lastTokens = total
  }
  return { totalTokens, lastTokens }
}

function validateMessage(value) {
  if (!isObject(value)) fail('A transcript message must be a JSON object.')
  if (!Number.isInteger(value.seq) || value.seq < 1) fail('message.seq must be a positive integer.')
  const at = isoOf(value.at, 'message.at')
  if (!['user', 'bot', 'system'].includes(value.role)) fail('message.role is invalid.')
  const attachments = attachmentRefs(value.attachments, 'message.attachments')
  if (attachments !== undefined && value.role !== 'user') {
    fail('Only a user message may carry attachments.', { field: 'message.attachments' })
  }
  const text = userTextOf(value.text, 'message.text', attachments)
  const message = { seq: value.seq, at, role: value.role, text, ...(attachments === undefined ? {} : { attachments }) }
  if (value.role === 'system') {
    if (typeof value.code !== 'string' || !value.code.startsWith('E_')) {
      fail('A system message must carry an error code.')
    }
    message.code = value.code
  }
  const origin = originOf(value.origin, 'message.origin')
  if (origin !== undefined) {
    if (value.role !== 'user') fail('Only a user message may carry an origin.')
    message.origin = origin
  }
  if (value.from !== undefined) {
    if (value.role !== 'user' || value.from !== 'superagent') {
      fail('Only a user message may come from superagent.')
    }
    message.from = 'superagent'
  }
  if (value.fromName !== undefined) {
    if (value.role !== 'user' || message.from !== 'superagent') {
      fail('Only a delegated user message may carry fromName.')
    }
    message.fromName = textOf(value.fromName, 'message.fromName')
  }
  if (value.notices !== undefined) {
    if (value.role !== 'bot' || !Array.isArray(value.notices) || value.notices.length > 4) {
      fail('Only a bot message may carry up to four notices.')
    }
    message.notices = value.notices.map((notice) => {
      if (!isObject(notice) || typeof notice.code !== 'string' || !NOTICE_CODE.test(notice.code)) {
        fail('message.notices.code is invalid.')
      }
      const data = notice.data === undefined ? {} : notice.data
      if (!isObject(data)) fail('message.notices.data must be an object.')
      let serialized
      try {
        serialized = JSON.stringify(data)
      } catch {
        fail('message.notices.data must be JSON-serializable.')
      }
      if (serialized === undefined || Buffer.byteLength(serialized, 'utf8') > NOTICE_MAX_BYTES) {
        fail('message.notices.data is too large.')
      }
      return { code: notice.code, data: JSON.parse(serialized) }
    })
  }
  if (value.delegationId !== undefined) {
    if (typeof value.delegationId !== 'string' || !DELEGATION_ID.test(value.delegationId)) {
      fail('message.delegationId is invalid.')
    }
    message.delegationId = value.delegationId
  }
  if (value.usage !== undefined) {
    if (value.role !== 'bot') fail('Only a bot message may carry usage.')
    const usage = normalizeUsage(value.usage)
    if (usage === null) fail('message.usage is invalid.')
    message.usage = usage
  }
  return message
}

function validateQueueItem(value) {
  if (!isObject(value)) fail('A session queue item must be a JSON object.')
  if (!Number.isInteger(value.seq) || value.seq < 1) fail('queue.seq must be a positive integer.')
  const origin = originOf(value.origin, 'queue.origin')
  const attachments = attachmentRefs(value.attachments, 'queue.attachments')
  return {
    seq: value.seq,
    at: isoOf(value.at, 'queue.at'),
    text: userTextOf(value.text, 'queue.text', attachments),
    ...(attachments === undefined ? {} : { attachments }),
    ...(origin === undefined ? {} : { origin }),
  }
}

function validateDetached(value) {
  if (!isObject(value)) fail('detached must be an object.')
  if (typeof value.taskId !== 'string' || !DETACHED_TASK.test(value.taskId)) {
    fail('detached.taskId is invalid.', { field: 'detached.taskId' })
  }
  const sandbox = textOf(value.sandbox, 'detached.sandbox')
  if (!path.isAbsolute(String(value.localDir ?? ''))) fail('detached.localDir must be absolute.', { field: 'detached.localDir' })
  const localDir = String(value.localDir)
  if (CONTROL.test(localDir)) fail('detached.localDir contains control characters.', { field: 'detached.localDir' })
  if (!Number.isInteger(value.timeoutSeconds) || value.timeoutSeconds < 1 || value.timeoutSeconds > DETACHED_TIMEOUT_MAX) {
    fail(`detached.timeoutSeconds must be an integer from 1 through ${DETACHED_TIMEOUT_MAX}.`, { field: 'detached.timeoutSeconds' })
  }
  const image = value.image === undefined ? undefined : imageValue(value.image, 'detached.image')
  return {
    taskId: value.taskId,
    sandbox,
    localDir,
    startedAt: isoOf(value.startedAt, 'detached.startedAt'),
    timeoutSeconds: value.timeoutSeconds,
    ...(image === undefined ? {} : { image }),
  }
}

function validateSession(value, botId) {
  if (!isObject(value)) fail('session.json must be a JSON object.')
  if (value.schema !== SESSION_SCHEMA_VERSION) fail('Unsupported session schema.')
  if (value.botId !== botId) fail('session.json belongs to a different bot.')
  if (typeof value.sessionId !== 'string' || value.sessionId.trim() === '') fail('sessionId is required.')
  if (!SESSION_STATES.includes(value.state)) fail('Session state is invalid.')
  if (!Number.isInteger(value.lastSeq) || value.lastSeq < 0) fail('lastSeq must be a non-negative integer.')
  if (!Array.isArray(value.queue) || value.queue.length > QUEUE_MAX) fail('Session queue is invalid.')
  const queue = value.queue.map(validateQueueItem)
  const seen = new Set()
  for (const item of queue) {
    if (item.seq > value.lastSeq) fail('Session queue points past lastSeq.')
    if (seen.has(item.seq)) fail('Session queue repeats a sequence.')
    seen.add(item.seq)
  }
  const createdAt = isoOf(value.createdAt, 'createdAt')
  const updatedAt = isoOf(value.updatedAt, 'updatedAt')
  if (value.error !== undefined) {
    if (!isObject(value.error)) fail('Session error must be an object.')
    if (typeof value.error.code !== 'string' || !value.error.code.startsWith('E_')) {
      fail('Session error code is invalid.')
    }
    if (typeof value.error.message !== 'string') fail('Session error message is invalid.')
  }
  const detached = value.detached === undefined ? undefined : validateDetached(value.detached)
  const computer = value.computer === undefined ? undefined : textOf(value.computer, 'computer')
  const image = value.image === undefined ? undefined : imageValue(value.image, 'image')
  return {
    schema: SESSION_SCHEMA_VERSION,
    botId,
    sessionId: value.sessionId,
    state: value.state,
    lastSeq: value.lastSeq,
    queue,
    createdAt,
    updatedAt,
    ...(computer === undefined ? {} : { computer }),
    ...(image === undefined ? {} : { image }),
    ...(detached === undefined ? {} : { detached }),
    ...(value.error === undefined ? {} : { error: { code: value.error.code, message: value.error.message } }),
  }
}

function publicSession(session) {
  return {
    schema: session.schema,
    botId: session.botId,
    sessionId: session.sessionId,
    state: session.state,
    lastSeq: session.lastSeq,
    pending: session.queue.length,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    ...(session.computer === undefined ? {} : { computer: session.computer }),
    ...(session.image === undefined ? {} : { image: session.image }),
    ...(session.detached === undefined ? {} : {
      detached: { taskId: session.detached.taskId, startedAt: session.detached.startedAt },
    }),
    ...(session.error === undefined ? {} : { error: session.error }),
  }
}

function computerField(session) {
  return session.computer === undefined ? {} : { computer: session.computer }
}

function imageField(session) {
  return session.image === undefined ? {} : { image: session.image }
}

/** An image annotation on a failure, or undefined when it is absent or unusable. */
function notedImage(error) {
  if (typeof error?.image !== 'string') return undefined
  try {
    return imageValue(error.image, 'image')
  } catch {
    return undefined
  }
}

/** A computer name annotation on a failure, or undefined when it is absent or unusable. */
function notedComputer(error) {
  if (typeof error?.computer !== 'string') return undefined
  try {
    return textOf(error.computer, 'computer')
  } catch {
    return undefined
  }
}

function readSession(stateRoot, botId) {
  const file = path.join(stateRoot, 'bots', botId, 'session.json')
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
  let value
  try {
    value = JSON.parse(text)
  } catch {
    fail(`session.json for ${botId} is not valid JSON.`)
  }
  return validateSession(value, botId)
}

function writeSession(stateRoot, session) {
  writeJsonAtomic(path.join(stateRoot, 'bots', session.botId, 'session.json'), session)
}

function appendMessage(stateRoot, botId, message) {
  appendFileSync(path.join(stateRoot, 'bots', botId, 'transcript.jsonl'), `${JSON.stringify(message)}\n`, {
    mode: 0o600,
  })
}

function routineMessages(stateRoot, botId) {
  const results = readRoutineResults(stateRoot, botId)
  return results.flatMap((result, index) => {
    const user = {
      seq: ROUTINE_SYNTHETIC_SEQ_BASE + index * 2,
      at: result.at,
      role: 'user',
      text: result.text,
      origin: 'routine',
    }
    const reply = result.state === 'failed'
      ? {
          seq: ROUTINE_SYNTHETIC_SEQ_BASE + index * 2 + 1,
          at: result.at,
          role: 'system',
          code: ERROR_CODES.routineFailed,
          text: result.error,
        }
      : {
          seq: ROUTINE_SYNTHETIC_SEQ_BASE + index * 2 + 1,
          at: result.at,
          role: 'bot',
          text: result.reply,
          ...(Array.isArray(result.notices) && result.notices.length > 0
            ? { notices: result.notices }
            : {}),
        }
    return [user, reply]
  })
}

function pageMessages(messages, { after, limit, tail }) {
  const filtered = messages.filter((message) => message.seq > after)
  return tail ? filtered.slice(-limit) : filtered.slice(0, limit)
}

function readTranscript(stateRoot, botId) {
  const file = path.join(stateRoot, 'bots', botId, 'transcript.jsonl')
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
  const lines = text.split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  const messages = []
  let previous = 0
  for (const line of lines) {
    if (line.trim() === '') fail(`transcript.jsonl for ${botId} contains a blank line.`)
    let value
    try {
      value = JSON.parse(line)
    } catch {
      fail(`transcript.jsonl for ${botId} is not valid JSON.`)
    }
    const message = validateMessage(value)
    if (message.seq !== previous + 1) fail(`transcript.jsonl for ${botId} has a sequence gap.`)
    previous = message.seq
    messages.push(message)
  }
  return messages
}

/**
 * Open the session store under one state directory.
 * @param {string} stateRoot Absolute directory that also holds `bots/`.
 */
export function openSessionStore(stateRoot) {
  const root = path.resolve(stateRoot)

  function botDirectory(id) {
    return path.join(root, 'bots', assertBotId(id))
  }

  function load(id) {
    return readSession(root, assertBotId(id))
  }

  function botExists(id) {
    return existsSync(path.join(botDirectory(id), 'bot.json'))
  }

  function status(id) {
    const session = load(id)
    return session === null ? null : publicSession(session)
  }

  function history(id, { after = 0, limit = HISTORY_DEFAULT_LIMIT, tail = false } = {}) {
    const botId = assertBotId(id)
    if (!Number.isInteger(after) || after < 0) fail('after must be a non-negative integer.', { field: 'after' })
    if (!Number.isInteger(limit) || limit < 1 || limit > HISTORY_MAX_LIMIT) {
      fail(`limit must be an integer from 1 through ${HISTORY_MAX_LIMIT}.`, { field: 'limit' })
    }
    if (typeof tail !== 'boolean') fail('tail must be a boolean.', { field: 'tail' })
    const session = load(botId)
    const routine = routineMessages(root, botId)
    if (session === null) {
      return {
        session: null,
        messages: pageMessages(routine, { after, limit, tail }),
        usage: summarizeUsage(routine),
      }
    }
    const local = readTranscript(root, botId)
    const last = local.length === 0 ? 0 : local[local.length - 1].seq
    if (last !== session.lastSeq) {
      fail(`transcript.jsonl for ${botId} is out of sync with session.json.`)
    }
    const all = [...local, ...routine].sort((a, b) => (
      a.at.localeCompare(b.at) || a.seq - b.seq
    ))
    return {
      session: publicSession(session),
      messages: pageMessages(all, { after, limit, tail }),
      usage: summarizeUsage(all),
    }
  }

  function enqueue(id, text, { now = Date.now(), origin = 'chat', attachments } = {}) {
    const botId = assertBotId(id)
    if (!botExists(botId)) {
      const error = new Error(`Unknown bot: ${botId}.`)
      error.code = ERROR_CODES.botUnknown
      throw error
    }
    const at = isoNow(now)
    const refs = attachmentRefs(attachments, 'attachments')
    const content = userTextOf(text, 'text', refs)
    const messageOrigin = originOf(origin, 'origin') ?? 'chat'
    let session = load(botId)
    if (session === null) {
      session = {
        schema: SESSION_SCHEMA_VERSION,
        botId,
        sessionId: randomUUID(),
        state: 'idle',
        lastSeq: 0,
        queue: [],
        createdAt: at,
        updatedAt: at,
      }
    }
    if (session.queue.length >= QUEUE_MAX) {
      const error = new Error(`This bot already has ${QUEUE_MAX} messages queued; wait for a reply.`)
      error.code = ERROR_CODES.queueFull
      throw error
    }
    const message = {
      seq: session.lastSeq + 1,
      at,
      role: 'user',
      text: content,
      ...(refs === undefined ? {} : { attachments: refs }),
      ...(messageOrigin === 'chat' ? {} : { origin: messageOrigin }),
    }
    appendMessage(root, botId, message)
    const next = {
      schema: SESSION_SCHEMA_VERSION,
      botId,
      sessionId: session.sessionId,
      state: 'queued',
      lastSeq: message.seq,
      queue: [
        ...session.queue,
        {
          seq: message.seq,
          at,
          text: content,
          ...(refs === undefined ? {} : { attachments: refs }),
          ...(messageOrigin === 'chat' ? {} : { origin: messageOrigin }),
        },
      ],
      createdAt: session.createdAt,
      updatedAt: at,
      ...computerField(session),
      ...imageField(session),
      ...(session.detached === undefined ? {} : { detached: session.detached }),
    }
    writeSession(root, next)
    return { session: publicSession(next), message }
  }

  function shift(id, { now = Date.now() } = {}) {
    const botId = assertBotId(id)
    const session = load(botId)
    if (session === null || session.queue.length === 0) return null
    const at = isoNow(now)
    const item = session.queue[0]
    const next = {
      schema: SESSION_SCHEMA_VERSION,
      botId,
      sessionId: session.sessionId,
      state: 'running',
      lastSeq: session.lastSeq,
      queue: session.queue.slice(1),
      createdAt: session.createdAt,
      updatedAt: at,
      ...computerField(session),
      ...imageField(session),
    }
    writeSession(root, next)
    return { session: publicSession(next), item }
  }

  function complete(id, text, { now = Date.now(), notices, usage } = {}) {
    const botId = assertBotId(id)
    const session = load(botId)
    if (session === null) fail(`session for ${botId} disappeared before the reply was written.`)
    const at = isoNow(now)
    const cleanUsage = usage === undefined ? null : normalizeUsage(usage)
    const message = {
      seq: session.lastSeq + 1,
      at,
      role: 'bot',
      text: textOf(text),
      ...(notices === undefined ? {} : { notices }),
      ...(cleanUsage === null ? {} : { usage: cleanUsage }),
    }
    appendMessage(root, botId, message)
    const next = {
      schema: SESSION_SCHEMA_VERSION,
      botId,
      sessionId: session.sessionId,
      state: session.queue.length === 0 ? 'idle' : 'queued',
      lastSeq: message.seq,
      queue: session.queue,
      createdAt: session.createdAt,
      updatedAt: at,
      ...computerField(session),
      ...imageField(session),
    }
    writeSession(root, next)
    return { session: publicSession(next), message }
  }

  function failTurn(id, error, { now = Date.now() } = {}) {
    const botId = assertBotId(id)
    const session = load(botId)
    if (session === null) fail(`session for ${botId} disappeared before the error was written.`)
    const at = isoNow(now)
    const code = typeof error?.code === 'string' && error.code.startsWith('E_')
      ? error.code
      : ERROR_CODES.internal
    const detail = redact(error?.message ?? error) || 'The turn failed.'
    const noted = notedImage(error)
    const computer = notedComputer(error)
    const message = { seq: session.lastSeq + 1, at, role: 'system', code, text: detail }
    appendMessage(root, botId, message)
    const next = {
      schema: SESSION_SCHEMA_VERSION,
      botId,
      sessionId: session.sessionId,
      state: 'failed',
      lastSeq: message.seq,
      queue: session.queue,
      createdAt: session.createdAt,
      updatedAt: at,
      ...(computer === undefined ? computerField(session) : { computer }),
      ...(noted === undefined ? imageField(session) : { image: noted }),
      error: { code, message: detail },
    }
    writeSession(root, next)
    return { session: publicSession(next), message }
  }

  /** Record the cloud task id for a turn that outlives this host process. */
  function attach(id, detached, { now = Date.now() } = {}) {
    const botId = assertBotId(id)
    const session = load(botId)
    if (session === null) fail(`session for ${botId} disappeared before the detached task was attached.`)
    if (session.state !== 'running' && session.state !== 'queued') {
      fail(`session for ${botId} is not running; cannot attach a detached task.`)
    }
    const at = isoNow(now)
    const record = validateDetached({ ...detached, startedAt: detached?.startedAt ?? at })
    const next = {
      schema: SESSION_SCHEMA_VERSION,
      botId,
      sessionId: session.sessionId,
      state: session.state,
      lastSeq: session.lastSeq,
      queue: session.queue,
      createdAt: session.createdAt,
      updatedAt: at,
      computer: record.sandbox,
      ...(record.image === undefined ? imageField(session) : { image: record.image }),
      detached: record,
    }
    writeSession(root, next)
    return publicSession(next)
  }

  /** The full detached task record for the runner, or null. */
  function detached(id) {
    const session = load(id)
    return session?.detached ?? null
  }

  /** The last machine this bot ran on, if known. */
  function computer(id) {
    return load(id)?.computer ?? null
  }

  /** The last known image for this bot's computer, if one was recorded. */
  function image(id) {
    return load(id)?.image ?? null
  }

  /** Sessions whose cloud task must be resumed by this host process. */
  function detachedSessions() {
    const botsRoot = path.join(root, 'bots')
    if (!existsSync(botsRoot)) return []
    const sessions = []
    for (const entry of readdirSync(botsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const botId = assertBotId(entry.name)
      const session = load(botId)
      if (session?.detached !== undefined) {
        sessions.push({ botId, state: session.state, detached: session.detached })
      }
    }
    return sessions
  }

  /** Complete a detached turn only if it is still the session's current task. */
  function finishDetached(id, taskId, text, { now = Date.now(), notices, usage } = {}) {
    const botId = assertBotId(id)
    const session = load(botId)
    if (session === null) fail(`session for ${botId} disappeared before the detached result arrived.`)
    if (session.detached === undefined || session.detached.taskId !== taskId) return null
    return complete(botId, text, { now, notices, usage })
  }

  /** Fail a detached turn only if it is still the session's current task. */
  function failDetached(id, taskId, error, { now = Date.now() } = {}) {
    const botId = assertBotId(id)
    const session = load(botId)
    if (session === null) fail(`session for ${botId} disappeared before the detached error arrived.`)
    if (session.detached === undefined || session.detached.taskId !== taskId) return null
    return failTurn(botId, error, { now })
  }

  /**
   * Reconcile state left by a previous host process. A turn that was running
   * cannot be proven complete, so it becomes `interrupted` and is never
   * replayed automatically. A detached turn is the exception: its cloud task
   * still exists, so it stays running and the runner resumes polling. Queued
   * turns stay queued for the next send.
   */
  function recover() {
    const botsRoot = path.join(root, 'bots')
    if (!existsSync(botsRoot)) return
    for (const entry of readdirSync(botsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const botId = assertBotId(entry.name)
      let session
      try {
        session = load(botId)
      } catch (error) {
        error.message = `${botId}: ${error.message}`
        throw error
      }
      if (session === null) continue
      if (session.detached !== undefined) continue
      if (session.state === 'running') {
        const messages = readTranscript(root, botId)
        const last = messages.length === 0 ? 0 : messages[messages.length - 1].seq
        if (last !== session.lastSeq) {
          fail(`transcript.jsonl for ${botId} is out of sync with session.json.`)
        }
        const at = new Date().toISOString()
        const detail = 'The previous turn was interrupted by a host restart; send it again.'
        const message = { seq: session.lastSeq + 1, at, role: 'system', code: ERROR_CODES.hostDown, text: detail }
        appendMessage(root, botId, message)
        writeSession(root, {
          schema: SESSION_SCHEMA_VERSION,
          botId,
          sessionId: session.sessionId,
          state: 'interrupted',
          lastSeq: message.seq,
          queue: session.queue,
          createdAt: session.createdAt,
          updatedAt: at,
          ...computerField(session),
          ...imageField(session),
          error: { code: ERROR_CODES.hostDown, message: detail },
        })
      } else if (session.state === 'queued' && session.queue.length === 0) {
        writeSession(root, {
          schema: SESSION_SCHEMA_VERSION,
          botId,
          sessionId: session.sessionId,
          state: 'idle',
          lastSeq: session.lastSeq,
          queue: [],
          createdAt: session.createdAt,
          updatedAt: new Date().toISOString(),
          ...computerField(session),
          ...imageField(session),
        })
      }
    }
  }

  /**
   * Mirror one completed delegation into the worker conversation. The cloud
   * record is untrusted; the local host validates it and never starts a turn.
   * A busy local session or an already imported delegation is skipped.
   */
  function importDelegation(value) {
    if (!isObject(value)) fail('delegation must be an object.')
    const id = typeof value.id === 'string' ? value.id : ''
    if (!DELEGATION_ID.test(id)) fail('delegation.id is invalid.')
    const targetBotId = assertBotId(value.targetBotId)
    if (!botExists(targetBotId)) {
      const error = new Error(`Unknown bot: ${targetBotId}.`)
      error.code = ERROR_CODES.botUnknown
      throw error
    }
    let fromName = ''
    if (value.primaryBotId !== undefined) {
      const primaryBotId = assertBotId(value.primaryBotId)
      try {
        const primary = JSON.parse(readFileSync(path.join(botDirectory(primaryBotId), 'bot.json'), 'utf8'))
        if (typeof primary.name === 'string' && primary.name.trim() !== '') {
          fromName = textOf(primary.name, 'delegation.primaryBotName')
        }
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error
      }
    }
    const task = textOf(value.task, 'delegation.task')
    const reply = textOf(value.reply, 'delegation.reply')
    const atTask = isoOf(value.createdAt, 'delegation.createdAt')
    const atReply = isoOf(value.updatedAt, 'delegation.updatedAt')
    const session = load(targetBotId)
    if (session !== null && (session.state === 'running' || session.state === 'queued')) {
      return { imported: false, skipped: 'busy' }
    }
    const local = readTranscript(root, targetBotId)
    if (local.some((message) => message.delegationId === id)) {
      return { imported: false, skipped: 'duplicate' }
    }
    if (session === null && local.length > 0) {
      fail(`transcript.jsonl for ${targetBotId} exists without session.json.`)
    }
    const base = session?.lastSeq ?? 0
    const user = {
      seq: base + 1,
      at: atTask,
      role: 'user',
      text: task,
      from: 'superagent',
      ...(fromName === '' ? {} : { fromName }),
      delegationId: id,
    }
    const bot = { seq: base + 2, at: atReply, role: 'bot', text: reply, delegationId: id }
    appendMessage(root, targetBotId, user)
    appendMessage(root, targetBotId, bot)
    const next = {
      schema: SESSION_SCHEMA_VERSION,
      botId: targetBotId,
      sessionId: session?.sessionId ?? randomUUID(),
      state: session?.queue?.length ? 'queued' : 'idle',
      lastSeq: bot.seq,
      queue: session?.queue ?? [],
      createdAt: session?.createdAt ?? atTask,
      updatedAt: atReply,
      ...(session?.computer === undefined ? {} : { computer: session.computer }),
      ...(session?.image === undefined ? {} : { image: session.image }),
      ...(session?.detached === undefined ? {} : { detached: session.detached }),
    }
    writeSession(root, next)
    return { imported: true, messages: [user, bot] }
  }

  return {
    status, history, enqueue, shift, complete, failTurn, recover,
    attach, detached, detachedSessions, finishDetached, failDetached, computer, image,
    importDelegation,
  }
}

/**
 * Run queued turns for all bots, one turn at a time per bot.
 *
 * The runtime is the only place a bot turn executes. A missing or unavailable
 * runtime fails the send before anything is queued, so the page never gets a
 * fake reply. A failure after queueing becomes a `failed` session with a
 * redacted system line; the next send resumes the remaining queue.
 * @param {{ stateRoot: string, runtime: object, getBot: (id: string) => object, logger?: object, detachedPollMs?: number }} options
 */
export const DEFAULT_DETACHED_POLL_MS = 1000

export function openSessionRunner({ stateRoot, runtime, getBot, logger, detachedPollMs = DEFAULT_DETACHED_POLL_MS, createBot, updateBot } = {}) {
  if (typeof getBot !== 'function') throw new TypeError('getBot is required.')
  const store = openSessionStore(stateRoot)
  store.recover()
  const active = new Map()
  const detachedPolls = new Map()
  const acceptances = new Map()
  const progressByBot = new Map()
  const pollDelay = Number.isInteger(detachedPollMs) && detachedPollMs > 0 ? detachedPollMs : DEFAULT_DETACHED_POLL_MS

  /** Attach in-memory delegation progress to a public session, if any. */
  function withProgress(session) {
    if (session === null) return session
    const progress = progressByBot.get(session.botId)
    return progress === undefined ? session : { ...session, progress }
  }

  function setProgress(botId, progress) {
    if (progress === undefined) return
    progressByBot.set(botId, progress)
  }

  /** Display name for a delegation mirror notice, best effort. */
  function workerName(botId) {
    const fallback = String(botId ?? '').slice(0, 64)
    try {
      const bot = getBot(botId)
      return typeof bot?.name === 'string' && bot.name.trim() !== ''
        ? bot.name.trim().slice(0, 80)
        : fallback
    } catch {
      return fallback
    }
  }

  function detachedCapable() {
    return runtime.available === true
      && runtime.detached === true
      && typeof runtime.start === 'function'
      && typeof runtime.status === 'function'
      && typeof runtime.collect === 'function'
  }

  /** Resolve the sender's acceptance promise after the runtime attaches or fails. */
  function settleAcceptance(botId, seq, error) {
    const key = `${botId}:${seq}`
    const pending = acceptances.get(key)
    if (pending) {
      acceptances.delete(key)
      if (error) pending.reject(error)
      else pending.resolve(store.status(botId))
    }
    if (!error) return
    // A failed turn leaves the rest queued, not accepted. Do not leave callers
    // waiting for a later kick that may never come.
    for (const [pendingKey, waiter] of acceptances) {
      if (!pendingKey.startsWith(`${botId}:`)) continue
      acceptances.delete(pendingKey)
      waiter.reject(error)
    }
  }

  function kick(botId) {
    if (detachedPolls.has(botId)) return undefined
    if (active.has(botId)) return active.get(botId)
    const job = drain(botId)
      .catch((error) => {
        logger?.warn?.(`session ${botId}: ${redact(error?.message ?? error)}`)
      })
      .finally(() => {
        active.delete(botId)
      })
    active.set(botId, job)
    return job
  }

  async function drain(botId) {
    for (;;) {
      const next = store.shift(botId)
      if (next === null) return
      const attachmentIds = (next.item.attachments ?? []).map((item) => item.id)
      try {
        const bot = getBot(botId)
        const attachments = resolveAttachments(stateRoot, botId, attachmentIds)
        // Give the runtime the most recent window, not the oldest one.
        const { messages } = store.history(botId, { limit: HISTORY_MAX_LIMIT, tail: true })
        if (detachedCapable()) {
          const started = await runtime.start({
            bot,
            text: next.item.text,
            history: messages,
            sessionId: next.session.sessionId,
            messageSeq: next.item.seq,
            origin: next.item.origin,
            botId,
            stateRoot,
            attachments,
            rememberedImage: store.image(botId),
            rememberedComputer: store.computer(botId),
          })
          if (typeof started?.taskId !== 'string' || started.taskId.trim() === ''
            || typeof started?.sandbox !== 'string' || started.sandbox.trim() === ''
            || typeof started?.localDir !== 'string' || started.localDir.trim() === ''
            || !Number.isInteger(started?.timeoutSeconds)) {
            const error = new Error('The detached runtime returned an invalid task.')
            error.code = ERROR_CODES.internal
            throw error
          }
          store.attach(botId, started)
          startDetachedPoll(botId, started.taskId)
          settleAcceptance(botId, next.item.seq, null)
          return
        }
        const reply = await runtime.run({
          bot,
          text: next.item.text,
          history: messages,
          sessionId: next.session.sessionId,
          messageSeq: next.item.seq,
          origin: next.item.origin,
          attachments,
        })
        if (typeof reply?.text !== 'string' || reply.text.trim() === '') {
          const error = new Error('The runtime returned no text.')
          error.code = ERROR_CODES.internal
          throw error
        }
        store.complete(botId, reply.text, reply.usage === undefined ? {} : { usage: reply.usage })
      } catch (error) {
        try {
          store.failTurn(botId, error)
        } finally {
          settleAcceptance(botId, next.item.seq, error)
        }
        return
      } finally {
        removeAttachments(stateRoot, botId, attachmentIds)
      }
    }
  }

  function startDetachedPoll(botId, taskId) {
    if (detachedPolls.has(botId)) return
    let resolveDone
    const done = new Promise((resolve) => { resolveDone = resolve })
    const record = { taskId, cancelled: false, timer: null, failures: 0, done, resolveDone }
    detachedPolls.set(botId, record)
    progressByBot.delete(botId)

    const stop = () => {
      if (record.cancelled) return
      record.cancelled = true
      if (record.timer) clearTimeout(record.timer)
      detachedPolls.delete(botId)
      progressByBot.delete(botId)
      resolveDone()
    }
    const schedule = (delay = pollDelay) => {
      if (!record.cancelled) record.timer = setTimeout(tick, delay)
    }
    const tick = async () => {
      if (record.cancelled) return
      const detached = store.detached(botId)
      if (detached === null || detached.taskId !== taskId) {
        stop()
        return
      }
      const deadline = Date.parse(detached.startedAt) + detached.timeoutSeconds * 1000 + 5 * 60_000
      if (Date.now() > deadline) {
        const error = new Error('The detached cloud task did not finish in time; nothing was stored.')
        error.code = ERROR_CODES.internal
        store.failDetached(botId, taskId, error)
        stop()
        return
      }
      try {
        const state = await runtime.status({ detached })
        if (record.cancelled) return
        if (state?.running === true) {
          record.failures = 0
          setProgress(botId, state.progress)
          schedule()
          return
        }
        if (state?.running !== false) {
          const error = new Error('The detached runtime returned no running state.')
          error.code = ERROR_CODES.internal
          throw error
        }
        const collected = await runtime.collect({ detached })
        if (record.cancelled) return
        if (collected?.running === true) {
          record.failures = 0
          setProgress(botId, collected.progress)
          schedule()
          return
        }
        if (typeof collected?.text !== 'string' || collected.text.trim() === '') {
          const error = new Error('The detached task finished without a reply.')
          error.code = ERROR_CODES.internal
          throw error
        }
        const notices = []
        if (Array.isArray(collected.delegations)) {
          for (const delegation of collected.delegations) {
            if (typeof delegation?.reply !== 'string' || delegation.reply.trim() === '') continue
            try {
              const mirrored = store.importDelegation(delegation)
              if (mirrored?.skipped === 'busy') {
                notices.push({
                  code: 'delegation-mirror-busy',
                  data: {
                    id: String(delegation?.targetBotId ?? '').slice(0, 64),
                    name: workerName(delegation?.targetBotId),
                  },
                })
              }
            } catch (error) {
              logger?.warn?.(`dsh-rayrun-bots: delegation mirror skipped: ${String(error?.message ?? error).slice(0, 200)}`)
              notices.push({
                code: 'delegation-mirror-failed',
                data: {
                  id: String(delegation?.targetBotId ?? '').slice(0, 64),
                  name: workerName(delegation?.targetBotId),
                  message: String(error?.message ?? error).slice(0, 300),
                },
              })
            }
          }
        }
        if (Array.isArray(collected.bots) && collected.bots.length > 0) {
          for (const input of collected.bots) {
            if (typeof createBot !== 'function') {
              notices.push({ code: 'teammate-create-unavailable', data: {} })
              continue
            }
            try {
              const bot = await createBot(input)
              const name = typeof bot?.name === 'string' && bot.name.trim() !== '' ? bot.name : String(input?.name ?? '').slice(0, 80)
              const id = typeof bot?.id === 'string' && bot.id !== '' ? bot.id : String(input?.id ?? '').slice(0, 64)
              const label = typeof bot?.label === 'string' && bot.label.trim() !== '' ? bot.label : String(input?.label ?? '').slice(0, 120)
              notices.push({ code: 'teammate-created', data: { name, id, label } })
            } catch (error) {
              notices.push({
                code: 'teammate-create-failed',
                data: { message: String(error?.message ?? error).slice(0, 300) },
              })
            }
          }
        }
        if (Array.isArray(collected.updates) && collected.updates.length > 0) {
          for (const input of collected.updates) {
            if (typeof updateBot !== 'function') {
              notices.push({ code: 'teammate-update-unavailable', data: {} })
              continue
            }
            try {
              const bot = await updateBot(input)
              const name = typeof bot?.name === 'string' && bot.name.trim() !== '' ? bot.name : String(input?.patch?.name ?? '').slice(0, 80)
              const id = typeof bot?.id === 'string' && bot.id !== '' ? bot.id : String(input?.botId ?? '').slice(0, 64)
              const label = typeof bot?.label === 'string' && bot.label.trim() !== '' ? bot.label : String(input?.patch?.label ?? '').slice(0, 120)
              const avatar = input?.patch?.avatar !== undefined && bot?.avatar !== undefined ? bot.avatar : undefined
              notices.push({
                code: 'teammate-updated',
                data: { name, id, label, ...(avatar === undefined ? {} : { avatar }) },
              })
            } catch (error) {
              notices.push({
                code: 'teammate-update-failed',
                data: {
                  id: String(input?.botId ?? '').slice(0, 64),
                  message: String(error?.message ?? error).slice(0, 300),
                },
              })
            }
          }
        }
        if (Array.isArray(collected.notices)) {
          for (const notice of collected.notices) {
            if (notices.length >= 4) break
            if (typeof notice?.code !== 'string') continue
            const data = notice.data !== null && typeof notice.data === 'object' && !Array.isArray(notice.data)
              ? notice.data
              : {}
            notices.push({ code: notice.code, data })
          }
        }
        const finished = store.finishDetached(botId, taskId, collected.text, {
          ...(notices.length === 0 ? {} : { notices }),
          ...(collected.usage === undefined ? {} : { usage: collected.usage }),
        })
        stop()
        if (finished !== null) kick(botId)
      } catch (error) {
        if (record.cancelled) return
        record.failures += 1
        if (error?.code === ERROR_CODES.machineStopped
          || error?.code === ERROR_CODES.tokenRequired
          || error?.code === ERROR_CODES.imageUnsupported
          || error?.code === ERROR_CODES.workerNoReply
          || record.failures >= 3) {
          store.failDetached(botId, taskId, error)
          stop()
          return
        }
        schedule()
      }
    }
    schedule()
  }

  function resumeDetached() {
    const pending = store.detachedSessions()
    if (pending.length === 0) return
    if (!detachedCapable()) {
      for (const item of pending) {
        const error = new Error('The detached runtime is unavailable; the cloud task cannot be collected.')
        error.code = ERROR_CODES.runtimeUnavailable
        store.failDetached(item.botId, item.detached.taskId, error)
      }
      return
    }
    for (const item of pending) startDetachedPoll(item.botId, item.detached.taskId)
  }

  function enqueueTurn(botId, text, options, waitForAcceptance) {
    if (runtime.available !== true) {
      const error = new Error('The cloud bot runtime is not wired in this build; no turn was sent.')
      error.code = ERROR_CODES.runtimeUnavailable
      throw error
    }
    const before = store.status(botId)
    const idle = !active.has(botId)
      && !detachedPolls.has(botId)
      && (before === null || (
        before.pending === 0
        && (before.state === 'idle' || before.state === 'failed' || before.state === 'interrupted')
      ))
    const result = store.enqueue(botId, text, options)
    let accepted
    if (waitForAcceptance && detachedCapable() && idle) {
      accepted = new Promise((resolve, reject) => {
        acceptances.set(`${botId}:${result.message.seq}`, { resolve, reject })
      })
    }
    try {
      kick(botId)
    } catch (error) {
      settleAcceptance(botId, result.message.seq, error)
      throw error
    }
    return { result, accepted }
  }

  /** Queue one turn without waiting; used by routines and the scheduler. */
  function send(botId, text, options = {}) {
    return enqueueTurn(botId, text, options, false).result
  }

  /**
   * Queue one turn and, when the bot is idle, resolve only after a detached
   * runtime has attached the cloud task. Callers can treat that as the point
   * after which closing the page/laptop no longer loses the turn.
   */
  async function sendAccepted(botId, text, options = {}) {
    const { result, accepted } = enqueueTurn(botId, text, options, true)
    if (accepted === undefined) return result
    const session = await accepted
    return { session, message: result.message }
  }

  async function settled(botId) {
    for (;;) {
      const job = active.get(botId)
      if (job) {
        await job
        continue
      }
      const poll = detachedPolls.get(botId)
      if (poll) {
        await poll.done
        continue
      }
      return
    }
  }

  function close() {
    for (const record of detachedPolls.values()) {
      record.cancelled = true
      if (record.timer) clearTimeout(record.timer)
      record.resolveDone()
    }
    detachedPolls.clear()
    progressByBot.clear()
  }

  resumeDetached()

  return {
    send,
    sendAccepted,
    status: (botId) => withProgress(store.status(botId)),
    history: (botId, options) => {
      const body = store.history(botId, options)
      return body.session === null ? body : { ...body, session: withProgress(body.session) }
    },
    computer: (botId) => store.computer(botId),
    settled,
    close,
  }
}
