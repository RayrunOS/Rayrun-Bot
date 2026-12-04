/**
 * Read-only update check. Fetches a signed manifest and reports whether a
 * newer installer exists; it never downloads or runs the installer.
 */
import {
  compareVersions,
  parseVersion,
  validateManifest,
} from '../../../tools/update-poc/manifest.mjs'

export const MAX_MANIFEST_BYTES = 64 * 1024

function fail(message) {
  throw new Error(message)
}

/** @returns {Promise<{status, currentVersion, version, minVersion, fileName, size, signatureValid}>} */
export async function checkForUpdate({
  manifestUrl,
  publicKey,
  currentVersion,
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
  if (typeof currentVersion !== 'string' || currentVersion === '') fail('current version is required.')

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
