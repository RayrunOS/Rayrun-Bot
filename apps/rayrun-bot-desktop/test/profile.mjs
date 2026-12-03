/**
 * Managed DSH home checks.
 *
 * A fake `dsh` records its arguments and writes the profile manifest, so the
 * shell's install/overlay path runs without a DSH install or network.
 *
 *   node test/profile.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { MANAGED_PATCH, MANAGED_PLUGINS, ensureManagedProfile, findDshCommand, managedPaths, profileHasPlugins } from '../profile.mjs'
import { fakeDsh } from './helpers/fake-dsh.mjs'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []

function setup(mode = 'ok') {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-shell-profile-'))
  roots.push(root)
  return { root, ...fakeDsh(root, mode) }
}

check('fresh home installs the pinned plugins and writes the managed overlay', async () => {
  const { root, fake, env, calls } = setup()
  const logs = []
  const result = await ensureManagedProfile({ shellRoot: root, command: fake, env, log: (...parts) => logs.push(parts.join(' ')) })
  assert.equal(result.firstRun, true)
  assert.deepEqual(result, { ...managedPaths(root), firstRun: true })
  const installed = calls()
  assert.equal(installed.length, 1)
  assert.deepEqual(installed[0].argv, ['plugin', '--profile', 'web', 'add', ...MANAGED_PLUGINS])
  assert.equal(installed[0].dshHome, path.join(root, 'dsh-home'))
  const manifest = JSON.parse(readFileSync(path.join(root, 'dsh-home', 'profiles', 'web', 'package.json'), 'utf8'))
  assert.equal(manifest.dependencies['dsh-rayrun-computer'], '1.3.2')
  assert.equal(manifest.dependencies['dsh-rayrun-bots'], '0.1.1-alpha.6')
  assert.equal(readFileSync(result.patchFile, 'utf8'), MANAGED_PATCH)
  assert.match(MANAGED_PATCH, /id: ui-settings-models/)
  assert.match(MANAGED_PATCH, /credentialOnboarding: false/)
  assert.ok(logs.some((line) => line.includes('managed DSH home ready')))
  assert.ok(profileHasPlugins(result.dshHome))
})

check('an existing pinned profile is reused without an install', async () => {
  const { root, fake, env, calls } = setup()
  const first = await ensureManagedProfile({ shellRoot: root, command: fake, env })
  writeFileSync(first.patchFile, 'stale')
  const second = await ensureManagedProfile({ shellRoot: root, command: fake, env })
  assert.equal(second.firstRun, false)
  assert.equal(calls().length, 1)
  assert.equal(readFileSync(second.patchFile, 'utf8'), MANAGED_PATCH)
})

check('a different plugin version triggers a reinstall', async () => {
  const { root, fake, env, calls } = setup()
  await ensureManagedProfile({ shellRoot: root, command: fake, env })
  const profile = path.join(root, 'dsh-home', 'profiles', 'web')
  const manifest = JSON.parse(readFileSync(path.join(profile, 'package.json'), 'utf8'))
  manifest.dependencies['dsh-rayrun-bots'] = '0.1.0'
  writeFileSync(path.join(profile, 'package.json'), JSON.stringify(manifest))
  assert.equal(profileHasPlugins(path.join(root, 'dsh-home')), false)
  const again = await ensureManagedProfile({ shellRoot: root, command: fake, env })
  assert.equal(again.firstRun, true)
  assert.equal(calls().length, 2)
  assert.equal(profileHasPlugins(path.join(root, 'dsh-home')), true)
})

check('a half-installed profile triggers a reinstall', async () => {
  const { root, fake, env, calls } = setup()
  await ensureManagedProfile({ shellRoot: root, command: fake, env })
  rmSync(path.join(root, 'dsh-home', 'profiles', 'web', 'node_modules', 'dsh-rayrun-bots'), { recursive: true, force: true })
  assert.equal(profileHasPlugins(path.join(root, 'dsh-home')), false)
  const again = await ensureManagedProfile({ shellRoot: root, command: fake, env })
  assert.equal(again.firstRun, true)
  assert.equal(calls().length, 2)
  assert.equal(profileHasPlugins(path.join(root, 'dsh-home')), true)
})

check('an install failure rejects and leaves no overlay', async () => {
  const { root, fake, env } = setup('fail-plugin')
  await assert.rejects(
    ensureManagedProfile({ shellRoot: root, command: fake, env }),
    /dsh plugin failed.*fake plugin add failed/s,
  )
  assert.equal(existsSync(path.join(root, 'managed-patch.yml')), false)
})

check('a missing command is rejected', async () => {
  const { root } = setup()
  await assert.rejects(ensureManagedProfile({ shellRoot: root, command: '' }), /RAYRUN_DSH_CMD is not set/)
})

check('resolves the DSH command from the override, bundle, Windows install, then PATH', () => {
  assert.equal(findDshCommand({ env: { RAYRUN_DSH_CMD: '  C:\\tools\\dsh.cmd  ' }, platform: 'win32' }), 'C:\\tools\\dsh.cmd')
  const bundled = 'C:\\app\\resources\\dsh\\resources\\runtime\\cli\\bin\\dsh.cmd'
  assert.equal(findDshCommand({ env: {}, platform: 'win32', bundled, exists: (file) => file === bundled }), bundled)
  assert.equal(findDshCommand({ env: { RAYRUN_DSH_CMD: 'C:\\tools\\dsh.cmd' }, platform: 'win32', bundled, exists: () => true }), 'C:\\tools\\dsh.cmd')
  const local = 'C:\\Users\\u\\AppData\\Local'
  const desktop = 'C:\\Users\\u\\AppData\\Local\\Programs\\DeepSeek Harness\\resources\\runtime\\cli\\bin\\dsh.cmd'
  assert.equal(findDshCommand({ env: { LOCALAPPDATA: local }, platform: 'win32', exists: (file) => file === desktop }), desktop)
  assert.equal(findDshCommand({ env: { LOCALAPPDATA: local }, platform: 'win32', exists: () => false }), 'dsh')
  assert.equal(findDshCommand({ env: {}, platform: 'linux', exists: () => false }), 'dsh')
})

let failed = 0
try {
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
} finally {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
}
console.log(`${checks.length - failed}/${checks.length} managed profile checks passed`)
if (failed) process.exitCode = 1
