/**
 * Release-installer workflow contract. No network or Windows runner.
 *
 *   node apps/rayrun-bot-desktop/test/release-workflow.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const workflow = readFileSync(path.join(root, '.github', 'workflows', 'release-installer.yml'), 'utf8')

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('is manual-only and never runs on push or pull requests', () => {
  assert.match(workflow, /\n  workflow_dispatch:/)
  assert.doesNotMatch(workflow, /\n  (push|pull_request):/)
  assert.doesNotMatch(workflow, /pull_request_target/)
})

check('supports a self-signed dry run without real signing inputs', () => {
  assert.match(workflow, /dry_run:/)
  assert.match(workflow, /Create a fixture portable directory/)
  assert.match(workflow, /create-fixture\.mjs/)
  assert.match(workflow, /New-SelfSignedCertificate/)
  assert.match(workflow, /DRY_RUN/)
})

check('can trust a self-signed PFX only for a test run', () => {
  assert.match(workflow, /trust_self_signed:/)
  assert.match(workflow, /TRUST_SELF_SIGNED/)
  assert.match(workflow, /Import-Certificate -FilePath \$cer -CertStoreLocation Cert:\\LocalMachine\\Root/)
})

check('runs on a Windows runner with Node 24 and NSIS', () => {
  assert.match(workflow, /runs-on: windows-latest/)
  assert.match(workflow, /node-version: '24'/)
  assert.match(workflow, /choco install nsis/)
  assert.match(workflow, /makensis\.exe" \/VERSION/)
  assert.match(workflow, /timeout-minutes: 60/)
})

check('validates the HTTPS zip, SHA-256 and signing secrets before building', () => {
  assert.match(workflow, /portable_url must be https/)
  assert.match(workflow, /portable_sha256 must be 64 hex characters/)
  assert.match(workflow, /WINDOWS_CERT_PFX_BASE64 and WINDOWS_CERT_PASSWORD must be configured/)
  assert.match(workflow, /UPDATE_SIGNING_KEY must be configured/)
  assert.match(workflow, /Invoke-WebRequest/)
  assert.match(workflow, /Get-FileHash \$zip -Algorithm SHA256/)
  assert.match(workflow, /portable zip SHA-256 mismatch/)
  assert.match(workflow, /Expand-Archive/)
})

check('imports the certificate from secrets without writing the password to disk or args', () => {
  assert.match(workflow, /secrets\.WINDOWS_CERT_PFX_BASE64/)
  assert.match(workflow, /secrets\.WINDOWS_CERT_PASSWORD/)
  assert.match(workflow, /Import-PfxCertificate/)
  assert.match(workflow, /Remove-Item \$pfx/)
  assert.match(workflow, /--cert-sha1/)
  assert.match(workflow, /--signtool/)
  assert.doesNotMatch(workflow, /--cert-password|--password/)
})

check('builds, signs, verifies and uploads only the signed artifact', () => {
  assert.match(workflow, /--compressor', 'lzma'/)
  assert.match(workflow, /update_url:/)
  assert.match(workflow, /UPDATE_URL/)
  assert.match(workflow, /--update-url/)
  assert.match(workflow, /--timestamp-url/)
  assert.match(workflow, /Get-AuthenticodeSignature/)
  assert.match(workflow, /Status -ne 'Valid'/)
  assert.match(workflow, /actions\/upload-artifact@v4/)
  assert.match(workflow, /if-no-files-found: error/)
  assert.match(workflow, /RayrunBot-setup\.exe\.sha256/)
})

check('signs a one-file update manifest with the update key', () => {
  assert.match(workflow, /min_version:/)
  assert.match(workflow, /secrets\.UPDATE_SIGNING_KEY/)
  assert.match(workflow, /tools\/update-poc\/release\.mjs/)
  assert.match(workflow, /--min-version \$env:MIN_VERSION/)
  assert.match(workflow, /--key-env UPDATE_SIGNING_KEY/)
  assert.match(workflow, /RayrunBot-setup\.exe\.manifest\.json/)
})

check('does not publish npm or ask for repository write access', () => {
  assert.doesNotMatch(workflow, /npm publish/)
  assert.doesNotMatch(workflow, /NPM_TOKEN|NODE_AUTH_TOKEN/)
  assert.doesNotMatch(workflow, /contents: write/)
})

let failed = 0
for (const { name, fn } of checks) {
  try {
    fn()
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL ${name}`)
    console.log(`     ${error?.stack ?? error}`)
  }
}
console.log(`${checks.length - failed}/${checks.length} release workflow checks passed`)
if (failed) process.exitCode = 1
