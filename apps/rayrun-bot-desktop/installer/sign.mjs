/**
 * Windows code-signing hook for the installer prototype.
 *
 * The certificate is expected in the current user's certificate store; this
 * module never takes a password on the command line. `signtool sign` and
 * `signtool verify` both fail closed.
 */
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const THUMBPRINT = /^[0-9A-Fa-f]{40}$/

export function buildSignArguments({ file, thumbprint, timestampUrl }) {
  if (typeof file !== 'string' || file.trim() === '') throw new Error('installer file is required.')
  const thumb = String(thumbprint ?? '').replace(/\s+/g, '')
  if (!THUMBPRINT.test(thumb)) throw new Error('certificate thumbprint must be 40 hex characters.')
  const args = ['sign', '/sha1', thumb, '/fd', 'SHA256']
  if (timestampUrl !== undefined && timestampUrl !== '') {
    let parsed
    try {
      parsed = new URL(timestampUrl)
    } catch {
      throw new Error('timestamp URL is invalid.')
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('timestamp URL must be http(s).')
    }
    args.push('/tr', timestampUrl, '/td', 'SHA256')
  }
  args.push(file)
  return args
}

export function buildVerifyArguments(file) {
  return ['verify', '/pa', '/all', file]
}

function outputOf(result) {
  return String(result?.stderr ?? result?.stdout ?? '').trim().slice(-500)
}

/** Sign and verify one installer; throws if either step fails. */
export function signInstaller({
  file,
  signtool = 'signtool',
  thumbprint,
  timestampUrl,
  run = spawnSync,
}) {
  if (!existsSync(file)) throw new Error(`installer ${file} does not exist.`)
  const sign = run(signtool, buildSignArguments({ file, thumbprint, timestampUrl }), { encoding: 'utf8' })
  if (sign.error) throw new Error(`signtool could not run: ${sign.error.message}`)
  if (sign.status !== 0) throw new Error(`signtool sign failed (${sign.status}): ${outputOf(sign)}`)
  const verify = run(signtool, buildVerifyArguments(file), { encoding: 'utf8' })
  if (verify.error) throw new Error(`signtool could not run: ${verify.error.message}`)
  if (verify.status !== 0) throw new Error(`signtool verify failed (${verify.status}): ${outputOf(verify)}`)
  return { signed: true, verified: true }
}
