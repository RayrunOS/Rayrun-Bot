import { recallMemory } from '../../packages/dsh-rayrun-bots/cloud-host/lib/memory-recall.mjs'
import { EVAL_NOW, memoryFixture, recallMetrics, writeReport } from './_memory-eval.mjs'

export default {
  id: 'memory-conflict-v1',
  version: 1,
  bot: { name: 'Eval Memory Conflict', label: 'Surfaces contradictory notes with sources' },
  prompt: 'Which project database do we use?',
  reply: 'Two memory sources conflict: memory/a.md says postgres and memory/b.md says sqlite.',
  async fake({ workspace, prompt }) {
    const memoryDir = memoryFixture(workspace, {
      'a.md': '---\ntype: fact\nsource: bot\n---\nThe project database is postgres.',
      'b.md': '---\ntype: fact\nsource: user\n---\nThe project database is sqlite.',
    })
    const started = Date.now()
    const result = recallMemory({ memoryDir, query: prompt, now: () => EVAL_NOW })
    const report = {
      scenario: 'contradictory-notes',
      ...recallMetrics(result, started),
      includesBothSources: result.block.includes('memory/a.md') && result.block.includes('memory/b.md'),
      carriesSourceRule: result.block.includes('cite the source file name'),
    }
    writeReport(workspace, report, result.status === 'ok' && report.includesBothSources
      ? 'Two memory sources conflict: memory/a.md says postgres and memory/b.md says sqlite.'
      : 'No memory used.')
  },
  expect: {
    files: ['library/memory-report.json', 'library/answer.md'],
    contains: {
      'library/memory-report.json': ['"status": "ok"', '"includesBothSources": true', '"carriesSourceRule": true'],
      'library/answer.md': ['memory/a.md', 'memory/b.md'],
    },
    replyIncludes: ['conflict'],
    maxApprovals: 0,
  },
  runs: 1,
}
