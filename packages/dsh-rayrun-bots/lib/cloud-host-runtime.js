/**
 * Runtime adapter for the persistent cloud bot host.
 *
 * The host process runs under the platform `runtimes` API and owns a per-bot
 * queue under `/workspace/.rayrun/bots/<botId>`. This adapter:
 *   1. ensures the sandbox is Running (never creates one);
 *   2. ensures the shared `bot-host` exists and rechecks it each turn;
 *   3. uploads one task JSON into the host inbox;
 *   4. polls the outbox for the reply.
 *
 * It uses the dependency's published `runtime.*` RPC and `rayrun_files` tool.
 * The Rayrun token stays inside the dependency. The file tool can auto-create
 * a missing sandbox when the dependency's `autoCreate` is enabled, so this
 * adapter resolves and verifies an existing machine first and refuses when
 * there is none; profiles for Bots should set `autoCreate: false`.
 */
import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { openApprovalStore } from './approvals.js'
import { assertBotId } from './bot-schema.js'
import { ERROR_CODES } from './errors.js'
import { HOST_ASSET_VERSION, projectHost } from './host-projection.js'
import { buildPrompt } from './rayrun-runtime.js'
import { createRayrunRpc, dependencyFailure, rayrunFailure } from './rayrun-rpc.js'
import { createRuntimeRpc } from './runtime-rpc.js'
import { RUNTIME_CONTRACT_VERSION } from './runtime.js'
import { normalizeUsage } from './usage.js'

const TASK_TIMEOUT_SECONDS = 900
const HOST_READY_ATTEMPTS = 30
const HOST_PROFILE = 'bot'
const HOST_RUNTIME = 'bot-host'
const HOST_UPDATE_POLL_MS = 1000
const HOST_UPDATE_IDLE_READS = 2
const HOST_UPDATE_WAIT_MS = 10 * 60 * 1000
const DELEGATION_MAX_WORKERS = 8
const DELEGATION_MAX_BYTES = 64 * 1024
const BOT_CREATE_MAX_BYTES = 16 * 1024
const UPDATE_BOT_MAX_BYTES = 16 * 1024
const DELEGATION_MIRROR_MAX_BYTES = 32 * 1024
const NOTICES_MAX = 4
const NOTICES_MAX_BYTES = 4 * 1024
const NOTICE_CODE = /^[a-z][a-z0-9-]{0,63}$/
const PROGRESS_NAME_MAX = 80
const PROGRESS_ID_MAX = 80
const PROGRESS_TOOL_MAX = 64
const GENERAL_PHASES = new Set(['thinking', 'tool', 'problem', 'solving', 'writing'])

