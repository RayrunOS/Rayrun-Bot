/**
 * Windows update handoff.
 *
 * The App cannot replace its own executable while it is running, and a child
 * process can be killed with the Electron job. The App writes a small .cmd
 * helper and registers a one-shot Task Scheduler task; the task runs in the
 * user's interactive session outside the App process tree.
 */
import path from 'node:path'

export const UPDATE_TASK_NAME = 'RayrunBotUpdate'

function fail(message) {
  throw new Error(message)
}

function safeText(value, label) {
  if (typeof value !== 'string' || value === '') fail(`${label} is required.`)
  if (/[\r\n"]/.test(value)) fail(`${label} contains an unsupported character.`)
  return value
}

export function buildHelperScript({ installer, exe, taskName = UPDATE_TASK_NAME }) {
  const file = safeText(installer, 'installer path')
  const appExe = safeText(exe, 'app executable path')
  if (typeof taskName !== 'string' || !/^[A-Za-z0-9._-]+$/.test(taskName)) fail('task name is invalid.')
  return [
    '@echo off',
    `schtasks /Delete /TN "${taskName}" /F >nul 2>&1`,
    'timeout /t 5 /nobreak >nul',
    `"${file}" /S`,
    `start "" "${appExe}"`,
    '',
  ].join('\r\n')
}

export function taskCreateArgs({ helper, taskName = UPDATE_TASK_NAME }) {
  const file = safeText(helper, 'helper path')
  if (typeof taskName !== 'string' || !/^[A-Za-z0-9._-]+$/.test(taskName)) fail('task name is invalid.')
  return [
    '/Create',
    '/TN', taskName,
    '/TR', file,
    '/SC', 'ONCE',
    '/ST', '23:59',
    '/F',
    '/IT',
  ]
}

export function taskRunArgs({ taskName = UPDATE_TASK_NAME } = {}) {
  if (typeof taskName !== 'string' || !/^[A-Za-z0-9._-]+$/.test(taskName)) fail('task name is invalid.')
  return ['/Run', '/TN', taskName]
}

/** Write the helper next to update state. */
export function helperPath(stateDir) {
  if (typeof stateDir !== 'string' || stateDir === '') fail('state directory is required.')
  return path.join(stateDir, 'apply-update.cmd')
}
