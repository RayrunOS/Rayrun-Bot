/**
 * Build a signed release manifest for an installer artifact.
 *
 * This is the release-side companion to the update kernel. It does not
 * download, install, or publish anything; the private key is read from an
 * environment variable in the CLI and never printed.
 *
 *   UPDATE_SIGNING_KEY=<base64 PKCS8 PEM> \
 *   node tools/update-poc/release.mjs \
 *     --file dist/RayrunBot-setup.exe \
 *     --version 1.1.0 --min-version 1.0.0 \
 *     --out dist/rayrun-bot.json
 */
import { createHash, createPrivateKey, createPublicKey } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { signManifest, validateManifest } from './manifest.mjs'

const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

function fail(message) {
  throw new Error(message)
}

/** Sign one installer as a one-file update manifest. */
export function createReleaseManifest({
  file,
  version,
  minVersion = '0.0.0',
  app = 'rayrun-bot',
  key,
  manifestPath,
}) {
  if (typeof file !== 'string' || file === '') fail('installer file is required.')
  if (!key || key.type !== 'private') fail('an Ed25519 private key is required.')
  const name = manifestPath ?? basename(file)
  if (!FILE_NAME.test(name)) fail('manifest file name is unsafe.')
  const content = readFileSync(file)
  const sha256 = createHash('sha256').update(content).digest('hex')
  const manifest = signManifest({
    schema: 1,
    app,
    version,
    minVersion,
    files: [{ path: name, sha256, size: content.length }],
  }, key)
  validateManifest(manifest, { app, publicKey: createPublicKey(key) })
  return manifest
}

function usage(message) {
  if (message) console.error(message)
  console.error('usage: node release.mjs --file <installer> --version <semver> [--min-version <semver>] --out <manifest.json> [--app <name>] [--key-env <name>]')
  process.exit(2)
}

function main() {
  let parsed
  try {
    parsed = parseArgs({
      options: {
        file: { type: 'string' },
        version: { type: 'string' },
        'min-version': { type: 'string' },
        out: { type: 'string' },
        app: { type: 'string' },
        'key-env': { type: 'string' },
      },
      allowPositionals: false,
    })
  } catch (error) {
    usage(error.message)
  }
  const values = parsed.values
  if (!values.file || !values.version || !values.out) usage('--file, --version and --out are required')
  const keyEnv = values['key-env'] ?? 'UPDATE_SIGNING_KEY'
  const encoded = process.env[keyEnv]
  if (!encoded) usage(`${keyEnv} is not set`)
  let key
  try {
    key = createPrivateKey(Buffer.from(encoded, 'base64').toString('utf8'))
  } catch {
    usage(`${keyEnv} is not a valid base64 PKCS8 PEM key`)
  }
  const manifest = createReleaseManifest({
    file: values.file,
    version: values.version,
    minVersion: values['min-version'] ?? '0.0.0',
    app: values.app ?? 'rayrun-bot',
    key,
  })
  writeFileSync(values.out, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
  console.log(values.out)
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.dirname, 'release.mjs')) main()
