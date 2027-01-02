import { request } from './http'
import { refreshNow } from './polling'

export type Call = { id: string; von: number; name: string; missed?: boolean }

function valid(call: Call) {
  return typeof call?.id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(call.id)
    && Number.isSafeInteger(call.von) && typeof call.name === 'string'
}

/** A single long poll per account, shared with the classic client when supported. */
export function listen(account: number, show: (call: Call | null) => void) {
  const controller = new AbortController()
  const { signal } = controller
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('mitte-anrufe') : null
  let current: Call | null = null
  let expiry: ReturnType<typeof setTimeout>
  let resume: (() => void) | undefined
  let visible: string | undefined
  let failures = 0

  function display(call: Call | null) {
    visible = call?.id
    show(call)
  }

  function receive(next: Call | null) {
    if (next?.id === current?.id) return
    const before = current
    current = next
    clearTimeout(expiry)
    display(next)
    if (next) expiry = setTimeout(() => display(null), 50_000)
    else if (before) void checkMissed(before)
  }

  async function checkMissed(before: Call) {
    try {
      const response = await request('/api/anrufe/' + before.id, { account, signal })
      if (!response.ok || (await response.json()).grund !== 'verpasst' || signal.aborted || current) return
      display({ ...before, missed: true })
      refreshNow()
    } catch { /* The missed call remains in the conversation even if the request fails. */ }
  }

  function dismiss(id: string) {
    if (visible !== id) return
    display(null)
    channel?.postMessage({ konto: account, gelesen: id })
  }

  channel?.addEventListener('message', ({ data }) => {
    if (data?.konto !== account || signal.aborted) return
    if (data.gelesen) {
      if (data.gelesen === visible) display(null)
    } else if (data.anruf === null || valid(data.anruf)) receive(data.anruf)
  })

  async function poll() {
    while (!signal.aborted) {
      const start = Date.now()
      const known = current?.id ?? ''
      let delay = 0
      try {
        const response = await request('/api/anrufe?kennt=' + known, { account, signal })
        if ([401, 403, 404, 412].includes(response.status)) return display(null)
        if (!response.ok) throw new Error()
        const { anruf } = await response.json()
        if (signal.aborted) return
        if (anruf !== null && !valid(anruf)) throw new Error()
        failures = 0
        if ((anruf?.id ?? '') !== known) {
          receive(anruf)
          channel?.postMessage({ konto: account, anruf })
        } else delay = Math.max(0, 1000 - (Date.now() - start))
      } catch {
        if (signal.aborted) return
        delay = Math.min(30_000, 2000 * 2 ** failures++)
      }
      if (delay) await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, delay)
        resume = () => { clearTimeout(timer); resolve() }
      })
    }
  }
  if (channel && navigator.locks) {
    void navigator.locks.request('mitte-anrufe-' + account, { signal }, poll).catch(() => { if (!signal.aborted) void poll() })
  } else void poll()

  return {
    dismiss,
    stop() {
      controller.abort()
      clearTimeout(expiry)
      resume?.()
      channel?.close()
    }
  }
}
