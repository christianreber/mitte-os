import { router, usePathname, type Href } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useConversations } from '@/data/use-conversations'
import { plainText } from '@/domain/markdown'
import { clock } from '@/domain/time'
import { geist, morning, useMorning } from '@/theme/morning'

import { Avatar } from './avatar'
import { MorningIcon } from './morning-icon'

/** Only fresh, unread arrivals while looking at Home. Dismissal never sends a receipt. */
export function MessagePreview() {
  return usePathname() === '/home' ? <HomePreview /> : null
}

function HomePreview() {
  const { phone, duo } = useMorning()
  const { bottom } = useSafeAreaInsets()
  const rooms = useConversations()
  const [id, setId] = useState<string>()
  const unread = useMemo(() => rooms.flatMap(({ slug, unread }) => unread.map(message => ({ slug, message }))), [rooms])
  // The first snapshot is the baseline, including when returning from another route.
  const [previous, setPrevious] = useState(unread)
  if (previous !== unread) {
    setPrevious(unread)
    const known = new Set(previous.map(({ message }) => message.id))
    const latest = unread.filter(({ message }) => !known.has(message.id)).sort((a, b) => b.message.zeit - a.message.zeit)[0]
    if (latest && AppState.currentState === 'active') setId(latest.message.id)
  }
  useEffect(() => {
    if (!id) return
    const clear = () => setId(undefined)
    const subscription = AppState.addEventListener('change', clear)
    const timer = setTimeout(clear, 6000)
    return () => {
      subscription.remove()
      clearTimeout(timer)
    }
  }, [id])
  const item = id && unread.find(({ message }) => message.id === id)
  if (!item) return null
  const { message, slug } = item
  return (
    <View style={[styles.preview, { bottom: bottom + (phone ? 16 : 20) },
      phone ? { left: 23, right: 23 } : { right: 28, width: duo ? 294 : 340 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Nachricht von ' + message.von + ' öffnen'}
        onPress={() => router.push(('/messages/' + encodeURIComponent(slug)) as Href)} style={styles.open}>
        <View>
          <Avatar morning name={message.von} size={40} />
          <View style={styles.dot} />
        </View>
        <View style={styles.copy}>
          <View style={styles.line}>
            <Text numberOfLines={1} style={styles.sender}>{message.von}</Text>
            <Text style={styles.time}>{clock(message.zeit)}</Text>
          </View>
          <Text numberOfLines={1} style={styles.body}>{plainText(message.inhalt) || (message.umfrage ? 'Umfrage' : 'Neue Nachricht')}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Vorschau schließen" onPress={() => setId(undefined)} style={styles.close}>
        <MorningIcon name="close" size={17} color={morning.muted} />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  preview: { position: 'absolute', flexDirection: 'row', alignItems: 'center', backgroundColor: morning.card,
    borderRadius: 21, borderWidth: 0.8, borderColor: morning.line, boxShadow: '0px 4px 20px #39241229' },
  open: { flexDirection: 'row', alignItems: 'center', flex: 1, paddingLeft: 15, paddingVertical: 14, gap: 11 },
  copy: { flex: 1, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 9 },
  sender: { ...geist(615), fontSize: 15, flexShrink: 1, color: morning.text },
  time: { ...geist(), color: morning.muted, fontSize: 13 },
  body: { ...geist(), color: morning.muted, fontSize: 14 },
  dot: { position: 'absolute', backgroundColor: morning.accent, right: -1, bottom: 1,
    width: 10, height: 10, borderRadius: 5, borderColor: morning.card, borderWidth: 1.5 },
  close: { width: 44, height: 44, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center' }
})
