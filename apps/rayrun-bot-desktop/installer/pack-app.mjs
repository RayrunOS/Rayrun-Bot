/**
 * Assemble the shell's resources/app directory.
 *
 *   node apps/rayrun-bot-desktop/installer/pack-app.mjs \
 *     --source apps/rayrun-bot-desktop --out <portable>/resources/app
 *
 * Copies the shell files, the update consumer/check modules, the pinned update
 * public key, and the update manifest kernel. The kernel is copied at package
 * time; it is not duplicated in the repository.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..', '..', '..')

const APP_FILES = [
  'main.mjs',
  'preload.cjs',
  'host.mjs',
  'profile.mjs',
  'cleanup.mjs',
  'process-tree.mjs',
  'log.mjs',
  'index.html',
  'package.json',
  'uninstall-win.cmd',
  'icon.png',
  'icon.ico',
]
const UPDATE_FILES = [
  'check.mjs',
  'config.mjs',
  'config.json',
  'consumer.mjs',
  'kernel.mjs',
  'scheduler.mjs',
  'public-key.pem',
]
const KERNEL_FILE = path.join('tools', 'update-poc', 'manifest.mjs')

function fail(message) {
  throw new Error(message)
}

function copyFile(source, target) {
  if (!existsSync(source)) fail(`missing ${source}`)
  mkdirSync(path.dirname(target), { recursive: true })
  cpSync(source, target)
}

/** Copy the app shell and update runtime into `out`. */
export function packApp({ source, out, root = repoRoot } = {}) {
  if (!source || !out) fail('source and out are required.')
  const sourceDir = path.resolve(source)
  const outDir = path.resolve(out)
  if (!existsSync(sourceDir)) fail(`source ${sourceDir} does not exist.`)
  for (const file of APP_FILES) copyFile(path.join(sourceDir, file), path.join(outDir, file))
  rmSync(path.join(outDir, 'update'), { recursive: true, force: true })
  for (const file of UPDATE_FILES) {
    copyFile(path.join(sourceDir, 'update', file), path.join(outDir, 'update', file))
  }
  copyFile(path.join(root, KERNEL_FILE), path.join(outDir, 'update', 'kernel', 'manifest.mjs'))
  return { source: sourceDir, out: outDir }
}

function main() {
  let parsed
  try {
    parsed = parseArgs({
      options: { source: { type: 'string' }, out: { type: 'string' } },
      allowPositionals: false,
    })
  } catch (error) {
    console.error(error.message)
    process.exit(2)
  }
  const { source, out } = parsed.values
  if (!source || !out) {
    console.error('usage: node pack-app.mjs --source <app-dir> --out <resources/app>')
    process.exit(2)
  }
  const result = packApp({ source, out })
  console.log(JSON.stringify(result))
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(here, 'pack-app.mjs')) main()
