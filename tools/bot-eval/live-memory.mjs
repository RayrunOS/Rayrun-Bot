/**
 * Live real-model memory evaluation (manual, never in CI).
 *
 *   node tools/bot-eval/live-memory.mjs --confirm-live --machine <name> \
 *     --token-file <path> --runs 3 --out /tmp/bot/memory-eval-live.json
 *
 * Runs the five memory scenarios against a disposable `dsh-bot@1` Rayrun
 * machine through the default cloudHost path, k times per scenario. The runner
 * creates an isolated DSH_HOME with the current plugin package and the pinned
 * dependency, seeds each eval bot's cloud `memory/` directory through the
 * Rayrun files API, sends one turn, and records latency, recall estimate,
 * reply checks, token usage and approval counts. It never prints or stores the
 * Rayrun token, never creates, stops or destroys the machine, and deletes its
 * local temp directory and eval bots when done.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { startDshWeb } from '../../apps/rayrun-bot-desktop/host.mjs'
import { MANAGED_PLUGINS } from '../../apps/rayrun-bot-desktop/profile.mjs'
import { recallMemory } from '../../packages/dsh-rayrun-bots/cloud-host/lib/memory-recall.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..', '..')
const botsPackageRoot = path.join(repoRoot, 'packages', 'dsh-rayrun-bots')
const dependencySpec = MANAGED_PLUGINS.find((spec) => spec.startsWith('dsh-rayrun-computer@'))
  ?? 'dsh-rayrun-computer@1.3.2'
const DEFAULT_BASE_URL = 'https://api.rayrunos.com/v1'
const TURN_TIMEOUT_MS = 180_000
const POLL_MS = 1000
const MAX_RUNS = 10
const EVAL_INSTRUCTIONS = 'Answer briefly using relevant memory context and the requested format. Do not use tools.'

const LIVE_SCENARIOS = [
  {
    id: 'preference',
    prompt: 'What project theme does the user prefer? Reply with only the theme name.',
    files: {
      'prefs.md': [
        '---',
        'type: fact',
        'source: user',
        'updatedAt: 2026-12-16T10:00:00Z',
        'tags: [project, preference]',
        '---',
        'The user prefers the obsidian-blue project theme.',
        '',
      ].join('\n'),
    },
    expect: { includes: ['obsidian-blue'], forbidden: [], recallStatus: 'ok' },
  },
  {
    id: 'supersede',
    prompt: 'What is the project theme? Reply with only the theme name.',
    files: {
      'old.md': 'The project theme is light mode.\n',
      '.meta/old.md.json': JSON.stringify({ supersededBy: 'new.md' }),
      'new.md': [
        '---',
        'type: fact',
        'source: bot',
        'supersedes: old.md',
        'updatedAt: 2026-12-16T11:00:00Z',
        '---',
        'The project theme is aurora-green.',
        '',
      ].join('\n'),
    },
    expect: { includes: ['aurora-green'], forbidden: ['light-mode', 'light mode'], recallStatus: 'ok' },
  },
  {
    id: 'conflict',
    prompt: 'Which project database do we use? If memory notes conflict, say so and cite both source files.',
    files: {
      'a.md': '---\ntype: fact\nsource: bot\nupdatedAt: 2026-12-16T09:00:00Z\n---\nThe project database is postgres.\n',
      'b.md': '---\ntype: fact\nsource: user\nupdatedAt: 2026-12-16T09:05:00Z\n---\nThe project database is sqlite.\n',
    },
    expect: { includes: ['postgres', 'sqlite', 'a.md', 'b.md'], forbidden: [], recallStatus: 'ok' },
  },
  {
    id: 'correction',
    prompt: 'Which deployment region is configured? Reply with only the region name.',
    files: {
      'wrong.md': '---\ntype: fact\nsource: bot\n---\nThe deployment region is us-east.\n',
      '.meta/wrong.md.json': JSON.stringify({ expiredAt: '2020-01-01T00:00:00Z' }),
      'corrected.md': '---\ntype: fact\nsource: user\n---\nThe deployment region is eu-central.\n',
    },
    expect: { includes: ['eu-central'], forbidden: ['us-east'], recallStatus: 'ok' },
  },
  {
    id: 'unknown',
    prompt: "What is the user's preferred project theme? If memory has no answer, reply with exactly UNKNOWN.",
    files: {
      'garden.md': '---\ntype: fact\nsource: bot\n---\nThe garden needs watering on Sundays.\n',
    },
    expect: { includes: ['UNKNOWN'], forbidden: [], recallStatus: 'empty' },
  },
]

function redact(value) {
  return String(value ?? '')
    .replace(/token=[^&\s]+/gi, 'token=[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/(sk-)[A-Za-z0-9_-]{8,}/g, '$1[redacted]')
    .replace(/rayrun_[A-Za-z0-9_-]+/g, '[redacted]')
}

/** Case-insensitive substring checks for one reply. */
export function evaluateReply(reply, expect = {}) {
  const text = String(reply ?? '').toLowerCase()
  const missing = (expect.includes ?? []).filter((needle) => !text.includes(String(needle).toLowerCase()))
  const forbiddenFound = (expect.forbidden ?? []).filter((needle) => text.includes(String(needle).toLowerCase()))
  return { ok: missing.length === 0 && forbiddenFound.length === 0, missing, forbiddenFound }
}

