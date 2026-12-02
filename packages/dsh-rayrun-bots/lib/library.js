/**
 * Per-bot Library backed by the bot's cloud workspace.
 *
 * The bot is told to put user-facing deliverables under
 * `/workspace/.rayrun/bots/<botId>/library/`. This service lists that directory
 * through the dependency's `rayrun_files` tool and downloads one file at a time
 * for preview/download. It never accepts a client path: names must be a safe
 * basename, the directory is fixed, and the response is bounded. File bytes are
 * the user's data on the user's own cloud computer; they are not logged.
 */
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { assertBotId } from './bot-schema.js'
import { ERROR_CODES } from './errors.js'
import { ensureDirectory } from './local-store.js'
import { createRayrunRpc, dependencyFailure, rayrunFailure } from './rayrun-rpc.js'

export const LIBRARY_MAX_ENTRIES = 200
export const LIBRARY_MAX_READ_BYTES = 10 * 1024 * 1024
const LIBRARY_NAME_MAX = 200
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const SAFE_NAME = /^[^/\\\0-\u001f\u007f]{1,200}$/
const TOOL_TIMEOUT_MS = 120_000

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  throw error
}

/** The fixed directory for one bot's user-facing artifacts. */
export function libraryPath(botId) {
  return `.rayrun/bots/${assertBotId(botId)}/library`
}

export function validateLibraryName(value) {
  if (typeof value !== 'string') fail(ERROR_CODES.libraryInvalid, 'Library file name must be a string.')
  const name = value.trim()
  if (name === '' || name.length > LIBRARY_NAME_MAX || !SAFE_NAME.test(name)
    || name === '.' || name === '..' || CONTROL.test(name)) {
    fail(ERROR_CODES.libraryInvalid, 'Library file name must be a plain file name.')
  }
  return name
}

/** Parse the dependency tool's human-readable list output. */
export function parseLibraryListing(text) {
  const entries = []
  for (const line of String(text ?? '').split('\n')) {
    if (line.startsWith('d ')) continue
    const match = /^- (.*?)(?:\s{2,}(\d+) B)?$/.exec(line)
    if (!match) continue
    const name = match[1]
    if (name === '' || name.length > LIBRARY_NAME_MAX) continue
    entries.push({ name, size: match[2] === undefined ? null : Number(match[2]) })
    if (entries.length >= LIBRARY_MAX_ENTRIES) break
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name))
}

function toolFailure(error, code = ERROR_CODES.libraryUnavailable) {
  const message = String(error?.message ?? error).slice(0, 300)
  const mapped = dependencyFailure(error)
  if (mapped.code !== ERROR_CODES.internal) return mapped
  return rayrunFailure(code, message)
}

/**
 * @param {{
 *   getTools?: () => object,
 *   getOrigin?: () => string | undefined,
 *   fetchImpl?: Function,
 *   stateRoot: string,
 *   getComputer?: (botId: string) => string | undefined,
 *   pinnedMachine?: string,
 * }} options
 */
export function createLibraryService({
  getTools,
  getOrigin,
  fetchImpl = globalThis.fetch,
  stateRoot,
  getComputer = () => undefined,
  pinnedMachine,
} = {}) {
  const rpc = createRayrunRpc({ getOrigin, fetchImpl })

  function filesTool() {
    try {
      const tool = getTools?.()?.get?.('rayrun_files')
      return typeof tool?.execute === 'function' ? tool : undefined
    } catch {
      return undefined
    }
  }

  function tool() {
    const value = filesTool()
    if (value === undefined) {
      fail(ERROR_CODES.libraryUnavailable, 'dsh-rayrun-computer is missing the rayrun_files tool.')
    }
    return value
  }

  async function machineFor(botId) {
    const remembered = getComputer?.(botId)
    if (typeof remembered === 'string' && remembered.trim() !== '') return remembered.trim()
    if (typeof pinnedMachine === 'string' && pinnedMachine.trim() !== '') return pinnedMachine.trim()
    try {
      const machine = await rpc.resolveMachine()
      const name = typeof machine?.name === 'string' && machine.name.trim() !== ''
        ? machine.name.trim()
        : String(machine?.id ?? '').trim()
      if (name === '') throw new Error('The selected cloud computer has no name.')
      return name
    } catch (error) {
      throw toolFailure(error)
    }
  }

  async function list(botId) {
    const id = assertBotId(botId)
    const sandbox = await machineFor(id)
    let text
    try {
      text = await tool().execute({
        action: 'list',
        sandbox,
        path: libraryPath(id),
      }, { signal: AbortSignal.timeout(TOOL_TIMEOUT_MS) })
    } catch (error) {
      // A missing library directory is an empty library, not a failure.
      if (error?.status === 404 || /not found|no such file|empty/i.test(String(error?.message ?? ''))) {
        return []
      }
      throw toolFailure(error)
    }
    return parseLibraryListing(text)
  }

  async function read(botId, name) {
    const id = assertBotId(botId)
    const file = validateLibraryName(name)
    const sandbox = await machineFor(id)
    const tempDir = mkdtempSync(path.join(ensureDirectory(path.join(stateRoot, 'tmp')), 'library-'))
    const destination = path.join(tempDir, 'file')
    try {
      try {
        await tool().execute({
          action: 'download',
          sandbox,
          path: `${libraryPath(id)}/${file}`,
          local_path: destination,
        }, { signal: AbortSignal.timeout(TOOL_TIMEOUT_MS) })
      } catch (error) {
        if (error?.status === 404 || /not found|no such file/i.test(String(error?.message ?? ''))) {
          fail(ERROR_CODES.libraryNotFound, `Unknown library file: ${file}.`)
        }
        throw toolFailure(error)
      }
      let stat
      try {
        stat = statSync(destination)
      } catch {
        fail(ERROR_CODES.libraryNotFound, `Unknown library file: ${file}.`)
      }
      if (!stat.isFile() || stat.size === 0) {
        fail(ERROR_CODES.libraryNotFound, `Unknown library file: ${file}.`)
      }
      if (stat.size > LIBRARY_MAX_READ_BYTES) {
        fail(ERROR_CODES.libraryTooLarge, `Library files are limited to ${LIBRARY_MAX_READ_BYTES} bytes.`)
      }
      return {
        name: file,
        size: stat.size,
        encoding: 'base64',
        data: readFileSync(destination).toString('base64'),
      }
    } finally {
      try { rmSync(tempDir, { recursive: true, force: true }) } catch { /* best effort */ }
    }
  }

  return { list, read }
}
