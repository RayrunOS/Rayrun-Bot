/**
 * Write a tiny portable source for the Windows CI installer build.
 *
 *   node apps/rayrun-bot-desktop/installer/create-fixture.mjs <directory>
 *
 * The fixture contains only the files stage.mjs requires, so makensis can
 * compile the real script without a 1.7 GB Electron/DSH tree.
 */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CRITICAL_FILES, expectedPluginFiles } from './stage.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(here, '..')
const root = path.resolve(process.argv[2] ?? 'rayrun-installer-fixture')
const files = [
  ...CRITICAL_FILES,
  ...expectedPluginFiles().map((plugin) => plugin.path),
]
const assets = new Map([
  ['resources/app/icon.ico', path.join(appRoot, 'icon.ico')],
  ['resources/app/icon.png', path.join(appRoot, 'icon.png')],
])
const jsonFiles = new Map([
  ['resources/app/package.json', JSON.stringify({ name: 'rayrun-bot-desktop', version: '0.0.0' })],
  ['resources/app/update/config.json', JSON.stringify({ manifestUrl: 'https://updates.example/fixture.json' })],
])
for (const relative of files) {
  const full = path.join(root, relative)
  mkdirSync(path.dirname(full), { recursive: true })
  if (assets.has(relative)) copyFileSync(assets.get(relative), full)
  else if (jsonFiles.has(relative)) writeFileSync(full, jsonFiles.get(relative))
  else writeFileSync(full, 'fixture\n')
}
console.log(root)
