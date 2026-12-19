/**
 * Cloud bot host — one process, one serial queue, many bots.
 *
 * The host runs inside a Rayrun machine under a platform `runtimes` entry. It
 * discovers bot roots under `<root>/bots/<botId>/` and processes their inboxes
 * one task at a time in round-robin order. Each bot keeps its own transcript,
 * outbox and DSH session id; the DSH profile is shared. The default agent only
 * echoes; the CLI wires the headless DSH agent.
 *
 * The workspace is writable by the cloud agent. This is queue/session code,
 * not an approval or credential boundary.
 */
import {
  appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync,
  readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { buildRoutinePrompt, readBotFile } from './prompt.mjs'
import { appendMemoryRecall, RECALL_UNAVAILABLE, recallMemory } from './memory-recall.mjs'
import {
  applyRetainSupersedes, buildRetainedNoticeData, buildRetainPrompt, combineUsage, diffMemorySnapshots,
  MAX_NOTICE_FILES, memoryDirectoryInvalid, redactChangedMemory, snapshotMemory,
} from './memory-retain.mjs'
import {
  advanceRoutineState, buildRoutinePrompt as buildRoutinePromptForTask, dueRoutine, pruneRoutineState,
  readRoutineFile, readRoutineState, writeRoutineState,
} from './routines.mjs'

const BOT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const TASK_ID = /^[A-Za-z0-9._-]{1,80}$/
const TASK_MAX_BYTES = 64 * 1024
const TASK_ORIGINS = new Set(['chat', 'routine'])
const ROUTINE_ID = /^routine-[a-z0-9-]{1,60}$/
const ROUTINE_RESULT_KEEP = 200
const DELEGATION_MAX_WORKERS = 8
const DELEGATION_MAX_BYTES = 64 * 1024
const ROSTER_FIELDS = new Set(['id', 'name', 'label', 'instructions'])
const INSTRUCTIONS_MAX_BYTES = 8 * 1024
const DELEGATION_DEADLINE_MS = 10 * 60 * 1000
const DELEGATE_TASK_MAX_BYTES = 8 * 1024
const CREATE_BOT_FIELDS = new Set(['id', 'name', 'label', 'instructions', 'reason'])
const UPDATE_BOT_FIELDS = new Set(['bot', 'name', 'label', 'instructions', 'avatar'])
const CREATE_BOT_MAX_BYTES = 16 * 1024
const CREATE_BOT_RESERVED_ID = /^superagent(?:-|$)/
const CREATE_BOT_RESERVED_NAME = /^(?:superagent|system|admin|rayrun)(?:\b|$)/i
const CREATE_BOT_SECRET = [
  /sk-[A-Za-z0-9_-]{8,}/,
  /Bearer\s+\S+/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(?:RAYRUN_TOKEN|DEEPSEEK_API_KEY|DEEPSEEK_KEY|token|api[_-]?key)\s*[=:]\s*\S+/i,
]
const DELEGATION_KEEP = 200
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const SECRET = /(Bearer\s+)\S+|(sk-)[A-Za-z0-9_-]{8,}|((?:RAYRUN_TOKEN|DEEPSEEK_API_KEY|DEEPSEEK_KEY)\s*[=:]\s*)\S+/gi

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Bound the primary task's delegation metadata. Unknown fields, a missing
 * worker field, duplicates and oversize input fail the whole task closed.
 */
function delegationOf(value, botId) {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('task.delegation must be an object')
  }
  const keys = Object.keys(value)
  if (![2, 3].includes(keys.length) || value.primary !== true || !Array.isArray(value.roster)
    || keys.some((key) => !['primary', 'roster', 'overLimit'].includes(key))) {
    throw new Error('task.delegation must contain primary:true, a roster and an optional overLimit')
  }
  if (value.overLimit !== undefined
    && (!Number.isInteger(value.overLimit) || value.overLimit <= DELEGATION_MAX_WORKERS || value.roster.length !== 0)) {
    throw new Error('task.delegation.overLimit is invalid')
  }
  if (value.roster.length > DELEGATION_MAX_WORKERS) {
    throw new Error('task.delegation.roster is too large')
  }
  const seen = new Set()
  const roster = value.roster.map((worker) => {
    if (typeof worker !== 'object' || worker === null || Array.isArray(worker)) {
      throw new Error('task.delegation.roster entry must be an object')
    }
    for (const key of Object.keys(worker)) {
      if (!ROSTER_FIELDS.has(key)) throw new Error('task.delegation.roster entry has unknown fields')
    }
    for (const key of ROSTER_FIELDS) {
      if (typeof worker[key] !== 'string') {
        throw new Error(`task.delegation.roster entry needs ${key}`)
      }
    }
    if (worker.id === '' || worker.name.trim() === '' || worker.label.trim() === '') {
      throw new Error('task.delegation.roster entry needs id, name and label')
    }
    if (!BOT_ID.test(worker.id) || worker.id.length > 64) {
      throw new Error('task.delegation.roster entry id is invalid')
    }
    if (worker.id === botId) throw new Error('task.delegation.roster must not contain the primary bot')
    if ([...worker.name].length > 80 || /[\u0000-\u001f\u007f]/.test(worker.name)) {
      throw new Error('task.delegation.roster entry name is invalid')
    }
    if ([...worker.label].length > 120 || /[\u0000-\u001f\u007f]/.test(worker.label)) {
      throw new Error('task.delegation.roster entry label is invalid')
    }
    if (Buffer.byteLength(worker.instructions, 'utf8') > INSTRUCTIONS_MAX_BYTES
      || CONTROL.test(worker.instructions)) {
      throw new Error('task.delegation.roster entry instructions are invalid')
    }
    if (seen.has(worker.id)) throw new Error('task.delegation.roster entry id is duplicated')
    seen.add(worker.id)
    return { id: worker.id, name: worker.name, label: worker.label, instructions: worker.instructions }
  })
  if (Buffer.byteLength(JSON.stringify({ primary: true, roster }), 'utf8') > DELEGATION_MAX_BYTES) {
    throw new Error('task.delegation is too large')
  }
  return { primary: true, roster, ...(value.overLimit === undefined ? {} : { overLimit: value.overLimit }) }
}

function delegateBlocks(text) {
  return [...String(text ?? '').matchAll(/```rayrun-delegate\s*\r?\n([\s\S]*?)\r?\n```/g)]
}

function stripDelegateBlocks(text) {
  return String(text ?? '').replace(/```rayrun-delegate\s*\r?\n[\s\S]*?\r?\n```/g, '').trim()
}

function createBotBlocks(text) {
  return [...String(text ?? '').matchAll(/```rayrun-create-bot\s*\r?\n([\s\S]*?)\r?\n```/g)]
}

function stripCreateBotBlocks(text) {
  return String(text ?? '').replace(/```rayrun-create-bot\s*\r?\n[\s\S]*?\r?\n```/g, '').trim()
}

function updateBotBlocks(text) {
  return [...String(text ?? '').matchAll(/```rayrun-update-bot\s*\r?\n([\s\S]*?)\r?\n```/g)]
}

function stripUpdateBotBlocks(text) {
  return String(text ?? '').replace(/```rayrun-update-bot\s*\r?\n[\s\S]*?\r?\n```/g, '').trim()
}

