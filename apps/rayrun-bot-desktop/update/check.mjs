/**
 * Read-only update check. Fetches a signed manifest and reports whether a
 * newer installer exists; it never downloads or runs the installer.
 */
import {
  compareVersions,
  parseVersion,
  validateManifest,
} from './kernel.mjs'

export const MAX_MANIFEST_BYTES = 64 * 1024

/** Human-readable installer size for the update dialog. */
export function formatSize(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) return 'size unknown'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}

function fail(message) {
  throw new Error(message)
}

/** Fetch, size-limit, parse and signature-check a manifest. */
export async function fetchManifest({
  manifestUrl,
  publicKey,
  fetchImpl = fetch,
  app = 'rayrun-bot',
}) {
  let parsedUrl
  try {
    parsedUrl = new URL(manifestUrl)
  } catch {
    fail('update manifest URL is invalid.')
  }
  if (parsedUrl.protocol !== 'https:') fail('update manifest URL must be https.')
  if (!publicKey) fail('a pinned update public key is required.')

  const response = await fetchImpl(parsedUrl)
  if (!response?.ok) fail(`update manifest fetch failed (${response?.status ?? 'no response'}).`)
  const text = await response.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_MANIFEST_BYTES) fail('update manifest is too large.')
  let manifest
  try {
    manifest = JSON.parse(text)
  } catch {
    fail('update manifest is not valid JSON.')
  }
  validateManifest(manifest, { app, publicKey })
  if (manifest.files.length !== 1) fail('an installer manifest must contain exactly one file.')
  return manifest
}

/** Describe an already fetched and validated manifest against the installed version. */
export function describeUpdate(manifest, { currentVersion, app = 'rayrun-bot' }) {
  if (typeof currentVersion !== 'string' || currentVersion === '') fail('current version is required.')
  if (!manifest || manifest.app !== app) fail(`manifest is not for ${app}.`)
  if (!Array.isArray(manifest.files) || manifest.files.length !== 1) {
    fail('an installer manifest must contain exactly one file.')
  }
  const current = parseVersion(currentVersion)
  const target = parseVersion(manifest.version)
  const minimum = parseVersion(manifest.minVersion)
  const newer = compareVersions(target, current) > 0
  const required = compareVersions(current, minimum) < 0
  const file = manifest.files[0]
  return {
    status: required ? 'required' : newer ? 'available' : 'up-to-date',
    currentVersion,
    version: manifest.version,
    minVersion: manifest.minVersion,
    fileName: file.path,
    size: Number.isSafeInteger(file.size) && file.size >= 0 ? file.size : null,
    signatureValid: true,
  }
}

/** @returns {Promise<{status, currentVersion, version, minVersion, fileName, size, signatureValid}>} */
export async function checkForUpdate({
  manifestUrl,
  publicKey,
  currentVersion,
  fetchImpl = fetch,
  app = 'rayrun-bot',
}) {
  const manifest = await fetchManifest({ manifestUrl, publicKey, fetchImpl, app })
  return describeUpdate(manifest, { currentVersion, app })
}
