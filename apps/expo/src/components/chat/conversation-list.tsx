import { router, useGlobalSearchParams } from 'expo-router'
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native'

import { IconButton } from '@/components/button'
import { ConversationRow } from '@/components/conversation-row'
import { T } from '@/components/text'
import { useConversations } from '@/data/use-conversations'
import { useWorkspace } from '@/data/workspace'
import { listConversations, resolveConversation } from '@/domain/conversations'
import { colors, spacing } from '@/theme/tokens'

export const splitMessagesAt = 1000

/** A sibling of the web slot keeps the same list and scroll position across rooms. */
export function ConversationList() {
  const { conversation } = useGlobalSearchParams<{ conversation?: string }>()
  const { profile, data } = useWorkspace()
  const { width } = useWindowDimensions()
  const rooms = useConversations()
  const { active, idle } = listConversations(rooms)
  const slug = conversation && resolveConversation(rooms, conversation, data.konten)?.slug
  const split = width >= splitMessagesAt
  return (
    <View role="navigation" aria-label="Gespräche" style={[styles.list, split ? styles.fixed : styles.full]}>
      <View style={styles.head}>
        <T variant="heading" role="heading" aria-level={1} style={styles.title}>Nachrichten</T>
        <IconButton label="Neue Nachricht" icon="add" onPress={() => router.push('/messages/new')} />
      </View>
      <FlatList
        data={[...active, ...idle]} keyExtractor={room => room.slug} contentContainerStyle={styles.rows}
        renderItem={({ item }) => <ConversationRow room={item} me={profile.name} selected={item.slug === slug} />}
      />
    </View>
  )
}
const styles = StyleSheet.create({
  list: { borderRightWidth: 1, borderRightColor: colors.line },
  fixed: { width: 300 },
  full: { flex: 1, borderRightWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: spacing.lg },
  title: { flex: 1 },
  rows: { paddingHorizontal: spacing.sm, paddingBottom: spacing.lg }
})
