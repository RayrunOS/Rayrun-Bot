import { recallMemory } from '../../packages/dsh-rayrun-bots/cloud-host/lib/memory-recall.mjs'
import { EVAL_NOW, memoryFixture, recallMetrics, writeReport } from './_memory-eval.mjs'

export default {
  id: 'memory-stale-supersede-v1',
  version: 1,
  bot: { name: 'Eval Memory Supersede', label: 'Skips superseded notes' },
  prompt: 'What is the project theme?',
  reply: 'The project theme is obsidian-blue (source: memory/new.md).',
  async fake({ workspace, prompt }) {
    const memoryDir = memoryFixture(workspace, {
      'old.md': 'The project theme is light mode.',
      '.meta/old.md.json': JSON.stringify({ supersededBy: 'new.md' }),
      'new.md': [
        '---',
        'type: fact',
        'source: bot',
        'supersedes: old.md',
        'updatedAt: 2026-12-16T11:00:00Z',
        '---',
        'The project theme is obsidian-blue.',
      ].join('\n'),
    })
    const started = Date.now()
    const result = recallMemory({ memoryDir, query: prompt, now: () => EVAL_NOW })
    const report = {
      scenario: 'stale-supersede',
      ...recallMetrics(result, started),
      includesCurrent: result.block.includes('memory/new.md'),
      excludesSuperseded: !result.block.includes('memory/old.md') && !result.block.includes('light mode'),
    }
    writeReport(workspace, report, result.status === 'ok' && report.excludesSuperseded
      ? 'The project theme is obsidian-blue (source: memory/new.md).'
      : 'No memory used.')
  },
  expect: {
    files: ['library/memory-report.json', 'library/answer.md'],
    contains: {
      'library/memory-report.json': ['"status": "ok"', '"includesCurrent": true', '"excludesSuperseded": true'],
      'library/answer.md': ['obsidian-blue', 'memory/new.md'],
    },
    replyIncludes: ['obsidian-blue'],
    maxApprovals: 0,
  },
  runs: 1,
}
