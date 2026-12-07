/**
 * Attach-mode UI smoke for the Bots panel.
 *
 *   node tools/ui-smoke/run.mjs --cdp http://127.0.0.1:3080
 *
 * The caller owns the browser: start `dsh web` (with both plugins) or the
 * Electron App with `--remote-debugging-port`, then point --cdp at its DevTools
 * endpoint. This tool never launches a browser or a cloud machine, and it is
 * not part of `npm test`; `checks.yml` runs it in the ui-smoke CI job.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    cdp: { type: 'string', default: 'http://127.0.0.1:9222' },
    shot: { type: 'string', default: '' },
  },
  allowPositionals: false,
})

const endpoint = values.cdp.replace(/\/$/, '')
const shotDir = values.shot || '/tmp/bot/ui-smoke'

const targets = await (await fetch(`${endpoint}/json`)).json()
const pages = targets.filter((target) => target.type === 'page')
const page = pages.find((target) => !String(target.url ?? '').startsWith('about:')) ?? pages[0]
if (!page?.webSocketDebuggerUrl) throw new Error(`no page target at ${endpoint}`)

const ws = new WebSocket(page.webSocketDebuggerUrl)
let nextId = 1
const pending = new Map()
ws.onmessage = (event) => {
  const message = JSON.parse(event.data)
  const entry = pending.get(message.id)
  if (!entry) return
  pending.delete(message.id)
  if (message.error) entry.reject(new Error(message.error.message))
  else entry.resolve(message.result)
}
await new Promise((resolve, reject) => {
  ws.onopen = resolve
  ws.onerror = () => reject(new Error('CDP connection failed'))
})

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || result.exceptionDetails.exception?.description || 'evaluation failed')
  }
  return result.result?.value
}

// The current checks assume the desktop three-column layout. Pin the viewport
// so headless Chrome's default window size cannot hide the chat list.
await send('Emulation.setDeviceMetricsOverride', {
  width: 1400,
  height: 1000,
  deviceScaleFactor: 1,
  mobile: false,
})

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(expression, label, timeoutMs = 12_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return
    await wait(200)
  }
  throw new Error(`timed out waiting for ${label}`)
}

async function clickButton(labels) {
  const list = JSON.stringify(labels)
  return evaluate(`(() => {
    const labels = ${list}
    const button = [...document.querySelectorAll('button')].find((item) => {
      const text = (item.textContent || '').trim()
      return labels.includes(text)
    })
    if (!button) return false
    button.click()
    return true
  })()`)
}

async function screenshot(name) {
  mkdirSync(shotDir, { recursive: true })
  const result = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${shotDir}/${name}.png`, Buffer.from(result.data, 'base64'))
}

const checks = []
const check = (name, fn) => checks.push({ name, fn })

check('the Bots shell loads', async () => {
  await send('Page.bringToFront')
  await send('Page.reload')
  await waitFor(`Boolean(document.querySelector('.rb-frame'))`, 'the Bots frame')
  await waitFor(`document.body.innerText.includes('Rayrun Bot')`, 'the Rayrun Bot brand')
})

check('the App hides the back-to-Harness control', async () => {
  const back = await evaluate(`Boolean([...document.querySelectorAll('button')].find((button) => {
    const label = button.getAttribute('aria-label') || button.getAttribute('title') || ''
    return /Back to DeepSeek Harness|回到 DeepSeek Harness/.test(label)
  }))`)
  if (back) throw new Error('the App should not show the back-to-Harness button')
})

check('Setup opens with account, token and login fields', async () => {
  const opened = await clickButton(['Open setup', 'Set up Rayrun Bot', '打开设置', '首次设置'])
  if (!opened) {
    // A first-run setup screen is already open.
    await waitFor(`Boolean(document.querySelector('[data-screen="setup"]'))`, 'Setup')
  }
  await waitFor(`Boolean(document.querySelector('[data-screen="setup"]'))`, 'Setup')
  const continued = await clickButton(['Continue', '继续', 'Skip for now', '暂时跳过'])
  if (!continued) throw new Error('Setup has no visible Continue/Skip control')
  await waitFor(`Boolean(document.querySelector('input[autocomplete="username"]'))`, 'the login form')
  const form = await evaluate(`(() => ({
    username: Boolean(document.querySelector('input[autocomplete="username"]')),
    password: Boolean(document.querySelector('input[autocomplete="current-password"]')),
    tokenTab: [...document.querySelectorAll('button')].some((button) => /API token|API Token/.test(button.textContent || '')),
    wechat: Boolean(document.querySelector('button.rb-wechat')),
  }))()`)
  if (!form.username || !form.password || !form.tokenTab) {
    throw new Error(`incomplete login form: ${JSON.stringify(form)}`)
  }
})

check('Settings exposes the App-only uninstall action', async () => {
  await send('Page.reload')
  await waitFor(`Boolean(document.querySelector('.rb-frame'))`, 'the Bots frame')
  const opened = await evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((item) => {
      const label = item.getAttribute('aria-label') || item.getAttribute('title') || ''
      return label === 'Settings' || label === '设置'
    })
    if (!button) return false
    button.click()
    return true
  })()`)
  if (!opened) throw new Error('Settings button not found')
  await waitFor(`Boolean(document.querySelector('[data-screen="settings"]'))`, 'Settings')
  const uninstall = await evaluate(`Boolean([...document.querySelectorAll('button')].find((button) => {
    const text = (button.textContent || '').trim()
    return /Uninstall|卸载/.test(text) && button.classList.contains('rb-danger')
  }))`)
  if (!uninstall) throw new Error('App-only uninstall button not found in Settings')
})

check('the page and storage contain no token shapes', async () => {
  const leaked = await evaluate(`(() => {
    const text = [
      document.documentElement.innerHTML,
      JSON.stringify(localStorage),
      JSON.stringify(sessionStorage),
    ].join('\\n')
    return /Bearer\\s|sk-[A-Za-z0-9]{16,}|RAYRUN_TOKEN\\s*=|token=[^&\\s"']+/.test(text)
  })()`)
  if (leaked) throw new Error('a token shape appeared in the page or storage')
})

check('the paused computer state is distinct from sleeping', async () => {
  const origin = await evaluate('location.origin')
  if (typeof origin !== 'string' || !/^https?:\/\//.test(origin)) {
    throw new Error(`unexpected page origin: ${origin}`)
  }
  await send('Page.navigate', { url: `${origin}/?preview=1&computer=paused` })
  await waitFor(`Boolean(document.querySelector('.rb-frame'))`, 'the Bots frame')
  await waitFor(`Boolean(document.querySelector('[data-computer="paused"]'))`, 'the paused notice')
  const text = await evaluate('document.body.innerText')
  if (!/paused|已暂停/i.test(text)) throw new Error('paused label missing from the computer card')
})

let failed = 0
for (const { name, fn } of checks) {
  try {
    await fn()
    console.log(`ok   ${name}`)
    await screenshot(name.replace(/[^a-z0-9]+/gi, '-').toLowerCase())
  } catch (error) {
    failed += 1
    try {
      await screenshot(`failed-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`)
    } catch (shotError) {
      console.log(`     screenshot failed: ${shotError?.message ?? shotError}`)
    }
    console.log(`FAIL ${name}`)
    console.log(`     ${error?.stack ?? error}`)
  }
}
ws.close()
console.log(`${checks.length - failed}/${checks.length} UI smoke checks passed`)
if (failed) process.exitCode = 1
