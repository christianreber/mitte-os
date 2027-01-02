import { router, useGlobalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'

import { ConversationRow } from '@/components/conversation-row'
import { HomeActions } from '@/components/home-actions'
import { Empty } from '@/components/list'
import { MorningIcon } from '@/components/morning-icon'
import { MenuButton } from '@/components/workspace-header'
import { useConversations } from '@/data/use-conversations'
import { useSelection } from '@/data/workspace'
import { listConversations, resolveConversation } from '@/domain/conversations'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, isWeb } from '@/theme/tokens'

/** Keep the same list, filter and scroll position across rooms and layout changes. */
export function ConversationList({ split = false, hidden = false }: { split?: boolean; hidden?: boolean }) {
  const { conversation } = useGlobalSearchParams<{ conversation?: string }>()
  const { duo, type, header, compact, target } = useMorning()
  const me = useSelection(state => state.profile.name)
  const members = useSelection(state => state.data.konten)
  const rooms = useConversations()
  const [query, setQuery] = useState('')
  const visible = useMemo(() => {
    const { active, idle } = listConversations(rooms)
    const term = query.trim().toLocaleLowerCase('de')
    return [...active, ...idle].filter(room => !term || room.members.some(name => name.toLocaleLowerCase('de').includes(term)))
  }, [rooms, query])
  const slug = conversation && members && resolveConversation(rooms, conversation, members)?.slug
  const hit = { width: target, height: target }
  return (
    <View role="navigation" aria-label="Gespräche" nativeID="conversation-list"
      style={[split ? [styles.fixed, { width: compact ? 256 : duo ? 274 : 290 }] : styles.full, hidden && styles.hidden]}>
      {(isWeb || split) && <View style={[styles.head, !split && styles.wide, { minHeight: compact || !split ? header : header + 10 }]}>
        {isWeb && <MenuButton />}
        <Text role="heading" aria-level={1} numberOfLines={1} style={[styles.title, compact && geist(desktopLayout.sectionWeight), { fontSize: split || compact ? type.section : 16 }]}>Nachrichten</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Neue Nachricht" style={[styles.button, hit, !split && styles.near]}
          onPress={() => router.push('/messages/new')}>
          <MorningIcon name="add" color={morning.muted} size={compact ? desktopLayout.navIcon : 19} />
        </Pressable>
        {isWeb && !split && !hidden && <HomeActions />}
      </View>}
      <View style={[styles.search, { minHeight: target }]}>
        <MorningIcon name="search" color={morning.muted} size={15} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Suchen" accessibilityLabel="Gespräche suchen"
          autoCorrect={false} returnKeyType="search" selectionColor={morning.accent} placeholderTextColor={morning.muted}
          style={[styles.input, { fontSize: compact ? type.body : 16, minHeight: target }]} />
        {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Suche löschen"
          style={[styles.button, hit]} onPress={() => setQuery('')}><MorningIcon name="clear" size={15} /></Pressable>}
      </View>
      <FlatList
        data={visible} keyExtractor={room => room.slug} contentContainerStyle={styles.rows}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        ListEmptyComponent={<Empty icon="messages" text={query ? 'Keine Gespräche gefunden.' : 'Hier erscheinen deine Gespräche.'} />}
        renderItem={({ item }) => <ConversationRow room={item} me={me ?? ''} selected={item.slug === slug} />}
      />
    </View>
  )
}
const styles = StyleSheet.create({
  fixed: { backgroundColor: '#F9F7F2', borderRightColor: morning.line, borderRightWidth: 1 },
  full: { flex: 1, backgroundColor: morning.background },
  hidden: { display: 'none' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10 },
  // Same edges as WorkspaceHeader. The title gives way before the bell leaves the screen.
  wide: { gap: 0, paddingHorizontal: 8 },
  near: { marginRight: -4 },
  title: { ...geist(615), color: morning.text, flex: 1, minWidth: 0, marginLeft: 4 },
  button: { alignItems: 'center', justifyContent: 'center' },
  search: { marginHorizontal: 12, marginBottom: 10, borderRadius: 24, borderWidth: 1, borderColor: morning.line,
    backgroundColor: morning.background, paddingLeft: 11, flexDirection: 'row', gap: 6, alignItems: 'center' },
  input: { ...geist(), color: morning.text, minWidth: 0, flex: 1, paddingVertical: 0 },
  rows: { paddingHorizontal: 8, paddingBottom: 16, gap: 2 }
})