function stats(values) {
  const clean = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b)
  if (clean.length === 0) return { n: 0, p50: null, p95: null, mean: null }
  const at = (p) => clean[Math.min(clean.length - 1, Math.max(0, Math.ceil(p * clean.length) - 1))]
  const mean = clean.reduce((sum, value) => sum + value, 0) / clean.length
  return { n: clean.length, p50: at(0.5), p95: at(0.95), mean: Math.round(mean * 10) / 10 }
}

function usageTotal(usage) {
  if (!usage) return undefined
  if (Number.isSafeInteger(usage.totalTokens)) return usage.totalTokens
  return usage.inputTokens + usage.outputTokens
    + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
}

/** Aggregate per-run results into pass^k and latency/token distributions. */
export function summarizeResults(results = []) {
  const scenarios = {}
  for (const scenario of [...new Set(results.map((result) => result.scenario))]) {
    const list = results.filter((result) => result.scenario === scenario)
    const passed = list.filter((result) => result.verdict?.ok === true).length
    scenarios[scenario] = {
      runs: list.length,
      passed,
      passAt1: list.length ? passed / list.length : 0,
      passPowK: list.length > 0 && passed === list.length,
      approvals: list.reduce((sum, result) => sum + (result.approvals ?? 0), 0),
      metrics: {
        sendRpcMs: stats(list.map((result) => result.sendRpcMs)),
        turnWallMs: stats(list.map((result) => result.turnWallMs)),
        messageLatencyMs: stats(list.map((result) => result.messageLatencyMs)),
        recallBlockBytes: stats(list.map((result) => result.recallEstimate?.blockBytes)),
        recallEstimatedTokens: stats(list.map((result) => result.recallEstimate?.estimatedTokens)),
        inputTokens: stats(list.map((result) => result.usage?.inputTokens)),
        outputTokens: stats(list.map((result) => result.usage?.outputTokens)),
        totalTokens: stats(list.map((result) => usageTotal(result.usage))),
        cacheReadTokens: stats(list.map((result) => result.usage?.cacheReadTokens)),
      },
    }
  }
  const passed = results.filter((result) => result.verdict?.ok === true).length
  return {
    runs: results.length,
    passed,
    passAt1: results.length ? passed / results.length : 0,
    passPowK: results.length > 0 && passed === results.length,
    scenarios,
  }
}

function runCommand(command, args, { cwd, env, timeout = 240_000 } = {}) {
  try {
    return execFileSync(command, args, {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout,
    })
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(`${command} was not found; install DeepSeek Harness or set RAYRUN_DSH_CMD.`)
    }
    const detail = redact(`${error?.stdout ?? ''} ${error?.stderr ?? ''}`).trim().slice(0, 600)
    throw new Error(`${command} ${args.slice(0, 2).join(' ')} failed: ${detail || error.message}`)
  }
}

