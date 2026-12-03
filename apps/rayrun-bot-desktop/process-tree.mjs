/**
 * Spawn and stop DSH without leaving its host behind.
 *
 * Windows needs a shell for `.cmd` launchers, and killing the `cmd.exe` wrapper
 * alone leaves the real host running, so the tree is ended with taskkill /T /F.
 * On POSIX the command runs directly in its own process group, and the group is
 * signalled so a launcher's children die with it.
 */
import { execFileSync, spawn } from 'node:child_process'

export function spawnCommand(command, args, options = {}) {
  if (process.platform === 'win32') {
    const line = [`"${command}"`, ...args.map((arg) => `"${arg}"`)].join(' ')
    return spawn(line, { ...options, shell: true })
  }
  return spawn(command, args, { ...options, detached: true })
}

export function killTree(child, log = () => {}) {
  if (!child?.pid) return
  if (process.platform === 'win32') {
    log('stopping process tree', String(child.pid))
    try {
      const stdout = execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { encoding: 'utf8' })
      log('taskkill done', stdout.trim())
    } catch (error) {
      log('taskkill failed', String(error), String(error.stderr ?? '').trim())
    }
    return
  }
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    try {
      child.kill()
    } catch {}
  }
}
