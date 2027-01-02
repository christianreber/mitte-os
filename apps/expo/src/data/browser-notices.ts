import { router, type Href } from 'expo-router'
import { useEffect, useRef, useState } from 'react'

import { createNewsTracker } from '@/domain/notifications'
import { toCurrentRoute } from '@/domain/routes'

import { request } from './http'
import { getWorkspace, synchronize } from './workspace'

export const isDesktop = typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron/')
export const preferences = ['nachrichten', 'posteingang'] as const
export type Category = typeof preferences[number]
type Entry = { id: string; ziel: string }
type Unread = Record<Category, Entry[]>

const key = (id: number) => 'mitte-systemhinweise-' + id
const change = 'mitte-notification-change'
function read(id: number) {
  try {
    const values = JSON.parse(localStorage.getItem(key(id)) || '{}')
    return { nachrichten: values.nachrichten === true, posteingang: values.posteingang === true }
  } catch { return { nachrichten: false, posteingang: false } }
}
const allowed = () => !isDesktop && typeof Notification === 'function' && Notification.permission === 'granted'

export function savePreference(id: number, kind: Category, on: boolean) {
  localStorage.setItem(key(id), JSON.stringify({ ...read(id), [kind]: on }))
  window.dispatchEvent(new Event(change))
}

export function usePreferences(id: number) {
  const values = () => allowed() ? read(id) : { nachrichten: false, posteingang: false }
  const [enabled, set] = useState(values)
  useEffect(() => {
    const update = () => set(allowed() ? read(id) : { nachrichten: false, posteingang: false })
    const events = ['focus', change, 'storage']
    for (const event of events) window.addEventListener(event, update)
    return () => { for (const event of events) window.removeEventListener(event, update) }
  }, [id])
  return enabled
}

// Reuse the classic browser's account key and bounded cache of IDs. Never persist senders or targets.
function notify(account: number, kind: Category, entries: Entry[], show: (notification: Notification) => void, signal: AbortSignal) {
  const work = () => {
    if (signal.aborted || !allowed() || !read(account)[kind]) return
    const seenKey = 'mitte-systemhinweise-gesehen-' + account
    try {
      const known = JSON.parse(localStorage.getItem(seenKey) || '{}')
      const seen = new Set<string>(known[kind])
      const fresh = entries.filter(entry => !seen.has(entry.id))
      if (!fresh.length) return
      const first = fresh[0]!.ziel
      const path = fresh.every(entry => entry.ziel === first) && toCurrentRoute(first)
      const messages = kind === 'nachrichten'
      const target = '/' + (path || (messages ? 'messages' : 'inbox'))
      const body = messages ? 'Neue Nachricht' : 'Neuer Hinweis im Posteingang'
      const notice = new Notification('MITTE OS', { tag: 'mitte-' + kind + '-' + account, body })
      notice.onclick = async () => {
        if (signal.aborted) return
        window.focus()
        notice.close()
        await synchronize()
        const current = getWorkspace()
        if (!signal.aborted && current.phase === 'ready' && current.profile.id === account) router.push(target as Href)
      }
      show(notice)
      for (const entry of fresh) seen.add(entry.id)
      localStorage.setItem(seenKey, JSON.stringify({ ...known, [kind]: [...seen].slice(-200) }))
    } catch { /* The browser may block storage or require a service worker for system alerts. */ }
  }
  if (navigator.locks) void navigator.locks.request(key(account), work).catch(() => {})
  else work()
}

/** Ordinary workspace polling sleeps in hidden tabs. Only request the compact inbox, without marking anything read. */
function background(account: number, update: (items: Unread) => void) {
  let timer: ReturnType<typeof setTimeout>
  let pending: AbortController | undefined
  let since = ''
  async function check() {
    const { signal } = pending = new AbortController()
    try {
      const result = await request('/api/stand?posteingang=1' + since, { account, signal, timeout: 20_000 })
      if ([401, 403, 412].includes(result.status)) return
      if (result.status === 200) {
        const state = await result.json()
        if (signal.aborted || state.konto !== account) return
        since = '&' + new URLSearchParams({ seit: state.version, privat: state.privat })
        update({ nachrichten: state.post, posteingang: state.hinweise })
      }
    } catch { /* Retry after a network interruption. */ }
    if (!signal.aborted && document.hidden && allowed()) timer = setTimeout(check, 15_000)
  }
  function stop() {
    pending?.abort()
    clearTimeout(timer)
    since = ''
  }
  function visibility() {
    stop()
    if (document.hidden) timer = setTimeout(check, 5000)
  }
  visibility()
  document.addEventListener('visibilitychange', visibility)
  return () => {
    stop()
    document.removeEventListener('visibilitychange', visibility)
  }
}

export function useBrowserNotices(account: number, unread: Unread) {
  const { nachrichten, posteingang } = usePreferences(account)
  const [counts, setCounts] = useState({ messages: 0, inbox: 0 })
  const receive = useRef<((items: Unread) => void) | null>(null)
  useEffect(() => {
    const trackers = { nachrichten: createNewsTracker(), posteingang: createNewsTracker() }
    const shown: Partial<Record<Category, Notification>> = {}
    const controller = new AbortController()
    function update(items: Unread) {
      setCounts({ messages: items.nachrichten.length, inbox: items.posteingang.length })
      for (const kind of preferences) {
        const entries = items[kind]
        if (!entries.length) shown[kind]?.close()
        if (!(kind === 'nachrichten' ? nachrichten : posteingang)) continue
        const fresh = new Set(trackers[kind](account, entries.map(item => item.id)))
        if (!fresh.size || (!document.hidden && document.hasFocus())) continue
        notify(account, kind, entries.filter(item => fresh.has(item.id)), notice => {
          shown[kind]?.close()
          shown[kind] = notice
        }, controller.signal)
      }
    }
    receive.current = update
    const stop = (nachrichten || posteingang) && background(account, update)
    return () => {
      controller.abort()
      receive.current = null
      if (stop) stop()
      for (const notice of Object.values(shown)) notice.close()
    }
  }, [account, nachrichten, posteingang])
  useEffect(() => { receive.current?.(unread) }, [account, nachrichten, posteingang, unread])
  return counts
}
