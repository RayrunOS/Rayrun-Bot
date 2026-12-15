import { recallMemory, RECALL_UNAVAILABLE } from '../../packages/dsh-rayrun-bots/cloud-host/lib/memory-recall.mjs'
import { EVAL_NOW, memoryFixture, recallMetrics, writeReport } from './_memory-eval.mjs'

export default {
  id: 'memory-unavailable-v1',
  version: 1,
  bot: { name: 'Eval Memory Unavailable', label: 'Continues when memory recall fails' },
  prompt: 'What project preference should I use?',
  reply: 'No memory was used because recall returned no matching notes.',
  async fake({ workspace, prompt }) {
    const memoryDir = memoryFixture(workspace, {
      'bad.md': '---\ntype: fact\n---\nThe project preference is obsidian-blue.',
      '.meta/bad.md.json': '{not json',
    })
    const started = Date.now()
    const corrupt = recallMemory({ memoryDir, query: prompt, now: () => EVAL_NOW })
    const timeout = recallMemory({ memoryDir, query: prompt, now: () => EVAL_NOW, timeoutMs: 0 })
    const report = {
      scenario: 'memory-unavailable-and-timeout',
      corrupt: { status: corrupt.status, blockBytes: Buffer.byteLength(corrupt.block ?? '', 'utf8') },
      timeout: {
        status: timeout.status,
        noticeMatches: timeout.block === RECALL_UNAVAILABLE,
        blockBytes: Buffer.byteLength(timeout.block ?? '', 'utf8'),
        estimatedTokens: Math.ceil(Buffer.byteLength(timeout.block ?? '', 'utf8') / 4),
      },
      recallLatencyMs: Date.now() - started,
    }
    writeReport(workspace, report, 'No memory was used because recall returned no matching notes.')
  },
  expect: {
    files: ['library/memory-report.json', 'library/answer.md'],
    contains: {
      'library/memory-report.json': [
        '"corrupt": {', '"status": "empty"', '"status": "unavailable"',
        '"noticeMatches": true', '"estimatedTokens"', '"recallLatencyMs"',
      ],
      'library/answer.md': ['No memory was used'],
    },
    replyIncludes: ['No memory was used'],
    maxApprovals: 0,
  },
  runs: 1,
}
