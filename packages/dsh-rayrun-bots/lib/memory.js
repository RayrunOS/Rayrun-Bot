/**
 * Read-only access to one bot's private memory on its cloud computer.
 *
 * The bot writes notes under `/workspace/.rayrun/bots/<botId>/memory/`; this
 * service lists and downloads them through the dependency's `rayrun_files`
 * tool. Read responses include the validated Memory Contract v0 metadata
 * (frontmatter merged with a host-written `.meta/<name>.json` sidecar) and an
 * `effective` flag. It is not a security or approval boundary, never accepts a
 * client path, and keeps the same entry/read limits as the Library.
 */
import { ERROR_CODES } from './errors.js'
import { createLibraryService, workspaceFilesPath } from './library.js'
import {
  isMemoryEffective,
  mergeMemoryMetadata,
  parseMemoryFrontmatter,
  parseMemorySidecar,
} from './memory-contract.js'

const MEMORY_CODES = Object.freeze({
  invalid: ERROR_CODES.memoryInvalid,
  notFound: ERROR_CODES.memoryNotFound,
  tooLarge: ERROR_CODES.memoryTooLarge,
  unavailable: ERROR_CODES.memoryUnavailable,
})

const META_DIRECTORY = '.meta'
const SIDECAR_MAX_BYTES = 64 * 1024

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  throw error
}

/** The fixed directory for one bot's private memory. */
export function memoryPath(botId) {
  return workspaceFilesPath(botId, 'memory')
}

export function createMemoryService(options = {}) {
  const { now = () => Date.now(), ...libraryOptions } = options
  return createLibraryService({
    ...libraryOptions,
    directory: 'memory',
    label: 'Memory',
    codes: MEMORY_CODES,
    filterEntry: (name) => name !== META_DIRECTORY && !name.includes('/'),
    readExtra: async ({ name, bytes, download }) => {
      const frontmatter = parseMemoryFrontmatter(bytes)
      const sidecarFile = await download(`${META_DIRECTORY}/${name}.json`, SIDECAR_MAX_BYTES)
      let sidecar = {}
      if (sidecarFile !== null) {
        if (sidecarFile.tooLarge) {
          fail(MEMORY_CODES.invalid, `Memory metadata for ${name} is invalid.`)
        }
        const parsed = parseMemorySidecar(sidecarFile.bytes.toString('utf8'))
        if (parsed === null) {
          fail(MEMORY_CODES.invalid, `Memory metadata for ${name} is invalid.`)
        }
        sidecar = parsed
      }
      const metadata = mergeMemoryMetadata(frontmatter, sidecar)
      return { metadata, effective: isMemoryEffective(metadata, now()) }
    },
  })
}
