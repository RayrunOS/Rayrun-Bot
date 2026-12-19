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
import { createHash } from 'node:crypto'
import { ERROR_CODES } from './errors.js'
import { assertBotId } from './bot-schema.js'
import { createLibraryService, validateLibraryName, workspaceFilesPath } from './library.js'
import {
  isMemoryEffective,
  mergeMemoryMetadata,
  parseMemoryFrontmatter,
  parseMemorySidecar,
} from './memory-contract.js'
import { scanMemoryText } from './memory-defense.js'
import { openMemorySettingsStore } from './memory-settings.js'
import { buildRecallFromEntries, RECALL_NO_MATCH, RECALL_UNAVAILABLE } from '../cloud-host/lib/memory-recall.mjs'
import { buildRefreshPagesPrompt } from '../cloud-host/lib/memory-retain.mjs'

const MEMORY_CODES = Object.freeze({
  invalid: ERROR_CODES.memoryInvalid,
  notFound: ERROR_CODES.memoryNotFound,
  tooLarge: ERROR_CODES.memoryTooLarge,
  unavailable: ERROR_CODES.memoryUnavailable,
})

const META_DIRECTORY = '.meta'
const TOMBSTONE_DIRECTORY = '.meta/tombstones'
const SIDECAR_MAX_BYTES = 64 * 1024
const DEFAULT_EXPORT_MAX_BYTES = 25 * 1024 * 1024
const REMEMBER_MAX_CHARS = 2000
const REMEMBER_MAX_BYTES = 8 * 1024
const DELETE_TIMEOUT_SECONDS = 30
const DELETE_EXEC = '/bin/rm'
const REALPATH_EXEC = '/usr/bin/realpath'
const WORKSPACE_ROOT = '/workspace'
const CONTROL_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  throw error
}

function rememberText(value) {
  if (typeof value !== 'string') fail(MEMORY_CODES.invalid, 'Memory text must be a string.')
  const text = value.trim()
  if (text === '') fail(MEMORY_CODES.invalid, 'Memory text is required.')
  if ([...text].length > REMEMBER_MAX_CHARS) {
    fail(MEMORY_CODES.invalid, `Memory text is limited to ${REMEMBER_MAX_CHARS} characters.`)
  }
  if (Buffer.byteLength(text, 'utf8') > REMEMBER_MAX_BYTES) {
    fail(MEMORY_CODES.invalid, `Memory text is limited to ${REMEMBER_MAX_BYTES} bytes.`)
  }
  if (CONTROL_TEXT.test(text)) {
    fail(MEMORY_CODES.invalid, 'Memory text contains control characters.')
  }
  return text
}

function scanMeta(bytes) {
  const scan = scanMemoryText(bytes.toString('utf8'))
  return { flagged: scan.flagged, kinds: scan.kinds }
}

function memoryName(value) {
  const name = validateLibraryName(value, MEMORY_CODES.invalid, 'Memory')
  if (name === META_DIRECTORY) {
    fail(MEMORY_CODES.invalid, 'Memory file name must be a plain file name.')
  }
  return name
}

function tombstoneName(file) {
  return `${createHash('sha256').update(file).digest('hex').slice(0, 32)}.json`
}

function tombstoneText(kind, file, size, deletedAt) {
  return `${JSON.stringify({
    schema: 1,
    kind,
    name: file,
    size: typeof size === 'number' ? size : null,
    deletedAt,
  }, null, 2)}\n`
}

