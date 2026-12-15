/**
 * Shared Memory secret/PII scan.
 *
 * The implementation lives in `cloud-host/lib/` so the cloud bot host can
 * project the same module; local host modules import it through this re-export.
 */
export * from '../cloud-host/lib/memory-defense.mjs'
