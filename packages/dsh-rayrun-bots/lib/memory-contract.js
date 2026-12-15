/**
 * Shared Memory Contract v0 metadata parser.
 *
 * The implementation lives in `cloud-host/lib/` so the cloud bot host can
 * project the same module without copying it; local host modules import it
 * through this re-export.
 */
export * from '../cloud-host/lib/memory-contract.js'