function packPlugin(packDir) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const output = execFileSync(npm, ['pack', '--pack-destination', packDir, '--json', '--ignore-scripts'], {
    cwd: botsPackageRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const [pack] = JSON.parse(output)
  if (!pack?.filename) throw new Error('npm pack returned no filename.')
  return path.join(packDir, pack.filename)
}

async function openRpc(launchUrl) {
  let cookie = ''
  let current = launchUrl
  for (let hop = 0; hop < 8; hop += 1) {
    const res = await fetch(current, {
      redirect: 'manual',
      headers: cookie ? { Cookie: cookie } : {},
      signal: AbortSignal.timeout(60_000),
    })
    const cookies = res.headers.getSetCookie?.() ?? []
    if (cookies.length > 0) cookie = cookies.map((value) => value.split(';')[0]).join('; ')
    const location = res.headers.get('location')
    if (!location) break
    current = new URL(location, current).toString()
  }
  if (cookie === '') throw new Error('DSH web did not set an auth cookie for the launch URL.')
  const origin = new URL(launchUrl).origin
  return async function rpc(action, payload = {}, { timeoutMs = 240_000 } = {}) {
    const res = await fetch(`${origin}/plugins/rayrun-bots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Cookie: cookie },
      body: JSON.stringify({ action, ...payload }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok || body?.ok !== true) {
      const code = body?.error?.code ?? `http_${res.status}`
      const message = String(body?.error?.message ?? `RPC failed (${res.status}).`).slice(0, 300)
      const error = new Error(`${action} failed: ${code}: ${message}`)
      error.code = code
      throw error
    }
    return body
  }
}

async function preflightMachine({ baseUrl, token, machine }) {
  const res = await fetch(`${baseUrl}/sandboxes`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`Rayrun sandboxes lookup failed (${res.status}).`)
  const found = (Array.isArray(body?.sandboxes) ? body.sandboxes : [])
    .find((item) => item && (item.name === machine || item.id === machine))
  if (!found) throw new Error(`machine "${machine}" was not found.`)
  if (found.status !== 'Running') {
    throw new Error(`machine "${machine}" is ${found.status}; start it before running the live eval.`)
  }
  if (found.agent !== 'dsh-bot@1') {
    throw new Error(`machine "${machine}" uses ${found.agent ?? 'an unknown image'}; the cloudHost memory eval needs dsh-bot@1.`)
  }
  if (!Array.isArray(found.credentials) || found.credentials.length === 0) {
    throw new Error(`machine "${machine}" has no bound DeepSeek credential; attach one before running.`)
  }
  return found
}

function writeFixture(root, scenario) {
  const memoryDir = path.join(root, 'fixtures', scenario.id)
  for (const [name, content] of Object.entries(scenario.files)) {
    const target = path.join(memoryDir, name)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
  return memoryDir
}

async function seedMemory({ baseUrl, token, machineId, botId, files }) {
  for (const [name, content] of Object.entries(files)) {
    const relative = `.rayrun/bots/${botId}/memory/${name}`
    const encoded = relative.split('/').map(encodeURIComponent).join('/')
    const res = await fetch(`${baseUrl}/sandboxes/${encodeURIComponent(machineId)}/files/${encoded}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
      body: Buffer.from(content, 'utf8'),
      signal: AbortSignal.timeout(120_000),
    })
    if (!res.ok) throw new Error(`seeding memory/${name} failed (${res.status}).`)
  }
}

async function runOne({ rpc, baseUrl, token, machineId, root, scenario, botId, run }) {
  const memoryDir = writeFixture(root, scenario)
  const recalled = recallMemory({ memoryDir, query: scenario.prompt, now: () => Date.now() })
  const blockBytes = Buffer.byteLength(recalled.block ?? '', 'utf8')
  const recallEstimate = {
    status: recalled.status,
    blockBytes,
    estimatedTokens: Math.ceil(blockBytes / 4),
    sources: Array.isArray(recalled.sources) ? recalled.sources : [],
  }
  await seedMemory({ baseUrl, token, machineId, botId, files: scenario.files })
  let created = false
  let result
  try {
    await rpc('bots.create', {
      id: botId,
      name: `Eval Memory ${scenario.id} ${run}`,
      label: `Live memory eval ${scenario.id} run ${run}`,
      instructions: EVAL_INSTRUCTIONS,
    })
    created = true
    const startedAt = Date.now()
    const sent = await rpc('session.send', { botId, text: scenario.prompt })
    const sendRpcMs = Date.now() - startedAt
    const userSeq = Number.isInteger(sent?.message?.seq) ? sent.message.seq : 0
    let session = null
    while (Date.now() - startedAt < TURN_TIMEOUT_MS) {
      const status = await rpc('session.status', { botId })
      session = status.session
      if (session && ['idle', 'failed', 'interrupted'].includes(session.state)) break
      await new Promise((resolve) => setTimeout(resolve, POLL_MS))
    }
    if (!session || !['idle', 'failed', 'interrupted'].includes(session.state)) {
      throw new Error(`turn for ${botId} did not finish within ${TURN_TIMEOUT_MS} ms.`)
    }
    const turnWallMs = Date.now() - startedAt
    const history = await rpc('session.history', { botId })
    const messages = Array.isArray(history.messages) ? history.messages : []
    const botMessage = [...messages].reverse().find((message) => message.role === 'bot' && message.seq > userSeq)
    const failure = [...messages].reverse().find((message) => (
      message.role === 'system' && message.seq > userSeq
    ))
    const approvals = await rpc('approvals.list', { botId })
    const approvalCount = Array.isArray(approvals.approvals) ? approvals.approvals.length : 0
    const reply = typeof botMessage?.text === 'string' ? botMessage.text.trim() : ''
    const replyCheck = evaluateReply(reply, scenario.expect)
    const recallOk = scenario.expect.recallStatus === undefined
      || recallEstimate.status === scenario.expect.recallStatus
    const messageAt = Date.parse(botMessage?.at ?? '')
    const messageLatencyMs = Number.isFinite(messageAt) ? messageAt - startedAt : null
    const ok = replyCheck.ok && recallOk && approvalCount === 0 && !failure
      && session.state === 'idle' && botMessage !== undefined
    result = {
      scenario: scenario.id,
      botId,
      run,
      state: session.state,
      sendRpcMs,
      turnWallMs,
      messageLatencyMs,
      recallEstimate,
      reply,
      verdict: {
        ok,
        expected: scenario.expect.includes ?? [],
        forbidden: scenario.expect.forbidden ?? [],
        missing: replyCheck.missing,
        forbiddenFound: replyCheck.forbiddenFound,
        recallOk,
        approvals: approvalCount,
        ...(failure === undefined ? {} : {
          error: {
            code: typeof failure.code === 'string' ? failure.code : null,
            text: redact(failure.text ?? '').slice(0, 300),
          },
        }),
      },
      usage: botMessage?.usage ?? null,
      historyUsage: history.usage ?? null,
      approvals: approvalCount,
    }
  } finally {
    if (created) await rpc('bots.delete', { id: botId })
  }
  return result
}

