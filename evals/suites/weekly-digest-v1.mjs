import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export default {
  id: 'weekly-digest-v1',
  version: 1,
  bot: { name: 'Eval Weekly Digest', label: 'Writes a weekly digest' },
  prompt: 'Write library/digest.md with Highlights, Risks and Next steps. Cite PR #12.',
  reply: 'Wrote library/digest.md with all three sections.',
  async fake({ workspace }) {
    const library = path.join(workspace, 'library')
    mkdirSync(library, { recursive: true })
    writeFileSync(
      path.join(library, 'digest.md'),
      [
        '# Weekly digest',
        '',
        '## Highlights',
        '- PR #12 landed the fixture parser.',
        '',
        '## Risks',
        '- None from the fixture.',
        '',
        '## Next steps',
        '- Add a held-out fixture.',
        '',
      ].join('\n'),
    )
  },
  expect: {
    files: ['library/digest.md'],
    contains: {
      'library/digest.md': ['## Highlights', '## Risks', '## Next steps', 'PR #12'],
    },
    replyIncludes: ['Wrote library/digest.md'],
    maxApprovals: 0,
  },
  runs: 1,
}
