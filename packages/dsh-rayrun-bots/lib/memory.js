/**
 * Read-only access and host sidecar actions for one bot's private memory.
 *
 * The bot writes notes under `/workspace/.rayrun/bots/<botId>/memory/`; this
 * service lists and downloads them through the dependency's `rayrun_files`
 * tool. Read responses include the validated Memory Contract v0 metadata
 * (frontmatter merged with a host-written `.meta/<name>.json` sidecar) and an
 * `effective` flag. User expire/supersede actions only write sidecar metadata;
 * they never edit note bodies or delete files. Memory is not a security or
 * approval boundary and never accepts a client path.
 */
import { ERROR_CODES } from './errors.js'
import { createLibraryService, validateLibraryName, workspaceFilesPath } from './library.js'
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

function memoryName(value) {
  const name = validateLibraryName(value, MEMORY_CODES.invalid, 'Memory')
  if (name === META_DIRECTORY) {
    fail(MEMORY_CODES.invalid, 'Memory file name must be a plain file name.')
  }
  return name
}

async function loadSidecar(name, download) {
  const sidecarFile = await download(`${META_DIRECTORY}/${name}.json`, SIDECAR_MAX_BYTES)
  if (sidecarFile === null) return {}
  if (sidecarFile.tooLarge) {
    fail(MEMORY_CODES.invalid, `Memory metadata for ${name} is invalid.`)
  }
  const parsed = parseMemorySidecar(sidecarFile.bytes.toString('utf8'))
  if (parsed === null) {
    fail(MEMORY_CODES.invalid, `Memory metadata for ${name} is invalid.`)
  }
  return parsed
}

/** The fixed directory for one bot's private memory. */
export function memoryPath(botId) {
  return workspaceFilesPath(botId, 'memory')
}

export function createMemoryService(options = {}) {
  const { now = () => Date.now(), ...libraryOptions } = options
  const shared = {
    ...libraryOptions,
    label: 'Memory',
    codes: MEMORY_CODES,
    filterEntry: (name) => name !== META_DIRECTORY && !name.includes('/'),
  }
  const service = createLibraryService({
    ...shared,
    directory: 'memory',
    readExtra: async ({ name, bytes, download }) => {
      const frontmatter = parseMemoryFrontmatter(bytes)
      const sidecar = await loadSidecar(name, download)
      const metadata = mergeMemoryMetadata(frontmatter, sidecar)
      return { metadata, effective: isMemoryEffective(metadata, now()) }
    },
    buildMethods: ({ list, read, machineFor, downloadPath, uploadText }) => ({
      async expire(botId, name) {
        const file = memoryName(name)
        const base = memoryPath(botId)
        const entries = await list(botId)
        if (!entries.some((entry) => entry.name === file)) {
          fail(MEMORY_CODES.notFound, `Unknown memory file: ${file}.`)
        }
        const sandbox = await machineFor(botId)
        const download = (relativePath, maxBytes) => downloadPath(sandbox, `${base}/${relativePath}`, maxBytes)
        const sidecar = await loadSidecar(file, download)
        if (typeof sidecar.expiredAt !== 'string') sidecar.expiredAt = new Date(now()).toISOString()
        await uploadText(sandbox, `${base}/${META_DIRECTORY}/${file}.json`, `${JSON.stringify(sidecar, null, 2)}\n`)
        return { name: file, expiredAt: sidecar.expiredAt }
      },
      async supersede(botId, name) {
        const file = memoryName(name)
        const base = memoryPath(botId)
        const replacement = await read(botId, file)
        if (!replacement.effective) {
          fail(MEMORY_CODES.invalid, `Memory file ${file} is not active and cannot supersede another note.`)
        }
        const targetValue = replacement.metadata?.supersedes
        if (typeof targetValue !== 'string') {
          fail(MEMORY_CODES.invalid, `Memory file ${file} does not declare supersedes.`)
        }
        const target = memoryName(targetValue)
        if (target === file) {
          fail(MEMORY_CODES.invalid, 'A memory file cannot supersede itself.')
        }
        const entries = await list(botId)
        if (!entries.some((entry) => entry.name === target)) {
          fail(MEMORY_CODES.notFound, `Unknown memory file: ${target}.`)
        }
        const sandbox = await machineFor(botId)
        const download = (relativePath, maxBytes) => downloadPath(sandbox, `${base}/${relativePath}`, maxBytes)
        const sidecar = await loadSidecar(target, download)
        sidecar.supersededBy = file
        await uploadText(sandbox, `${base}/${META_DIRECTORY}/${target}.json`, `${JSON.stringify(sidecar, null, 2)}\n`)
        return { name: target, supersededBy: file }
      },
    }),
  })
  const pages = createLibraryService({
    ...shared,
    directory: 'memory/pages',
    readExtra: async ({ bytes }) => {
      const metadata = parseMemoryFrontmatter(bytes)
      return { metadata, effective: isMemoryEffective(metadata, now()) }
    },
  })
  return {
    ...service,
    listPages: (botId) => pages.list(botId),
    readPage: (botId, name) => pages.read(botId, name),
  }
}