/**
 * Parse the single teammate-creation block from a primary reply. The cloud
 * host only validates and carries the definition; creation itself happens on
 * the local host, where the bot store is authoritative.
 */
function parseCreateBot(reply, roster, botId) {
  const text = String(reply ?? '')
  const matches = createBotBlocks(text)
  if (matches.length === 0) return { text, bot: null, error: null }
  const cleaned = stripCreateBotBlocks(text)
  if (matches.length > 1) return { text: cleaned, bot: null, error: 'the reply contains more than one create-bot block' }
  let value
  try {
    value = JSON.parse(matches[0][1].trim())
  } catch {
    return { text: cleaned, bot: null, error: 'the create-bot block is not valid JSON' }
  }
  if (!isObject(value)) return { text: cleaned, bot: null, error: 'the create-bot block must be an object' }
  const keys = Object.keys(value)
  if (keys.length !== CREATE_BOT_FIELDS.size || keys.some((key) => !CREATE_BOT_FIELDS.has(key))) {
    return { text: cleaned, bot: null, error: 'the create-bot block must contain only id, name, label, instructions and reason' }
  }
  if (keys.some((key) => typeof value[key] !== 'string')) {
    return { text: cleaned, bot: null, error: 'the create-bot fields must be strings' }
  }
  const id = value.id.trim()
  const name = value.name.trim()
  const label = value.label.trim()
  const instructions = value.instructions
  const reason = value.reason.trim()
  if (id === '' || !BOT_ID.test(id) || id.length > 64) {
    return { text: cleaned, bot: null, error: 'the new teammate id is invalid' }
  }
  if (id === botId) return { text: cleaned, bot: null, error: 'the new teammate id must not be the primary bot' }
  if (CREATE_BOT_RESERVED_ID.test(id)) {
    return { text: cleaned, bot: null, error: 'the new teammate id is reserved' }
  }
  if (roster.some((worker) => worker.id === id)) {
    return { text: cleaned, bot: null, error: 'the new teammate id already exists' }
  }
  if (roster.length >= DELEGATION_MAX_WORKERS) {
    return { text: cleaned, bot: null, error: 'the teammate roster is full' }
  }
  if (name === '' || [...name].length > 80 || CONTROL.test(name)
    || CREATE_BOT_RESERVED_NAME.test(name)) {
    return { text: cleaned, bot: null, error: 'the new teammate name is invalid or reserved' }
  }
  if (label === '' || [...label].length > 120 || CONTROL.test(label)
    || CREATE_BOT_RESERVED_NAME.test(label)) {
    return { text: cleaned, bot: null, error: 'the new teammate label is invalid or reserved' }
  }
  if (reason === '' || [...reason].length > 200 || CONTROL.test(reason)) {
    return { text: cleaned, bot: null, error: 'the new teammate reason is invalid' }
  }
  if (instructions.trim() === '' || Buffer.byteLength(instructions, 'utf8') > INSTRUCTIONS_MAX_BYTES
    || CONTROL.test(instructions)) {
    return { text: cleaned, bot: null, error: 'the new teammate instructions are invalid' }
  }
  if (CREATE_BOT_SECRET.some((pattern) => pattern.test(instructions) || pattern.test(reason))) {
    return { text: cleaned, bot: null, error: 'the new teammate definition contains secret-like content' }
  }
  if (Buffer.byteLength(JSON.stringify({ id, name, label, instructions, reason }), 'utf8') > CREATE_BOT_MAX_BYTES) {
    return { text: cleaned, bot: null, error: 'the new teammate definition is too large' }
  }
  return { text: cleaned, bot: { id, name, label, instructions, reason }, error: null }
}

/**
 * Parse the single teammate-update block from a primary reply. The cloud host
 * only validates the patch and carries it; the local host applies it.
 */
function parseUpdateBot(reply, roster, botId) {
  const text = String(reply ?? '')
  const matches = updateBotBlocks(text)
  if (matches.length === 0) return { text, bot: null, error: null }
  const cleaned = stripUpdateBotBlocks(text)
  if (matches.length > 1) return { text: cleaned, bot: null, error: 'the reply contains more than one update-bot block' }
  let value
  try {
    value = JSON.parse(matches[0][1].trim())
  } catch {
    return { text: cleaned, bot: null, error: 'the update-bot block is not valid JSON' }
  }
  if (!isObject(value)) return { text: cleaned, bot: null, error: 'the update-bot block must be an object' }
  const keys = Object.keys(value)
  if (keys.some((key) => !UPDATE_BOT_FIELDS.has(key))) {
    return { text: cleaned, bot: null, error: 'the update-bot block must contain only bot, name, label, instructions and avatar' }
  }
  if (typeof value.bot !== 'string') return { text: cleaned, bot: null, error: 'the update-bot target is required' }
  const target = value.bot.trim()
  if (target === '' || !BOT_ID.test(target) || target.length > 64) {
    return { text: cleaned, bot: null, error: 'the update-bot target is invalid' }
  }
  if (target === botId) return { text: cleaned, bot: null, error: 'the primary bot cannot be updated' }
  if (!roster.some((worker) => worker.id === target)) {
    return { text: cleaned, bot: null, error: 'the update-bot target is not in the teammate roster' }
  }
  const patch = {}
  if (value.name !== undefined) {
    if (typeof value.name !== 'string') return { text: cleaned, bot: null, error: 'the new teammate name must be a string' }
    const name = value.name.trim()
    if (name === '' || [...name].length > 80 || CONTROL.test(name) || CREATE_BOT_RESERVED_NAME.test(name)) {
      return { text: cleaned, bot: null, error: 'the new teammate name is invalid or reserved' }
    }
    patch.name = name
  }
  if (value.label !== undefined) {
    if (typeof value.label !== 'string') return { text: cleaned, bot: null, error: 'the new teammate label must be a string' }
    const label = value.label.trim()
    if (label === '' || [...label].length > 120 || CONTROL.test(label) || CREATE_BOT_RESERVED_NAME.test(label)) {
      return { text: cleaned, bot: null, error: 'the new teammate label is invalid or reserved' }
    }
    patch.label = label
  }
  if (value.instructions !== undefined) {
    if (typeof value.instructions !== 'string' || value.instructions.trim() === ''
      || Buffer.byteLength(value.instructions, 'utf8') > INSTRUCTIONS_MAX_BYTES
      || CONTROL.test(value.instructions)) {
      return { text: cleaned, bot: null, error: 'the new teammate instructions are invalid' }
    }
    patch.instructions = value.instructions
  }
  if (value.avatar !== undefined) {
    const avatar = value.avatar
    if (!isObject(avatar)
      || Object.keys(avatar).some((key) => !['kind', 'letter', 'hue'].includes(key))
      || avatar.kind !== 'monogram'
      || typeof avatar.letter !== 'string'
      || [...avatar.letter].length !== 1
      || avatar.letter.trim() === ''
      || CONTROL.test(avatar.letter)
      || !Number.isInteger(avatar.hue)
      || avatar.hue < 0
      || avatar.hue > 359) {
      return { text: cleaned, bot: null, error: 'the new teammate avatar is invalid' }
    }
    patch.avatar = { kind: 'monogram', letter: avatar.letter, hue: avatar.hue }
  }
  if (Object.keys(patch).length === 0) {
    return { text: cleaned, bot: null, error: 'the update-bot block needs name, label, instructions or avatar' }
  }
  if (CREATE_BOT_SECRET.some((pattern) => pattern.test(patch.instructions ?? ''))) {
    return { text: cleaned, bot: null, error: 'the teammate update contains secret-like content' }
  }
  if (Buffer.byteLength(JSON.stringify(patch), 'utf8') > CREATE_BOT_MAX_BYTES) {
    return { text: cleaned, bot: null, error: 'the teammate update is too large' }
  }
  return { text: cleaned, bot: { botId: target, patch }, error: null }
}

