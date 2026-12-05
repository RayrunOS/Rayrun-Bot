/**
 * Resolve the update manifest kernel.
 *
 * The checkout uses tools/update-poc; a packaged app gets a copy at
 * update/kernel/manifest.mjs from pack-app.mjs. Any error other than a missing
 * module is rethrown so a broken checkout does not silently fall back.
 */
let kernel
try {
  kernel = await import('../../../tools/update-poc/manifest.mjs')
} catch (error) {
  if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error
  kernel = await import('./kernel/manifest.mjs')
}

export const { compareVersions, parseVersion, validateManifest } = kernel
