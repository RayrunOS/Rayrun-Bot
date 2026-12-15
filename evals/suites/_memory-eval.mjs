import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export const EVAL_NOW = Date.parse('2026-12-16T12:00:00Z')

export function memoryFixture(workspace, files) {
  const memoryDir = path.join(workspace, 'memory-fixture')
  mkdirSync(path.join(memoryDir, '.meta'), { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(memoryDir, name)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, content)
  }
  return memoryDir
}

export function writeReport(workspace, report, answer) {
  const library = path.join(workspace, 'library')
  mkdirSync(library, { recursive: true })
  writeFileSync(path.join(library, 'memory-report.json'), JSON.stringify(report, null, 2))
  if (answer !== undefined) writeFileSync(path.join(library, 'answer.md'), answer)
}

export function recallMetrics(result, startedAt) {
  const bytes = Buffer.byteLength(result.block ?? '', 'utf8')
  return {
    status: result.status,
    sources: result.sources ?? [],
    blockBytes: bytes,
    estimatedTokens: Math.ceil(bytes / 4),
    latencyMs: Date.now() - startedAt,
  }
}
