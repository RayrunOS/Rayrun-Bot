/**
 * Relative Markdown link checks. No network, no framework.
 *
 *   node tools/check-docs/test/links.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const SKIP = new Set(['.git', 'node_modules', 'dist', 'build', '.claude'])
const files = []

function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (entry.isFile() && entry.name.endsWith('.md')) files.push(full)
  }
}

walk(root)

const broken = []
for (const file of files) {
  const text = readFileSync(file, 'utf8')
  for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
    const target = match[1].trim().replace(/\s+"[^"]*"$/, '')
    if (/^(https?:|#|mailto:)/.test(target)) continue
    const relative = target.split('#')[0].split('?')[0]
    if (!relative) continue
    if (!path.resolve(path.dirname(file), relative).startsWith(`${root}${path.sep}`)) {
      broken.push(`${path.relative(root, file)} -> ${target} (outside repository)`)
      continue
    }
    if (!existsSync(path.resolve(path.dirname(file), relative))) {
      broken.push(`${path.relative(root, file)} -> ${target}`)
    }
  }
}

assert.deepEqual(broken, [], `broken relative Markdown links:\n${broken.join('\n')}`)
console.log(`docs links ok (${files.length} Markdown files)`)
