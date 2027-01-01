import type { Message, Snapshot } from '../domain/types.ts'

type Change = { bereich: 'nachrichten'; wert: Message; fassung: number }
type Write = (account: number, changes: Change[], signal: AbortSignal) => Promise<Response>

/** Only incoming direct messages can be acknowledged. Rebuild from the latest
 * snapshot on every attempt so another reader's changes are never undone. */
function batch(snapshot: Snapshot, ids: Set<string>) {
  const { profil: { name }, daten, fassungen } = snapshot
  const changes: Change[] = []
  for (const message of daten.nachrichten) {
    if (!ids.has(message.id) || message.an !== name || message.gelesen.includes(name)) continue
    const revision = fassungen['nachrichten/' + message.id]
    if (!revision) continue
    changes.push({ bereich: 'nachrichten', wert: { ...message, gelesen: [name] }, fassung: revision })
    if (changes.length === 100) break
  }
  return changes
}

/** One queue per signed-in session. Read receipts are the only updates allowed
 * to incoming messages. Keep the unread badge until the service confirms them. */
export function createReadReceipts(read: () => Snapshot | null, write: Write, refresh: () => Promise<void>) {
  const ids = new Set<string>()
  const controller = new AbortController()
  let running: Promise<void> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0

  function retry(response?: Response) {
    if (failures >= 3) {
      // Keep the messages unread. The next explicit visit can try again.
      ids.clear()
      failures = 0
      return
    }
    const delay = response?.status === 429
      ? (Number(response.headers.get('Retry-After')) || 600) * 1000
      : 2000 * 4 ** failures
    failures++
    timer = setTimeout(() => {
      timer = undefined
      void flush()
    }, Math.min(2_147_483_647, Math.max(2000, delay)))
  }

  async function send() {
    let conflicts = 0
    while (ids.size && !controller.signal.aborted) {
      const current = read()
      if (!current) return
      const changes = batch(current, ids)
      if (!changes.length) {
        ids.clear()
        return
      }
      let response
      try {
        response = await write(current.profil.id, changes, controller.signal)
      } catch {
        if (!controller.signal.aborted) retry()
        return
      }
      if (controller.signal.aborted) return
      if (response.ok) {
        for (const { wert } of changes) ids.delete(wert.id)
        failures = conflicts = 0
        await refresh()
      } else if (response.status === 409 && conflicts++ < 2) {
        await refresh()
      } else {
        if (response.status === 429 || response.status >= 500) retry(response)
        else {
          ids.clear()
          if (response.status === 401 || response.status === 412) await refresh()
        }
        return
      }
    }
  }

  function flush() {
    if (timer || controller.signal.aborted) return
    running ??= send().finally(() => { running = undefined })
    return running
  }

  return {
    mark(messages: Message[]) {
      for (const message of messages) ids.add(message.id)
      return flush()
    },
    cancel() {
      controller.abort()
      clearTimeout(timer)
      ids.clear()
    }
  }
}
