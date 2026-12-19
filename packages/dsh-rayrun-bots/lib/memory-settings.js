/**
 * Per-bot memory settings: user intent for automatic memory retention.
 *
 * Stored apart from `bot.json` (like routines) so toggling the setting never
 * bumps the bot definition revision. The default is off; a missing file is an
 * explicit off, while a corrupt file fails closed.
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { assertBotId } from './bot-schema.js'
import { ERROR_CODES } from './errors.js'
import { writeJsonAtomic } from './local-store.js'

export const MEMORY_SETTINGS_SCHEMA_VERSION = 1

function fail(code, message) {
  const error = new Error(message)
  error.code = code
  throw error
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function openMemorySettingsStore(stateRoot) {
  const root = path.resolve(stateRoot)

  function botDirectory(id) {
    return path.join(root, 'bots', assertBotId(id))
  }

  function fileFor(id) {
    return path.join(botDirectory(id), 'memory-settings.json')
  }

  function assertBot(id) {
    const botId = assertBotId(id)
    if (!existsSync(path.join(botDirectory(botId), 'bot.json'))) {
      const error = new Error(`Unknown bot: ${botId}.`)
      error.code = ERROR_CODES.botUnknown
      throw error
    }
    return botId
  }

  function validate(botId, value) {
    if (!isObject(value)) fail(ERROR_CODES.memoryInvalid, `memory-settings.json for ${botId} is invalid.`)
    for (const key of Object.keys(value)) {
      if (!['schema', 'botId', 'autoRetain'].includes(key)) {
        fail(ERROR_CODES.memoryInvalid, `Unknown memory settings field: ${key}.`)
      }
    }
    if (value.schema !== MEMORY_SETTINGS_SCHEMA_VERSION) {
      fail(ERROR_CODES.memoryInvalid, 'Unsupported memory settings schema.')
    }
    if (value.botId !== botId) {
      fail(ERROR_CODES.memoryInvalid, 'memory-settings.json belongs to a different bot.')
    }
    if (typeof value.autoRetain !== 'boolean') {
      fail(ERROR_CODES.memoryInvalid, 'autoRetain must be a boolean.')
    }
    return { schema: MEMORY_SETTINGS_SCHEMA_VERSION, botId, autoRetain: value.autoRetain }
  }

  function load(botId) {
    let text
    try {
      text = readFileSync(fileFor(botId), 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') {
        return { schema: MEMORY_SETTINGS_SCHEMA_VERSION, botId, autoRetain: false }
      }
      fail(ERROR_CODES.memoryUnavailable, `Could not read memory-settings.json for ${botId}.`)
    }
    let value
    try {
      value = JSON.parse(text)
    } catch {
      fail(ERROR_CODES.memoryInvalid, `memory-settings.json for ${botId} is not valid JSON.`)
    }
    return validate(botId, value)
  }

  return {
    get(botId) {
      return load(assertBot(botId))
    },
    update(botId, patch) {
      const id = assertBot(botId)
      if (!isObject(patch)) fail(ERROR_CODES.memoryInvalid, 'Memory settings must be an object.')
      for (const key of Object.keys(patch)) {
        if (key !== 'autoRetain') fail(ERROR_CODES.memoryInvalid, `Unknown memory setting: ${key}.`)
      }
      if (typeof patch.autoRetain !== 'boolean') {
        fail(ERROR_CODES.memoryInvalid, 'autoRetain must be a boolean.')
      }
      const next = { schema: MEMORY_SETTINGS_SCHEMA_VERSION, botId: id, autoRetain: patch.autoRetain }
      writeJsonAtomic(fileFor(id), next)
      return next
    },
  }
}
