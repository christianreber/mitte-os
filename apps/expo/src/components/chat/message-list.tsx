import { useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, StyleSheet, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'

import { longPressFeedback } from '@/components/haptics'
import { Icon } from '@/components/icon'
import { T } from '@/components/text'
import { countNew, endLabel } from '@/domain/chat'
import { colors, radius, spacing } from '@/theme/tokens'

import { Bubble, DaySeparator, EmptyChat, UnreadLine } from './bubble'
import { MessageSheet } from './message-sheet'
import type { SheetView } from './message-sheet'
import { Typing } from './typing'
import type { ChatMessage, MessageListProps } from './types'
import { useHighlight } from './use-highlight'

const endDistance = 80

/** Inverted native list: it opens at the newest message and keeps its place when older ones load. */
export function MessageList({ rows, name, group, features, typing, account, ...handlers }: MessageListProps) {
  const list = useRef<FlatList<ChatMessage>>(null)
  const opened = useRef(false)
  const still = useReducedMotion()
  const [selected, setSelected] = useState<{ row: ChatMessage; view: SheetView } | null>(null)
  const [leftAt, setLeftAt] = useState<string | null>(null)
  const { highlighted, highlight } = useHighlight()
  const newestFirst = rows.toReversed()
  const lastId = rows.at(-1)?.message.id
  const lastOwn = !!rows.at(-1)?.own
  const fresh = countNew(rows, leftAt)

  // The list keeps its place when a message arrives. After sending, the own message has to be visible.
  const sent = useRef(lastId)
  useEffect(() => {
    if (sent.current === lastId) return
    sent.current = lastId
    if (!lastOwn) return
    const frame = requestAnimationFrame(() => list.current?.scrollToOffset({ offset: 0, animated: !still }))
    return () => cancelAnimationFrame(frame)
  }, [lastId, lastOwn, still])

  function jump(id: string) {
    const index = newestFirst.findIndex(row => row.message.id === id)
    if (index < 0) return
    list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: !still })
    highlight(id)
  }
  function open() {
    if (opened.current || !rows.length) return
    opened.current = true
    // Start reading at the first new message. In an inverted list position 1 is the top.
    const index = newestFirst.findIndex(row => row.firstUnread)
    if (index > 5) list.current?.scrollToIndex({ index, viewPosition: 1, animated: false })
  }
  if (!rows.length) return <View style={styles.list}><EmptyChat name={name} group={group} /></View>
  return (
    <View style={styles.list}>
      <FlatList
        ref={list} inverted data={newestFirst} keyExtractor={row => row.message.id} style={styles.list} contentContainerStyle={styles.content}
        keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: endDistance }}
        ListHeaderComponent={typing.length ? <Typing names={typing} /> : undefined} extraData={highlighted}
        scrollEventThrottle={64} onContentSizeChange={open}
        onScroll={({ nativeEvent }) => {
          const away = nativeEvent.contentOffset.y > endDistance
          setLeftAt(before => (away ? before ?? lastId ?? null : null))
        }}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          // The target was not measured yet. Go near it first and then to the exact place.
          list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })
          setTimeout(() => list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }), 120)
        }}
        renderItem={({ item }) => {
          const open = () => { if (!item.message.anruf && !item.hidden) setSelected({ row: item, view: 'actions' }) }
          const press = () => { longPressFeedback(); open() }
          const original = item.quoted?.message.id
          return (
            <View>
              {item.newDay && <DaySeparator time={item.message.zeit} />}
              {item.firstUnread && <UnreadLine />}
              <Pressable
                onLongPress={press} delayLongPress={280}
                // VoiceOver reads the message as one element, so the quote inside needs its own action.
                accessibilityActions={[{ name: 'longpress', label: 'Aktionen anzeigen' }, ...(original ? [{ name: 'original', label: 'Original anzeigen' }] : [])]}
                onAccessibilityAction={({ nativeEvent }) => { if (nativeEvent.actionName === 'original' && original) jump(original); else open() }}
              >
                <Bubble
                  row={item} group={group} account={account} highlighted={highlighted === item.message.id}
                  onJump={jump} onActions={press} onNames={() => { longPressFeedback(); setSelected({ row: item, view: 'details' }) }} {...handlers}
                />
              </Pressable>
            </View>
          )
        }}
      />
      {leftAt !== null && (
        <Pressable accessibilityRole="button" onPress={() => list.current?.scrollToOffset({ offset: 0, animated: !still })} style={[styles.toEnd, !!fresh && styles.fresh]}>
          <Icon name="down" size={16} color={fresh ? colors.onAccent : colors.text} />
          <T variant="small" color={fresh ? colors.onAccent : colors.text}>{endLabel(fresh)}</T>
        </Pressable>
      )}
      <MessageSheet
        row={selected?.row ?? null} start={selected?.view ?? 'actions'} features={features} account={account}
        onClose={() => setSelected(null)} {...handlers}
      />
    </View>
  )
}
const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  toEnd: {
    position: 'absolute', bottom: spacing.md, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 40,
    paddingHorizontal: spacing.lg, borderRadius: radius.full, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card
  },
  fresh: { backgroundColor: colors.accent, borderColor: colors.accent }
})
