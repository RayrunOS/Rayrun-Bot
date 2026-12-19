/**
 * Host half of the Rayrun Bot bundle.
 *
 * One same-origin RPC route: health, the persisted bot roster, durable
 * session/transcript, the approval protocol, and the runtime bridge to
 * `dsh-rayrun-computer`. Dependency 1.1+ uses detached
 * `dsh.start/status/result`; 1.0.x falls back to the single-turn
 * `rayrun_agent` tool. The client half renders the v0.1 shell, reads the
 * roster, and uses the host session for real bots.
 *
 * The health action reports the installed dependency version (ok / missing /
 * incompatible / unknown) and the selected runtime. POST is same-origin gated:
 * a browser `Origin` that does not match the `Host` the request reached is
 * refused. GET is read-only. The route never touches credentials: the Rayrun
 * token stays in the Harness vault on this side and never reaches the page.
 */
import { appendFileSync, readFileSync } from 'node:fs'
import {
  ATTACHMENT_MAX_BYTES, pruneAttachments, publicAttachments, resolveAttachments, stageAttachment,
} from './lib/attachments.js'
import { createApprovalActionExecutor, normalizeApprovalAction } from './lib/approval-actions.js'
import { createCloudApprovalBridge } from './lib/cloud-approval-bridge.js'
import { CLOUD_HOST_IMAGE, openComputerUpdater } from './lib/computer-update.js'
import { createCloudRoutineBridge } from './lib/cloud-routine-bridge.js'
import { openApprovalExecutor } from './lib/approval-executor.js'
import { openApprovalStore } from './lib/approvals.js'
import { openBotStore } from './lib/bots.js'
import { resolveWorkspaceBinding, workspaceIsStale } from './lib/bot-workspace.js'
import { openSuperagentStore } from './lib/superagent.js'
import { createCloudHostRuntime } from './lib/cloud-host-runtime.js'
import { createLibraryService } from './lib/library.js'
import { createMemoryService } from './lib/memory.js'
import { openMemorySettingsStore } from './lib/memory-settings.js'
import {
  checkDependency, supportsDetached, supportsMachineCredentials, supportsRuntimeRpc,
} from './lib/dependency.js'
import { ERROR_CODES } from './lib/errors.js'
import { resolveStateRoot } from './lib/local-store.js'
import { createRayrunDetachedRuntime } from './lib/rayrun-detached-runtime.js'
import { createRayrunAgentRuntime } from './lib/rayrun-runtime.js'
import { createRayrunRpc } from './lib/rayrun-rpc.js'
import { readJsonBody, readRawBody, sendError, sendJson } from './lib/rpc.js'
import { createRoutineScheduler } from './lib/routine-scheduler.js'
import { openRoutineStore } from './lib/routines.js'
import { validateRuntime } from './lib/runtime.js'
import { openSessionRunner, openSessionStore } from './lib/sessions.js'
import { checkForUpdate, updateCommand } from './lib/update-check.js'

export const name = 'rayrun-bots'

const ROUTE = '/plugins/rayrun-bots'
const MAX_WORKERS = 8
const MAX_BODY = 64 * 1024
const RESERVED_BOT_ID = /^superagent(?:-|$)/
const RESERVED_BOT_NAME = /^(?:superagent|system|admin|rayrun)(?:\b|$)/i
const SECRET_LIKE = [
  /sk-[A-Za-z0-9_-]{8,}/,
  /Bearer\s+\S+/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(?:RAYRUN_TOKEN|DEEPSEEK_API_KEY|DEEPSEEK_KEY|token|api[_-]?key)\s*[=:]\s*\S+/i,
]

/** This build's version, read once from the package manifest. */
const VERSION = (() => {
  try {
    return JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
  } catch {
    return '0.0.0'
  }
})()

function health(dependency, runtime) {
  return {
    ok: true,
    plugin: name,
    version: VERSION,
    ready: dependency?.status === 'ok' && runtime?.available === true,
    dependency,
    runtime: { name: runtime.name, available: runtime.available },
  }
}

/** The active profile directory, when the host runs inside a DSH profile. */
function profileDirectory(ctx) {
  try {
    const profile = ctx.get?.('profileContext')
    return typeof profile?.dir === 'string' ? profile.dir : undefined
  } catch {
    return undefined
  }
}