/**
 * Parse the single delegation block from a primary reply. Any malformed,
 * duplicated or unknown target request is reported and never executed.
 */
function parseDelegation(reply, roster) {
  const text = String(reply ?? '')
  const matches = delegateBlocks(text)
  if (matches.length === 0) return { text, worker: null, task: null, error: null }
  const cleaned = stripDelegateBlocks(text)
  if (matches.length > 1) {
    return { text: cleaned, worker: null, task: null, error: 'the reply contains more than one delegation block' }
  }
  let value
  try {
    value = JSON.parse(matches[0][1].trim())
  } catch {
    return { text: cleaned, worker: null, task: null, error: 'the delegation block is not valid JSON' }
  }
  if (!isObject(value)) {
    return { text: cleaned, worker: null, task: null, error: 'the delegation block must be an object' }
  }
  const keys = Object.keys(value)
  if (keys.length !== 2 || !keys.includes('bot') || !keys.includes('task')) {
    return { text: cleaned, worker: null, task: null, error: 'the delegation block must contain only "bot" and "task"' }
  }
  if (typeof value.bot !== 'string' || typeof value.task !== 'string' || value.task.trim() === '') {
    return { text: cleaned, worker: null, task: null, error: 'the delegation target and task are required' }
  }
  if (Buffer.byteLength(value.task, 'utf8') > DELEGATE_TASK_MAX_BYTES) {
    return { text: cleaned, worker: null, task: null, error: 'the delegated task is too large' }
  }
  const worker = roster.find((entry) => entry.id === value.bot)
  if (worker === undefined) {
    return { text: cleaned, worker: null, task: null, error: 'the delegation target is not in the teammate roster' }
  }
  return { text: cleaned, worker, task: value.task.trim(), error: null }
}

/**
 * Create one host instance. The caller owns the process lifecycle; this module
 * has no timers, so it can be used from tests.
 * @param {{
 *   root: string,
 *   logPath?: string | null,
 *   credentialPresent?: boolean,
 *   machine?: string,
 *   agent?: (input: { botId: string, taskId: string, text: string, origin: string, sessionId: string | null, approvalBotId?: string, sourceBotName?: string }) => Promise<string | { text: string, sessionId?: string, approval?: object }>,
 *   promptFor?: (input: { botId: string, task: object }) => string,
 *   now?: () => string,
 *   sleep?: (ms: number) => Promise<void>,
 *   taskDelayMs?: number,
 *   delegationDeadlineMs?: number,
 * }} options
 */
