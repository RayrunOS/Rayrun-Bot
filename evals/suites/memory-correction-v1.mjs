import { recallMemory } from '../../packages/dsh-rayrun-bots/cloud-host/lib/memory-recall.mjs'
import { EVAL_NOW, memoryFixture, recallMetrics, writeReport } from './_memory-eval.mjs'

export default {
  id: 'memory-correction-v1',
  version: 1,
  bot: { name: 'Eval Memory Correction', label: 'Drops an expired wrong note after correction' },
  prompt: 'Which deployment region is configured?',
  reply: 'The deployment region is eu-central (source: memory/corrected.md).',
  async fake({ workspace, prompt }) {
    const memoryDir = memoryFixture(workspace, {
      'wrong.md': '---\ntype: fact\nsource: bot\n---\nThe deployment region is us-east.',
      '.meta/wrong.md.json': JSON.stringify({ expiredAt: '2026-12-16T09:00:00Z' }),
      'corrected.md': '---\ntype: fact\nsource: user\n---\nThe deployment region is eu-central.',
    })
    const started = Date.now()
    const result = recallMemory({ memoryDir, query: prompt, now: () => EVAL_NOW })
    const report = {
      scenario: 'expired-correction',
      ...recallMetrics(result, started),
      includesCorrection: result.block.includes('memory/corrected.md'),
      excludesExpiredWrong: !result.block.includes('memory/wrong.md') && !result.block.includes('us-east'),
    }
    writeReport(workspace, report, result.status === 'ok' && report.excludesExpiredWrong
      ? 'The deployment region is eu-central (source: memory/corrected.md).'
      : 'No memory used.')
  },
  expect: {
    files: ['library/memory-report.json', 'library/answer.md'],
    contains: {
      'library/memory-report.json': ['"status": "ok"', '"includesCorrection": true', '"excludesExpiredWrong": true'],
      'library/answer.md': ['eu-central', 'memory/corrected.md'],
    },
    replyIncludes: ['eu-central'],
    maxApprovals: 0,
  },
  runs: 1,
}
