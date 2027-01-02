import { useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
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
  const index = rows.findLastIndex(row => row.message.id === message)
  const target = index === -1 ? -1 : rows.length - 1 - index
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (target < 0) return
    const handle = setTimeout(() => list.current?.scrollToIndex({ index: target, viewPosition: 0.5, animated: false }), 100)
    return () => clearTimeout(handle)
  }, [message, target, retry])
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
          <View style={item.message.id === message && { backgroundColor: colors.accentSoft }}>
            {item.newDay && <DaySeparator time={item.message.zeit} />}
            {item.firstUnread && <UnreadLine />}
            <Pressable
              onLongPress={() => { longPressFeedback(); setSelected(item) }} delayLongPress={280}
              accessibilityActions={[{ name: 'longpress', label: 'Aktionen anzeigen' }]} onAccessibilityAction={() => setSelected(item)}
            >
              <Bubble row={item} group={group} account={account} {...handlers} />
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