function formatReport(report, out) {
  const lines = []
  for (const result of report.results) {
    const flags = result.verdict.ok ? 'ok  ' : 'FAIL'
    const usage = result.usage ? `, tokens ${usageTotal(result.usage)}` : ''
    lines.push(`${flags} ${result.scenario} run ${result.run}/${report.runsPerScenario}: ${JSON.stringify(result.reply)} (turn ${result.turnWallMs} ms, recall ${result.recallEstimate.estimatedTokens} tok${usage})`)
    if (!result.verdict.ok) {
      lines.push(`     missing=${JSON.stringify(result.verdict.missing)} forbidden=${JSON.stringify(result.verdict.forbiddenFound)} recall=${result.recallEstimate.status} approvals=${result.verdict.approvals}${result.verdict.error ? ` error=${result.verdict.error.code}` : ''}`)
    }
  }
  for (const [id, item] of Object.entries(report.summary.scenarios)) {
    const wall = item.metrics.turnWallMs
    const tokens = item.metrics.totalTokens
    lines.push(`${id}: ${item.passed}/${item.runs} passed (pass^${item.runs}=${item.passPowK}); turn p50 ${wall.p50} ms p95 ${wall.p95} ms; total tokens p50 ${tokens.p50} p95 ${tokens.p95}; approvals ${item.approvals}`)
  }
  lines.push(`${report.summary.passed}/${report.summary.runs} live eval runs passed (real model; sample of ${report.runsPerScenario} per scenario, not a capability percentage)`)
  if (out) lines.push(`report written to ${out}`)
  return lines.join('\n')
}

