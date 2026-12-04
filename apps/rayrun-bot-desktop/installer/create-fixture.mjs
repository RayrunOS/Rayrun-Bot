/**
 * Write a tiny portable source for the Windows CI installer build.
 *
 *   node apps/rayrun-bot-desktop/installer/create-fixture.mjs <directory>
 *
 * The fixture contains only the files stage.mjs requires, so makensis can
 * compile the real script without a 1.7 GB Electron/DSH tree.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { CRITICAL_FILES, expectedPluginFiles } from './stage.mjs'

const root = path.resolve(process.argv[2] ?? 'rayrun-installer-fixture')
const files = [
  ...CRITICAL_FILES,
  ...expectedPluginFiles().map((plugin) => plugin.path),
]
for (const relative of files) {
  const full = path.join(root, relative)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, 'fixture\n')
}
console.log(root)
