/**
 * Cloud host entry point checks (spawned process, fake environment).
 *
 *   node test/cloud-host-entry.mjs
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../cloud-host/host.mjs', import.meta.url))
const root = mkdtempSync(path.join(tmpdir(), 'rayrun-bots-entry-'))
const logPath = path.join(root, 'logs', 'bot-host.log')
const statePath = path.join(root, 'host', 'state.json')

function readState() {
  try {
    return JSON.parse(readFileSync(statePath, 'utf8'))
  } catch {
    return null
  }
}

async function until(fn, message, { tries = 300, delay = 10 } = {}) {
  for (let index = 0; index < tries; index += 1) {
    const value = fn()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
  throw new Error(message)
}

const env = {
  ...process.env,
  DSH_BOT_ROOT: root,
  DSH_BOT_LOG: logPath,
  DSH_BOT_MACHINE: 'box',
  DSH_HOME: path.join(root, 'dsh'),
  HOME: path.join(root, 'home'),
}
delete env.DSH_BOT_AGENT
delete env.DEEPSEEK_API_KEY

const child = spawn(process.execPath, [entry], { env, stdio: ['ignore', 'ignore', 'pipe'] })
let stderr = ''
child.stderr.on('data', (chunk) => {
  stderr += chunk
})
let exit = null
child.on('exit', (code, signal) => {
  exit = { code, signal }
})

try {
  const running = await until(() => {
    const state = readState()
    return state?.state === 'running' ? state : null
  }, `the cloud host entry did not start: ${stderr}`)
  assert.equal(running.pid, child.pid)
  assert.equal(running.state, 'running')
  assert.equal(running.hasCredential, false)
  assert.equal(running.queueDepth, 0)
  assert.deepEqual(running.bots, [])
  assert.match(readFileSync(logPath, 'utf8'), /"event":"started"/)

  const firstHeartbeat = running.heartbeatAt
  await until(() => {
    const state = readState()
    return state?.heartbeatAt !== undefined && state.heartbeatAt !== firstHeartbeat
  }, 'the cloud host heartbeat did not run', { tries: 600 })

  if (process.platform !== 'win32') {
    child.kill('SIGTERM')
    await until(() => exit !== null, 'the cloud host did not exit after SIGTERM', { tries: 500 })
    assert.deepEqual(exit, { code: 0, signal: null })
    assert.equal(readState()?.state, 'stopped')
    assert.match(readFileSync(logPath, 'utf8'), /"event":"stopped"/)
  }
  console.log('ok   cloud host entry starts, heartbeats and stops cleanly')
  console.log('1/1 cloud host entry checks passed')
} catch (error) {
  console.error(`FAIL cloud host entry: ${error?.stack ?? error}`)
  process.exitCode = 1
} finally {
  if (exit === null) {
    child.kill('SIGKILL')
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ])
  }
  rmSync(root, { recursive: true, force: true })
}
