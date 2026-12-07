/**
 * UI smoke CI launcher contract. No browser, network, or Rayrun token.
 *
 *   node tools/ui-smoke/test/workflow.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const workflow = readFileSync(path.join(root, '.github/workflows/checks.yml'), 'utf8')
const readme = readFileSync(path.join(root, 'tools/ui-smoke/README.md'), 'utf8')
const smoke = readFileSync(path.join(root, 'tools/ui-smoke/run.mjs'), 'utf8')

const start = workflow.indexOf('\n  ui-smoke:')
assert.notEqual(start, -1, 'missing ui-smoke job')
const rest = workflow.slice(start + 1)
const end = rest.search(/\n  [a-z][a-z0-9-]*:\n/)
const job = end === -1 ? rest : rest.slice(0, end)

assert.match(job, /runs-on: ubuntu-latest/, 'UI smoke must run on a Linux runner')
assert.match(job, /node-version: '24'/, 'UI smoke must pin Node 24')
assert.match(job, /@deepseek-ai\/dsh@0\.2\.2-rc\.5/, 'UI smoke must pin the tested DSH')
assert.match(job, /dsh plugin --profile web add/, 'UI smoke must install the checkout plugin')
assert.match(job, /dsh-rayrun-computer@1\.3\.2/, 'UI smoke must install the pinned dependency')
assert.match(job, /dsh --profile web --no-open --host 127\.0\.0\.1 --port 7080/, 'UI smoke must serve a local dsh web')
assert.match(job, /--remote-debugging-port=9222/, 'UI smoke must expose Chrome CDP')
assert.match(job, /nohup dsh --profile web/, 'the DSH server must outlive its shell step')
assert.match(job, /pkill -f '\[d\]sh --profile web/, 'the launcher must stop a lingering DSH server')
assert.match(job, /tools\/ui-smoke\/run\.mjs/, 'UI smoke must run the attach tool')
assert.match(job, /\?shell=app&setup=1/, 'UI smoke must exercise the App shell marker')
assert.match(job, /umask 077/, 'the tokenized launch URL must be written privately')
assert.match(job, /REDACTED/, 'launch token query values must be redacted before upload')
assert.match(job, /token%3D/, 'encoded launch tokens must be redacted too')
assert.match(job, /"token"/, 'JSON launch tokens must be redacted too')
assert.match(job, /authentication did not leave the DSH launch URL/, 'authentication must fail closed on timeout')
assert.match(job, /the Bots page did not load with \?shell=app/, 'navigation must fail closed on timeout')
assert.match(job, /the Bots frame did not render/, 'the launcher must wait for the rendered Bots frame')
assert.match(job, /if: always\(\)/, 'servers and logs must be cleaned up on failure')
assert.match(job, /if: failure\(\)/, 'screenshots and logs must be uploaded on failure')
assert.match(job, /upload-artifact@v4/, 'UI smoke evidence must be uploadable')
assert.doesNotMatch(job, /secrets\./, 'UI smoke must not receive repository secrets')
assert.doesNotMatch(job, /RAYRUN_TOKEN/, 'UI smoke must not use a Rayrun token')
assert.doesNotMatch(job, /pull_request_target/, 'UI smoke must not use pull_request_target')
assert.doesNotMatch(job, /(?:cat|echo) .*dsh-url/, 'the launcher must not print the tokenized URL')
assert.match(readme, /CI launcher/, 'the UI smoke README must document the launcher')
assert.match(smoke, /Emulation\.setDeviceMetricsOverride/, 'the smoke must pin a viewport')
assert.match(smoke, /width: 1400/, 'the smoke viewport width must stay pinned')
assert.match(smoke, /height: 1000/, 'the smoke viewport height must stay pinned')
assert.match(smoke, /catch \(error\)[\s\S]{0,400}screenshot\(/, 'a failed check must leave a screenshot')
assert.ok(smoke.includes("startsWith('about:')"), 'the smoke must prefer the navigated page target')
assert.match(smoke, /computer=paused/, 'the smoke must cover the paused computer state')
assert.match(smoke, /data-computer="paused"/, 'the paused check must assert the paused notice')

console.log('ui smoke workflow contract ok')
