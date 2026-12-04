/**
 * Build the unsigned S3 NSIS prototype from a portable Rayrun Bot directory.
 *
 *   node apps/rayrun-bot-desktop/installer/build.mjs \
 *     --source /path/to/RayrunBot --out /tmp/RayrunBot-setup.exe
 *
 * This is a prototype, not a signed release. It requires NSIS 3 (`makensis`)
 * on the build machine; the checks in test/installer.mjs run without NSIS.
 */
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { buildArguments, validatePortableSource } from './stage.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const scriptPath = path.join(here, 'rayrun-bot.nsi')

function usage(message) {
  if (message) console.error(message)
  console.error('usage: node build.mjs --source <portable-dir> [--out <installer.exe>] [--version <label>] [--compressor <zlib|lzma|bzip2>] [--check]')
  process.exit(2)
}

let parsed
try {
  parsed = parseArgs({
    options: {
      source: { type: 'string' },
      out: { type: 'string' },
      version: { type: 'string' },
      compressor: { type: 'string' },
      check: { type: 'boolean', default: false },
    },
    allowPositionals: false,
  })
} catch (error) {
  usage(error.message)
}
const { values } = parsed

if (!values.source) usage('--source is required')
const outFile = path.resolve(values.out ?? 'dist/RayrunBot-setup.exe')
const version = values.version ?? '0.0.0-spike'

const plan = validatePortableSource(values.source)
console.log(`source: ${plan.source}`)
console.log(`critical files: ${plan.critical.length}`)
for (const plugin of plan.plugins) console.log(`plugin: ${plugin.name} ${plugin.version} (${plugin.size} B)`)
console.log(`out: ${outFile}`)
console.log(`version: ${version}`)

if (values.check) {
  console.log(JSON.stringify(buildArguments({
    source: plan.source,
    outFile,
    version,
    compressor: values.compressor,
    scriptPath,
  })))
  process.exit(0)
}

const makensis = process.env.MAKENSIS || (process.platform === 'win32' ? 'makensis.exe' : 'makensis')
const probe = spawnSync(makensis, [process.platform === 'win32' ? '/VERSION' : '-VERSION'], { encoding: 'utf8' })
if (probe.error || probe.status !== 0) {
  console.error(`NSIS 3 makensis was not found (${makensis}). Install NSIS and rerun, or use --check.`)
  process.exit(1)
}

mkdirSync(path.dirname(outFile), { recursive: true })
console.log(`building unsigned prototype with ${makensis}`)
const result = spawnSync(makensis, buildArguments({
  source: plan.source,
  outFile,
  version,
  compressor: values.compressor,
  scriptPath,
}), { stdio: 'inherit' })
if (result.error) {
  console.error(String(result.error.message ?? result.error))
  process.exit(1)
}
process.exit(result.status ?? 1)
