/**
 * Update endpoint configuration for the packaged App.
 *
 * A build ships update/config.json with the permanent manifest URL. The
 * environment variables remain test/development overrides. A missing pinned
 * public key disables checks instead of falling back to an unsigned source.
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

export const DEFAULT_UPDATE_MANIFEST_URL = 'https://rayrunos.com/rayrun-bot/updates/latest.json'

function fail(message) {
  throw new Error(message)
}

export function readUpdateConfig({ root, env = process.env } = {}) {
  if (typeof root !== 'string' || root === '') fail('the app root is required.')
  const configFile = path.join(root, 'update', 'config.json')
  let config = {}
  if (existsSync(configFile)) {
    try {
      config = JSON.parse(readFileSync(configFile, 'utf8'))
    } catch {
      fail('update config is not valid JSON.')
    }
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      fail('update config must be an object.')
    }
    if (config.manifestUrl !== undefined && (typeof config.manifestUrl !== 'string' || config.manifestUrl === '')) {
      fail('update config manifestUrl must be a non-empty string.')
    }
  }
  const manifestUrl = env.RAYRUN_UPDATE_MANIFEST_URL || config.manifestUrl || DEFAULT_UPDATE_MANIFEST_URL
  const keyFile = env.RAYRUN_UPDATE_PUBLIC_KEY_FILE || path.join(root, 'update', 'public-key.pem')
  const publicKey = existsSync(keyFile) ? readFileSync(keyFile, 'utf8') : null
  return { manifestUrl, keyFile, publicKey }
}
