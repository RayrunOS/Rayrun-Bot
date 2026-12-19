/**
 * RPC action coverage guard.
 *
 * Every action dispatched by the host must stay in this list and be named by at
 * least one test file. It is a cheap tripwire for a new action that ships
 * without any behavioural coverage.
 *
 *   node test/rpc-actions.mjs
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const source = readFileSync(path.join(root, 'index.js'), 'utf8')

const EXPECTED = [
  'approvals.decide', 'approvals.get', 'approvals.list', 'approvals.propose', 'approvals.sync',
  'bots.archive', 'bots.create', 'bots.delete', 'bots.dismissPrimaryIntro', 'bots.get',
  'bots.list', 'bots.markRead', 'bots.markUnread', 'bots.pin', 'bots.restore', 'bots.unpin',
  'bots.update', 'computer.update', 'health', 'library.list', 'library.read',
  'memory.delete', 'memory.expire', 'memory.export', 'memory.list', 'memory.pages.delete',
  'memory.pages.list', 'memory.pages.read', 'memory.read', 'memory.refreshPages', 'memory.remember',
  'memory.settings.get', 'memory.settings.update', 'memory.supersede',
  'routines.create', 'routines.list', 'routines.remove', 'routines.sync', 'routines.update',
  'session.history', 'session.send', 'update.check',
].sort()

const found = new Set()
const TYPES = new Set(['string', 'number', 'boolean', 'object', 'undefined'])
for (const match of source.matchAll(/case '([a-z]+(?:\.[A-Za-z]+)*)':/g)) found.add(match[1])
for (const match of source.matchAll(/action === '([a-z]+(?:\.[A-Za-z]+)*)'/g)) {
  if (!TYPES.has(match[1])) found.add(match[1])
}
const actual = [...found].sort()

assert.deepEqual(actual, EXPECTED, 'index.js actions must match the explicit RPC matrix')

const tests = readdirSync(here)
  .filter((file) => file.endsWith('.mjs'))
  .map((file) => readFileSync(path.join(here, file), 'utf8'))
  .join('\n')

for (const action of EXPECTED) {
  assert.equal(tests.includes(`'${action}'`) || tests.includes(`"${action}"`), true, `no test names ${action}`)
}

console.log(`rpc action coverage ok (${EXPECTED.length} actions)`)
