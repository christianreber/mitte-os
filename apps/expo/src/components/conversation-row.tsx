import { Link, type Href } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { Conversation } from '@/domain/conversations'
import { plainText } from '@/domain/markdown'
import { clock, dayLabel } from '@/domain/time'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout } from '@/theme/tokens'

import { Avatar } from './avatar'
import { CallButton } from './call-button'

function shortTime(time: number) {
  const day = dayLabel(time)
  if (day === 'Heute') return clock(time)
  if (day === 'Gestern') return day
  return new Date(time).toLocaleDateString('de-DE', Date.now() - time < 604800000
    ? { weekday: 'short' } : { day: 'numeric', month: 'numeric' })
}

export function ConversationAvatar({ members, size }: { members: string[]; size: number }) {
  if (members.length === 1) return <Avatar morning name={members[0]!} size={size} />
  const small = Math.round(size * 0.67)
  return (
    <View style={{ width: size, height: size }}>
      <Avatar morning name={members[0]!} size={small} />
      <View style={styles.second}><Avatar morning name={members[1]!} size={small} /></View>
    </View>
  )
}

export function ConversationRow({ room, me, selected }: { room: Conversation; me: string; selected?: boolean }) {
  const { type, compact, phone } = useMorning()
  const last = room.messages.at(-1)
  const sender = !last ? '' : last.von === me ? 'Du: ' : room.groupStart ? last.von.split(' ')[0] + ': ' : ''
  const count = room.unread.length
  const meta = { fontSize: type.meta, lineHeight: type.meta + 5 }
  // Selection follows the route. An independent press-in/out tint flashes between the two on Safari.
  return (
    <View style={[styles.container, compact && styles.compactContainer, selected && styles.selected]}>
      <Link href={('/messages/' + encodeURIComponent(room.slug)) as Href} asChild>
        <Pressable accessibilityRole="link" aria-current={selected ? 'page' : undefined}
          style={StyleSheet.flatten([styles.row, compact && styles.compact])}>
          <ConversationAvatar members={room.members} size={compact ? desktopLayout.avatar : phone ? 42 : 38} />
          <View style={styles.main}>
            <View style={styles.line}>
              <Text numberOfLines={1} style={[styles.name, compact && !count && geist('list'), { fontSize: type.body }]}>{room.name}</Text>
              {last && <Text style={[styles.text, { fontSize: compact ? type.meta : type.meta - 1 }]}>{shortTime(last.zeit)}</Text>}
            </View>
            {last && <View style={styles.line}>
              <Text numberOfLines={1} style={[styles.text, meta, styles.grow]}>
                {sender + (last.anruf ? 'Verpasster Anruf' : plainText(last.inhalt))}
              </Text>
              {count > 0 && <Text style={styles.count}>{count > 99 ? '99+' : count}</Text>}
            </View>}
          </View>
        </Pressable>
      </Link>
      {!room.groupStart && room.members.length === 1 && <CallButton name={room.name} />}
    </View>
  )
}
const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center', borderRadius: 12 },
  compactContainer: { borderRadius: 8 },
  row: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 7, minHeight: 68, borderRadius: 12 },
  compact: { minHeight: desktopLayout.discussionHeight, paddingVertical: 5, borderRadius: 8 },
  selected: { backgroundColor: morning.selected },
  main: { flex: 1, minWidth: 0, gap: 2 },
  grow: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { ...geist(615), color: morning.text, flex: 1, minWidth: 0 },
  text: { ...geist(), color: morning.muted },
  count: { ...geist(615), color: morning.white, backgroundColor: morning.accent, fontSize: 11,
    minWidth: 17, lineHeight: 17, paddingHorizontal: 4, textAlign: 'center', borderRadius: 9, overflow: 'hidden' },
  second: { position: 'absolute', right: 0, bottom: 0, borderWidth: 1, borderRadius: 30, borderColor: morning.background }
})
