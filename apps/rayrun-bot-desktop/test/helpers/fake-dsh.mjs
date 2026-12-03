/**
 * Fake DSH CLI for the desktop-shell checks.
 *
 * `plugin ... add` writes a profile manifest and records its arguments;
 * `web` prints a token URL unless told to fail first or never become ready.
 * The process stays alive like the real host until the checks stop it.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export function fakeDsh(root, mode = 'ok') {
  const fake = path.join(root, 'fake-dsh.mjs')
  writeFileSync(fake, `#!/usr/bin/env node
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const argv = process.argv.slice(2)
if (process.env.FAKE_DSH_LOG) {
  appendFileSync(process.env.FAKE_DSH_LOG, JSON.stringify({ argv, dshHome: process.env.DSH_HOME ?? null }) + '\\n')
}
const mode = process.env.FAKE_DSH_MODE ?? 'ok'
if (argv[0] === 'plugin') {
  if (mode === 'fail-plugin') {
    console.error('fake plugin add failed')
    process.exit(7)
  }
  const specs = argv.slice(argv.indexOf('add') + 1)
  const dependencies = {}
  for (const spec of specs) {
    const at = spec.indexOf('@')
    if (at > 0) {
      dependencies[spec.slice(0, at)] = spec.slice(at + 1)
      continue
    }
    const match = /^(.+)-(\\d+\\.\\d+\\.\\d+.*)$/.exec(path.basename(spec, '.tgz'))
    if (match) dependencies[match[1]] = match[2]
  }
  const profile = path.join(process.env.DSH_HOME, 'profiles', 'web')
  mkdirSync(profile, { recursive: true })
  writeFileSync(path.join(profile, 'package.json'), JSON.stringify({ name: 'dsh-profile-web', private: true, dependencies }, null, 2))
  for (const [name, version] of Object.entries(dependencies)) {
    const installed = path.join(profile, 'node_modules', name)
    mkdirSync(installed, { recursive: true })
    writeFileSync(path.join(installed, 'package.json'), JSON.stringify({ name, version }))
  }
  process.exit(0)
}
if (argv[0] === 'web') {
  if (mode === 'exit-before-url') {
    console.error('fake web failed')
    process.exit(3)
  }
  if (mode !== 'never-ready') console.log('dsh web: http://127.0.0.1:43210/?token=fake-token')
  setInterval(() => {}, 1000)
} else {
  process.exit(2)
}
`)
  chmodSync(fake, 0o755)
  const logFile = path.join(root, 'calls.jsonl')
  return {
    fake,
    logFile,
    env: { ...process.env, FAKE_DSH_LOG: logFile, FAKE_DSH_MODE: mode },
    calls: () => (existsSync(logFile) ? readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []),
  }
}
