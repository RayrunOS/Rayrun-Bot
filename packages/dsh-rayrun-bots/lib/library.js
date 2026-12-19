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

/** The fixed workspace directory for one bot; only known roots are allowed. */
export function workspaceFilesPath(botId, directory = 'library') {
  if (directory !== 'library' && directory !== 'memory' && directory !== 'memory/pages') {
    throw new Error(`Unsupported workspace directory: ${directory}.`)
  }
  return `.rayrun/bots/${assertBotId(botId)}/${directory}`
}

/** The fixed directory for one bot's user-facing artifacts. */
export function libraryPath(botId) {
  return workspaceFilesPath(botId, 'library')
}

export function validateLibraryName(value, code = ERROR_CODES.libraryInvalid, label = 'Library') {
  if (typeof value !== 'string') fail(code, `${label} file name must be a string.`)
  const name = value.trim()
  if (name === '' || name.length > LIBRARY_NAME_MAX || !SAFE_NAME.test(name)
    || name === '.' || name === '..' || CONTROL.test(name)) {
    fail(code, `${label} file name must be a plain file name.`)
  }
  return name
}

/** Parse the dependency tool's human-readable list output. */
export function parseLibraryListing(text, include = () => true) {
  const entries = []
  for (const line of String(text ?? '').split('\n')) {
    if (line.startsWith('d ')) continue
    const match = /^- (.*?)(?:\s{2,}(\d+) B)?$/.exec(line)
    if (!match) continue
    const name = match[1]
    if (name === '' || name.length > LIBRARY_NAME_MAX) continue
    if (!include(name)) continue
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

const LIBRARY_CODES = Object.freeze({
  invalid: ERROR_CODES.libraryInvalid,
  notFound: ERROR_CODES.libraryNotFound,
  tooLarge: ERROR_CODES.libraryTooLarge,
  unavailable: ERROR_CODES.libraryUnavailable,
})

/**
 * @param {{
 *   getTools?: () => object,
 *   getOrigin?: () => string | undefined,
 *   fetchImpl?: Function,
 *   stateRoot: string,
 *   getComputer?: (botId: string) => string | undefined,
 *   pinnedMachine?: string,
 *   filterEntry?: (name: string) => boolean,
 *   readExtra?: (context: object) => Promise<object | undefined>,
 *   buildMethods?: (context: object) => object,
 * }} options
 */
export function createLibraryService({
  getTools,
  getOrigin,
  fetchImpl = globalThis.fetch,
  stateRoot,
  getComputer = () => undefined,
  pinnedMachine,
  directory = 'library',
  label = 'Library',
  codes = LIBRARY_CODES,
  filterEntry,
  readExtra,
  buildMethods,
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
      fail(codes.unavailable, 'dsh-rayrun-computer is missing the rayrun_files tool.')
    }
    return value
  }

  async function machineFor(botId, machine) {
    if (typeof machine === 'string' && machine.trim() !== '') return machine.trim()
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
      throw toolFailure(error, codes.unavailable)
    }
  }

  async function list(botId, { timeoutMs = TOOL_TIMEOUT_MS, machine } = {}) {
    const id = assertBotId(botId)
    const sandbox = await machineFor(id, machine)
    let text
    try {
      text = await tool().execute({
        action: 'list',
        sandbox,
        path: workspaceFilesPath(id, directory),
      }, { signal: AbortSignal.timeout(timeoutMs) })
    } catch (error) {
      // A missing directory is empty, not a failure.
      if (error?.status === 404 || /not found|no such file|empty/i.test(String(error?.message ?? ''))) {
        return []
      }
      throw toolFailure(error, codes.unavailable)
    }
    return parseLibraryListing(text, filterEntry)
  }

  /** Download one workspace-relative file to a temp copy; missing is null. */
  async function downloadTemp(sandbox, relativePath, maxBytes = LIBRARY_MAX_READ_BYTES, timeoutMs = TOOL_TIMEOUT_MS) {
    const prefix = `${directory.replace(/[^a-zA-Z0-9]+/g, '-')}-`
    const tempDir = mkdtempSync(path.join(ensureDirectory(path.join(stateRoot, 'tmp')), prefix))
    const destination = path.join(tempDir, 'file')
    try {
      try {
        await tool().execute({
          action: 'download',
          sandbox,
          path: relativePath,
          local_path: destination,
        }, { signal: AbortSignal.timeout(timeoutMs) })
      } catch (error) {
        if (error?.status === 404 || /not found|no such file/i.test(String(error?.message ?? ''))) {
          return null
        }
        throw error
      }
      let stat
      try {
        stat = statSync(destination)
      } catch {
        return null
      }
      if (!stat.isFile()) return null
      if (stat.size > maxBytes) return { tooLarge: true }
      return { bytes: readFileSync(destination), size: stat.size }
    } finally {
      try { rmSync(tempDir, { recursive: true, force: true }) } catch { /* best effort */ }
    }
  }

  async function downloadPath(sandbox, relativePath, maxBytes = LIBRARY_MAX_READ_BYTES, timeoutMs = TOOL_TIMEOUT_MS) {
    try {
      return await downloadTemp(sandbox, relativePath, maxBytes, timeoutMs)
    } catch (error) {
      throw toolFailure(error, codes.unavailable)
    }
  }

  async function uploadText(sandbox, relativePath, text) {
    try {
      return await tool().execute({
        action: 'upload',
        sandbox,
        path: relativePath,
        text,
      }, { signal: AbortSignal.timeout(TOOL_TIMEOUT_MS) })
    } catch (error) {
      throw toolFailure(error, codes.unavailable)
    }
  }

  async function read(botId, name, { machine } = {}) {
    const id = assertBotId(botId)
    const file = validateLibraryName(name, codes.invalid, label)
    const sandbox = await machineFor(id, machine)
    const base = workspaceFilesPath(id, directory)
    const downloaded = await downloadPath(sandbox, `${base}/${file}`)
    if (downloaded === null || downloaded.size === 0) {
      fail(codes.notFound, `Unknown ${label.toLowerCase()} file: ${file}.`)
    }
    if (downloaded.tooLarge) {
      fail(codes.tooLarge, `${label} files are limited to ${LIBRARY_MAX_READ_BYTES} bytes.`)
    }
    const result = {
      name: file,
      size: downloaded.size,
      encoding: 'base64',
      data: downloaded.bytes.toString('base64'),
    }
    if (readExtra !== undefined) {
      const extra = await readExtra({
        botId: id,
        sandbox,
        name: file,
        bytes: downloaded.bytes,
        download: (relativePath, maxBytes = LIBRARY_MAX_READ_BYTES) => (
          downloadPath(sandbox, `${base}/${relativePath}`, maxBytes)
        ),
      })
      if (extra !== null && typeof extra === 'object') Object.assign(result, extra)
    }
    return result
  }

  const service = { list, read }
  if (buildMethods !== undefined) {
    Object.assign(service, buildMethods({ list, read, machineFor, downloadPath, uploadText }))
  }
  return service
}
