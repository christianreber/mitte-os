import { router, type Href } from 'expo-router'
import { useMemo, useState } from 'react'
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { ChatFrame } from '@/components/chat/chat-frame'
import { MorningIcon } from '@/components/morning-icon'
import { useConversations } from '@/data/use-conversations'
import { useWorkspace } from '@/data/workspace'
import { directSlug, listConversations, resolveConversation } from '@/domain/conversations'
import { georgia, geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, isWeb } from '@/theme/tokens'

import { MessageComposer } from './conversation'

export function NewConversationScreen() {
  const { data, profile } = useWorkspace()
  const { phone, type, contentWidth, compact, target } = useMorning()
  const rooms = useConversations()
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<number[]>([])
  const contacts = useMemo(() => {
    const { active, idle } = listConversations(rooms)
    const members = new Map(data.konten.filter(member => member.status === 'aktiv' && member.konto !== profile.id)
      .map(member => [member.name, member]))
    return [...active, ...idle].flatMap(room => {
      const member = !room.groupStart && members.get(room.name)
      return member ? [{ ...member, recent: room.messages.length > 0 }] : []
    })
  }, [rooms, data.konten, profile.id])
  const people = contacts.filter(member => selected.includes(member.konto))
  const term = search.trim().toLocaleLowerCase('de')
  const visible = contacts.filter(member => !selected.includes(member.konto) && member.name.toLocaleLowerCase('de').includes(term))
  const slug = selected.length === 1 && people[0] ? directSlug(people[0].name) : 'circle-' + selected.toSorted((a, b) => a - b).join('-')
  const room = selected.length && selected.length === people.length ? resolveConversation(rooms, slug, data.konten) : undefined
  function open() {
    if (room) router.replace(('/messages/' + encodeURIComponent(room.slug)) as Href)
  }
  function select(id: number) {
    setSelected(current => [...current, id])
    setSearch('')
  }
  const meta = { fontSize: type.meta }
  const column = { maxWidth: contentWidth, paddingHorizontal: phone ? 12 : 24 }
  return (
    <ChatFrame title="Neue Nachricht" members={[]} onBack={() => router.replace('/messages')}
      list={
        <View style={[styles.column, column]}>
          {isWeb && <Text role="heading" aria-level={1} style={[styles.title, { fontSize: type.title, lineHeight: type.titleLine }]}>Neue Nachricht</Text>}
          <View style={styles.to}>
            <Text style={[styles.label, meta]}>An</Text>
            {people.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              style={styles.tags} contentContainerStyle={styles.chips}>
              {people.map(member => (
                <Pressable key={member.konto} accessibilityRole="button" accessibilityLabel={member.name + ' entfernen'}
                  style={[styles.chip, { minHeight: target }]} onPress={() => setSelected(selected.filter(other => other !== member.konto))}>
                  <Avatar morning name={member.name} size={22} />
                  <Text style={[styles.name, meta]} numberOfLines={1}>{member.name}</Text>
                  <MorningIcon name="close" size={13} color={morning.muted} />
                </Pressable>
              ))}
            </ScrollView>}
            <TextInput accessibilityLabel="Mitglieder suchen" placeholder={people.length ? '' : 'Mitglieder suchen'} value={search}
              onChangeText={setSearch} autoCorrect={false} returnKeyType="done" onSubmitEditing={() => visible[0] && select(visible[0].konto)}
              selectionColor={morning.accent} placeholderTextColor={morning.muted}
              style={[styles.input, { minHeight: target, fontSize: compact ? type.body : 16 }]} />
          </View>
          <FlatList data={visible} keyExtractor={member => String(member.konto)}
            keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={styles.list}
            contentContainerStyle={styles.suggestions}
            ListEmptyComponent={<Text style={[styles.label, meta]}>Keine weiteren Mitglieder gefunden.</Text>}
            renderItem={({ item, index }) => (
              <>
                {item.recent !== visible[index - 1]?.recent && <Text style={[styles.label, styles.section, meta]}>
                  {item.recent ? 'Letzte Kontakte' : 'Weitere Mitglieder'}
                </Text>}
                <Pressable accessibilityRole="button" onPress={() => select(item.konto)}
                  style={({ pressed }) => [styles.person, { minHeight: compact ? 48 : 56 }, (pressed || index === 0) && styles.top]}>
                  <Avatar morning name={item.name} size={compact ? desktopLayout.avatar : 34} />
                  <View style={styles.details}>
                    <Text style={[styles.name, compact && geist('list'), { fontSize: type.body }]} numberOfLines={1}>{item.name}</Text>
                    {!!item.ort && <Text style={[styles.label, meta]} numberOfLines={1}>{item.ort}</Text>}
                  </View>
                  {index === 0 && <MorningIcon name="return" size={15} color={morning.accent} />}
                </Pressable>
              </>
            )}
          />
        </View>
      }
      composer={
        <View style={styles.footer}>
          <View style={styles.actions}>
            <Text style={[styles.label, styles.details, meta]}>{room ? 'Nur du und ' + room.name + ' können das Gespräch lesen.' : 'Wähle eine oder mehrere Personen aus.'}</Text>
            <Button label={people.length > 1 ? 'Gruppe öffnen' : 'Gespräch öffnen'} variant="plain" disabled={!room} onPress={open} />
          </View>
          {room && <MessageComposer key={room.slug} room={room} draftKey={'messages/' + profile.id + '/' + room.members.join('\n')}
            byId={new Map(room.messages.map(message => [message.id, message]))} afterSend={open} />}
        </View>
      }
    />
  )
}

const styles = StyleSheet.create({
  column: { flex: 1, minHeight: 0, width: '100%', marginHorizontal: 'auto', paddingTop: 16 },
  title: { ...georgia(), color: morning.text, marginVertical: 14, letterSpacing: -0.8 },
  to: { flexDirection: 'row', gap: 8, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: morning.line, paddingVertical: 8 },
  tags: { maxWidth: '60%', flexGrow: 0 },
  chips: { gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 22, paddingHorizontal: 9, backgroundColor: morning.sidebar },
  input: { ...geist(), color: morning.text, flex: 1, minWidth: 0 },
  list: { flex: 1, width: '100%', maxWidth: 430, marginVertical: 10 },
  suggestions: { padding: 8, borderRadius: 15, backgroundColor: morning.card, borderWidth: 1, borderColor: morning.line },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 10 },
  details: { flex: 1, minWidth: 0 },
  section: { paddingHorizontal: 8, paddingBottom: 6, paddingTop: 8 },
  top: { backgroundColor: morning.selected },
  label: { ...geist(), color: morning.muted },
  name: { ...geist(525), color: morning.text },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footer: { gap: 8 }
})
