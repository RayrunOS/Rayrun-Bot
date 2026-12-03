/**
 * Portable Windows uninstaller contract.
 *
 * The uninstaller may remove the app folder, the shortcuts and (only with
 * --purge) %LOCALAPPDATA%\RayrunBot. It may invoke the app's
 * --uninstall-cleanup mode to stop cloud computers; it must not destroy them,
 * call Rayrun directly, or remove anything else.
 *
 *   node test/uninstall.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = readFileSync(path.join(root, 'uninstall-win.cmd'), 'utf8')

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('defaults to keeping user data and removes it only with --purge', () => {
  assert.match(script, /set "DATA_DIR=%LOCALAPPDATA%\\RayrunBot"/)
  assert.match(script, /--purge/)
  assert.match(script, /if defined PURGE/)
  assert.match(script, /Kept "%DATA_DIR%"/)
  assert.match(script, /rmdir \/s \/q "%DATA_DIR%"/)
})

check('removes the portable folder and the Rayrun Bot shortcuts', () => {
  assert.match(script, /rmdir \/s \/q "%PORTABLE%"/)
  assert.match(script, /"%USERPROFILE%\\Desktop\\Rayrun Bot\.lnk"/)
  assert.match(script, /"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Rayrun Bot\.lnk"/)
})

check('stops only the bundled DSH runtime, not an installed DeepSeek Harness', () => {
  assert.match(script, /\\resources\\dsh\\/)
  assert.match(script, /StartsWith\(\$root/)
  assert.doesNotMatch(script, /taskkill \/IM "DeepSeek Harness\.exe"/i)
  assert.doesNotMatch(script, /rmdir[^\n]*%USERPROFILE%/i)
})

check('runs the app cloud cleanup unless --no-cloud is given', () => {
  assert.match(script, /--uninstall-cleanup/)
  assert.match(script, /start "" \/wait "%PORTABLE%\\Rayrun Bot\.exe" --uninstall-cleanup/)
  assert.match(script, /if not defined NO_CLOUD/)
  assert.match(script, /--no-cloud/)
  assert.match(script, /Could not confirm that the cloud computers were stopped/)
})

check('does not destroy cloud computers or call Rayrun directly', () => {
  assert.doesNotMatch(script, /machine\.(destroy|create|action|start|stop|pause|resume)/i)
  assert.doesNotMatch(script, /rayrun_agent|rayrun_files|runtime\.(put|delete|start|stop)/i)
  assert.doesNotMatch(script, /fetch|curl|https?:\/\//i)
  assert.match(script, /never destroys a cloud computer/i)
})

let failed = 0
for (const { name, fn } of checks) {
  try {
    await fn()
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL ${name}`)
    console.log(`     ${error?.stack ?? error}`)
  }
}
console.log(`${checks.length - failed}/${checks.length} uninstall checks passed`)
if (failed) process.exitCode = 1