function deletionFailure(error) {
  const detail = String(error?.message ?? error).slice(0, 200)
  return detail === '' ? 'Could not delete the memory file.' : `Could not delete the memory file: ${detail}`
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
  const {
    now = () => Date.now(),
    sendTurn,
    exportMaxBytes = DEFAULT_EXPORT_MAX_BYTES,
    supportsAutoRetain = false,
    ...libraryOptions
  } = options
  const settingsStore = typeof libraryOptions.stateRoot === 'string'
    ? openMemorySettingsStore(libraryOptions.stateRoot)
    : null
  const shared = {
    ...libraryOptions,
    label: 'Memory',
    codes: MEMORY_CODES,
    filterEntry: (name) => name !== META_DIRECTORY && !name.includes('/'),
  }
  function execTool() {
    let tool
    try {
      tool = options.getTools?.()?.get?.('rayrun_exec')
    } catch {
      tool = undefined
    }
    if (typeof tool?.execute !== 'function') {
      fail(MEMORY_CODES.unavailable, 'dsh-rayrun-computer is missing the rayrun_exec tool; nothing was deleted.')
    }
    return tool
  }

  async function assertCanonicalPaths(sandbox, paths) {
    const unique = [...new Set([WORKSPACE_ROOT, ...paths])]
    let result
    try {
      result = await execTool().execute({
        sandbox,
        argv: [REALPATH_EXEC, '-m', '--', ...unique],
        timeout_seconds: DELETE_TIMEOUT_SECONDS,
      }, { signal: AbortSignal.timeout(60_000) })
    } catch (error) {
      fail(MEMORY_CODES.unavailable, `Could not verify memory paths: ${String(error?.message ?? error).slice(0, 200)}`)
    }
    if (result?.exit_code !== 0) {
      fail(MEMORY_CODES.unavailable, `Could not verify memory paths (exit ${String(result?.exit_code)}).`)
    }
    const resolved = String(result?.stdout ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
    if (resolved.length !== unique.length) {
      fail(MEMORY_CODES.invalid, 'Memory path could not be verified; nothing was changed.')
    }
    const base = resolved[0]
    const prefix = `${base}/`
    for (let index = 1; index < unique.length; index += 1) {
      const relative = unique[index].slice(`${WORKSPACE_ROOT}/`.length)
      const expected = `${prefix}${relative}`
      if (!unique[index].startsWith(`${WORKSPACE_ROOT}/`) || resolved[index] !== expected) {
        fail(MEMORY_CODES.invalid, 'Memory path is a symbolic link or outside the bot memory directory; nothing was changed.')
      }
    }
  }

  async function runDelete(sandbox, paths) {
    let result
    try {
      result = await execTool().execute({
        sandbox,
        argv: [DELETE_EXEC, '-f', '--', ...paths],
        timeout_seconds: DELETE_TIMEOUT_SECONDS,
      }, { signal: AbortSignal.timeout(60_000) })
    } catch (error) {
      fail(MEMORY_CODES.unavailable, deletionFailure(error))
    }
    if (result?.exit_code !== 0) {
      const stderr = String(result?.stderr ?? '').trim().slice(0, 200)
      fail(MEMORY_CODES.unavailable, `Could not delete the memory file (exit ${String(result?.exit_code)}${stderr ? `: ${stderr}` : ''}).`)
    }
  }

  const service = createLibraryService({
    ...shared,
    directory: 'memory',
    readExtra: async ({ name, bytes, download }) => {
      const frontmatter = parseMemoryFrontmatter(bytes)
      const sidecar = await loadSidecar(name, download)
      const metadata = mergeMemoryMetadata(frontmatter, sidecar)
      return { metadata, effective: isMemoryEffective(metadata, now()), scan: scanMeta(bytes) }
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
        await assertCanonicalPaths(sandbox, [`${WORKSPACE_ROOT}/${base}/${META_DIRECTORY}/${file}.json`])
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
        await assertCanonicalPaths(sandbox, [`${WORKSPACE_ROOT}/${base}/${META_DIRECTORY}/${target}.json`])
        const download = (relativePath, maxBytes) => downloadPath(sandbox, `${base}/${relativePath}`, maxBytes)
        const sidecar = await loadSidecar(target, download)
        if (typeof sidecar.supersededBy === 'string' && sidecar.supersededBy !== file) {
          fail(MEMORY_CODES.invalid, `Memory file ${target} is already superseded by ${sidecar.supersededBy}.`)
        }
        sidecar.supersededBy = file
        await uploadText(sandbox, `${base}/${META_DIRECTORY}/${target}.json`, `${JSON.stringify(sidecar, null, 2)}\n`)
        return { name: target, supersededBy: file }
      },
      async delete(botId, name) {
        const id = assertBotId(botId)
        const file = memoryName(name)
        const base = memoryPath(id)
        const sandbox = await machineFor(id)
        const entries = await list(id, { machine: sandbox })
        const entry = entries.find((item) => item.name === file)
        if (entry === undefined) fail(MEMORY_CODES.notFound, `Unknown memory file: ${file}.`)
        const deletedAt = new Date(now()).toISOString()
        const tombstonePath = `${base}/${TOMBSTONE_DIRECTORY}/${tombstoneName(file)}`
        execTool()
        // Check parent directories and the tombstone; rm removes the final
        // note/sidecar entries without following a leaf symlink, so a dangling
        // symlink note can still be deleted.
        await assertCanonicalPaths(sandbox, [
          `${WORKSPACE_ROOT}/${base}`,
          `${WORKSPACE_ROOT}/${base}/${META_DIRECTORY}`,
          `${WORKSPACE_ROOT}/${tombstonePath}`,
        ])
        await uploadText(sandbox, tombstonePath, tombstoneText('note', file, entry.size, deletedAt))
        try {
          await runDelete(sandbox, [
            `/workspace/${base}/${file}`,
            `/workspace/${base}/${META_DIRECTORY}/${file}.json`,
          ])
        } catch (error) {
          let cleaned = true
          try {
            await runDelete(sandbox, [`/workspace/${tombstonePath}`])
          } catch {
            cleaned = false
          }
          if (!cleaned) {
            const next = new Error(`${String(error?.message ?? 'Could not delete the memory file.')} A deletion record may remain.`)
            next.code = error?.code ?? MEMORY_CODES.unavailable
            throw next
          }
          throw error
        }
        return { name: file, deletedAt }
      },
      async deletePage(botId, name) {
        const id = assertBotId(botId)
        const file = memoryName(name)
        const memoryBase = memoryPath(id)
        const pageBase = workspaceFilesPath(id, 'memory/pages')
        const sandbox = await machineFor(id)
        const entries = await pages.list(id, { machine: sandbox })
        const entry = entries.find((item) => item.name === file)
        if (entry === undefined) fail(MEMORY_CODES.notFound, `Unknown memory page: ${file}.`)
        const deletedAt = new Date(now()).toISOString()
        const tombstonePath = `${memoryBase}/${TOMBSTONE_DIRECTORY}/pages/${tombstoneName(file)}`
        execTool()
        // Leaf symlinks are removed as links by rm; verify the containers and
        // tombstone path instead.
        await assertCanonicalPaths(sandbox, [
          `${WORKSPACE_ROOT}/${memoryBase}`,
          `${WORKSPACE_ROOT}/${pageBase}`,
          `${WORKSPACE_ROOT}/${memoryBase}/${META_DIRECTORY}`,
          `${WORKSPACE_ROOT}/${tombstonePath}`,
        ])
        await uploadText(sandbox, tombstonePath, tombstoneText('page', file, entry.size, deletedAt))
        try {
          await runDelete(sandbox, [`/workspace/${pageBase}/${file}`])
        } catch (error) {
          let cleaned = true
          try {
            await runDelete(sandbox, [`/workspace/${tombstonePath}`])
          } catch {
            cleaned = false
          }
          if (!cleaned) {
            const next = new Error(`${String(error?.message ?? 'Could not delete the memory file.')} A deletion record may remain.`)
            next.code = error?.code ?? MEMORY_CODES.unavailable
            throw next
          }
          throw error
        }
        return { name: file, deletedAt }
      },
      async recall(botId, query, { budgetBytes, maxNotes, timeoutMs = 1500, machine } = {}) {
        if (typeof query !== 'string' || query.trim() === '') {
          return { status: 'empty', block: RECALL_NO_MATCH }
        }
        if (!(Number(timeoutMs) > 0)) {
          return { status: 'unavailable', block: RECALL_UNAVAILABLE }
        }
        const base = memoryPath(botId)
        const override = typeof machine === 'string' && machine.trim() !== '' ? machine.trim() : undefined
        const deadline = Date.now() + Number(timeoutMs)
        const remaining = () => Math.max(1, deadline - Date.now())
        try {
          const entries = await list(botId, { timeoutMs: remaining(), ...(override ? { machine: override } : {}) })
          if (Date.now() > deadline) return { status: 'unavailable', block: RECALL_UNAVAILABLE }
          if (entries.length === 0) return { status: 'empty', block: RECALL_NO_MATCH }
          const sandbox = override ?? await machineFor(botId)
          const raw = []
          for (const entry of entries.slice(0, 20)) {
            if (Date.now() > deadline) return { status: 'unavailable', block: RECALL_UNAVAILABLE }
            let file
            try {
              file = await downloadPath(sandbox, `${base}/${entry.name}`, 64 * 1024, remaining())
            } catch {
              continue
            }
            if (file === null || file.tooLarge) continue
            let sidecar = {}
            try {
              const sidecarFile = await downloadPath(
                sandbox,
                `${base}/${META_DIRECTORY}/${entry.name}.json`,
                SIDECAR_MAX_BYTES,
                remaining(),
              )
              if (sidecarFile !== null) {
                if (sidecarFile.tooLarge) continue
                const parsed = parseMemorySidecar(sidecarFile.bytes.toString('utf8'))
                if (parsed === null) continue
                sidecar = parsed
              }
            } catch {
              continue
            }
            raw.push({ name: entry.name, text: file.bytes.toString('utf8'), sidecar })
          }
          if (Date.now() > deadline) return { status: 'unavailable', block: RECALL_UNAVAILABLE }
          return buildRecallFromEntries({
            entries: raw,
            query,
            now,
            ...(budgetBytes === undefined ? {} : { budgetBytes }),
            ...(maxNotes === undefined ? {} : { maxNotes }),
          })
        } catch {
          return { status: 'unavailable', block: RECALL_UNAVAILABLE }
        }
      },
    }),
  })
  const pages = createLibraryService({
    ...shared,
    directory: 'memory/pages',
    readExtra: async ({ bytes }) => {
      const metadata = parseMemoryFrontmatter(bytes)
      return { metadata, effective: isMemoryEffective(metadata, now()), scan: scanMeta(bytes) }
    },
  })
  return {
    ...service,
    listPages: (botId) => pages.list(botId),
    readPage: (botId, name) => pages.read(botId, name),
    async exportMemory(botId) {
      const id = assertBotId(botId)
      let total = 0
      const notes = []
      for (const entry of await service.list(id)) {
        const file = await service.read(id, entry.name)
        total += file.size
        if (total > exportMaxBytes) {
          fail(MEMORY_CODES.tooLarge, `Memory export is limited to ${exportMaxBytes} bytes.`)
        }
        notes.push(file)
      }
      const exportedPages = []
      for (const entry of await pages.list(id)) {
        const file = await pages.read(id, entry.name)
        total += file.size
        if (total > exportMaxBytes) {
          fail(MEMORY_CODES.tooLarge, `Memory export is limited to ${exportMaxBytes} bytes.`)
        }
        exportedPages.push(file)
      }
      return {
        schema: 1,
        botId: id,
        exportedAt: new Date(now()).toISOString(),
        notes,
        pages: exportedPages,
      }
    },
    async remember(botId, text) {
      const base = memoryPath(botId)
      const value = rememberText(text)
      const scan = scanMemoryText(value)
      if (scan.flagged) {
        fail(MEMORY_CODES.invalid, `Memory text looks like it contains sensitive content (${scan.kinds.join(', ')}); remove it before asking the bot to remember.`)
      }
      if (typeof sendTurn !== 'function') {
        fail(MEMORY_CODES.unavailable, 'Memory remember requires a wired session runner.')
      }
      const containerPath = `/workspace/${base}/`
      const prompt = [
        'Remember this for future sessions. First read the existing notes in that folder to avoid duplicates.',
        '',
        'User memory request:',
        value,
        '',
        `Save it as a new note in ${containerPath} with a short kebab-case .md filename and Memory Contract v0 frontmatter (type: fact, createdAt and updatedAt in UTC ISO, source: user, tags if useful). Do not store secrets. If an existing note already says this, do not create a duplicate; if it replaces an older note, include supersedes with that file name. Do not edit or delete existing notes. Reply with the saved file name and a one-line confirmation.`,
      ].join('\n')
      await sendTurn(botId, prompt)
      return { queued: true }
    },
    async getSettings(botId) {
      if (settingsStore === null) {
        fail(MEMORY_CODES.unavailable, 'Memory settings require a state root.')
      }
      const value = settingsStore.get(botId)
      return { settings: { autoRetain: value.autoRetain }, supported: supportsAutoRetain === true }
    },
    async updateSettings(botId, patch) {
      if (settingsStore === null) {
        fail(MEMORY_CODES.unavailable, 'Memory settings require a state root.')
      }
      const id = assertBotId(botId)
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        fail(MEMORY_CODES.invalid, 'Memory settings must be an object.')
      }
      for (const key of Object.keys(patch)) {
        if (key !== 'autoRetain') fail(MEMORY_CODES.invalid, `Unknown memory setting: ${key}.`)
      }
      if (typeof patch.autoRetain !== 'boolean') {
        fail(MEMORY_CODES.invalid, 'autoRetain must be a boolean.')
      }
      if (patch.autoRetain && supportsAutoRetain !== true) {
        fail(MEMORY_CODES.unavailable, 'Auto memory retention needs the cloud host runtime (dependency 1.2.2+ with cloudHost enabled).')
      }
      const value = settingsStore.update(id, { autoRetain: patch.autoRetain })
      return { settings: { autoRetain: value.autoRetain }, supported: supportsAutoRetain === true }
    },
    async refreshPages(botId) {
      const id = assertBotId(botId)
      if (settingsStore !== null) {
        let autoRetain = false
        try {
          autoRetain = settingsStore.get(id).autoRetain === true
        } catch {
          autoRetain = false
        }
        if (autoRetain) {
          fail(MEMORY_CODES.invalid, 'Auto memory is on; pages update after each chat or routine turn. Turn it off before manually updating pages.')
        }
      }
      if (typeof sendTurn !== 'function') {
        fail(MEMORY_CODES.unavailable, 'Memory pages refresh requires a wired session runner.')
      }
      await sendTurn(id, buildRefreshPagesPrompt(id))
      return { queued: true }
    },
  }
}
