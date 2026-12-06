import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export default {
  id: 'file-ops-v1',
  version: 1,
  bot: { name: 'Eval File Ops', label: 'Reads and writes files' },
  prompt: 'Read the fixture note and write library/summary.md with a one-line summary.',
  reply: 'Wrote library/summary.md with the fixture summary.',
  async fake({ workspace }) {
    const library = path.join(workspace, 'library')
    mkdirSync(library, { recursive: true })
    writeFileSync(
      path.join(library, 'summary.md'),
      '# Summary\n\nThe fixture note was read and summarized.\n',
    )
  },
  expect: {
    files: ['library/summary.md'],
    contains: {
      'library/summary.md': ['# Summary', 'fixture'],
    },
    replyIncludes: ['Wrote library/summary.md'],
    maxApprovals: 0,
  },
  runs: 1,
}
