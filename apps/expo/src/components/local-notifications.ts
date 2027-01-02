import * as Notifications from 'expo-notifications'
import { router } from 'expo-router'
import type { Href } from 'expo-router'
import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'

import { useConversations } from '@/data/use-conversations'
import { useWorkspace } from '@/data/workspace'
import { createNewsTracker, noticeSubject, openNotices } from '@/domain/notifications'

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true })
})

/**
 * Tells about news while the app is running. The text never contains the
 * message itself. Push while the app is closed needs a service of its own.
 */
export function useLocalNotifications() {
  const { profile } = useWorkspace()
  const rooms = useConversations()
  const tracker = useRef<ReturnType<typeof createNewsTracker>>(null)
  const news = [
    ...rooms.flatMap(room => room.unread.map(message => ({ id: message.id, body: 'Eine neue Nachricht', path: `/messages/${encodeURIComponent(room.slug)}` }))),
    ...openNotices(profile).map(notice => ({ id: notice.id, body: noticeSubject(notice), path: '/home' }))
  ]
  const ids = news.map(entry => entry.id).join()

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(({ notification }) => {
      const path = notification.request.content.data?.path
      if (typeof path === 'string') router.push(path as Href)
    })
    return () => subscription.remove()
  }, [])
  useEffect(() => {
    tracker.current ??= createNewsTracker()
    const fresh = tracker.current(profile.id, ids ? ids.split(',') : [])
    // Whoever has the app open already sees the counters.
    if (!fresh.length || AppState.currentState === 'active') return
    const first = news.find(entry => entry.id === fresh[0])!
    void Notifications.scheduleNotificationAsync({
      content: { title: 'MITTE OS', body: fresh.length === 1 ? first.body : `${fresh.length} Neuigkeiten`, data: { path: first.path } }, trigger: null
    }).catch(() => undefined)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, profile.id])
}
