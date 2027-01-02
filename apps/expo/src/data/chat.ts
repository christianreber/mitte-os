import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { toggleReaction } from '@/domain/chat'
import type { ChatLive } from '@/domain/chat'

import { request } from './http'
import { synchronize } from './workspace'

const delay = (ms: number, signal: AbortSignal) => new Promise<void>(resolve => {
  const timer = setTimeout(resolve, ms)
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, { once: true })
})

/**
 * Long poll for reactions and typing. `anchor` is the first message of the
 * conversation. Without it, or without server support, the chat still works.
 */
export function useChatLive(anchor: string | undefined, account: number, enabled: boolean) {
  const [live, setLive] = useState<{ anchor: string; value: ChatLive } | null>(null)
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
      let known = ''
      let history = ''
      let failures = 0
      while (!signal.aborted) {
        try {
          const query = `nachricht=${message}${known ? `&kennt=${encodeURIComponent(known)}` : ''}`
          const response = await request(`/api/chat?${query}`, { account, signal, timeout: 40_000 })
          if (response.status === 403 || response.status === 404) return setLive(null)
          if (response.status === 401) return void synchronize(true)
          if (!response.ok) throw new Error(`Unexpected status ${response.status}`)
          const value = await response.json() as ChatLive
          if (signal.aborted) return
          failures = 0
          if (value.stand === known) continue
          // Only a changed history means a new message or read receipt. Typing and reactions need no sync.
          if (known && value.verlauf !== history) void synchronize()
          known = value.stand
          history = value.verlauf
          setLive({ anchor: message, value })
        } catch {
          if (signal.aborted) return
          await delay(Math.min(30_000, 1000 * 2 ** failures++), signal)
        }
      }
    }
    void follow(anchor)
    return () => controller.abort()
  }, [anchor, account, enabled, visible])

  const current = live && live.anchor === anchor ? live.value : null

  /** Returns false when the reaction was not saved, the display is then restored. */
  async function react(message: string, emoji: string, active: boolean): Promise<boolean> {
    const apply = (wanted: boolean) => setLive(before => before && {
      ...before,
      value: {
        ...before.value,
        reaktionen: {
          ...before.value.reaktionen,
          [message]: toggleReaction(before.value.reaktionen[message], emoji, account, wanted)
        }
      }
    })
    apply(active)
    try {
      const response = await request('/api/chat/reaktion', {
        method: 'PUT', account, json: { nachricht: message, zeichen: emoji, aktiv: active }
      })
      if (response.ok) return true
    } catch {
      // Handled like a refused reaction.
    }
    apply(!active)
    return false
  }
  return { live: current, react }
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