/** Run one roster action and return the success body. */
async function botAction(action, payload, ctx, {
  computerFor = () => null,
  ensurePrimary = () => null,
  workspaceRegistry = () => undefined,
  botBusy = () => false,
} = {}) {
  const stateRoot = resolveStateRoot({ profileDir: profileDirectory(ctx) })
  const store = openBotStore(stateRoot)
  const routines = openRoutineStore(stateRoot)
  const registry = ['bots.list', 'bots.get', 'bots.create', 'bots.update', 'bots.archive', 'bots.restore',
    'bots.pin', 'bots.unpin', 'bots.markUnread', 'bots.markRead'].includes(action)
    ? workspaceRegistry()
    : undefined
  const view = async (bot) => (
    bot.workspace ? { ...bot, stale: await workspaceIsStale(bot.workspace, registry) } : bot
  )
  switch (action) {
    case 'bots.list': {
      const primary = ensurePrimary(store)
      const bots = await Promise.all(store.list().map(view))
      return {
        ok: true,
        bots,
        primaryBotId: primary?.record.botId ?? null,
        primaryCreatedAt: primary?.record.createdAt ?? null,
        primaryIntroSeen: primary?.record.introSeenAt !== undefined,
        workspaceBinding: registry !== undefined,
        routines: Object.fromEntries(bots.map((bot) => [bot.id, routines.list(bot.id)])),
        computers: Object.fromEntries(bots.map((bot) => [bot.id, computerFor(bot.id)])),
      }
    }
    case 'bots.get': {
      const bot = await view(store.get(payload.id))
      return {
        ok: true,
        bot,
        routines: routines.list(bot.id),
        computer: computerFor(bot.id),
        workspaceBinding: registry !== undefined,
      }
    }
    case 'bots.create': {
      const input = { ...payload }
      delete input.action
      const primary = ensurePrimary(store)
      const workers = store.list().filter((bot) => bot.id !== primary?.record.botId && bot.deletedAt === undefined).length
      if (workers >= MAX_WORKERS) {
        const error = new Error(`The teammate roster is full (${MAX_WORKERS} workers). Delete a worker before creating another.`)
        error.code = ERROR_CODES.botLimit
        throw error
      }
      const workspaceId = Object.hasOwn(input, 'workspaceId') ? input.workspaceId : undefined
      delete input.workspaceId
      const workspace = workspaceId === undefined || workspaceId === null
        ? undefined
        : resolveWorkspaceBinding(registry, workspaceId)
      const bot = await view(store.create(input, { workspace }))
      return { ok: true, bot, routines: [], workspaceBinding: registry !== undefined }
    }
    case 'bots.update': {
      const existing = store.get(payload.id)
      if (existing.deletedAt !== undefined) {
        const error = new Error('The bot is archived; restore it before editing.')
        error.code = ERROR_CODES.botArchived
        throw error
      }
      const workspaceId = Object.hasOwn(payload, 'workspaceId') ? payload.workspaceId : undefined
      if (workspaceId !== undefined && botBusy(payload.id)) {
        const error = new Error('The bot is busy; wait for the current turn before changing its workspace.')
        error.code = ERROR_CODES.workspaceBusy
        throw error
      }
      const workspace = workspaceId === undefined
        ? undefined
        : workspaceId === null
          ? null
          : resolveWorkspaceBinding(registry, workspaceId)
      const bot = await view(store.update(payload.id, payload.patch ?? {}, { workspace }))
      return {
        ok: true,
        bot,
        routines: routines.list(bot.id),
        workspaceBinding: registry !== undefined,
      }
    }
    case 'bots.archive': {
      const primary = ensurePrimary(store)
      if (primary !== null && primary.record.botId === payload.id) {
        const error = new Error('The primary bot cannot be archived.')
        error.code = ERROR_CODES.primaryBotProtected
        throw error
      }
      const bot = await view(store.archive(payload.id))
      return { ok: true, bot, routines: routines.list(bot.id), workspaceBinding: registry !== undefined }
    }
    case 'bots.restore': {
      const bot = await view(store.restore(payload.id))
      return { ok: true, bot, routines: routines.list(bot.id), workspaceBinding: registry !== undefined }
    }
    case 'bots.pin':
    case 'bots.unpin':
    case 'bots.markUnread':
    case 'bots.markRead': {
      const existing = store.get(payload.id)
      if (existing.deletedAt !== undefined) {
        const error = new Error('The bot is archived; restore it before changing its flags.')
        error.code = ERROR_CODES.botArchived
        throw error
      }
      const method = {
        'bots.pin': 'pin',
        'bots.unpin': 'unpin',
        'bots.markUnread': 'markUnread',
        'bots.markRead': 'markRead',
      }[action]
      const bot = await view(store[method](payload.id))
      return { ok: true, bot, routines: routines.list(bot.id), workspaceBinding: registry !== undefined }
    }
    case 'bots.delete': {
      const primary = ensurePrimary(store)
      if (primary !== null && primary.record.botId === payload.id) {
        const error = new Error('The primary bot cannot be deleted.')
        error.code = ERROR_CODES.primaryBotProtected
        throw error
      }
      return { ok: true, deleted: store.remove(payload.id) }
    }
    case 'bots.dismissPrimaryIntro': {
      const primary = ensurePrimary(store)
      if (primary === null) {
        const error = new Error('The primary bot is unavailable.')
        error.code = ERROR_CODES.superagentInvalid
        throw error
      }
      const record = openSuperagentStore(stateRoot).markIntroSeen()
      return { ok: true, primaryIntroSeen: true, primaryIntroSeenAt: record.introSeenAt }
    }
    default: {
      const error = new Error(`Unknown action: ${action}`)
      error.status = 404
      throw error
    }
  }
}

function syncRoutineDefinitions(service, botId) {
  if (!service.bridge) return
  void service.bridge.sync(botId).catch((error) => {
    try {
      service.logger?.warn?.(`dsh-rayrun-bots: routine sync failed: ${String(error?.message ?? error).slice(0, 200)}`)
    } catch {
      // Logging must not change the local mutation.
    }
  })
}

