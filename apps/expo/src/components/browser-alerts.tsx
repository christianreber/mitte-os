import { router, usePathname, type Href } from 'expo-router'
import { useEffect, useMemo } from 'react'

import { isDesktop, useBrowserNotices } from '@/data/browser-notices'
import { useConversations } from '@/data/use-conversations'
import { getWorkspace, synchronize, useWorkspace } from '@/data/workspace'
import { countTopics } from '@/domain/discovery'
import { openNotices } from '@/domain/notifications'
import { toCurrentRoute, toPreviousRoute } from '@/domain/routes'

import { IncomingCall } from './incoming-call'
export { default as BrowserSettings } from './browser-settings'

export default function BrowserAlerts() {
  const { profile, data } = useWorkspace()
  const path = usePathname()
  const rooms = useConversations()
  const unread = useMemo(() => ({
    nachrichten: rooms.flatMap(room => {
      if (!room.unread.length) return []
      const ziel = toPreviousRoute('messages/' + encodeURIComponent(room.slug)) ?? 'nachrichten'
      return room.unread.map(({ id }) => ({ id, ziel }))
    }),
    posteingang: openNotices(profile)
  }), [rooms, profile])
  const latest = useBrowserNotices(profile.id, unread)
  const messages = latest.nachrichten.length
  const inbox = useMemo(() => countTopics(latest.posteingang, profile, data), [latest, profile, data])
  // The isolated preload reads the same limited snapshot as the classic client.
  // No message text, member profiles, credentials or native methods cross this boundary.
  useEffect(() => {
    if (!isDesktop || !navigator.userAgent.split(' ').includes('MitteExpo/1')) return
    const current = toPreviousRoute(location.pathname.slice('/os/'.length))
    const room = rooms.find(item => current === toPreviousRoute('messages/' + encodeURIComponent(item.slug)))
    const last = room?.messages.at(-1)
    const state = {
      konto: profile.id,
      post: unread.nachrichten.filter(entry => entry.ziel !== current),
      hinweise: unread.posteingang.map(({ id, art, ziel }) => ({ id, art, ziel })),
      offen: room && { ziel: current, id: last?.von === profile.name ? undefined : last?.id },
      thema: current?.match(/^(?:aufgabe|projekt|frage|entscheidung|feedback|wissen)\/[\w-]+/)?.[0]
    }
    async function open(target: string, account: number) {
      if (account !== profile.id || typeof target !== 'string') return
      const link = toCurrentRoute(target)
      if (!link) return
      await synchronize()
      const workspace = getWorkspace()
      if (workspace.phase === 'ready' && workspace.profile.id === account) router.push(('/' + link) as Href)
    }
    const host = window as Window & { mitteDesktop?: { state: typeof state; open: typeof open } }
    host.mitteDesktop = { state, open }
    window.dispatchEvent(new Event('mitte-read'))
    return () => { delete host.mitteDesktop }
  }, [path, profile.id, profile.name, rooms, unread])
  useEffect(() => {
    const { dataset } = document.body
    dataset.unreadMessages = String(messages)
    dataset.unreadInbox = String(inbox)
    // The title adds up the numbers beside the bell and the messages link.
    // Each screen sets its own title, including after a detail view finishes loading.
    const count = messages + inbox
    const prefix = '(' + count + ') '
    const update = () => {
      if (count && !document.title.startsWith(prefix)) document.title = prefix + document.title
    }
    const observer = new MutationObserver(update)
    if (count) observer.observe(document.head, { childList: true, subtree: true, characterData: true })
    update()
    return () => {
      observer.disconnect()
      if (document.title.startsWith(prefix)) document.title = document.title.slice(prefix.length)
      delete dataset.unreadMessages
      delete dataset.unreadInbox
    }
  }, [inbox, messages])
  return profile.konferenz === 'lokal' || profile.konferenz === 'cloud' ? <IncomingCall account={profile.id} /> : null
}