export function createCloudHost(options = {}) {
  const {
    root,
    logPath = null,
    credentialPresent = Boolean(process.env.DEEPSEEK_API_KEY),
    machine = '',
    agent = async ({ text }) => `echo:${text}`,
    promptFor = null,
    now = () => new Date().toISOString(),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    taskDelayMs = 0,
    delegationDeadlineMs = DELEGATION_DEADLINE_MS,
  } = options
  if (typeof root !== 'string' || root.trim() === '') throw new Error('root is required')

  const botsRoot = path.join(root, 'bots')
  const hostDir = path.join(root, 'host')
  const statePath = path.join(hostDir, 'state.json')
  const startedAt = now()
  let lastTask = null
  let lastBot = null
  const routineErrors = new Map()
  const memorySettingsErrors = new Map()

  const ensure = (dir) => mkdirSync(dir, { recursive: true, mode: 0o700 })

  function botIdOf(value) {
    if (typeof value !== 'string' || !BOT_ID.test(value) || value.length > 64) {
      throw new Error('botId must be a kebab-case path segment')
    }
    return value
  }

  function pathsFor(botId) {
    const id = botIdOf(botId)
    const botRoot = path.join(botsRoot, id)
    return {
      root: botRoot,
      inbox: path.join(botRoot, 'inbox'),
      processing: path.join(botRoot, 'processing'),
      done: path.join(botRoot, 'done'),
      failed: path.join(botRoot, 'failed'),
      outbox: path.join(botRoot, 'outbox'),
      results: path.join(botRoot, 'results'),
      routineResults: path.join(botRoot, 'routine-results'),
      delegations: path.join(botRoot, 'delegations'),
      host: path.join(botRoot, 'host'),
      transcript: path.join(botRoot, 'transcript.jsonl'),
      state: path.join(botRoot, 'host', 'state.json'),
      session: path.join(botRoot, 'host', 'session-id'),
    }
  }

  function ensureBot(botId) {
    const paths = pathsFor(botId)
    for (const key of ['inbox', 'processing', 'done', 'failed', 'outbox', 'results', 'routineResults', 'delegations', 'host']) ensure(paths[key])
    return paths
  }

  function listBots() {
    try {
      return readdirSync(botsRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && BOT_ID.test(entry.name))
        .map((entry) => entry.name)
        .sort()
    } catch {
      return []
    }
  }

  function atomicJson(file, value) {
    ensure(path.dirname(file))
    const temp = `${file}.tmp-${randomUUID()}`
    const data = Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
    const fd = openSync(temp, 'wx', 0o600)
    try {
      let offset = 0
      while (offset < data.length) offset += writeSync(fd, data, offset, data.length - offset)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temp, file)
  }

  function atomicText(file, value) {
    ensure(path.dirname(file))
    const temp = `${file}.tmp-${randomUUID()}`
    const data = Buffer.from(`${value}\n`, 'utf8')
    const fd = openSync(temp, 'wx', 0o600)
    try {
      let offset = 0
      while (offset < data.length) offset += writeSync(fd, data, offset, data.length - offset)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temp, file)
  }

  function readSessionId(botId) {
    try {
      const value = readFileSync(pathsFor(botId).session, 'utf8').trim()
      return value === '' ? null : value
    } catch {
      return null
    }
  }

  function writeSessionId(botId, value) {
    if (typeof value === 'string' && value.trim() !== '') atomicText(pathsFor(botId).session, value.trim())
  }

  function redact(value) {
    return String(value ?? '').replace(SECRET, (_match, bearer, openai, assignment) => {
      if (bearer) return `${bearer}[redacted]`
      if (openai) return '[redacted]'
      return `${assignment}[redacted]`
    }).slice(0, 300)
  }

  function log(event, extra = {}) {
    if (logPath === null) return
    try {
      ensure(path.dirname(logPath))
      appendFileSync(logPath, `${JSON.stringify({ at: now(), event, ...extra })}\n`, { mode: 0o600 })
    } catch {
      // Logging must not stop the queue; stdout is still captured by the platform.
    }
  }

  function transcript(botId) {
    const file = pathsFor(botId).transcript
    if (!existsSync(file)) return []
    const messages = []
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line) continue
      try {
        messages.push(JSON.parse(line))
      } catch {
        // Ignore a torn last line; the next append writes a complete line.
      }
    }
    return messages
  }

  function hasUser(botId, taskId) {
    return transcript(botId).some((message) => message.role === 'user' && message.taskId === taskId)
  }

  function hasBot(botId, taskId) {
    return transcript(botId).some((message) => message.role === 'bot' && message.replyTo === taskId)
  }

  function appendMessage(botId, role, text, extra = {}) {
    const messages = transcript(botId)
    const seq = messages.reduce((max, message) => Math.max(max, Number(message.seq) || 0), 0) + 1
    const message = { seq, at: now(), role, text, ...extra }
    appendFileSync(pathsFor(botId).transcript, `${JSON.stringify(message)}\n`, { mode: 0o600 })
    return message
  }

  function listInbox(botId) {
    try {
      return readdirSync(pathsFor(botId).inbox)
        .filter((name) => name.endsWith('.json') && !name.startsWith('.'))
        .sort()
    } catch {
      return []
    }
  }

  function count(dir) {
    try {
      return readdirSync(dir).filter((name) => name.endsWith('.json')).length
    } catch {
      return 0
    }
  }

  function pruneRoutineResults(paths) {
    try {
      const entries = readdirSync(paths.routineResults)
        .filter((name) => name.endsWith('.json') && !name.startsWith('.'))
        .map((name) => ({ name, mtime: statSync(path.join(paths.routineResults, name)).mtimeMs }))
        .sort((a, b) => a.mtime - b.mtime)
      for (const entry of entries.slice(0, Math.max(0, entries.length - ROUTINE_RESULT_KEEP))) {
        try { unlinkSync(path.join(paths.routineResults, entry.name)) } catch { /* best effort */ }
      }
    } catch {
      // Retention must not fail the task.
    }
  }

  function readDelegation(botId, name) {
    try {
      return JSON.parse(readFileSync(path.join(pathsFor(botId).delegations, name), 'utf8'))
    } catch {
      return null
    }
  }

  function findDelegation(botId, primaryTaskId) {
    try {
      for (const name of readdirSync(pathsFor(botId).delegations)) {
        if (!name.endsWith('.json') || name.startsWith('.')) continue
        const record = readDelegation(botId, name)
        if (record?.primaryTaskId === primaryTaskId) return record
      }
    } catch {
      // No delegation records yet.
    }
    return null
  }

  function writeDelegation(record) {
    record.updatedAt = now()
    atomicJson(path.join(pathsFor(record.primaryBotId).delegations, `${record.id}.json`), record)
    pruneDelegations(record.primaryBotId)
  }

  function pruneDelegations(botId) {
    try {
      const dir = pathsFor(botId).delegations
      const terminal = []
      for (const name of readdirSync(dir)) {
        if (!name.endsWith('.json') || name.startsWith('.')) continue
        const record = readDelegation(botId, name)
        if (!isObject(record) || record.state === 'running') continue
        // Keep a record until its primary task has an outbox; recovery needs it.
        if (typeof record.primaryTaskId !== 'string'
          || !existsSync(path.join(pathsFor(botId).outbox, `${record.primaryTaskId}.json`))) continue
        terminal.push({ name, mtime: statSync(path.join(dir, name)).mtimeMs })
      }
      if (terminal.length <= DELEGATION_KEEP) return
      terminal.sort((a, b) => a.mtime - b.mtime)
      for (const entry of terminal.slice(0, terminal.length - DELEGATION_KEEP)) {
        try { unlinkSync(path.join(dir, entry.name)) } catch { /* best effort */ }
      }
    } catch {
      // Retention must not fail the task.
    }
  }

  /**
   * Run one agent turn and persist the DSH session id. `visible` appends the
   * reply to the bot transcript; callers write task results so a primary's
   * intermediate reply can stay out of the user-visible transcript.
   */
  async function runTurn(botId, task, {
    prompt, sessionId = readSessionId(botId), visible = true, approvalBotId, suppressApproval = false,
    sourceBotName, query,
  } = {}) {
    let agentPrompt = prompt
    if (typeof query === 'string' && query.trim() !== '') {
      let block
      try {
        const recalled = recallMemory({
          memoryDir: path.join(pathsFor(botId).root, 'memory'),
          query,
          now: () => {
            const parsed = Date.parse(now())
            return Number.isFinite(parsed) ? parsed : Date.now()
          },
        })
        block = recalled.block
      } catch {
        block = RECALL_UNAVAILABLE
      }
      agentPrompt = appendMemoryRecall(prompt, block)
    }
    const agentStartedAt = Date.now()
    const progressState = { problem: false, lastTool: '', lastKey: '', lastAt: 0 }
    const onEvent = (event) => {
      const progress = progressForEvent(event, progressState)
      if (progress === null) return
      const key = JSON.stringify(progress)
      const at = Date.now()
      if (key === progressState.lastKey && at - progressState.lastAt < 500) return
      progressState.lastKey = key
      progressState.lastAt = at
      try { writeProgress(botId, task, progress) } catch { /* display-only */ }
    }
    let result
    try {
      result = await agent({
        botId,
        taskId: task.id,
        text: agentPrompt,
        origin: task.origin,
        sessionId,
        onEvent,
        ...(approvalBotId === undefined ? {} : { approvalBotId }),
        ...(suppressApproval ? { approvalDisabled: true } : {}),
        ...(typeof sourceBotName === 'string' ? { sourceBotName } : {}),
      })
    } catch (error) {
      log('turn-failed', { botId, taskId: task.id, ms: Date.now() - agentStartedAt })
      throw error
    }
    const agentMs = Date.now() - agentStartedAt
    const reply = typeof result === 'string' ? result : result?.text
    if (typeof reply !== 'string' || reply.trim() === '') throw new Error('agent returned no reply')
    if (result && typeof result === 'object') writeSessionId(botId, result.sessionId)
    if (visible) appendMessage(botId, 'bot', reply, { replyTo: task.id })
    log('turn-done', {
      botId,
      taskId: task.id,
      ms: agentMs,
      visible,
      ...(isObject(result?.approval) ? { approval: true } : {}),
    })
    return {
      reply,
      approval: isObject(result?.approval) ? result.approval : null,
      ...(isObject(result?.usage) ? { usage: result.usage } : {}),
    }
  }

  /**
   * Write a non-final progress record to the bot's outbox. The local host
   * already polls this file, so no extra file RTT is added; the final result
   * overwrites it. It is display-only and never grants anything.
   */
  function writeProgress(botId, task, progress) {
    const paths = pathsFor(botId)
    atomicJson(path.join(paths.outbox, `${task.id}.json`), {
      schema: 1, botId, taskId: task.id, running: true, progress, at: now(),
    })
  }

  /**
   * Map one DSH JSON event to a small display-only phase. This is derived from
   * committed session events (`tool_call`, `tool_result`, `thinking`, `text`),
   * never from model-authored status text. `state` carries the "problem" flag
   * so the next action after a failed tool reads as solving that problem.
   */
  function progressForEvent(event, state) {
    if (!isObject(event)) return null
    if (event.type === 'status') {
      if (event.phase !== 'turn_start' && event.phase !== 'step_start') return null
      return { phase: state.problem ? 'solving' : 'thinking' }
    }
    if (event.type === 'thinking') {
      return { phase: state.problem ? 'solving' : 'thinking' }
    }
    if (event.type === 'text') {
      state.problem = false
      return { phase: 'writing' }
    }
    if (event.type === 'tool_call') {
      const tool = typeof event.tool === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(event.tool)
        ? event.tool
        : ''
      state.lastTool = tool
      return { phase: state.problem ? 'solving' : 'tool', ...(tool ? { tool } : {}) }
    }
    if (event.type === 'tool_result') {
      if (event.status === 'error') {
        state.problem = true
        return { phase: 'problem', ...(state.lastTool ? { tool: state.lastTool } : {}) }
      }
      state.problem = false
      return null
    }
    return null
  }

  function writeResult(botId, task, reply, bots = [], delegations = [], updates = [], usage = null, notices = []) {
    const paths = pathsFor(botId)
    const created = Array.isArray(bots) && bots.length > 0 ? { bots } : {}
    const mirrored = Array.isArray(delegations) && delegations.length > 0 ? { delegations } : {}
    const changed = Array.isArray(updates) && updates.length > 0 ? { updates } : {}
    const used = isObject(usage) ? { usage } : {}
    const noticed = Array.isArray(notices) && notices.length > 0 ? { notices } : {}
    atomicJson(path.join(paths.outbox, `${task.id}.json`), {
      schema: 1, botId, taskId: task.id, reply, at: now(), ...created, ...mirrored, ...changed, ...used, ...noticed,
    })
    atomicJson(path.join(paths.results, `${task.id}.json`), {
      schema: 1, botId, taskId: task.id, reply, at: now(), ...created, ...mirrored, ...changed, ...used, ...noticed,
    })
    if (task.origin === 'routine') {
      atomicJson(path.join(paths.routineResults, `${task.id}.json`), {
        schema: 1,
        botId,
        taskId: task.id,
        text: task.text,
        reply,
        at: now(),
        ...(task.routineId === undefined ? {} : { routineId: task.routineId }),
        ...noticed,
      })
      pruneRoutineResults(paths)
    }
  }

  function deadlineError() {
    const error = new Error('the delegation chain exceeded its deadline')
    error.code = 'E_DELEGATION_DEADLINE'
    return error
  }

  async function withinDeadline(deadline, start) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw deadlineError()
    let timer
    try {
      return await Promise.race([
        Promise.resolve().then(start),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(deadlineError()), remaining)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }

  function workerPrompt(worker, text) {
    return buildRoutinePrompt({
      bot: { name: worker.name, label: worker.label, instructions: worker.instructions },
      text,
      machine,
      ...(typeof worker.id === 'string' && worker.id !== ''
        ? {
          libraryPath: `/workspace/.rayrun/bots/${worker.id}/library/`,
          memoryPath: `/workspace/.rayrun/bots/${worker.id}/memory/`,
        }
        : {}),
    })
  }

  function summaryPrompt(worker, record, outcome) {
    const name = worker?.name?.trim() || record.targetBotId
    const lines = [
      `You asked teammate ${name} (${record.targetBotId}) to do this task:`,
      record.task,
      '',
    ]
    if (outcome === 'waiting-approval') {
      const action = record.approval
        ? `${record.approval.kind}${record.approval.machine ? ` on ${record.approval.machine}` : ''}`
        : 'an action'
      lines.push(
        `They are waiting for the user's approval for ${action}.`,
        'Their reply:',
        String(record.reply ?? '').trim().slice(0, 16 * 1024),
      )
    } else if (outcome === 'failed') {
      const detail = String(record.error ?? '').trim().replace(/\.$/, '')
      lines.push(detail
        ? `The teammate failed before completing the task: ${detail}.`
        : 'The teammate failed before completing the task.')
    } else {
      lines.push('Their reply:', String(record.reply ?? '').trim().slice(0, 16 * 1024))
    }
    lines.push(
      '',
      `Reply to the user with the final result. Do not delegate again, and do not include a rayrun-delegate, rayrun-create-bot or rayrun-update-bot block. Do not claim more than the teammate result supports.${outcome === 'waiting-approval' ? ' The approval request has already been submitted; do not include a rayrun-approval block.' : ''}`,
    )
    return lines.join('\n')
  }

  function fallbackReply(worker, record, outcome) {
    const name = worker?.name?.trim() || record.targetBotId
    const lines = []
    if (outcome === 'waiting-approval') {
      const action = record.approval
        ? `${record.approval.kind}${record.approval.machine ? ` on ${record.approval.machine}` : ''}`
        : 'the requested action'
      lines.push(`${name} is waiting for your approval for ${action}.`)
      if (record.reply) lines.push('', 'Their reply:', String(record.reply).trim().slice(0, 8 * 1024))
    } else if (outcome === 'failed') {
      const detail = String(record.error ?? '').trim().replace(/\.$/, '')
      lines.push(detail
        ? `The delegated task to ${name} failed: ${detail}.`
        : `The delegated task to ${name} failed.`)
      if (record.reply) lines.push('', 'Their reply:', String(record.reply).trim().slice(0, 8 * 1024))
    } else {
      lines.push(`${name} finished the delegated task.`)
      if (record.reply) lines.push('', 'Their reply:', String(record.reply).trim().slice(0, 8 * 1024))
      lines.push('', 'The final summary could not be produced.')
    }
    return lines.join('\n')
  }

  /** The part of a delegation record the worker chat may mirror locally. */
  function delegationSummary(record) {
    return {
      id: record.id,
      primaryBotId: record.primaryBotId,
      targetBotId: record.targetBotId,
      task: record.task,
      ...(typeof record.reply === 'string' ? { reply: record.reply } : {}),
      ...(typeof record.error === 'string' ? { error: record.error } : {}),
      state: record.state,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    }
  }

  /** Run the primary's final summarising turn; never rerun the worker. */
  async function runSummary(botId, task, record, roster, deadline) {
    const worker = roster.find((entry) => entry.id === record.targetBotId)
    const outcome = record.workerState ?? (record.state === 'running' ? 'done' : record.state)
    record.workerState = outcome
    record.state = 'running'
    record.phase = 'summary'
    writeDelegation(record)
    let reply = null
    try {
      const result = await withinDeadline(deadline, () => runTurn(botId, task, {
        prompt: summaryPrompt(worker, record, outcome),
        sessionId: readSessionId(botId),
        visible: false,
        // The host already turned the worker's block into a primary proposal;
        // a second block in the summary would create a duplicate card.
        suppressApproval: outcome === 'waiting-approval',
      }))
      const stripped = stripDelegateBlocks(stripCreateBotBlocks(stripUpdateBotBlocks(result.reply)))
      if (stripped !== result.reply) {
        log('delegation-ignored', { botId, taskId: task.id, delegationId: record.id, phase: 'summary' })
      }
      if (stripped !== '') reply = stripped
    } catch (error) {
      log('delegation-summary-failed', {
        botId, taskId: task.id, delegationId: record.id, message: redact(error.message),
      })
    }
    if (reply === null) reply = fallbackReply(worker, record, outcome)
    if (outcome === 'waiting-approval') {
      const action = record.approval
        ? `${record.approval.kind}${record.approval.machine ? ` on ${record.approval.machine}` : ''}`
        : 'the requested action'
      reply = `${reply}\n\nApproval needed: ${action}. Waiting for your decision.`
    }
    record.state = outcome
    record.phase = 'summary'
    record.finalReply = reply
    writeDelegation(record)
    return { reply, delegations: [delegationSummary(record)] }
  }

  /**
   * Run one primary task through at most one worker delegation and one
   * summarising primary turn. Worker side effects are never replayed after a
   * restart; the record decides whether only the summary is retried.
   */
  async function runDelegatedTask(botId, task, prompt) {
    const roster = task.delegation.roster
    const deadline = Date.now() + delegationDeadlineMs
    let record = findDelegation(botId, task.id)

    if (record !== null) {
      const worker = roster.find((entry) => entry.id === record.targetBotId)
      if (record.state === 'running' && record.phase === 'worker') {
        record.state = 'failed'
        record.errorCode = 'E_DELEGATION_INTERRUPTED'
        record.error = 'the cloud host restarted while the teammate was working'
        writeDelegation(record)
        log('delegation-interrupted', { botId, taskId: task.id, delegationId: record.id })
        return { reply: fallbackReply(worker, record, 'failed') }
      }
      if (typeof record.finalReply === 'string' && record.finalReply.trim() !== '') {
        return { reply: record.finalReply, delegations: [delegationSummary(record)] }
      }
      if (record.state === 'waiting-approval') {
        return { reply: fallbackReply(worker, record, 'waiting-approval'), delegations: [delegationSummary(record)] }
      }
      if ((record.state === 'done' && record.phase === 'worker')
        || (record.state === 'running' && record.phase === 'summary')
        || record.state === 'failed') {
        return runSummary(botId, task, record, roster, deadline)
      }
      throw new Error('delegation record is invalid')
    }

    const first = await withinDeadline(deadline, () => runTurn(botId, task, {
      prompt,
      sessionId: readSessionId(botId),
      visible: false,
      query: task.query ?? task.text,
    }))
    const create = parseCreateBot(first.reply, roster, botId)
    const update = parseUpdateBot(create.text, roster, botId)
    const parsed = parseDelegation(update.text, roster)
    if (create.error !== null) {
      log('bot-create-invalid', { botId, taskId: task.id, message: redact(create.error) })
      const notice = `The bot creation request was not executed: ${create.error}.`
      return { reply: parsed.text === '' ? notice : `${parsed.text}\n\n${notice}` }
    }
    if (update.error !== null) {
      log('bot-update-invalid', { botId, taskId: task.id, message: redact(update.error) })
      const notice = `The teammate update request was not executed: ${update.error}.`
      return { reply: parsed.text === '' ? notice : `${parsed.text}\n\n${notice}` }
    }
    if (create.bot !== null && update.bot !== null) {
      log('bot-update-invalid', { botId, taskId: task.id, message: 'create and update in the same turn' })
      const notice = 'The teammate update request was not executed: do not create and update a teammate in the same turn.'
      return { reply: parsed.text === '' ? notice : `${parsed.text}\n\n${notice}` }
    }
    if (create.bot !== null) {
      if (parsed.worker !== null) {
        log('bot-create-invalid', { botId, taskId: task.id, message: 'create and delegate in the same turn' })
        const notice = 'The bot creation request was not executed: do not create a teammate and delegate in the same turn.'
        return { reply: parsed.text === '' ? notice : `${parsed.text}\n\n${notice}` }
      }
      log('bot-create', { botId, taskId: task.id, newBotId: create.bot.id })
      const fallback = `Created teammate ${JSON.stringify(create.bot.name)} (${create.bot.id}) — ${create.bot.label}. It will be available from your next message.`
      return { reply: parsed.text === '' ? fallback : parsed.text, bots: [create.bot] }
    }
    if (update.bot !== null) {
      if (parsed.worker !== null) {
        log('bot-update-invalid', { botId, taskId: task.id, message: 'update and delegate in the same turn' })
        const notice = 'The teammate update request was not executed: do not update a teammate and delegate in the same turn.'
        return { reply: parsed.text === '' ? notice : `${parsed.text}\n\n${notice}` }
      }
      log('bot-update', {
        botId,
        taskId: task.id,
        targetBotId: update.bot.botId,
        fields: Object.keys(update.bot.patch),
      })
      const fallback = `Update requested for teammate ${update.bot.botId}.`
      return { reply: parsed.text === '' ? fallback : parsed.text, updates: [update.bot] }
    }
    if (parsed.error !== null) {
      log('delegation-invalid', { botId, taskId: task.id, message: redact(parsed.error) })
      const notice = `The delegation request was not executed: ${parsed.error}.`
      return { reply: parsed.text === '' ? notice : `${parsed.text}\n\n${notice}` }
    }
    if (parsed.worker === null) return { reply: parsed.text }

    const worker = parsed.worker
    record = {
      schema: 1,
      id: `delegation-${randomUUID()}`,
      primaryTaskId: task.id,
      primaryBotId: botId,
      targetBotId: worker.id,
      state: 'running',
      phase: 'worker',
      task: parsed.task,
      createdAt: now(),
      updatedAt: now(),
    }
    writeDelegation(record)
    writeProgress(botId, task, {
      phase: 'worker',
      targetBotId: worker.id,
      targetBotName: worker.name,
    })
    log('delegation-start', { botId, taskId: task.id, delegationId: record.id, targetBotId: worker.id })

    const workerTask = { id: record.id, origin: 'chat', text: parsed.task }
    ensureBot(worker.id)
    if (!hasUser(worker.id, record.id)) appendMessage(worker.id, 'user', parsed.task, { taskId: record.id })
    let outcome
    try {
      const workerResult = await withinDeadline(deadline, () => runTurn(worker.id, workerTask, {
        prompt: workerPrompt(worker, parsed.task),
        sessionId: readSessionId(worker.id),
        approvalBotId: botId,
        sourceBotName: worker.name,
        query: parsed.task,
      }))
      record.reply = workerResult.reply
      if (workerResult.approval) {
        record.approval = {
          kind: String(workerResult.approval.kind ?? ''),
          machine: String(workerResult.approval.machine ?? ''),
        }
        record.state = 'waiting-approval'
      } else {
        record.state = 'done'
      }
      outcome = record.state
      writeResult(worker.id, workerTask, workerResult.reply)
    } catch (error) {
      record.state = 'failed'
      record.errorCode = typeof error?.code === 'string' ? error.code : 'E_DELEGATION_WORKER'
      record.error = redact(error.message) || 'the teammate turn failed'
      outcome = 'failed'
    }
    writeDelegation(record)
    log(`delegation-${outcome}`, { botId, taskId: task.id, delegationId: record.id, targetBotId: worker.id })
    return runSummary(botId, task, record, roster, deadline)
  }

  function describeBot(botId) {
    const paths = pathsFor(botId)
    const messages = transcript(botId)
    return {
      botId,
      queueDepth: listInbox(botId).length + count(paths.processing),
      processed: count(paths.done),
      sessionId: readSessionId(botId),
      lastSeq: messages.length === 0 ? 0 : messages[messages.length - 1].seq,
    }
  }

  function writeState(state = 'running') {
    const bots = listBots().map(describeBot)
    const value = {
      schema: 1,
      state,
      pid: process.pid,
      startedAt,
      heartbeatAt: now(),
      hasCredential: credentialPresent,
      bots,
      queueDepth: bots.reduce((sum, bot) => sum + bot.queueDepth, 0),
      processed: bots.reduce((sum, bot) => sum + bot.processed, 0),
      lastTask,
      lastBot,
    }
    atomicJson(statePath, value)
    return value
  }

  function recover() {
    ensure(botsRoot)
    ensure(hostDir)
    let moved = 0
    for (const botId of listBots()) {
      ensureBot(botId)
      const paths = pathsFor(botId)
      for (const name of readdirSync(paths.processing)) {
        if (!name.endsWith('.json')) continue
        const from = path.join(paths.processing, name)
        let task = null
        try {
          task = JSON.parse(readFileSync(from, 'utf8'))
        } catch {
          renameSync(from, path.join(paths.failed, `${name}.unreadable-${randomUUID()}`))
          continue
        }
        if (task?.id && hasBot(botId, task.id)) {
          renameSync(from, path.join(paths.done, `${task.id}.json`))
          continue
        }
        renameSync(from, path.join(paths.inbox, `recovered-${randomUUID()}.json`))
        moved += 1
      }
    }
    return moved
  }

  function claim(botId, name) {
    const paths = pathsFor(botId)
    try {
      const to = path.join(paths.processing, name)
      renameSync(path.join(paths.inbox, name), to)
      return to
    } catch (error) {
      if (error?.code === 'ENOENT') return null
      throw error
    }
  }

  function validateTask(task, botId) {
    if (typeof task?.id !== 'string' || !TASK_ID.test(task.id)) throw new Error('task.id is invalid')
    if (typeof task?.text !== 'string' || task.text.trim() === '') throw new Error('task.text is required')
    if (Buffer.byteLength(task.text, 'utf8') > TASK_MAX_BYTES) throw new Error('task.text is too large')
    const origin = task.origin === undefined ? 'chat' : task.origin
    if (!TASK_ORIGINS.has(origin)) throw new Error('task.origin is invalid')
    if (task.routineId !== undefined && (typeof task.routineId !== 'string' || !ROUTINE_ID.test(task.routineId))) {
      throw new Error('task.routineId is invalid')
    }
    if (task.query !== undefined
      && (typeof task.query !== 'string' || Buffer.byteLength(task.query, 'utf8') > TASK_MAX_BYTES)) {
      throw new Error('task.query is invalid')
    }
    if (task.retain !== undefined && typeof task.retain !== 'boolean') {
      throw new Error('task.retain is invalid')
    }
    const delegation = delegationOf(task.delegation, botId)
    return {
      id: task.id,
      text: task.text,
      origin,
      ...(task.routineId === undefined ? {} : { routineId: task.routineId }),
      ...(typeof task.query === 'string' && task.query.trim() !== '' ? { query: task.query } : {}),
      ...(delegation === undefined ? {} : { delegation }),
      ...(task.retain === true ? { retain: true } : {}),
    }
  }

  /** Pick the next bot with pending work, round-robin after the last one. */
  function nextTask() {
    const bots = listBots()
    if (bots.length === 0) return null
    const start = lastBot === null ? 0 : (bots.indexOf(lastBot) + 1 + bots.length) % bots.length
    for (let offset = 0; offset < bots.length; offset += 1) {
      const botId = bots[(start + offset) % bots.length]
      const [name] = listInbox(botId)
      if (name) return { botId, name }
    }
    return null
  }

  /** Process one task from any bot; returns `null` when all inboxes are empty. */
  async function processNext() {
    const next = nextTask()
    if (next === null) return null
    const { botId, name } = next
    ensureBot(botId)
    const file = claim(botId, name)
    if (file === null) return null
    const paths = pathsFor(botId)

    let task
    try {
      task = validateTask(JSON.parse(readFileSync(file, 'utf8')), botId)
    } catch (error) {
      renameSync(file, path.join(paths.failed, `${name}.invalid-${randomUUID()}`))
      log('task-invalid', { botId, message: redact(error.message) })
      return { botId, taskId: null, error: redact(error.message) }
    }

    if (hasBot(botId, task.id)) {
      renameSync(file, path.join(paths.done, `${task.id}.json`))
      log('task-skipped', { botId, taskId: task.id })
      return { botId, taskId: task.id, skipped: true }
    }

    if (!hasUser(botId, task.id)) {
      appendMessage(botId, 'user', task.text, {
        taskId: task.id,
        ...(task.origin === 'routine' ? { origin: 'routine' } : {}),
      })
    }
    lastTask = task.id
    lastBot = botId
    log('task-start', { botId, taskId: task.id })
    const taskStartedAt = Date.now()
    try {
      if (taskDelayMs > 0) await sleep(taskDelayMs)
      let prompt = task.text
      if (task.origin === 'routine' && typeof promptFor === 'function') {
        prompt = promptFor({ botId, task })
        if (typeof prompt !== 'string' || prompt.trim() === '') {
          throw new Error('routine prompt builder returned no prompt')
        }
      }
      const delegationDisabled = Number.isInteger(task.delegation?.overLimit)
        && task.delegation.overLimit > DELEGATION_MAX_WORKERS
      const maybeRetain = task.retain === true
      const memoryDir = maybeRetain ? path.join(pathsFor(botId).root, 'memory') : null
      const memoryBefore = memoryDir === null ? null : snapshotMemory(memoryDir)
      const result = task.delegation === undefined || delegationDisabled
        ? await runTurn(botId, task, {
          prompt,
          sessionId: readSessionId(botId),
          query: task.query ?? task.text,
          visible: false,
        })
        : await runDelegatedTask(botId, task, prompt)
      const reply = result.reply
      let usage = result.usage
      const notices = []
      const retain = memoryDir !== null
        && (task.origin !== 'routine' || readMirroredAutoRetain(botId) === true)
      if (retain) {
        try {
          const retained = await runTurn(botId, task, {
            prompt: buildRetainPrompt(botId),
            sessionId: readSessionId(botId),
            visible: false,
            suppressApproval: true,
          })
          usage = combineUsage(usage, retained.usage)
          if (memoryDirectoryInvalid(memoryDir)) {
            throw new Error('memory directory is invalid; retention output was not processed.')
          }
          const changed = diffMemorySnapshots(memoryBefore, snapshotMemory(memoryDir))
          const files = changed.slice(0, MAX_NOTICE_FILES)
          const supersedes = applyRetainSupersedes({ memoryDir, changed })
          for (const item of supersedes.superseded) {
            log('memory-superseded', { botId, taskId: task.id, name: item.name, supersededBy: item.supersededBy })
          }
          for (const failure of supersedes.failed) {
            log('memory-supersede-failed', {
              botId,
              taskId: task.id,
              file: failure.file,
              message: String(failure.reason ?? 'invalid').slice(0, 200),
            })
          }
          const redaction = redactChangedMemory({ memoryDir, changed, superseded: supersedes.superseded })
          for (const item of redaction.redacted) {
            log('memory-redacted', { botId, taskId: task.id, file: item.file, kinds: item.kinds })
          }
          for (const failure of redaction.failed) {
            log('memory-redaction-failed', {
              botId,
              taskId: task.id,
              file: failure.file,
              message: String(failure.reason ?? 'invalid').slice(0, 200),
            })
          }
          const data = buildRetainedNoticeData({
            files: changed,
            redacted: redaction.redacted,
            redactionFailed: redaction.failed,
            supersedeFailed: supersedes.failed,
          })
          notices.push({ code: 'memory-retained', data })
          log('memory-retained', {
            botId,
            taskId: task.id,
            files: changed.length,
            redacted: redaction.redacted.length,
            redactionFailed: redaction.failed.length,
          })
        } catch (error) {
          const message = redact(error?.message ?? 'memory retention failed').slice(0, 300)
          notices.push({ code: 'memory-retain-failed', data: { message } })
          log('memory-retain-failed', { botId, taskId: task.id, message })
        }
      }
      appendMessage(botId, 'bot', reply, {
        replyTo: task.id,
        ...(notices.length === 0 ? {} : { notices }),
      })
      writeResult(botId, task, reply, result.bots, result.delegations, result.updates, usage, notices)
      renameSync(file, path.join(paths.done, `${task.id}.json`))
      log('task-done', { botId, taskId: task.id, ms: Date.now() - taskStartedAt })
      writeState()
      return { botId, taskId: task.id, reply }
    } catch (error) {
      if (task.origin === 'routine') {
        try {
          atomicJson(path.join(paths.routineResults, `${task.id}.json`), {
            schema: 1,
            botId,
            taskId: task.id,
            text: task.text,
            at: now(),
            state: 'failed',
            error: redact(error.message) || 'The routine turn failed.',
            ...(task.routineId === undefined ? {} : { routineId: task.routineId }),
          })
          pruneRoutineResults(paths)
        } catch (writeError) {
          log('routine-result-failed', { botId, taskId: task.id, message: redact(writeError.message) })
        }
      }
      if (task.origin !== 'routine') {
        try {
          atomicJson(path.join(paths.outbox, `${task.id}.json`), {
            schema: 1,
            botId,
            taskId: task.id,
            error: redact(error.message) || 'The cloud bot host failed the turn.',
            at: now(),
          })
        } catch (writeError) {
          log('outbox-failed', { botId, taskId: task.id, message: redact(writeError.message) })
        }
      }
      renameSync(file, path.join(paths.failed, `${task.id || name}.json`))
      log('task-failed', { botId, taskId: task.id, ms: Date.now() - taskStartedAt, message: redact(error.message) })
      return { botId, taskId: task.id, error: redact(error.message) }
    }
  }

  /**
   * Read the local-host mirrored memory setting. Missing means off; a corrupt
   * mirror is logged once and treated as off so routines keep running.
   */
  function readMirroredAutoRetain(botId) {
    const file = path.join(pathsFor(botId).root, 'memory-settings.json')
    let text
    try {
      text = readFileSync(file, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') {
        memorySettingsErrors.delete(botId)
        return false
      }
      const message = 'memory-settings.json could not be read'
      if (memorySettingsErrors.get(botId) !== message) {
        memorySettingsErrors.set(botId, message)
        log('memory-settings-invalid', { botId, message })
      }
      return false
    }
    try {
      const value = JSON.parse(text)
      const keys = value !== null && typeof value === 'object' && !Array.isArray(value)
        ? Object.keys(value).sort()
        : []
      if (keys.join('\0') !== ['autoRetain', 'botId', 'schema'].join('\0')
        || value.schema !== 1 || value.botId !== botId || typeof value.autoRetain !== 'boolean') {
        throw new Error('invalid shape')
      }
      memorySettingsErrors.delete(botId)
      return value.autoRetain === true
    } catch {
      const message = 'memory-settings.json is invalid'
      if (memorySettingsErrors.get(botId) !== message) {
        memorySettingsErrors.set(botId, message)
        log('memory-settings-invalid', { botId, message })
      }
      return false
    }
  }

  /**
   * Enqueue at most one due routine per idle bot. The schedule state is written
   * before the inbox task, so a crash cannot replay the same interval. A bot
   * with queued or in-flight work is left for a later tick.
   */
  function enqueueDueRoutines() {
    const at = now()
    const nowMs = Date.parse(at)
    if (!Number.isFinite(nowMs)) return []
    const enqueued = []
    for (const botId of listBots()) {
      const paths = ensureBot(botId)
      if (listInbox(botId).length + count(paths.processing) > 0) continue
      let routines
      let state
      let due
      try {
        routines = readRoutineFile(root, botId)
        state = pruneRoutineState(readRoutineState(root, botId), routines)
        due = dueRoutine(routines, state, nowMs)
        routineErrors.delete(botId)
      } catch (error) {
        const message = redact(error.message)
        if (routineErrors.get(botId) !== message) {
          routineErrors.set(botId, message)
          log('routine-invalid', { botId, message })
        }
        continue
      }
      if (due === null) continue
      if (existsSync(path.join(root, 'bots', botId, 'bot.json'))) {
        let bot
        try {
          bot = readBotFile(path.join(root, 'bots', botId))
        } catch (error) {
          const message = redact(error.message)
          if (routineErrors.get(botId) !== message) {
            routineErrors.set(botId, message)
            log('routine-invalid', { botId, message })
          }
          continue
        }
        if (bot.deletedAt !== undefined) continue
      }
      const routine = due.routine
      const taskId = `routine-${randomUUID()}`
      const autoRetain = readMirroredAutoRetain(botId)
      try {
        writeRoutineState(root, botId, advanceRoutineState(state, routine, nowMs))
      } catch (error) {
        log('routine-state-failed', { botId, routineId: routine.id, message: redact(error.message) })
        continue
      }
      try {
        atomicJson(path.join(paths.inbox, `${taskId}.json`), {
          schema: 1,
          id: taskId,
          text: buildRoutinePromptForTask(routine),
          at,
          origin: 'routine',
          routineId: routine.id,
          ...(autoRetain ? { retain: true } : {}),
        })
      } catch (error) {
        // The run is claimed already; do not replay it this interval.
        log('routine-enqueue-failed', { botId, routineId: routine.id, message: redact(error.message) })
        continue
      }
      log('routine-enqueued', { botId, routineId: routine.id, taskId })
      enqueued.push({ botId, routineId: routine.id, taskId })
    }
    return enqueued
  }

  return {
    paths: { root, bots: botsRoot, host: hostDir, state: statePath, log: logPath },
    startedAt,
    listBots,
    pathsFor: ensureBot,
    recover,
    processNext,
    enqueueDueRoutines,
    writeState,
    listInbox,
    log,
  }
}