/** Run one routine action for a real bot. All times and IDs are host-owned. */
async function routineAction(action, payload, service) {
  const bot = service.bots.get(payload.botId)
  if (bot.deletedAt !== undefined && ['routines.create', 'routines.update', 'routines.remove'].includes(action)) {
    const error = new Error('The bot is archived; restore it before changing routines.')
    error.code = ERROR_CODES.botArchived
    throw error
  }
  switch (action) {
    case 'routines.list':
      return { ok: true, routines: service.routines.list(bot.id) }
    case 'routines.sync': {
      if (!service.bridge) {
        return { ok: true, uploaded: false, imported: 0, skipped: 'cloud_host_disabled' }
      }
      return { ok: true, ...(await service.bridge.sync(bot.id)) }
    }
    case 'routines.create': {
      const routine = service.routines.create(bot.id, {
        title: payload.title,
        prompt: payload.prompt,
        everyMinutes: payload.everyMinutes,
        ...(payload.enabled === undefined ? {} : { enabled: payload.enabled }),
      })
      syncRoutineDefinitions(service, bot.id)
      return { ok: true, routine, routines: service.routines.list(bot.id) }
    }
    case 'routines.update': {
      const routine = service.routines.update(bot.id, payload.id, payload.patch)
      syncRoutineDefinitions(service, bot.id)
      return { ok: true, routine, routines: service.routines.list(bot.id) }
    }
    case 'routines.remove': {
      const removed = service.routines.remove(bot.id, payload.id)
      syncRoutineDefinitions(service, bot.id)
      return { ok: true, removed, routines: service.routines.list(bot.id) }
    }
    default: {
      const error = new Error(`Unknown action: ${action}`)
      error.status = 404
      throw error
    }
  }
}

/** Map an action error to its stable code and HTTP status. */
const STATUS_BY_CODE = new Map([
  [ERROR_CODES.botUnknown, 404],
  [ERROR_CODES.botInvalid, 400],
  [ERROR_CODES.botExists, 409],
  [ERROR_CODES.botLimit, 409],
  [ERROR_CODES.botArchived, 409],
  [ERROR_CODES.primaryBotProtected, 409],
  [ERROR_CODES.superagentInvalid, 500],
  [ERROR_CODES.workspaceInvalid, 400],
  [ERROR_CODES.workspaceUnknown, 404],
  [ERROR_CODES.workspaceUnavailable, 503],
  [ERROR_CODES.workspaceStale, 409],
  [ERROR_CODES.workspaceBusy, 409],
  [ERROR_CODES.workspaceTooLarge, 409],
  [ERROR_CODES.workspaceSync, 500],
  [ERROR_CODES.routineUnknown, 404],
  [ERROR_CODES.routineInvalid, 400],
  [ERROR_CODES.sessionInvalid, 400],
  [ERROR_CODES.attachmentInvalid, 400],
  [ERROR_CODES.attachmentTooLarge, 413],
  [ERROR_CODES.attachmentUnknown, 404],
  [ERROR_CODES.attachmentsUnsupported, 409],
  [ERROR_CODES.libraryInvalid, 400],
  [ERROR_CODES.libraryNotFound, 404],
  [ERROR_CODES.libraryTooLarge, 413],
  [ERROR_CODES.libraryUnavailable, 503],
  [ERROR_CODES.memoryInvalid, 400],
  [ERROR_CODES.memoryNotFound, 404],
  [ERROR_CODES.memoryTooLarge, 413],
  [ERROR_CODES.memoryUnavailable, 503],
  [ERROR_CODES.runtimeUnavailable, 503],
  [ERROR_CODES.queueFull, 429],
  [ERROR_CODES.hostDown, 503],
  [ERROR_CODES.approvalInvalid, 400],
  [ERROR_CODES.approvalUnsupported, 400],
  [ERROR_CODES.approvalExpired, 410],
  [ERROR_CODES.approvalReplay, 409],
  [ERROR_CODES.approvalUnknown, 404],
  [ERROR_CODES.approvalExecution, 502],
  [ERROR_CODES.computerUpdate, 409],
])

function sendActionError(res, error) {
  const code = typeof error?.code === 'string' && error.code.startsWith('E_')
    ? error.code
    : ERROR_CODES.internal
  const status = STATUS_BY_CODE.get(code) ?? (Number(error?.status) || 500)
  sendError(res, status, code, String(error?.message ?? error))
}

/** Run one session action against the bot's durable local session. */
async function sessionAction(action, payload, getService, { runtime, workspaceRegistry } = {}) {
  if (action !== 'session.send' && action !== 'session.history' && action !== 'session.status') {
    const error = new Error(`Unknown action: ${action}`)
    error.status = 404
    throw error
  }
  const service = getService()
  const bot = service.bots.get(payload.botId)
  if (action === 'session.send' && bot.deletedAt !== undefined) {
    const error = new Error('The bot is archived; restore it before sending a message.')
    error.code = ERROR_CODES.botArchived
    throw error
  }
  if (action === 'session.send' && runtime?.usesLocalWorkspace === true && bot.workspace) {
    const registry = workspaceRegistry?.()
    if (registry !== undefined && await workspaceIsStale(bot.workspace, registry)) {
      const error = new Error(`The bound workspace is missing or no longer matches: ${bot.workspace.title}.`)
      error.code = ERROR_CODES.workspaceStale
      throw error
    }
  }
  switch (action) {
    case 'session.send': {
      const attachments = resolveAttachments(service.stateRoot, bot.id, payload.attachmentIds)
      if (attachments.length > 0 && runtime?.supportsAttachments === false) {
        const error = new Error('The current runtime does not support file attachments.')
        error.code = ERROR_CODES.attachmentsUnsupported
        throw error
      }
      return {
        ok: true,
        ...(await service.runner.sendAccepted(bot.id, payload.text, {
          attachments: publicAttachments(attachments),
        })),
      }
    }
    case 'session.history':
      return {
        ok: true,
        ...service.runner.history(bot.id, { after: payload.after, limit: payload.limit, tail: payload.tail }),
      }
    default:
      return { ok: true, session: service.runner.status(bot.id) }
  }
}

