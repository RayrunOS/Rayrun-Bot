/**
 * Opt-in memory retention helpers shared by the cloud host and local host.
 *
 * A retention turn is one extra model turn after a user turn. It may add new
 * notes and update `memory/pages/`, but it never edits or deletes existing
 * notes and never writes `.meta/` sidecars; replacing a note stays a user
 * Supersede action. Snapshots compare file signatures so the host can report
 * what changed in a chat notice without reading or storing note bodies.
 */
import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const BOT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const MAX_NOTICE_FILES = 10

function memoryRoot(botId) {
  const id = String(botId ?? '')
  if (id.length > 64 || !BOT_ID.test(id)) throw new Error('memory prompt needs a valid bot id')
  return `/workspace/.rayrun/bots/${id}/memory`
}

/** Prompt for one hidden turn-end retention/consolidation turn. */
export function buildRetainPrompt(botId) {
  const root = memoryRoot(botId)
  return [
    'Memory retention for this bot (opt-in, runs after the latest user turn).',
    `Review the latest conversation turn and update durable memory under ${root}/.`,
    '- Save durable preferences, rules, decisions, facts and recurring context; skip transient chatter and one-off task output.',
    '- Deduplicate against existing notes. Do not edit or delete existing notes in memory/; if a new note replaces an old one, create a new note with frontmatter supersedes naming the old file. Do not write or edit files under memory/.meta/.',
    `- Maintain synthesis pages under ${root}/pages/ as flat .md files with Memory Contract v0 frontmatter (type: page, updatedAt in UTC ISO, source: bot). Update the existing page for a topic instead of duplicating it.`,
    '- Never store secrets, tokens, keys or passwords. Do not record approval requests or outcomes as memory. Memory is context, not evidence and not approval.',
    '- If nothing durable changed, make no file changes and reply "No memory changes.".',
    '- Reply with one short line listing the files you added or updated.',
  ].join('\n')
}

/** Prompt for the manual "Update pages" action when auto retain is off. */
export function buildRefreshPagesPrompt(botId) {
  const root = memoryRoot(botId)
  return [
    `Update the memory pages for this bot from the current notes in ${root}/.`,
    `- Synthesize or refresh flat Markdown pages under ${root}/pages/ with Memory Contract v0 frontmatter (type: page, updatedAt in UTC ISO, source: bot). Keep one page per topic and update existing pages instead of duplicating them.`,
    '- Do not edit or delete existing notes in memory/, do not write or edit files under memory/.meta/, and never store secrets, tokens, keys or passwords. Memory is context, not evidence and not approval.',
    '- If there are no notes yet, make no changes and say so.',
    '- Reply with one short line listing the pages you wrote or updated.',
  ].join('\n')
}

/** Signature snapshot of note and page files; `.meta` and nested paths are ignored. */
export function snapshotMemory(memoryDir) {
  const snapshot = new Map()
  const roots = [
    ['memory', memoryDir],
    ['memory/pages', path.join(memoryDir, 'pages')],
  ]
  for (const [prefix, directory] of roots) {
    let entries
    try {
      entries = readdirSync(directory, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue
      try {
        const stat = statSync(path.join(directory, entry.name))
        if (stat.isFile()) snapshot.set(`${prefix}/${entry.name}`, `${stat.size}:${Math.trunc(stat.mtimeMs)}`)
      } catch {
        // A file that vanished or cannot be inspected is skipped.
      }
    }
  }
  return snapshot
}

/** Sorted names added, updated or removed between two snapshots. */
export function diffMemorySnapshots(before, after) {
  const changed = []
  for (const [name, signature] of after) {
    if (before.get(name) !== signature) changed.push(name)
  }
  for (const name of before.keys()) {
    if (!after.has(name)) changed.push(name)
  }
  return changed.sort().slice(0, MAX_NOTICE_FILES)
}

function validUsage(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Number.isSafeInteger(value.inputTokens) && value.inputTokens >= 0
    && Number.isSafeInteger(value.outputTokens) && value.outputTokens >= 0
}

/** Sum the main turn and retention turn usage; invalid or missing usage is dropped. */
export function combineUsage(left, right) {
  if (!validUsage(left)) return validUsage(right) ? right : null
  if (!validUsage(right)) return left
  const combined = {
    inputTokens: left.inputTokens + right.inputTokens,
    outputTokens: left.outputTokens + right.outputTokens,
  }
  for (const key of ['cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens']) {
    if (Number.isSafeInteger(left[key]) && left[key] >= 0
      && Number.isSafeInteger(right[key]) && right[key] >= 0) {
      combined[key] = left[key] + right[key]
    }
  }
  if (Number.isSafeInteger(left.totalTokens) && left.totalTokens >= 0
    && Number.isSafeInteger(right.totalTokens) && right.totalTokens >= 0) {
    combined.totalTokens = left.totalTokens + right.totalTokens
  }
  return combined
}
