/**
 * Cloud bot host entry point.
 *
 * Intended argv in a Rayrun `runtimes` spec:
 *   node /workspace/.rayrun/host/<package version>/host.mjs
 *
 * Environment: DSH_BOT_ROOT (state root, default /workspace/.rayrun), DSH_BOT_LOG,
 * DEEPSEEK_API_KEY (injected by the platform through a sandbox credential; never
 * read as a value here).
 */
import path from 'node:path'
import { createCloudHost } from './lib/host.mjs'
import { createDshAgent } from './lib/dsh-agent.mjs'
import { buildRoutinePrompt, readBotFile } from './lib/prompt.mjs'
import { createProposalAgent } from './lib/proposal-agent.js'

const root = process.env.DSH_BOT_ROOT || '/workspace/.rayrun'
const logPath = process.env.DSH_BOT_LOG || '/workspace/.rayrun/logs/bot-host.log'
const dshAgent = process.env.DSH_BOT_AGENT === 'dsh'
  ? createDshAgent({
      dshHome: process.env.DSH_HOME || '/workspace/.rayrun/dsh',
      home: process.env.HOME || '/workspace/.rayrun/home',
      profile: process.env.DSH_BOT_PROFILE || 'bot',
      cwd: '/workspace',
    })
  : undefined
let host
const agent = dshAgent === undefined ? undefined : createProposalAgent({
  dshAgent,
  root,
  machine: process.env.DSH_BOT_MACHINE || '',
  log: (event, data) => host?.log(event, data),
})
const promptFor = ({ botId, task }) => {
  const bot = readBotFile(path.join(root, 'bots', botId))
  return buildRoutinePrompt({
    bot,
    text: task.text,
    machine: process.env.DSH_BOT_MACHINE || '',
    libraryPath: `/workspace/.rayrun/bots/${botId}/library/`,
    memoryPath: `/workspace/.rayrun/bots/${botId}/memory/`,
  })
}
host = createCloudHost({
  root,
  logPath,
  credentialPresent: Boolean(process.env.DEEPSEEK_API_KEY),
  machine: process.env.DSH_BOT_MACHINE || '',
  promptFor,
  ...(agent === undefined ? {} : { agent }),
})
const recovered = host.recover()
host.log('started', { pid: process.pid, recovered, bots: host.listBots().length, hasCredential: Boolean(process.env.DEEPSEEK_API_KEY) })
host.writeState('running')

let busy = false
let stopping = false
let heartbeat
let poller

function stop(signal) {
  if (stopping) return
  stopping = true
  clearInterval(heartbeat)
  clearInterval(poller)
  try {
    host.writeState('stopped')
    host.log('stopped', { signal })
  } finally {
    process.exit(0)
  }
}

async function tick() {
  if (busy || stopping) return
  busy = true
  try {
    host.enqueueDueRoutines()
    await host.processNext()
  } finally {
    busy = false
  }
}

heartbeat = setInterval(() => {
  if (!stopping) host.writeState('running')
}, 2000)
poller = setInterval(() => { void tick() }, 1000)

process.on('SIGTERM', () => stop('SIGTERM'))
process.on('SIGINT', () => stop('SIGINT'))
void tick()
