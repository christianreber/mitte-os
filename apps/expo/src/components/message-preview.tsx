import { router, usePathname, type Href } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useConversations } from '@/data/use-conversations'
import { plainText } from '@/domain/markdown'
import { clock } from '@/domain/time'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout } from '@/theme/tokens'

import { Avatar } from './avatar'
import { MorningIcon } from './morning-icon'

/** Only fresh, unread arrivals while looking at Home. Dismissal never sends a receipt. */
export function MessagePreview() {
  return usePathname() === '/home' ? <HomePreview /> : null
}

function HomePreview() {
  const { phone, compact, type, target } = useMorning()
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
    <View style={[styles.preview, { bottom: bottom + 16 },
      phone ? { left: 20, right: 20 } : { right: 18, width: 300 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Nachricht von ' + message.von + ' öffnen'}
        onPress={() => router.push(('/messages/' + encodeURIComponent(slug)) as Href)} style={styles.open}>
        <View>
          <Avatar morning name={message.von} size={compact ? desktopLayout.avatar : 36} />
          <View style={styles.dot} />
        </View>
        <View style={styles.copy}>
          <View style={styles.line}>
            <Text numberOfLines={1} style={[styles.sender, { fontSize: type.body }]}>{message.von}</Text>
            <Text style={[styles.time, { fontSize: type.meta }]}>{clock(message.zeit)}</Text>
          </View>
          <Text numberOfLines={1} style={[styles.body, { fontSize: type.meta }]}>{plainText(message.inhalt) || (message.umfrage ? 'Umfrage' : 'Neue Nachricht')}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Vorschau schließen" onPress={() => setId(undefined)}
        style={[styles.close, { width: target, height: target }]}>
        <MorningIcon name="close" size={15} color={morning.muted} />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  preview: { position: 'absolute', flexDirection: 'row', alignItems: 'center', backgroundColor: morning.card,
    borderRadius: 14, borderWidth: 0.8, borderColor: morning.line, boxShadow: '0px 4px 18px #32221020' },
  open: { flexDirection: 'row', alignItems: 'center', flex: 1, paddingLeft: 12, paddingVertical: 10, gap: 9 },
  copy: { flex: 1, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 9 },
  sender: { ...geist(525), flexShrink: 1, color: morning.text },
  time: { ...geist(), color: morning.muted },
  body: { ...geist(), color: morning.muted },
  dot: { position: 'absolute', backgroundColor: morning.accent, right: -1, bottom: 1,
    width: 10, height: 10, borderRadius: 5, borderColor: morning.card, borderWidth: 1.5 },
  close: { alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center' }
})
