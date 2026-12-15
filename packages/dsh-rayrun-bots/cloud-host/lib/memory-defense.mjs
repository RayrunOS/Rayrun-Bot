/**
 * Lightweight secret/PII scan for Memory read, display and recall.
 *
 * This is a defense-in-depth redaction aid, not a write-time guarantee: the
 * bot can still write anything into its workspace. Recall paths redact matches
 * before putting memory into a prompt; host reads expose only the warning
 * kinds, never the matched values, and logs/telemetry never receive content.
 */
const PATTERNS = [
  {
    kind: 'private-key',
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  },
  { kind: 'bearer', pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi },
  { kind: 'token', pattern: /\b(?:sk|rayrun)[-_][A-Za-z0-9_-]{8,}\b/g },
  {
    kind: 'assignment',
    pattern: /\b(?:RAYRUN_TOKEN|DEEPSEEK_API_KEY|DEEPSEEK_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|API_KEY|SECRET|PASSWORD)\s*[=:]\s*\S+/gi,
  },
  { kind: 'aws-key', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  { kind: 'pii-email', pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
]

/** Scan text and return kinds plus redacted text; matched values are not returned separately. */
export function scanMemoryText(value) {
  const text = String(value ?? '')
  const kinds = new Set()
  let redacted = text
  for (const { kind, pattern } of PATTERNS) {
    const test = new RegExp(pattern.source, pattern.flags)
    if (test.test(text)) kinds.add(kind)
    redacted = redacted.replace(new RegExp(pattern.source, pattern.flags), `[redacted:${kind}]`)
  }
  const list = [...kinds].sort()
  return { flagged: list.length > 0, kinds: list, redacted }
}
