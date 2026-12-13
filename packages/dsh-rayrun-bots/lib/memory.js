/**
 * Read-only access to one bot's private memory on its cloud computer.
 *
 * The bot writes notes under `/workspace/.rayrun/bots/<botId>/memory/`; this
 * service lists and downloads them through the dependency's `rayrun_files`
 * tool. It is not a security or approval boundary, never accepts a client path,
 * and keeps the same entry/read limits as the Library.
 */
import { ERROR_CODES } from './errors.js'
import { createLibraryService, workspaceFilesPath } from './library.js'

const MEMORY_CODES = Object.freeze({
  invalid: ERROR_CODES.memoryInvalid,
  notFound: ERROR_CODES.memoryNotFound,
  tooLarge: ERROR_CODES.memoryTooLarge,
  unavailable: ERROR_CODES.memoryUnavailable,
})

/** The fixed directory for one bot's private memory. */
export function memoryPath(botId) {
  return workspaceFilesPath(botId, 'memory')
}

export function createMemoryService(options = {}) {
  return createLibraryService({
    ...options,
    directory: 'memory',
    label: 'Memory',
    codes: MEMORY_CODES,
  })
}