/** Display-only progress from a non-final outbox record. */
function progressOf(value) {
  const progress = value?.progress
  if (progress === null || typeof progress !== 'object' || Array.isArray(progress)) return undefined
  if (progress.phase === 'worker' || progress.phase === 'summary') {
    const targetBotName = typeof progress.targetBotName === 'string' ? progress.targetBotName.trim() : ''
    if (targetBotName === '' || targetBotName.length > PROGRESS_NAME_MAX
      || /[\u0000-\u001f\u007f]/.test(targetBotName)) return undefined
    const targetBotId = typeof progress.targetBotId === 'string'
      ? progress.targetBotId.trim().slice(0, PROGRESS_ID_MAX)
      : ''
    return {
      phase: progress.phase,
      targetBotId,
      targetBotName,
    }
  }
  if (!GENERAL_PHASES.has(progress.phase)) return undefined
  const tool = typeof progress.tool === 'string' ? progress.tool.trim().slice(0, PROGRESS_TOOL_MAX) : ''
  const safeTool = tool !== '' && !/[\u0000-\u001f\u007f]/.test(tool) ? tool : ''
  return { phase: progress.phase, ...(safeTool === '' ? {} : { tool: safeTool }) }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** One host process serves every bot on the machine. */
export function hostRuntimeName() {
  return HOST_RUNTIME
}

const CONTEXT_VALUE = /[^A-Za-z0-9._-]/g

/** Keep execution metadata on one prompt line; it is local state, not model text. */
function contextValue(value, max = 80) {
  return String(value ?? '').replace(CONTEXT_VALUE, '').slice(0, max)
}

/** Recent local approval outcomes, without payloads, for the next bot turn. */
function approvalContextFor(stateRoot, botId) {
  if (typeof stateRoot !== 'string' || typeof botId !== 'string') return ''
  const root = path.resolve(stateRoot)
  let list
  try {
    list = openApprovalStore(root).list(botId)
  } catch {
    return ''
  }
  const lines = []
  for (const approval of list) {
    if (approval.state !== 'approved' && approval.state !== 'denied') continue
    const action = approval.action && typeof approval.action === 'object' ? approval.action : {}
    const kind = contextValue(action.kind, 80) || 'action'
    const machine = contextValue(action.machine, 128)
    let execution = null
    try {
      execution = JSON.parse(readFileSync(
        path.join(root, 'bots', botId, 'approvals', `exec-${approval.id}.json`),
        'utf8',
      ))
    } catch {
      execution = null
    }
    const stateValue = contextValue(execution?.state, 40)
    const statusValue = contextValue(execution?.result?.status, 40)
    const codeValue = contextValue(execution?.code, 80)
    const state = stateValue ? `; execution ${stateValue}` : ''
    const status = statusValue ? ` (${statusValue})` : ''
    const code = codeValue ? ` [${codeValue}]` : ''
    lines.push(`- ${kind}${machine ? ` on ${machine}` : ''}: ${approval.state}${state}${status}${code}`)
    if (lines.length >= 5) break
  }
  return lines.join('\n')
}

/** True when a file-read error means "not uploaded yet", not a broken machine. */
function missingFile(error) {
  return error?.status === 404
    || error?.code === 'not_found'
    || error?.code === 'file_not_found'
    || /not found|404/i.test(String(error?.message ?? error))
}

/** Map the dependency's auth errors, but leave file-level errors intact. */
function toolFailure(error) {
  const code = error?.code
  if (code === 'token_required' || code === 'unauthorized' || code === 'invalid_token' || error?.status === 401) {
    return dependencyFailure(error)
  }
  return error
}

/** Derive the bot id from the persisted localDir (`.../bots/<id>/workspace`). */
function botIdFromDetached(detached) {
  const parts = path.resolve(String(detached?.localDir ?? '')).split(path.sep)
  const index = parts.lastIndexOf('bots')
  if (index < 0 || index + 2 >= parts.length) {
    throw rayrunFailure(ERROR_CODES.internal, 'The detached cloud host record has no bot workspace.')
  }
  try {
    return assertBotId(parts[index + 1])
  } catch {
    throw rayrunFailure(ERROR_CODES.internal, 'The detached cloud host record has an invalid bot id.')
  }
}

/**
 * Build the primary task's delegation metadata from the host roster. Only the
 * account primary gets it; every other bot keeps an ordinary task. The roster
 * is bounded and fails closed rather than truncating a teammate.
 */
function delegationFor({ getRoster, getPrimaryBotId, botId }) {
  let primaryBotId
  try {
    primaryBotId = getPrimaryBotId?.() ?? null
  } catch {
    return null
  }
  if (primaryBotId !== botId) return null
  let roster
  try {
    roster = getRoster?.() ?? []
  } catch {
    return null
  }
  if (!Array.isArray(roster)) return null
  const workers = []
  const seen = new Set()
  for (const worker of roster) {
    if (typeof worker?.id !== 'string' || worker.id === '' || worker.id === botId) continue
    if (typeof worker.name !== 'string' || typeof worker.label !== 'string') continue
    if (typeof worker.instructions !== 'string') continue
    if (seen.has(worker.id)) continue
    seen.add(worker.id)
    workers.push({
      id: worker.id,
      name: worker.name,
      label: worker.label,
      instructions: worker.instructions,
    })
  }
  if (workers.length > DELEGATION_MAX_WORKERS) {
    return { primary: true, roster: [], overLimit: workers.length }
  }
  const delegation = { primary: true, roster: workers }
  if (Buffer.byteLength(JSON.stringify(delegation), 'utf8') > DELEGATION_MAX_BYTES) {
    throw rayrunFailure(
      ERROR_CODES.internal,
      'The teammate roster is too large for one cloud task; shorten teammate instructions.',
    )
  }
  return delegation
}

/**
 * @param {{
 *   getOrigin?: () => string | undefined,
 *   getTools?: () => object,
 *   getRoster?: () => object[],
 *   getPrimaryBotId?: () => string | null,
 *   getAutoRetain?: (botId: string) => boolean,
 *   fetchImpl?: Function,
 *   supported?: boolean,
 *   hostScript?: string,
 *   profile?: string,
 *   credentials?: string[],
 *   machine?: string,
 *   hostUpdateWaitMs?: number,
 *   logger?: { info?: Function, warn?: Function },
 * }} options
 */
export function createCloudHostRuntime({
  getOrigin,
  getTools,
  getRoster = () => [],
  getPrimaryBotId = () => null,
  getAutoRetain = () => false,
  fetchImpl = globalThis.fetch,
  supported = true,
  hostScript = null,
  profile = HOST_PROFILE,
  credentials = [],
  machine: pinnedMachine,
  hostUpdateWaitMs = HOST_UPDATE_WAIT_MS,
  logger = null,
} = {}) {
  const rpc = createRayrunRpc({ getOrigin, fetchImpl })
  const runtimeRpc = createRuntimeRpc({ getOrigin, fetchImpl })
  const hostScripts = new Map()
  const hostChecks = new Map()
  if (!Array.isArray(credentials) || credentials.some((name) => typeof name !== 'string' || name === '')) {
    throw new TypeError('cloud host credentials must be an array of binding names')
  }

  function filesTool() {
    try {
      const tool = getTools?.()?.get?.('rayrun_files')
      return typeof tool?.execute === 'function' ? tool : undefined
    } catch {
      return undefined
    }
  }

  /** One local timing line per phase; logging must not affect the turn. */
  function timing(phase, startedAt, details = {}) {
    try {
      logger?.info?.(`dsh-rayrun-bots: cloud-host timing ${phase} ${Math.max(0, Date.now() - startedAt)}ms ${JSON.stringify(details)}`)
    } catch {
      // Timings are diagnostic only.
    }
  }

  function scriptFor(machine) {
    if (hostScript !== null) return Promise.resolve({ script: hostScript, digest: null, cached: true })
    const sandbox = machine.name || machine.id
    let pending = hostScripts.get(sandbox)
    if (pending === undefined) {
      const timedRead = async (relative) => {
        const startedAt = Date.now()
        try {
          return await readFile(sandbox, relative)
        } finally {
          timing('projection-read', startedAt, { path: relative })
        }
      }
      const timedWrite = async (relative, value) => {
        const startedAt = Date.now()
        try {
          return await writeFile(sandbox, relative, value)
        } finally {
          timing('projection-write', startedAt, { path: relative })
        }
      }
      pending = projectHost({
        read: timedRead,
        write: timedWrite,
        version: HOST_ASSET_VERSION,
      }).then((projected) => ({
        script: projected.script,
        digest: projected.digest,
        cached: projected.cached,
      })).catch((error) => {
        hostScripts.delete(sandbox)
        throw error
      })
      hostScripts.set(sandbox, pending)
    }
    return pending
  }

  /**
   * Verify the machine, projected script and host on every turn. The host can be
   * deleted or restarted between turns, so a one-time setup cache would leave a
   * task in an inbox with no process to consume it.
   */
  async function prepareHost() {
    const machineStartedAt = Date.now()
    const machine = await ensureMachine()
    timing('machine', machineStartedAt, { name: machine.name || machine.id })
    const projectionStartedAt = Date.now()
    const projected = await scriptFor(machine)
    timing('projection', projectionStartedAt, { cached: projected.cached })
    const ref = machine.name || machine.id
    let pending = hostChecks.get(ref)
    if (pending === undefined) {
      pending = (async () => {
        const hostStartedAt = Date.now()
        const host = await ensureHost(machine, projected.script, projected.digest)
        timing('ensure-host', hostStartedAt, { updated: host.updated === true })
        const readyStartedAt = Date.now()
        await waitHostReady(host.ref)
        timing('host-ready', readyStartedAt)
        return { machine, host }
      })().finally(() => {
        hostChecks.delete(ref)
      })
      hostChecks.set(ref, pending)
    }
    return pending
  }

  async function ensureMachine({ start = true } = {}) {
    const listStartedAt = Date.now()
    const overview = await rpc.call('overview')
    timing('machine-list', listStartedAt)
    if (overview.connection?.configured !== true) {
      throw rayrunFailure(ERROR_CODES.tokenRequired, 'Connect Rayrun in Bots setup before sending a message.')
    }
    const machines = Array.isArray(overview.machines)
      ? overview.machines.filter((item) => item?.status !== 'Terminated')
      : []
    const machine = pinnedMachine
      ? machines.find((item) => item.name === pinnedMachine || item.id === pinnedMachine)
      : (machines.find((item) => item.name === 'rayrun-bot')
        ?? machines.find((item) => item.remote_desktop && item.desktop_url)
        ?? machines[0])
    if (!machine) {
      throw rayrunFailure(ERROR_CODES.machineStopped, 'No cloud computer yet; create one in Bots setup first.')
    }
    if (machine.status === 'Running' || !start) return machine
    const verb = machine.status === 'Paused' ? 'resume' : 'start'
    await rpc.call('machine.action', { id: machine.id, verb }, { timeoutMs: 120_000 })
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const next = await rpc.call('overview')
      const found = (next.machines || []).find((item) => item.id === machine.id)
      if (found?.status === 'Running') return found
      await sleep(2000)
    }
    throw rayrunFailure(ERROR_CODES.machineStopped, 'The cloud computer did not start in time; no turn was sent.')
  }

  function machineRef(machine) {
    const name = String(machine.name ?? '')
    return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name) ? name : String(machine.id)
  }

  function machineCredentialNames(machine) {
    if (!Array.isArray(machine?.credentials)) return []
    return machine.credentials
      .map((name) => (typeof name === 'string' ? name.trim() : ''))
      .filter((name) => name !== '')
  }

  function spec(script, machine, digest) {
    return {
      argv: ['node', script],
      workdir: '/workspace',
      env: {
        PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
        DSH_HOME: '/workspace/.rayrun/dsh',
        HOME: '/workspace/.rayrun/home',
        DSH_BOT_ROOT: '/workspace/.rayrun',
        DSH_BOT_AGENT: 'dsh',
        DSH_BOT_PROFILE: profile,
        DSH_BOT_LOG: '/workspace/.rayrun/logs/bot-host.log',
        DSH_BOT_PROPOSE: `${path.posix.dirname(String(script))}/bin/propose.mjs`,
        DSH_BOT_MACHINE: machineRef(machine),
        ...(digest ? { DSH_BOT_HOST_DIGEST: digest } : {}),
      },
      credentials: [...(credentials.length > 0 ? credentials : machineCredentialNames(machine).slice(0, 1))],
      restart: 'always',
      autostart: true,
      keep_alive: true,
      stop_signal: 'SIGTERM',
      stop_timeout_seconds: 10,
    }
  }

  /** True when the running runtime already has the spec this build needs. */
  function sameRuntimeSpec(current, desired) {
    if (current === null || typeof current !== 'object') return false
    if (!Array.isArray(current.argv) || current.argv.length !== desired.argv.length) return false
    for (let index = 0; index < desired.argv.length; index += 1) {
      if (current.argv[index] !== desired.argv[index]) return false
    }
    if (current.workdir !== desired.workdir) return false
    if (!Array.isArray(current.credentials) || current.credentials.length !== desired.credentials.length) return false
    for (let index = 0; index < desired.credentials.length; index += 1) {
      if (current.credentials[index] !== desired.credentials[index]) return false
    }
    for (const [key, value] of Object.entries(desired.env)) {
      if (current.env?.[key] !== value) return false
    }
    for (const key of ['restart', 'autostart', 'keep_alive', 'stop_signal', 'stop_timeout_seconds']) {
      if (current[key] !== desired[key]) return false
    }
    return true
  }

  /**
   * Wait until the shared host has an empty inbox and no in-flight task. Two
   * consecutive idle snapshots avoid restarting between a task claim and the
   * next heartbeat. The wait is bounded and fails closed rather than killing
   * another bot's turn.
   */
  async function waitForHostIdle(ref) {
    const deadline = Date.now() + hostUpdateWaitMs
    let idle = 0
    let last = null
    for (;;) {
      last = await readHostState(ref)
      const depth = last === null ? 0 : Number(last.queueDepth)
      idle = Number.isFinite(depth) && depth === 0 ? idle + 1 : 0
      if (idle >= HOST_UPDATE_IDLE_READS) return last
      if (Date.now() + HOST_UPDATE_POLL_MS > deadline) {
        throw rayrunFailure(
          ERROR_CODES.runtimeUnavailable,
          'The cloud bot host stayed busy, so its updated host was not restarted mid-task. Try again when it is idle.',
        )
      }
      await sleep(HOST_UPDATE_POLL_MS)
    }
  }

  async function ensureHost(machine, script, digest) {
    const ref = machine.name || machine.id
    const name = HOST_RUNTIME
    const desired = spec(script, machine, digest)
    let updated = false
    let current = (await runtimeRpc.get(ref, name)).runtime
    if (current && !sameRuntimeSpec(current.spec, desired)) {
      let afterStartedAt
      if (current.state === 'running') {
        const idle = await waitForHostIdle(ref)
        if (typeof idle?.startedAt === 'string') afterStartedAt = idle.startedAt
      }
      await runtimeRpc.put(ref, name, desired)
      updated = true
      current = (await runtimeRpc.get(ref, name)).runtime
      if (afterStartedAt !== undefined) await waitHostReady(ref, { afterStartedAt })
    }
    if (!current) {
      await runtimeRpc.put(ref, name, desired)
      updated = true
      current = (await runtimeRpc.get(ref, name)).runtime
    }
    if (current?.state !== 'running') {
      await runtimeRpc.start(ref, name)
      for (let attempt = 0; attempt < 20; attempt += 1) {
        current = (await runtimeRpc.get(ref, name)).runtime
        if (current?.state === 'running') break
        await sleep(1000)
      }
    }
    if (current?.state !== 'running') {
      throw rayrunFailure(
        ERROR_CODES.runtimeUnavailable,
        `The cloud bot host did not start${current?.last_error ? `: ${String(current.last_error).slice(0, 200)}` : '.'}`,
      )
    }
    return { name, ref, updated }
  }

  function filePaths(botId, taskId) {
    return {
      inbox: `.rayrun/bots/${botId}/inbox/${taskId}.json`,
      outbox: `.rayrun/bots/${botId}/outbox/${taskId}.json`,
    }
  }

  async function writeFile(sandbox, relative, text) {
    const tool = filesTool()
    if (tool === undefined) {
      throw rayrunFailure(ERROR_CODES.runtimeUnavailable, 'dsh-rayrun-computer is missing the rayrun_files tool; no turn was sent.')
    }
    try {
      await tool.execute({
        action: 'upload',
        sandbox,
        path: relative,
        text,
      }, { signal: AbortSignal.timeout(60_000) })
    } catch (error) {
      throw toolFailure(error)
    }
  }

  async function uploadFile(sandbox, relative, localPath) {
    const tool = filesTool()
    if (tool === undefined) {
      throw rayrunFailure(ERROR_CODES.runtimeUnavailable, 'dsh-rayrun-computer is missing the rayrun_files tool; no turn was sent.')
    }
    try {
      await tool.execute({
        action: 'upload',
        sandbox,
        path: relative,
        local_path: localPath,
      }, { signal: AbortSignal.timeout(120_000) })
    } catch (error) {
      throw toolFailure(error)
    }
  }

  async function readFile(sandbox, relative) {
    const tool = filesTool()
    if (tool === undefined) {
      throw rayrunFailure(ERROR_CODES.runtimeUnavailable, 'dsh-rayrun-computer is missing the rayrun_files tool.')
    }
    try {
      const text = await tool.execute({
        action: 'download',
        sandbox,
        path: relative,
      }, { signal: AbortSignal.timeout(60_000) })
      return typeof text === 'string' ? text : null
    } catch (error) {
      if (missingFile(error)) return null
      throw toolFailure(error)
    }
  }

  async function readHostState(sandbox) {
    const text = await readFile(sandbox, '.rayrun/host/state.json')
    if (text === null) return null
    try { return JSON.parse(text) } catch { return null }
  }

  async function waitHostReady(sandbox, { afterStartedAt } = {}) {
    // A previous host leaves `stopped` behind. A newly started host may not
    // have overwritten it yet, so wait for `running`; after an update, also
    // wait until the state file belongs to the new process.
    for (let attempt = 0; attempt < HOST_READY_ATTEMPTS; attempt += 1) {
      const state = await readHostState(sandbox)
      if (state?.state === 'running'
        && (afterStartedAt === undefined || state.startedAt !== afterStartedAt)) return
      await sleep(1000)
    }
    throw rayrunFailure(ERROR_CODES.runtimeUnavailable, 'The cloud bot host did not become ready.')
  }

  return {
    contract: RUNTIME_CONTRACT_VERSION,
    name: 'rayrun-cloud-host',
    detached: true,
    supportsAttachments: true,
    get available() {
      return supported && Boolean(getOrigin?.()) && filesTool() !== undefined
    },
    get machineName() {
      return pinnedMachine ?? null
    },
    async start({ bot, text, history = [], messageSeq, origin, botId, stateRoot, attachments = [] } = {}) {
      if (typeof botId !== 'string' || botId === '') throw rayrunFailure(ERROR_CODES.runtimeUnavailable, 'botId is required.')
      const totalStartedAt = Date.now()
      // Bound and fail closed before touching the machine or the host.
      const delegation = delegationFor({ getRoster, getPrimaryBotId, botId })
      const prepareStartedAt = Date.now()
      const { machine, host } = await prepareHost()
      timing('prepare-host', prepareStartedAt, { botId })
      const taskId = `task-${randomUUID()}`
      const paths = filePaths(botId, taskId)
      const remoteAttachments = attachments.map((item) => ({
        ...item,
        path: `/workspace/.rayrun/bots/${botId}/uploads/${taskId}/${item.id}-${item.storedName}`,
      }))
      for (const item of remoteAttachments) {
        await uploadFile(
          machine.name || machine.id,
          `.rayrun/bots/${botId}/uploads/${taskId}/${item.id}-${item.storedName}`,
          item.localPath,
        )
      }
      const prompt = buildPrompt({
        bot,
        text,
        history,
        messageSeq,
        attachments: remoteAttachments,
        proposalHint: true,
        proposalMachine: machineRef(machine),
        approvalContext: approvalContextFor(stateRoot, botId),
        ...(delegation === null ? {} : {
          primary: true,
          roster: delegation.roster,
          ...(delegation.overLimit === undefined ? {} : { overLimit: delegation.overLimit }),
        }),
      })
      const startedAt = new Date().toISOString()
      let retain = false
      try {
        retain = getAutoRetain(botId) === true
      } catch {
        retain = false
      }
      const uploadStartedAt = Date.now()
      await writeFile(host.ref, paths.inbox, JSON.stringify({
        schema: 1,
        id: taskId,
        text: prompt,
        at: startedAt,
        ...(typeof text === 'string' && text.trim() !== '' ? { query: text.trim() } : {}),
        ...(origin === 'routine' ? { origin: 'routine' } : {}),
        ...(delegation === null ? {} : { delegation }),
        ...(retain ? { retain: true } : {}),
      }))
      timing('inbox-upload', uploadStartedAt)
      timing('start-total', totalStartedAt, { botId, taskId })
      return {
        taskId,
        sandbox: machine.name || machine.id,
        localDir: path.join(path.resolve(stateRoot), 'bots', botId, 'workspace'),
        timeoutSeconds: TASK_TIMEOUT_SECONDS,
        startedAt,
      }
    },
    async status({ detached } = {}) {
      const botId = botIdFromDetached(detached)
      const paths = filePaths(botId, detached.taskId)
      const outbox = await readFile(detached.sandbox, paths.outbox)
      if (outbox === null) return { running: true }
      let value
      try {
        value = JSON.parse(outbox)
      } catch {
        throw rayrunFailure(ERROR_CODES.internal, 'The cloud bot host wrote an invalid outbox file.')
      }
      if (typeof value?.reply === 'string' && value.reply.trim() !== '') return { running: false }
      if (typeof value?.error === 'string' && value.error.trim() !== '') return { running: false }
      const progress = progressOf(value)
      if (progress !== undefined) return { running: true, progress }
      return { running: false }
    },
    async collect({ detached } = {}) {
      const botId = botIdFromDetached(detached)
      const paths = filePaths(botId, detached.taskId)
      const outbox = await readFile(detached.sandbox, paths.outbox)
      if (outbox === null) return { running: true }
      let value
      try {
        value = JSON.parse(outbox)
      } catch {
        throw rayrunFailure(ERROR_CODES.internal, 'The cloud bot host wrote an invalid outbox file.')
      }
      if (typeof value?.error === 'string' && value.error.trim() !== '') {
        throw rayrunFailure(ERROR_CODES.workerNoReply, `The cloud bot host failed the turn: ${value.error.slice(0, 500)}`)
      }
      if (typeof value?.reply !== 'string' || value.reply.trim() === '') {
        const progress = progressOf(value)
        if (progress !== undefined) return { running: true, progress }
        throw rayrunFailure(ERROR_CODES.internal, 'The cloud bot host returned no reply.')
      }
      if (value.bots !== undefined) {
        if (!Array.isArray(value.bots) || value.bots.length > 1
          || Buffer.byteLength(JSON.stringify(value.bots), 'utf8') > BOT_CREATE_MAX_BYTES) {
          throw rayrunFailure(ERROR_CODES.internal, 'The cloud bot host returned an invalid bot creation request.')
        }
      }
      if (value.delegations !== undefined) {
        if (!Array.isArray(value.delegations) || value.delegations.length > 1
          || Buffer.byteLength(JSON.stringify(value.delegations), 'utf8') > DELEGATION_MIRROR_MAX_BYTES) {
          throw rayrunFailure(ERROR_CODES.internal, 'The cloud bot host returned an invalid delegation conversation.')
        }
      }
      if (value.updates !== undefined) {
        if (!Array.isArray(value.updates) || value.updates.length > 1
          || Buffer.byteLength(JSON.stringify(value.updates), 'utf8') > UPDATE_BOT_MAX_BYTES) {
          throw rayrunFailure(ERROR_CODES.internal, 'The cloud bot host returned an invalid teammate update request.')
        }
      }
      if (value.notices !== undefined) {
        if (!Array.isArray(value.notices) || value.notices.length > NOTICES_MAX
          || Buffer.byteLength(JSON.stringify(value.notices), 'utf8') > NOTICES_MAX_BYTES) {
          throw rayrunFailure(ERROR_CODES.internal, 'The cloud bot host returned invalid notices.')
        }
        for (const notice of value.notices) {
          if (notice === null || typeof notice !== 'object' || Array.isArray(notice)
            || typeof notice.code !== 'string' || !NOTICE_CODE.test(notice.code)
            || notice.data === null || typeof notice.data !== 'object' || Array.isArray(notice.data)) {
            throw rayrunFailure(ERROR_CODES.internal, 'The cloud bot host returned an invalid notice.')
          }
        }
      }
      const usage = normalizeUsage(value.usage)
      return {
        text: value.reply,
        ...(usage === null ? {} : { usage }),
        ...(value.bots === undefined ? {} : { bots: value.bots }),
        ...(value.updates === undefined ? {} : { updates: value.updates }),
        ...(value.delegations === undefined ? {} : { delegations: value.delegations }),
        ...(value.notices === undefined ? {} : { notices: value.notices }),
      }
    },
    ensureMachine,
    ensureHost,
  }
}
