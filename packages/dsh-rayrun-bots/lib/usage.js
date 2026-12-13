/**
 * Token usage normalization for persisted bot transcripts.
 *
 * DSH reports disjoint input/output counts and optional cache counts.
 * `totalTokens` may be absent; when it is present it is authoritative.
 * Usage is display-only, so unknown fields are dropped and malformed records
 * are ignored rather than failing a turn.
 */
const REQUIRED = Object.freeze(['inputTokens', 'outputTokens'])
const OPTIONAL = Object.freeze(['totalTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'])

function count(value) {
  return Number.isSafeInteger(value) && value >= 0
}

/** Return a clean usage object, or null when required counts are missing. */
export function normalizeUsage(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  if (!REQUIRED.every((key) => count(value[key]))) return null
  const usage = {}
  for (const key of [...REQUIRED, ...OPTIONAL]) {
    if (value[key] === undefined) continue
    if (!count(value[key])) return null
    usage[key] = value[key]
  }
  return usage
}

/** Total tokens for display; reasoning is already included in outputTokens. */
export function usageTotal(value) {
  const usage = normalizeUsage(value)
  if (usage === null) return 0
  if (Number.isSafeInteger(usage.totalTokens)) return usage.totalTokens
  return usage.inputTokens + usage.outputTokens
    + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
}
