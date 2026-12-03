import { execFileSync, spawn } from 'node:child_process'

const URL_PATTERN = /dsh web:\s+(http:\/\/\S+)/

export function startDshWeb({ command, env = process.env, timeoutMs = 60_000, log = () => {} }) {
  if (!command) return Promise.reject(new Error('RAYRUN_DSH_CMD is not set'))

  const child = spawn(
    `"${command}" web --no-open --host 127.0.0.1 --port 0`,
    {
      env,
      shell: true,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  let output = ''
  let settled = false
  let stopped = false
  let timer

  const stop = () => {
    if (stopped) return
    stopped = true
    settled = true
    clearTimeout(timer)
    if (process.platform === 'win32' && child.pid) {
      log('stopping DSH web tree', String(child.pid))
      try {
        const stdout = execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { encoding: 'utf8' })
        log('taskkill done', stdout.trim())
      } catch (error) {
        log('taskkill failed', String(error), String(error.stderr ?? '').trim())
      }
    } else {
      try {
        child.kill()
      } catch {}
    }
  }

  return new Promise((resolve, reject) => {
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) {
        stop()
        reject(error)
      } else {
        resolve({ ...value, stop })
      }
    }

    timer = setTimeout(() => finish(new Error('DSH web startup timed out')), timeoutMs)

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      output = (output + chunk).slice(-64 * 1024)
      const match = output.match(URL_PATTERN)
      if (match) finish(undefined, { url: match[1], child })
    })

    let stderr = ''
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-64 * 1024)
      log('host stderr', chunk.trim())
    })

    child.on('error', (error) => finish(error))
    child.on('exit', (code, signal) => {
      if (!settled) finish(new Error(`DSH web exited before ready (code ${String(code)}, signal ${String(signal)})${stderr ? `: ${stderr.trim()}` : ''}`))
    })
  })
}