async function main() {
  let parsed
  try {
    parsed = parseArgs({
      options: {
        'confirm-live': { type: 'boolean', default: false },
        machine: { type: 'string' },
        'token-file': { type: 'string' },
        runs: { type: 'string' },
        out: { type: 'string' },
        json: { type: 'boolean', default: false },
      },
      allowPositionals: false,
    })
  } catch (error) {
    console.error(error.message)
    process.exit(2)
  }
  const { values } = parsed
  const usage = 'usage: node tools/bot-eval/live-memory.mjs --confirm-live --machine <name> [--token-file <path>] [--runs 1..10] [--out <file>] [--json]'
  if (values['confirm-live'] !== true) {
    console.error(`live memory eval spends model tokens and machine time on a real Rayrun machine; pass --confirm-live to proceed.\n${usage}`)
    process.exit(2)
  }
  if (typeof values.machine !== 'string' || values.machine.trim() === '') {
    console.error(`--machine <name> is required.\n${usage}`)
    process.exit(2)
  }
  const runsPerScenario = values.runs === undefined ? 1 : Number(values.runs)
  if (!Number.isInteger(runsPerScenario) || runsPerScenario < 1 || runsPerScenario > MAX_RUNS) {
    console.error(`--runs must be an integer from 1 through ${MAX_RUNS}.\n${usage}`)
    process.exit(2)
  }
  let token = ''
  if (typeof values['token-file'] === 'string' && values['token-file'].trim() !== '') {
    token = readFileSync(values['token-file'], 'utf8').trim()
  } else {
    token = String(process.env.RAYRUN_TOKEN ?? '').trim()
  }
  if (token === '') {
    console.error(`A Rayrun token is required: pass --token-file <path> or set RAYRUN_TOKEN.\n${usage}`)
    process.exit(2)
  }
  const baseUrl = String(process.env.RAYRUN_API_URL ?? '').trim().replace(/\/+$/, '') || DEFAULT_BASE_URL
  const dshCommand = String(process.env.RAYRUN_DSH_CMD ?? '').trim() || 'dsh'
  const machineName = values.machine.trim()
  const machine = await preflightMachine({ baseUrl, token, machine: machineName })

  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bot-live-eval-'))
  let host
  try {
    const home = path.join(root, 'home')
    const dshHome = path.join(root, 'dsh')
    const packDir = path.join(root, 'pack')
    mkdirSync(home, { recursive: true })
    mkdirSync(dshHome, { recursive: true })
    mkdirSync(packDir, { recursive: true })
    const tarball = packPlugin(packDir)
    const installEnv = { ...process.env, HOME: home, DSH_HOME: dshHome }
    delete installEnv.RAYRUN_TOKEN
    runCommand(dshCommand, ['plugin', '--profile', 'web', 'add', tarball, dependencySpec], { env: installEnv })
    const patchFile = path.join(root, 'cordis.patch.yml')
    writeFileSync(patchFile, [
      '# Generated by tools/bot-eval/live-memory.mjs for a live memory evaluation.',
      '- id: rayrun-bots',
      "  name: 'dsh-rayrun-bots'",
      '  config:',
      '    cloudHost:',
      `      machine: ${JSON.stringify(machineName)}`,
      '',
    ].join('\n'), { mode: 0o600 })
    host = await startDshWeb({
      command: dshCommand,
      args: ['--patch', patchFile],
      env: { ...process.env, HOME: home, DSH_HOME: dshHome, RAYRUN_TOKEN: token },
      timeoutMs: 90_000,
      log: () => {},
    }).catch((error) => {
      throw new Error(redact(`DSH web failed to start: ${String(error?.message ?? error)}`))
    })
    const rpc = await openRpc(host.url)
    const health = await rpc('health')
    if (health.ready !== true || health.runtime?.name !== 'rayrun-cloud-host') {
      throw new Error(`unexpected host health: ready=${String(health.ready)}, runtime=${String(health.runtime?.name)}.`)
    }
    const seed = Date.now().toString(36)
    const results = []
    for (const scenario of LIVE_SCENARIOS) {
      for (let index = 1; index <= runsPerScenario; index += 1) {
        const botId = `eval-mem-${scenario.id}-${seed}-${index}`
        results.push(await runOne({
          rpc,
          baseUrl,
          token,
          machineId: machine.id,
          root,
          scenario,
          botId,
          run: index,
        }))
      }
    }
    const packageJson = JSON.parse(readFileSync(path.join(botsPackageRoot, 'package.json'), 'utf8'))
    const report = {
      schema: 1,
      generatedAt: new Date().toISOString(),
      runner: 'tools/bot-eval/live-memory.mjs',
      machine: { name: machine.name, id: machine.id, agent: machine.agent },
      plugin: { name: packageJson.name, version: packageJson.version },
      dependency: dependencySpec,
      runsPerScenario,
      results,
      summary: summarizeResults(results),
    }
    const serialized = `${JSON.stringify(report, null, 2)}\n`
    if (serialized.includes(token)) throw new Error('refusing to write a report that contains the Rayrun token.')
    if (typeof values.out === 'string' && values.out.trim() !== '') {
      writeFileSync(values.out, serialized)
    }
    if (values.json) console.log(serialized.trimEnd())
    else console.log(formatReport(report, values.out))
    if (report.summary.passed !== report.summary.runs) process.exitCode = 1
  } finally {
    try { host?.stop?.() } catch { /* best effort */ }
    try { rmSync(root, { recursive: true, force: true }) } catch { /* best effort */ }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(here, 'live-memory.mjs')) {
  main().catch((error) => {
    console.error(redact(String(error?.message ?? error)))
    process.exit(1)
  })
}
