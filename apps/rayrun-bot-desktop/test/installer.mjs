/**
 * Installer prototype checks. No NSIS, network, or real app files needed.
 *
 *   node apps/rayrun-bot-desktop/test/installer.mjs
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { applyAppVersion, applyUpdateUrl } from '../installer/app-config.mjs'
import {
  CRITICAL_FILES,
  buildArguments,
  expectedPluginFiles,
  validatePortableSource,
} from '../installer/stage.mjs'
import { buildSignArguments, buildVerifyArguments, signInstaller } from '../installer/sign.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(here, '..')
const installerDir = path.resolve(here, '..', 'installer')
const scriptPath = path.join(installerDir, 'rayrun-bot.nsi')
const roots = []
const checks = []
const check = (name, fn) => checks.push({ name, fn })

function tempRoot() {
  const root = mkdtempSync(path.join(tmpdir(), 'rayrun-installer-'))
  roots.push(root)
  return root
}

function writeFile(root, relative, content = 'x') {
  const full = path.join(root, relative)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, content)
}

function makeSource() {
  const root = tempRoot()
  for (const relative of CRITICAL_FILES) writeFile(root, relative)
  writeFile(root, 'resources/app/package.json', JSON.stringify({ name: 'rayrun-bot-desktop', version: '0.0.0' }))
  writeFile(root, 'resources/app/update/config.json', JSON.stringify({ manifestUrl: 'https://updates.example/fixture.json' }))
  for (const plugin of expectedPluginFiles()) writeFile(root, plugin.path)
  writeFile(root, 'resources/app/extra.mjs')
  return root
}

check('accepts a portable directory with the pinned plugins', () => {
  const source = makeSource()
  const plan = validatePortableSource(source)
  assert.equal(plan.source, path.resolve(source))
  assert.deepEqual(plan.critical.map((file) => file.path), CRITICAL_FILES)
  assert.deepEqual(
    plan.plugins.map((plugin) => `${plugin.name}@${plugin.version}`),
    expectedPluginFiles().map((plugin) => `${plugin.name}@${plugin.version}`),
  )
})

check('refuses a directory without the app executable', () => {
  const source = makeSource()
  unlinkSync(path.join(source, 'Rayrun Bot.exe'))
  assert.throws(() => validatePortableSource(source), /missing Rayrun Bot\.exe/)
})

check('refuses a directory without the bundled DSH runtime', () => {
  const source = makeSource()
  unlinkSync(path.join(source, 'resources/dsh/resources/runtime/cli/bin/dsh.cmd'))
  assert.throws(() => validatePortableSource(source), /missing resources\/dsh/)
})

check('refuses a missing or version-mismatched plugin tarball', () => {
  const source = makeSource()
  const plugin = expectedPluginFiles()[0]
  unlinkSync(path.join(source, plugin.path))
  assert.throws(() => validatePortableSource(source), new RegExp(plugin.path))
})

check('refuses secret-like file names in the packaged app', () => {
  const source = makeSource()
  writeFile(source, 'resources/app/.env', 'TOKEN=not-a-secret-for-the-test')
  assert.throws(() => validatePortableSource(source), /refusing secret-like file/)
})

check('does not walk the bundled DSH runtime for secret-like names', () => {
  const source = makeSource()
  writeFile(source, 'resources/dsh/.env')
  assert.doesNotThrow(() => validatePortableSource(source))
})

check('build arguments carry the source, output, version and script', () => {
  const source = path.resolve('/tmp/source')
  const outFile = path.resolve('/tmp/out/RayrunBot-setup.exe')
  const args = buildArguments({
    source,
    outFile,
    version: '0.0.0-spike',
    definePrefix: '/',
    scriptPath,
  })
  assert.equal(args[0], `/DSOURCE=${source}`)
  assert.equal(args[1], `/DSOURCEGLOB=${path.join(source, '*.*')}`)
  assert.equal(args[2], `/DOUT=${outFile}`)
  assert.equal(args[3], '/DAPPVERSION=0.0.0-spike')
  assert.equal(args[4], `/DAPPICON=${path.join(source, 'resources', 'app', 'icon.ico')}`)
  assert.equal(args[5], scriptPath)
  const posix = buildArguments({
    source,
    outFile,
    version: '0.0.0-spike',
    definePrefix: '-',
    scriptPath,
  })
  assert.equal(posix[0], `-DSOURCE=${source}`)
})

check('bakes the app version and update URL into the packaged app', () => {
  const source = makeSource()
  applyAppVersion(source, '0.1.2-test')
  const pkg = JSON.parse(readFileSync(path.join(source, 'resources', 'app', 'package.json'), 'utf8'))
  assert.equal(pkg.version, '0.1.2-test')
  assert.throws(() => applyAppVersion(source, 'not a version'), /semver/)
  applyUpdateUrl(source, 'https://updates.example/rayrun-bot/latest.json')
  const config = JSON.parse(readFileSync(path.join(source, 'resources', 'app', 'update', 'config.json'), 'utf8'))
  assert.equal(config.manifestUrl, 'https://updates.example/rayrun-bot/latest.json')
  assert.throws(() => applyUpdateUrl(source, 'http://updates.example/latest.json'), /https/)
  assert.throws(() => applyUpdateUrl(source, 'https://user:pass@updates.example/latest.json'), /credentials/)
})

check('build arguments can select a prototype compressor', () => {
  const args = buildArguments({
    source: '/tmp/source',
    outFile: '/tmp/out/RayrunBot-setup.exe',
    version: '0.0.0-spike',
    compressor: 'zlib',
    definePrefix: '/',
    scriptPath,
  })
  assert.equal(args[5], '/DCOMPRESSOR=zlib')
  assert.equal(args[6], scriptPath)
  assert.throws(() => buildArguments({
    source: '/tmp/source',
    outFile: '/tmp/out/RayrunBot-setup.exe',
    version: '0.0.0-spike',
    compressor: 'rar',
    definePrefix: '/',
    scriptPath,
  }), /unsupported compressor/)
})

check('sign arguments use the certificate thumbprint and optional timestamp', () => {
  const thumbprint = 'A'.repeat(40)
  const args = buildSignArguments({
    file: 'C:\\setup.exe',
    thumbprint,
    timestampUrl: 'https://timestamp.example',
  })
  assert.deepEqual(args, [
    'sign', '/sha1', thumbprint, '/fd', 'SHA256',
    '/tr', 'https://timestamp.example', '/td', 'SHA256',
    'C:\\setup.exe',
  ])
  assert.deepEqual(buildVerifyArguments('C:\\setup.exe'), ['verify', '/pa', '/all', 'C:\\setup.exe'])
  assert.throws(() => buildSignArguments({ file: 'x', thumbprint: 'bad' }), /thumbprint/)
  assert.throws(() => buildSignArguments({
    file: 'x',
    thumbprint,
    timestampUrl: 'ftp://timestamp.example',
  }), /http/)
})

check('signInstaller signs then verifies and fails closed', () => {
  const file = path.join(tempRoot(), 'setup.exe')
  writeFileSync(file, 'x')
  const calls = []
  const run = (command, args) => {
    calls.push({ command, args })
    return { status: 0 }
  }
  assert.deepEqual(
    signInstaller({ file, signtool: 'signtool.exe', thumbprint: 'A'.repeat(40), run }),
    { signed: true, verified: true },
  )
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[0].args.slice(0, 2), ['sign', '/sha1'])
  assert.deepEqual(calls[1].args, ['verify', '/pa', '/all', file])
  assert.throws(() => signInstaller({
    file,
    thumbprint: 'A'.repeat(40),
    run: () => ({ status: 1, stderr: 'bad sign' }),
  }), /signtool sign failed/)
  let call = 0
  assert.throws(() => signInstaller({
    file,
    thumbprint: 'A'.repeat(40),
    run: () => (++call === 1 ? { status: 0 } : { status: 1, stderr: 'bad verify' }),
  }), /signtool verify failed/)
  assert.throws(() => signInstaller({
    file: path.join(tempRoot(), 'missing.exe'),
    thumbprint: 'A'.repeat(40),
    run,
  }), /does not exist/)
})

check('the NSIS script is per-user, stop-only and preserves local data', () => {
  const script = readFileSync(scriptPath, 'utf8')
  assert.match(script, /RequestExecutionLevel user/)
  assert.match(script, /InstallDir "\$LOCALAPPDATA\\Programs\\RayrunBot"/)
  assert.match(script, /WriteUninstaller/)
  assert.match(script, /--uninstall-cleanup/)
  assert.match(script, /RMDir \/r "\$INSTDIR"/)
  assert.doesNotMatch(script, /RMDir \/r "\$LOCALAPPDATA\\RayrunBot"/)
  assert.match(script, /Icon "\$\{APPICON\}"/)
  assert.match(script, /UninstallIcon "\$\{APPICON\}"/)
  assert.match(script, /CreateShortcut[^\n]*icon\.ico/)
})

check('create-fixture writes a valid portable source', () => {
  const directory = path.join(tempRoot(), 'fixture')
  const result = spawnSync(process.execPath, [
    path.join(installerDir, 'create-fixture.mjs'),
    directory,
  ], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  const plan = validatePortableSource(directory)
  assert.equal(plan.critical.length, CRITICAL_FILES.length)
  assert.equal(plan.plugins.length, expectedPluginFiles().length)
  assert.deepEqual(
    readFileSync(path.join(directory, 'resources', 'app', 'icon.ico')),
    readFileSync(path.join(appRoot, 'icon.ico')),
  )
})

check('build.mjs --check validates without NSIS', () => {
  const source = makeSource()
  const result = spawnSync(process.execPath, [
    path.join(installerDir, 'build.mjs'),
    '--source', source,
    '--out', path.join(source, 'out', 'RayrunBot-setup.exe'),
    '--version', '0.0.0-test',
    '--check',
  ], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /[-\/]DSOURCE=/)
  assert.match(result.stdout, /[-\/]DAPPVERSION=0\.0\.0-test/)
})

let failed = 0
try {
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
} finally {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
}
console.log(`${checks.length - failed}/${checks.length} installer checks passed`)
if (failed) process.exitCode = 1
