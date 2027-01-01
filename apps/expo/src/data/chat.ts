import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { toggleReaction } from '@/domain/chat'
import type { ChatLive, ConnectionState, Reactions } from '@/domain/chat'

import { request } from './http'
import { synchronize } from './workspace'

const delay = (ms: number, signal: AbortSignal) => new Promise<void>(resolve => {
  const timer = setTimeout(resolve, ms)
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
})

type LiveState = { anchor: string; connection: ConnectionState; value: ChatLive | null }
/** Own clicks per message. They count at once, even if an older state arrives in between. */
type Wishes = Record<string, Record<string, boolean>>

/**
 * Long poll for reactions and typing. `anchor` is the first message of the
 * conversation. Without it, or without server support, the chat still works.
 */
export function useChatLive(anchor: string | undefined, account: number, enabled: boolean) {
  const [live, setLive] = useState<LiveState | null>(null)
  const [wishes, setWishes] = useState<Wishes>({})
  const [attempt, setAttempt] = useState(0)
  const [visible, setVisible] = useState(AppState.currentState !== 'background')
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => setVisible(next === 'active'))
    return () => subscription.remove()
  }, [])

  useEffect(() => {
    if (!anchor || !enabled || !visible) return
    const controller = new AbortController()
    const { signal } = controller
    async function follow(message: string) {
      const report = (connection: ConnectionState) => setLive(before =>
        ({ anchor: message, connection, value: before?.anchor === message ? before.value : null }))
      let known = ''
      let history = ''
      let failures = 0
      while (!signal.aborted) {
        try {
          const query = `nachricht=${message}${known ? `&kennt=${encodeURIComponent(known)}` : ''}`
          const response = await request(`/api/chat?${query}`, { account, signal, timeout: 40_000 })
          if (signal.aborted) return
          if (response.status === 403 || response.status === 404) return report('denied')
          if (response.status === 401 || response.status === 412) return void synchronize(true)
          if (!response.ok) throw new Error(`Unexpected status ${response.status}`)
          const value = await response.json() as ChatLive
          if (signal.aborted) return
          failures = 0
          known = value.stand
          // A changed history means a new message or a new read receipt.
          if (history && history !== value.verlauf) void synchronize()
          history = value.verlauf
          setLive({ anchor: message, connection: 'connected', value })
        } catch {
          if (signal.aborted) return
          // Without a known state the server answers at once. Otherwise the notice would stay for up to 25 seconds.
          known = ''
          report('interrupted')
          await delay(Math.min(30_000, 1000 * 2 ** failures++), signal)
        }
      }
    }
    void follow(anchor)
    return () => controller.abort()
  }, [anchor, account, enabled, visible, attempt])

  const current = live && live.anchor === anchor ? live : null

  function reactionsOf(message: string): Reactions {
    return Object.entries(wishes[message] ?? {}).reduce<Reactions>(
      (list, [emoji, active]) => toggleReaction(list, emoji, account, active), current?.value?.reaktionen[message] ?? [])
  }

  /** Returns a message for the person when the reaction was not saved. */
  async function react(message: string, emoji: string, active: boolean): Promise<string | null> {
    setWishes(before => ({ ...before, [message]: { ...before[message], [emoji]: active } }))
    let error: string | null = null
    try {
      const response = await request('/api/chat/reaktion', {
        method: 'PUT', account, json: { nachricht: message, zeichen: emoji, aktiv: active }
      })
      if (response.ok) {
        const value = await response.json() as ChatLive
        setLive(before => before && before.anchor === anchor ? { ...before, value } : before)
      } else {
        error = response.status === 429
          ? 'Zu viele Reaktionen hintereinander. Bitte warte kurz.' : 'Die Reaktion konnte nicht gespeichert werden.'
      }
    } catch {
      error = 'Die Reaktion konnte nicht gespeichert werden.'
    }
    // A second click during the transfer stays decisive.
    setWishes(before => {
      if (before[message]?.[emoji] !== active) return before
      const { [emoji]: _, ...rest } = before[message]
      return { ...before, [message]: rest }
    })
    return error
  }
  return {
    connection: current?.connection ?? 'connected' as ConnectionState, typing: current?.value?.schreiben ?? [],
    reactionsOf, react, reconnect: () => setAttempt(before => before + 1)
  }
}

const typingInterval = 3000
const typingEnd = 4000
/** Reports typing at most every three seconds and stops four seconds after the last key. */
export function useTypingReport(anchor: string | undefined, account: number, enabled: boolean) {
  const lastReport = useRef(0)
  const stopTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  function send(active: boolean) {
    if (!anchor || !enabled) return
    void request('/api/chat/schreibt', { method: 'PUT', account, json: { nachricht: anchor, aktiv: active } })
      .catch(() => undefined)
  }
  function stop() {
    clearTimeout(stopTimer.current)
    if (!lastReport.current) return
    lastReport.current = 0
    send(false)
  }
  const stopRef = useRef(stop)
  useEffect(() => { stopRef.current = stop })
  useEffect(() => () => stopRef.current(), [anchor])
  function typed(text: string) {
    if (!text.trim()) return stop()
    clearTimeout(stopTimer.current)
    stopTimer.current = setTimeout(() => stopRef.current(), typingEnd)
    if (Date.now() - lastReport.current < typingInterval) return
    lastReport.current = Date.now()
    send(true)
  }
  return { typed, stop }
}
