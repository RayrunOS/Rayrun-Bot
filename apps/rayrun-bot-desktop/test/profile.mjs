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
import { fileURLToPath } from 'node:url'
import { MANAGED_PATCH, MANAGED_PLUGINS, bundledPluginSources, ensureManagedProfile, findDshCommand, managedPaths, profileHasPlugins } from '../profile.mjs'
import { fakeDsh } from './helpers/fake-dsh.mjs'

const checks = []
const check = (name, fn) => checks.push({ name, fn })
const roots = []
const appRoot = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(appRoot, '..', '..', '..')

function setup(mode = 'ok') {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-shell-profile-'))
  roots.push(root)
  return { root, ...fakeDsh(root, mode) }
}

check('the bots pin matches the plugin package version', () => {
  const plugin = JSON.parse(readFileSync(path.join(repoRoot, 'packages', 'dsh-rayrun-bots', 'package.json'), 'utf8'))
  assert.ok(
    MANAGED_PLUGINS.includes(`dsh-rayrun-bots@${plugin.version}`),
    `MANAGED_PLUGINS must pin dsh-rayrun-bots@${plugin.version}`,
  )
})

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
  assert.equal(manifest.dependencies['dsh-rayrun-bots'], '0.1.1-alpha.9')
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

check('a different installed plugin version triggers a reinstall', async () => {
  const { root, fake, env, calls } = setup()
  await ensureManagedProfile({ shellRoot: root, command: fake, env })
  const profile = path.join(root, 'dsh-home', 'profiles', 'web')
  const installed = path.join(profile, 'node_modules', 'dsh-rayrun-bots', 'package.json')
  const manifest = JSON.parse(readFileSync(installed, 'utf8'))
  manifest.version = '0.1.0'
  writeFileSync(installed, JSON.stringify(manifest))
  assert.equal(profileHasPlugins(path.join(root, 'dsh-home')), false)
  const again = await ensureManagedProfile({ shellRoot: root, command: fake, env })
  assert.equal(again.firstRun, true)
  assert.equal(calls().length, 2)
  assert.equal(profileHasPlugins(path.join(root, 'dsh-home')), true)
})

check('a local tarball dependency is ready when the installed version matches', async () => {
  const { root, fake, env } = setup()
  await ensureManagedProfile({ shellRoot: root, command: fake, env })
  const profile = path.join(root, 'dsh-home', 'profiles', 'web')
  const file = path.join(profile, 'package.json')
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  manifest.dependencies['dsh-rayrun-bots'] = 'file:C:/app/resources/plugins/dsh-rayrun-bots-0.1.1-alpha.9.tgz'
  manifest.dependencies['dsh-rayrun-computer'] = 'file:C:/app/resources/plugins/dsh-rayrun-computer-1.3.2.tgz'
  writeFileSync(file, JSON.stringify(manifest))
  assert.equal(profileHasPlugins(path.join(root, 'dsh-home')), true)
})

check('cleanup mode refuses to install a missing profile', async () => {
  const { root, fake, env, calls } = setup()
  await assert.rejects(
    ensureManagedProfile({ shellRoot: root, command: fake, env, install: false }),
    /missing the pinned plugins/,
  )
  assert.equal(calls().length, 0)
  assert.equal(existsSync(path.join(root, 'managed-patch.yml')), false)
})

check('resolves bundled plugin tarballs only when both are present', () => {
  const resources = path.join(path.sep, 'app', 'resources')
  const files = [
    path.join(resources, 'plugins', 'dsh-rayrun-computer-1.3.2.tgz'),
    path.join(resources, 'plugins', 'dsh-rayrun-bots-0.1.1-alpha.9.tgz'),
  ]
  assert.deepEqual(bundledPluginSources(resources, (file) => files.includes(file)), files)
  assert.equal(bundledPluginSources(resources, (file) => file === files[0]), null)
  assert.equal(bundledPluginSources(null, () => true), null)
})

check('installs the provided bundled plugin sources', async () => {
  const { root, fake, env, calls } = setup()
  const specs = [
    path.join(root, 'plugins', 'dsh-rayrun-computer-1.3.2.tgz'),
    path.join(root, 'plugins', 'dsh-rayrun-bots-0.1.1-alpha.9.tgz'),
  ]
  await ensureManagedProfile({ shellRoot: root, command: fake, env, installSpecs: specs })
  assert.deepEqual(calls()[0].argv, ['plugin', '--profile', 'web', 'add', ...specs])
  assert.ok(profileHasPlugins(path.join(root, 'dsh-home')))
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

check('resolves the DSH command from the override or the bundle, otherwise fails closed', () => {
  assert.equal(findDshCommand({ env: { RAYRUN_DSH_CMD: '  C:\\tools\\dsh.cmd  ' } }), 'C:\\tools\\dsh.cmd')
  const bundled = 'C:\\app\\resources\\dsh\\resources\\runtime\\cli\\bin\\dsh.cmd'
  assert.equal(findDshCommand({ env: {}, bundled, exists: (file) => file === bundled }), bundled)
  assert.equal(findDshCommand({ env: {}, bundled, exists: () => false }), null)
  assert.equal(findDshCommand({ env: {} }), null)
  assert.equal(findDshCommand({ env: { RAYRUN_DSH_CMD: 'C:\\tools\\dsh.cmd' }, bundled, exists: () => true }), 'C:\\tools\\dsh.cmd')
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