/** List or read one file from the bot's cloud Library. */
async function libraryAction(action, payload, service, bot) {
  switch (action) {
    case 'library.list':
      return { ok: true, entries: await service.list(bot.id) }
    case 'library.read':
      return { ok: true, file: await service.read(bot.id, payload.name) }
    default: {
      const error = new Error(`Unknown action: ${action}.`)
      error.status = 404
      throw error
    }
  }
}

/** List, read, or write metadata sidecars for one bot's cloud Memory. */
async function memoryAction(action, payload, service, bot) {
  switch (action) {
    case 'memory.list':
      return { ok: true, entries: await service.list(bot.id) }
    case 'memory.read':
      return { ok: true, file: await service.read(bot.id, payload.name) }
    case 'memory.pages.list':
      return { ok: true, entries: await service.listPages(bot.id) }
    case 'memory.pages.read':
      return { ok: true, file: await service.readPage(bot.id, payload.name) }
    case 'memory.expire':
      return { ok: true, ...(await service.expire(bot.id, payload.name)) }
    case 'memory.supersede':
      return { ok: true, ...(await service.supersede(bot.id, payload.name)) }
    case 'memory.delete':
      return { ok: true, ...(await service.delete(bot.id, payload.name)) }
    case 'memory.pages.delete':
      return { ok: true, ...(await service.deletePage(bot.id, payload.name)) }
    case 'memory.settings.get':
      return { ok: true, ...(await service.getSettings(bot.id)) }
    case 'memory.settings.update': {
      const patch = { ...payload }
      delete patch.action
      delete patch.botId
      return { ok: true, ...(await service.updateSettings(bot.id, patch)) }
    }
    case 'memory.refreshPages':
      return { ok: true, ...(await service.refreshPages(bot.id)) }
    case 'memory.export':
      return { ok: true, export: await service.exportMemory(bot.id) }
    case 'memory.remember': {
      if (bot.deletedAt !== undefined) {
        const error = new Error('The bot is archived; restore it before asking it to remember.')
        error.code = ERROR_CODES.botArchived
        throw error
      }
      return { ok: true, ...(await service.remember(bot.id, payload.text)) }
    }
    default: {
      const error = new Error(`Unknown action: ${action}.`)
      error.status = 404
      throw error
    }
  }
}

/** Run one approval action: record the decision, then execute locally if approved. */
async function approvalAction(action, payload, service) {
  const { bots, approvals, executor } = service
  const bot = bots.get(payload.botId)
  switch (action) {
    case 'approvals.list':
      return {
        ok: true,
        approvals: approvals.list(bot.id).map((approval) => {
          const execution = executor.status(bot.id, approval.id)
          return execution === null ? approval : { ...approval, execution }
        }),
      }
    case 'approvals.get': {
      const approval = approvals.get(bot.id, payload.id)
      const execution = executor.status(bot.id, payload.id)
      return { ok: true, approval: execution === null ? approval : { ...approval, execution } }
    }
    case 'approvals.sync': {
      if (!service.bridge) {
        const error = new Error('The cloudHost runtime is not enabled; no proposals were fetched.')
        error.code = ERROR_CODES.runtimeUnavailable
        throw error
      }
      return { ok: true, ...(await service.bridge.sync(bot.id)) }
    }
    case 'approvals.propose': {
      const normalized = normalizeApprovalAction(payload.requestedAction)
      return {
        ok: true,
        approval: approvals.createRequest({
          botId: bot.id,
          actionId: payload.actionId,
          action: normalized.action,
          risk: normalized.risk,
          origin: payload.origin,
          ...(payload.expiresAt === undefined ? {} : { expiresAt: payload.expiresAt }),
        }),
      }
    }
    case 'approvals.decide': {
      const result = approvals.decide(bot.id, payload.id, payload.decision)
      const execution = result.approval.state === 'approved'
        ? await executor.run(bot.id, payload.id)
        : { available: true, mode: 'local', state: 'not_executed', reason: result.approval.state }
      if (service.bridge) {
        void service.bridge.writeResult(bot.id, payload.id, {
          state: result.approval.state,
          execution,
        }).catch((error) => {
          try {
            service.logger?.warn?.(`dsh-rayrun-bots: approval result write failed: ${String(error?.message ?? error).slice(0, 200)}`)
          } catch {
            // Logging must not change the local decision.
          }
        })
      }
      return { ok: true, ...result, execution }
    }
    default: {
      const error = new Error(`Unknown action: ${action}`)
      error.status = 404
      throw error
    }
  }
}

/**
 * A browser POST must come from the page DSH itself served. Requests without an
 * `Origin` header are host-side calls (tools, tests), not a cross-origin
 * browser vector. Mirrors the origin gate in `dsh-rayrun-computer`.
 */
function sameOrigin(req, webServer) {
  const origin = req.headers?.origin
  if (!origin) return true

  let originHost = ''
  try {
    originHost = new URL(origin).host
  } catch {
    return false
  }

  let expectedHost = String(req.headers?.host ?? '')
  if (!expectedHost) {
    try {
      expectedHost = new URL(webServer.getOrigin()).host
    } catch {
      expectedHost = ''
    }
  }

  return originHost !== '' && expectedHost !== '' && originHost === expectedHost
}

/**
 * Mount the host half.
 *
 * `options.runtime` is the test/bridge seam for a runtime adapter. Production
 * uses the `rayrun_agent` adapter when the dependency's tool is registered;
 * otherwise that adapter reports `available: false` and every send fails closed.
 */
