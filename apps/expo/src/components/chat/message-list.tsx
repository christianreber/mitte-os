import { useLocalSearchParams } from 'expo-router'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { FlatList, Pressable, StyleSheet, View } from 'react-native'

import { longPressFeedback } from '@/components/haptics'
import { T } from '@/components/text'
import { colors, spacing } from '@/theme/tokens'

import { Bubble, DaySeparator, UnreadLine } from './bubble'
import { MessageSheet } from './message-sheet'
import type { ChatMessage, MessageListProps } from './types'

/** Inverted native list: it opens at the newest message and keeps its place when older ones load. */
export function MessageList({ rows, group, features, typing, account, ...handlers }: MessageListProps) {
  const { message } = useLocalSearchParams<{ message?: string }>()
  const list = useRef<FlatList<ChatMessage>>(null)
  const [jump, setJump] = useState<{ id: string; from?: string }>()
  // A new link replaces the last jump to a quoted message.
  const marked = jump && jump.from === message ? jump.id : message
  const index = rows.findLastIndex(row => row.message.id === marked)
  const found = index >= 0
  const [retry, setRetry] = useState(0)
  const reveal = useEffectEvent(() => list.current?.scrollToIndex({ index: rows.length - 1 - index, viewPosition: 0.5, animated: false }))
  // New arrivals shift the index. They must not pull the reader back.
  useEffect(() => {
    if (!found) return
    const handle = setTimeout(() => reveal(), 100)
    return () => clearTimeout(handle)
  }, [marked, jump, found, retry])
  const [selected, setSelected] = useState<ChatMessage | null>(null)
  return (
    <>
      <FlatList
        ref={list} onScrollToIndexFailed={({ index, averageItemLength }) => {
          list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false })
          if (retry < 3) setRetry(retry + 1)
        }}
        inverted data={rows.toReversed()} keyExtractor={row => row.message.id} style={styles.list} contentContainerStyle={styles.content}
        keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
        ListHeaderComponent={typing ? <T variant="small" muted accessibilityLiveRegion="polite" style={styles.typing}>{typing}</T> : undefined}
        renderItem={({ item }) => (
          <View style={item.message.id === marked && { backgroundColor: colors.accent + '17' }}>
            {item.newDay && <DaySeparator time={item.message.zeit} />}
            {item.firstUnread && <UnreadLine />}
            <Pressable
              onLongPress={() => { longPressFeedback(); setSelected(item) }} delayLongPress={280}
              accessibilityActions={[{ name: 'longpress', label: 'Aktionen anzeigen' }]} onAccessibilityAction={() => setSelected(item)}
            >
              <Bubble
                row={item} group={group} account={account} {...handlers}
                onJump={id => { setRetry(0); setJump({ id, from: message }) }} onActions={() => { longPressFeedback(); setSelected(item) }}
              />
            </Pressable>
          </View>
        )}
      />
      <MessageSheet row={selected} features={features} account={account} onClose={() => setSelected(null)} {...handlers} />
    </>
  )
}
const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  typing: { paddingTop: spacing.sm }
})
