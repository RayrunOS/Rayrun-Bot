/**
 * Uninstall cleanup. This function is serialized into the DSH page, so it must
 * stay self-contained: it uses the page's same-origin fetch and the two plugin
 * RPC routes. The Rayrun token stays in the host/vault.
 *
 * It stops only Running cloud computers named by this app's bots. It never
 * destroys a computer and never touches machines the bots do not use.
 */
export async function stopUsedComputers() {
  const rpc = async (path, action, payload = {}) => {
    const res = await fetch(path, {
      method: 'POST',
      mode: 'same-origin',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...payload }),
    })
    let body = null
    try { body = await res.json() } catch { body = null }
    if (!res.ok || body?.ok !== true) {
      const error = body?.error
      const code = typeof error === 'string' ? error : error?.code ?? `http_${res.status}`
      const message = error && typeof error === 'object' && error.message ? error.message : `RPC failed (${res.status}).`
      const failure = new Error(`${code}: ${message}`)
      failure.code = code
      throw failure
    }
    return body
  }

  const roster = await rpc('/plugins/rayrun-bots', 'bots.list')
  const computers = roster.computers && typeof roster.computers === 'object' ? roster.computers : {}
  const names = [...new Set(Object.values(computers).filter((name) => typeof name === 'string' && name))]
  if (names.length === 0) return { names: [], stopped: [], skipped: [] }

  const overview = await rpc('/plugins/rayrun/rpc', 'overview')
  const machines = Array.isArray(overview.machines) ? overview.machines : []
  const stopped = []
  const skipped = []
  for (const name of names) {
    const machine = machines.find((item) => item && item.name === name)
    if (!machine) {
      skipped.push({ name, reason: 'not_found' })
      continue
    }
    if (machine.status !== 'Running') {
      skipped.push({ name, status: String(machine.status ?? '') })
      continue
    }
    await rpc('/plugins/rayrun/rpc', 'machine.action', { id: machine.id, verb: 'stop' })
    stopped.push(name)
  }
  return { names, stopped, skipped }
}