export function apply(ctx, options = {}) {
  ctx.logger?.info?.(`dsh-rayrun-bots: host half loaded (${VERSION})`)
  let webServer
  const injectedRuntime = options.runtime === undefined ? undefined : validateRuntime(options.runtime)
  const installed = checkDependency(profileDirectory(ctx))
  // The persistent cloud host is the default execution path on a dependency
  // with the runtime RPC. `cloudHost: false` keeps the detached/one-shot
  // fallback; an explicit object still pins or configures the host.
  const cloudHostExplicit = options.cloudHost !== undefined && options.cloudHost !== null && options.cloudHost !== false
  const cloudHostEnabled = options.cloudHost !== false && options.cloudHost !== null
    && (cloudHostExplicit || (
      injectedRuntime === undefined
      && supportsRuntimeRpc(installed.version)
      && supportsMachineCredentials(installed.version)
    ))
  /** Cloud-host timings go to DSH's logger unless a diagnostic file is set. */
  function timingLogger() {
    const file = typeof process.env.DSH_BOTS_TIMING_FILE === 'string'
      ? process.env.DSH_BOTS_TIMING_FILE.trim()
      : ''
    if (file === '') return ctx.logger
    const write = (line) => {
      try {
        appendFileSync(file, `${new Date().toISOString()} ${line}\n`)
      } catch {
        // Timing diagnostics must not affect a turn.
      }
    }
    return {
      info: (message) => write(String(message)),
      warn: (message) => write(`WARN ${String(message)}`),
    }
  }

  let memorySettingsStore
  function memorySettings() {
    if (memorySettingsStore === undefined) {
      memorySettingsStore = openMemorySettingsStore(resolveStateRoot({ profileDir: profileDirectory(ctx) }))
    }
    return memorySettingsStore
  }
  function autoRetainFor(botId) {
    try {
      return memorySettings().get(botId).autoRetain === true
    } catch (error) {
      try {
        ctx.logger?.warn?.(`dsh-rayrun-bots: memory settings unavailable (${String(error?.code ?? error?.message ?? error).slice(0, 120)})`)
      } catch {
        // Logging must not break the turn.
      }
      return false
    }
  }

  let cloudHostRuntime
  if (cloudHostEnabled) {
    const config = options.cloudHost === undefined || options.cloudHost === true ? {} : options.cloudHost
    if (typeof config !== 'object' || Array.isArray(config)) {
      throw new TypeError('cloudHost config must be an object.')
    }
    if (config.enabled !== false) {
      const hostOptions = { ...config }
      delete hostOptions.enabled
      cloudHostRuntime = createCloudHostRuntime({
        getOrigin: () => webServer?.getOrigin?.(),
        getTools: () => ctx.get?.('tools'),
        ...hostOptions,
        getRoster: teammateRoster,
        getPrimaryBotId: primaryBotId,
        getAutoRetain: autoRetainFor,
        logger: timingLogger(),
        supported: supportsRuntimeRpc(installed.version),
      })
    }
  }
  const runtime = injectedRuntime ?? validateRuntime(
    cloudHostRuntime ?? (supportsDetached(installed.version)
      ? createRayrunDetachedRuntime({
        getOrigin: () => webServer?.getOrigin?.(),
        getTools: () => ctx.get?.('tools'),
        recallMemory: (botId, query, recallOptions) => memory().recall(botId, query, recallOptions),
      })
      : createRayrunAgentRuntime({
        getTools: () => ctx.get?.('tools'),
        getOrigin: () => webServer?.getOrigin?.(),
        recallMemory: (botId, query, recallOptions) => memory().recall(botId, query, recallOptions),
      })),
  )
  const hostHealth = () => health(checkDependency(profileDirectory(ctx)), runtime)

  let sessionService
  let libraryService
  let memoryService
  function sessions() {
    if (sessionService === undefined) {
      const stateRoot = resolveStateRoot({ profileDir: profileDirectory(ctx) })
      const bots = openBotStore(stateRoot)
      try { pruneAttachments(stateRoot) } catch { /* staging cleanup is best effort */ }
      sessionService = {
        bots,
        stateRoot,
        runner: openSessionRunner({
          stateRoot,
          runtime,
          getBot: bots.get,
          logger: ctx.logger,
          createBot: (input) => {
            const required = ['id', 'name', 'label', 'instructions']
            const allowed = [...required, 'reason']
            if (input === null || typeof input !== 'object' || Array.isArray(input)
              || Object.keys(input).some((key) => !allowed.includes(key))
              || required.some((key) => typeof input[key] !== 'string')
              || (input.reason !== undefined && typeof input.reason !== 'string')) {
              const error = new Error('The cloud host requested an invalid bot definition.')
              error.code = ERROR_CODES.botInvalid
              throw error
            }
            const reason = (input.reason ?? '').trim() || 'Created by the primary teammate.'
            const primary = ensurePrimary(bots)?.record.botId ?? null
            if (typeof primary !== 'string' || primary === '') {
              const error = new Error('The cloud host requested a teammate without a primary bot.')
              error.code = ERROR_CODES.botInvalid
              throw error
            }
            if (input.id === primary) {
              const error = new Error('The cloud host requested the primary bot id.')
              error.code = ERROR_CODES.botInvalid
              throw error
            }
            if (RESERVED_BOT_ID.test(input.id)
              || RESERVED_BOT_NAME.test(input.name)
              || RESERVED_BOT_NAME.test(input.label)) {
              const error = new Error('The cloud host requested a reserved teammate name.')
              error.code = ERROR_CODES.botInvalid
              throw error
            }
            if (SECRET_LIKE.some((pattern) => pattern.test(input.instructions) || pattern.test(reason))) {
              const error = new Error('The cloud host requested secret-like teammate content.')
              error.code = ERROR_CODES.botInvalid
              throw error
            }
            try {
              const existing = bots.get(input.id)
              if (existing.name === input.name
                && existing.label === input.label
                && existing.instructions === input.instructions) return existing
            } catch (error) {
              if (error?.code !== ERROR_CODES.botUnknown) throw error
            }
            const workers = bots.list().filter((bot) => bot.id !== primary).length
            if (workers >= MAX_WORKERS) {
              const error = new Error(`The teammate roster is full (${MAX_WORKERS} workers).`)
              error.code = ERROR_CODES.botInvalid
              throw error
            }
            return bots.create({
              id: input.id,
              name: input.name,
              label: input.label,
              instructions: input.instructions,
            }, { createdBy: primary, reason })
          },
          updateBot: (input) => {
            const invalid = (message) => {
              const error = new Error(message)
              error.code = ERROR_CODES.botInvalid
              throw error
            }
            if (input === null || typeof input !== 'object' || Array.isArray(input)
              || typeof input.botId !== 'string'
              || Object.keys(input).some((key) => key !== 'botId' && key !== 'patch')) {
              invalid('The cloud host requested an invalid teammate update.')
            }
            const primary = ensurePrimary(bots)?.record.botId ?? null
            if (typeof primary !== 'string' || primary === '') {
              invalid('The cloud host requested a teammate update without a primary bot.')
            }
            const target = bots.get(input.botId)
            if (target.id === primary) invalid('The primary bot cannot be updated.')
            const patch = input.patch
            if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
              invalid('The cloud host requested an invalid teammate update patch.')
            }
            const fields = ['name', 'label', 'instructions', 'avatar']
            const keys = Object.keys(patch)
            if (keys.length === 0 || keys.some((key) => !fields.includes(key))
              || ['name', 'label', 'instructions'].some((key) => patch[key] !== undefined && typeof patch[key] !== 'string')
              || (patch.avatar !== undefined
                && (patch.avatar === null || typeof patch.avatar !== 'object' || Array.isArray(patch.avatar)))) {
              invalid('The cloud host requested an invalid teammate update patch.')
            }
            const clean = {}
            if (patch.name !== undefined) {
              const name = patch.name.trim()
              if (name === '' || [...name].length > 80 || RESERVED_BOT_NAME.test(name)) {
                invalid('The cloud host requested a reserved or invalid teammate name.')
              }
              clean.name = name
            }
            if (patch.label !== undefined) {
              const label = patch.label.trim()
              if (label === '' || [...label].length > 120 || RESERVED_BOT_NAME.test(label)) {
                invalid('The cloud host requested a reserved or invalid teammate label.')
              }
              clean.label = label
            }
            if (patch.instructions !== undefined) {
              if (patch.instructions.trim() === ''
                || SECRET_LIKE.some((pattern) => pattern.test(patch.instructions))) {
                invalid('The cloud host requested invalid teammate instructions.')
              }
              clean.instructions = patch.instructions
            }
            if (patch.avatar !== undefined) clean.avatar = patch.avatar
            return bots.update(target.id, clean)
          },
        }),
      }
    }
    return sessionService
  }

  function library() {
    if (libraryService === undefined) {
      const stateRoot = resolveStateRoot({ profileDir: profileDirectory(ctx) })
      const store = openSessionStore(stateRoot)
      const config = options.cloudHost
      libraryService = createLibraryService({
        getTools: () => ctx.get?.('tools'),
        getOrigin: () => webServer?.getOrigin?.(),
        stateRoot,
        getComputer: (botId) => store.computer(botId),
        pinnedMachine: config !== null && typeof config === 'object' ? config.machine : undefined,
      })
    }
    return libraryService
  }

  function memory() {
    if (memoryService === undefined) {
      const stateRoot = resolveStateRoot({ profileDir: profileDirectory(ctx) })
      const store = openSessionStore(stateRoot)
      const config = options.cloudHost
      memoryService = createMemoryService({
        getTools: () => ctx.get?.('tools'),
        getOrigin: () => webServer?.getOrigin?.(),
        stateRoot,
        getComputer: (botId) => store.computer(botId),
        pinnedMachine: config !== null && typeof config === 'object' ? config.machine : undefined,
        supportsAutoRetain: cloudHostRuntime !== undefined,
        sendTurn: (botId, text) => sessions().runner.send(botId, text),
      })
    }
    return memoryService
  }

  function computerFor(botId) {
    const pinned = cloudHostRuntime?.machineName
    if (typeof pinned === 'string' && pinned !== '') return pinned
    return sessions().runner.computer(botId) ?? null
  }

  let computerUpdateService
  function computerUpdater() {
    if (computerUpdateService === undefined) {
      computerUpdateService = openComputerUpdater({
        rpc: createRayrunRpc({ getOrigin: () => webServer?.getOrigin?.() }),
        getTools: () => ctx.get?.('tools'),
        logger: ctx.logger,
        ...(cloudHostRuntime === undefined ? {} : { image: CLOUD_HOST_IMAGE }),
      })
    }
    return computerUpdateService
  }

  let approvalService
  function approvals() {
    if (approvalService === undefined) {
      const stateRoot = resolveStateRoot({ profileDir: profileDirectory(ctx) })
      const rpc = createRayrunRpc({ getOrigin: () => webServer?.getOrigin?.() })
      approvalService = {
        bots: openBotStore(stateRoot),
        approvals: openApprovalStore(stateRoot),
        executor: openApprovalExecutor({
          stateRoot,
          execute: createApprovalActionExecutor({ rpc }),
        }),
        bridge: cloudHostRuntime === undefined ? null : createCloudApprovalBridge({
          stateRoot,
          getTools: () => ctx.get?.('tools'),
          getMachine: () => cloudHostRuntime.ensureMachine({ start: false }),
        }),
        logger: ctx.logger,
      }
    }
    return approvalService
  }

  let routineSchedulerService
  function routineScheduler() {
    if (routineSchedulerService === undefined) {
      const stateRoot = resolveStateRoot({ profileDir: profileDirectory(ctx) })
      routineSchedulerService = createRoutineScheduler({
        stateRoot,
        // The cloud host owns scheduling when it is enabled; the local
        // scheduler is the non-cloudHost fallback.
        canRun: () => runtime.available === true && cloudHostRuntime === undefined,
        isBusy: (botId) => {
          const state = sessions().runner.status(botId)
          return state?.state === 'running' || state?.state === 'queued'
        },
        send: async (botId, text, options) => {
          const bot = sessions().bots.get(botId)
          const registry = workspaceRegistry()
          if (runtime.usesLocalWorkspace === true && bot.workspace && registry !== undefined
            && await workspaceIsStale(bot.workspace, registry)) {
            const error = new Error(`The bound workspace is missing or no longer matches: ${bot.workspace.title}.`)
            error.code = ERROR_CODES.workspaceStale
            throw error
          }
          return sessions().runner.send(botId, text, options)
        },
        logger: ctx.logger,
      })
    }
    return routineSchedulerService
  }

  let routineService
  function routines() {
    if (routineService === undefined) {
      const stateRoot = resolveStateRoot({ profileDir: profileDirectory(ctx) })
      routineService = {
        bots: openBotStore(stateRoot),
        routines: openRoutineStore(stateRoot),
        bridge: cloudHostRuntime === undefined ? null : createCloudRoutineBridge({
          stateRoot,
          getTools: () => ctx.get?.('tools'),
          getMachine: () => cloudHostRuntime.ensureMachine({ start: false }),
          logger: ctx.logger,
        }),
        logger: ctx.logger,
      }
    }
    return routineService
  }

  const hasStateRoot = profileDirectory(ctx) !== undefined
    || (typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== '')

  /**
   * Idempotently ensure the account's primary bot and return
   * `{ record, bot, created }`. Null when no state root is available.
   */
  function ensurePrimary(existingStore) {
    if (!hasStateRoot) return null
    const stateRoot = resolveStateRoot({ profileDir: profileDirectory(ctx) })
    const botStore = existingStore ?? openBotStore(stateRoot)
    return openSuperagentStore(stateRoot).ensure(botStore)
  }

  /** The DSH workspace registry, when the host exposes it. */
  function workspaceRegistry() {
    try {
      return ctx.get?.('workspaceRegistry')
    } catch {
      return undefined
    }
  }

  /**
   * The account's worker roster for primary delegation. Returns an empty list
   * on any read failure; the primary then runs as an ordinary bot.
   */
  function teammateRoster() {
    if (!hasStateRoot) return []
    try {
      const stateRoot = resolveStateRoot({ profileDir: profileDirectory(ctx) })
      const botStore = openBotStore(stateRoot)
      const primaryId = ensurePrimary(botStore)?.record.botId ?? null
      return botStore.list()
        .filter((bot) => bot.id !== primaryId && bot.deletedAt === undefined)
        .map(({ id, name, label, instructions }) => ({ id, name, label, instructions }))
    } catch (error) {
      ctx.logger?.warn?.(`dsh-rayrun-bots: teammate roster unavailable (${error?.code ?? error?.message ?? error})`)
      return []
    }
  }

  /** The account primary's bot id, or null when it cannot be resolved. */
  function primaryBotId() {
    try {
      return ensurePrimary()?.record.botId ?? null
    } catch {
      return null
    }
  }

  /** True when a session is queued or running; workspace changes wait. */
  function botBusy(botId) {
    try {
      const state = sessions().runner.status(botId)
      return state?.state === 'running' || state?.state === 'queued'
    } catch {
      return false
    }
  }

  ctx.inject(['webServer'], (child) => {
    webServer = child.webServer
    child.effect(() =>
      child.webServer.register({
        kind: 'prefix',
        path: ROUTE,
        async handler(req, res) {
          const url = new URL(req.url ?? '/', 'http://rayrun-bots.local')
          if (url.pathname !== ROUTE && !url.pathname.startsWith(`${ROUTE}/`)) {
            sendError(res, 404, ERROR_CODES.internal, 'Unknown Rayrun Bot route.')
            return
          }

          const method = String(req.method ?? 'GET').toUpperCase()
          try {
            if (method === 'POST' && !sameOrigin(req, child.webServer)) {
              sendError(res, 403, ERROR_CODES.internal, 'Cross-origin request refused.')
              return
            }

            if (method === 'GET') {
              const action = url.searchParams.get('action') ?? 'health'
              if (action === 'health') {
                sendJson(res, 200, hostHealth())
                return
              }
              sendError(res, 404, ERROR_CODES.internal, `Unknown action: ${action}`)
              return
            }

            if (method === 'POST') {
              if (url.pathname === `${ROUTE}/attachments`) {
                try {
                  const service = sessions()
                  const bot = service.bots.get(url.searchParams.get('botId') ?? '')
                  if (bot.deletedAt !== undefined) {
                    const error = new Error('The bot is archived; restore it before attaching files.')
                    error.code = ERROR_CODES.botArchived
                    throw error
                  }
                  let bytes
                  try {
                    bytes = await readRawBody(req, ATTACHMENT_MAX_BYTES)
                  } catch (error) {
                    if (error?.status === 413) error.code = ERROR_CODES.attachmentTooLarge
                    throw error
                  }
                  sendJson(res, 200, {
                    ok: true,
                    attachment: stageAttachment(service.stateRoot, bot.id, {
                      name: url.searchParams.get('name') ?? '',
                      bytes,
                    }),
                  })
                } catch (error) {
                  sendActionError(res, error)
                }
                return
              }
              const payload = await readJsonBody(req, MAX_BODY)
              if (payload?.action === 'health') {
                sendJson(res, 200, hostHealth())
                return
              }
              if (payload?.action === 'update.check') {
                try {
                  const result = await checkForUpdate({ current: VERSION })
                  const command = result.updateAvailable
                    ? updateCommand({ latest: result.latest })
                    : null
                  sendJson(res, 200, { ok: true, ...result, command })
                } catch (error) {
                  sendError(res, 502, ERROR_CODES.internal, `Could not check npm: ${String(error?.message ?? error).slice(0, 200)}`)
                }
                return
              }
              if (payload?.action === 'computer.update') {
                try {
                  if (hasStateRoot) {
                    const service = sessions()
                    const busy = service.bots.list().some((bot) => {
                      const status = service.runner.status(bot.id)
                      return status?.state === 'running' || status?.state === 'queued'
                    })
                    if (busy) {
                      sendError(res, 409, ERROR_CODES.computerUpdate, 'Stop running or queued bot turns before updating the computer.')
                      return
                    }
                  }
                  sendJson(res, 200, { ok: true, ...(await computerUpdater().update(payload)) })
                } catch (error) {
                  sendActionError(res, error)
                }
                return
              }
              if (typeof payload?.action === 'string' && payload.action.startsWith('bots.')) {
                try {
                  sendJson(res, 200, await botAction(payload.action, payload, ctx, {
                    computerFor, ensurePrimary, workspaceRegistry, botBusy,
                  }))
                } catch (error) {
                  sendActionError(res, error)
                }
                return
              }
              if (typeof payload?.action === 'string' && payload.action.startsWith('session.')) {
                try {
                  sendJson(res, 200, await sessionAction(payload.action, payload, sessions, { runtime, workspaceRegistry }))
                } catch (error) {
                  sendActionError(res, error)
                }
                return
              }
              if (typeof payload?.action === 'string' && payload.action.startsWith('library.')) {
                try {
                  const service = sessions()
                  const bot = service.bots.get(payload.botId)
                  sendJson(res, 200, await libraryAction(payload.action, payload, library(), bot))
                } catch (error) {
                  sendActionError(res, error)
                }
                return
              }
              if (typeof payload?.action === 'string' && payload.action.startsWith('memory.')) {
                try {
                  const service = sessions()
                  const bot = service.bots.get(payload.botId)
                  const reply = await memoryAction(payload.action, payload, memory(), bot)
                  if (payload.action === 'memory.settings.update') {
                    syncRoutineDefinitions(routines(), bot.id)
                  }
                  sendJson(res, 200, reply)
                } catch (error) {
                  sendActionError(res, error)
                }
                return
              }
              if (typeof payload?.action === 'string' && payload.action.startsWith('routines.')) {
                try {
                  sendJson(res, 200, await routineAction(payload.action, payload, routines()))
                } catch (error) {
                  sendActionError(res, error)
                }
                return
              }
              if (typeof payload?.action === 'string' && payload.action.startsWith('approvals.')) {
                try {
                  if (payload.action === 'approvals.propose' && req.headers?.origin) {
                    sendError(res, 403, ERROR_CODES.approvalInvalid, 'Proposals are accepted only from the local host.')
                    return
                  }
                  sendJson(res, 200, await approvalAction(payload.action, payload, approvals()))
                } catch (error) {
                  sendActionError(res, error)
                }
                return
              }
              sendError(res, 404, ERROR_CODES.internal, 'Unknown action.')
              return
            }

            sendError(res, 405, ERROR_CODES.internal, 'Only GET and POST are allowed.')
          } catch (error) {
            const status = Number(error?.status) || 500
            sendError(res, status, ERROR_CODES.internal, String(error?.message ?? error))
          }
        },
      }),
    )
    if (hasStateRoot) {
      child.effect(() => {
        try {
          ensurePrimary()
        } catch (error) {
          try {
            ctx.logger?.warn?.(`dsh-rayrun-bots: primary bot ensure failed: ${String(error?.message ?? error).slice(0, 200)}`)
          } catch {
            // Logging must not break plugin startup.
          }
        }
        const scheduler = routineScheduler()
        scheduler.start()
        return () => scheduler.stop()
      })
    }
  })

  // Resume persisted detached tasks without waiting for the page to issue the
  // first session RPC. Wait for the tool registry too: the cloud adapter needs
  // `rayrun_files` before it can report itself available.
  if (hasStateRoot) {
    ctx.inject(['webServer', 'tools'], (child) => {
      child.effect(() => {
        let capable = false
        try {
          capable = runtime.detached === true && runtime.available === true
        } catch {
          capable = false
        }
        if (!capable) return () => {}
        try {
          sessions()
        } catch (error) {
          try {
            ctx.logger?.warn?.(`dsh-rayrun-bots: session recovery failed: ${String(error?.message ?? error).slice(0, 200)}`)
          } catch {
            // Logging must not break plugin startup.
          }
        }
        return () => {
          if (sessionService !== undefined) sessionService.runner.close()
        }
      })
    })
  }
}
