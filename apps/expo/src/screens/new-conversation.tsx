import { router, type Href } from 'expo-router'
import { useId, useMemo, useRef, useState, type ComponentRef } from 'react'
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { ChatFrame } from '@/components/chat/chat-frame'
import { MorningIcon } from '@/components/morning-icon'
import { showError } from '@/components/notice'
import { useFormDraft, useUnsavedInput } from '@/data/drafts'
import { useConversations } from '@/data/use-conversations'
import { useWorkspace } from '@/data/workspace'
import { directSlug, listConversations, resolveConversation } from '@/domain/conversations'
import { georgia, geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, isWeb } from '@/theme/tokens'

import { MessageComposer } from './conversation'

const nobody: number[] = []
// React Native has no type for this web role.
const listbox: object = isWeb ? { role: 'listbox' } : {}

export function NewConversationScreen() {
  const { data, profile } = useWorkspace()
  const { phone, type, contentWidth, compact, target } = useMorning()
  const rooms = useConversations()
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const listId = useId()
  const [search, setSearch] = useState('')
  const [active, setActive] = useState(0)
  // An empty recipient cannot collide with a named member or an existing group.
  const draftKey = 'messages/' + profile.id + '/'
  const [selected, setSelected, clearSelected] = useFormDraft(draftKey, nobody)
  const contacts = useMemo(() => {
    const { active, idle } = listConversations(rooms)
    const members = new Map(data.konten.filter(member => member.status === 'aktiv' && member.konto !== profile.id)
      .map(member => [member.name, member]))
    return [...active, ...idle].flatMap(room => (!room.groupStart && members.get(room.name)) || [])
  }, [rooms, data.konten, profile.id])
  const list = useRef<FlatList<(typeof contacts)[number]>>(null)
  // Never silently turn a group into a different audience after a refresh.
  const people = selected.map(konto => contacts.find(member => member.konto === konto)
    ?? { konto, name: 'Mitglied nicht mehr verfügbar', status: 'unavailable' })
  const unavailable = people.some(member => member.status !== 'aktiv')
  const term = search.trim().toLocaleLowerCase('de')
  useUnsavedInput(!!term)
  const matches = term ? contacts.filter(member => !selected.includes(member.konto) && member.name.toLocaleLowerCase('de').includes(term)) : []
  const current = Math.min(active, matches.length - 1)
  const slug = people.length === 1 ? directSlug(people[0]!.name) : 'circle-' + people.map(member => member.konto).sort((a, b) => a - b).join('-')
  const room = people.length && !unavailable ? resolveConversation(rooms, slug, data.konten) : undefined

  function find(text: string) {
    setSearch(text)
    setActive(0)
  }
  function select(id: number) {
    setSelected(ids => ids.includes(id) ? ids : [...ids, id])
    find('')
    input.current?.focus()
  }
  function remove(id: number) {
    if (selected.length === 1) clearSelected()
    else setSelected(ids => ids.filter(other => other !== id))
  }
  function keyboard(event: { nativeEvent: { key: string; isComposing?: boolean }; preventDefault: () => void }) {
    if (event.nativeEvent.isComposing) return
    const { key } = event.nativeEvent
    if (key === 'Backspace' && !search && people.length) return remove(selected.at(-1)!)
    if (!term) return
    if (key === 'Escape') find('')
    else if (matches.length && (key === 'ArrowDown' || key === 'ArrowUp')) {
      const index = Math.max(0, Math.min(current + (key === 'ArrowDown' ? 1 : -1), matches.length - 1))
      setActive(index)
      list.current?.scrollToIndex({ index, animated: false, viewPosition: 0.5 })
    } else return
    event.preventDefault()
  }
  /** An unfinished name must never be dropped silently from the recipients. */
  function ready() {
    if (room && !term) return true
    showError(unavailable ? 'Ein Mitglied ist nicht mehr verfügbar. Prüfe die Empfänger vor dem Senden.'
      : term ? 'Wähle den Namen aus der Liste aus oder leere das Feld.' : 'Wähle zuerst aus, wer die Nachricht bekommt.')
    input.current?.focus()
    return false
  }
  function open() {
    if (!room) return
    clearSelected()
    router.replace(('/messages/' + encodeURIComponent(room.slug)) as Href)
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
                  style={[styles.chip, { minHeight: target }]} onPress={() => remove(member.konto)}>
                  <Avatar morning name={member.name} size={22} />
                  <Text style={[styles.name, meta]} numberOfLines={1}>{member.name}</Text>
                  <MorningIcon name="close" size={13} color={morning.muted} />
                </Pressable>
              ))}
            </ScrollView>}
            <TextInput ref={input} autoFocus accessibilityLabel="Mitglieder suchen" placeholder={people.length ? '' : 'Name'} value={search}
              role="combobox" aria-expanded={!!term} {...(isWeb && { 'aria-autocomplete': 'list', 'aria-controls': listId,
                'aria-activedescendant': matches[current] && listId + matches[current].konto })}
              onChangeText={find} onKeyPress={keyboard} autoCorrect={false} autoComplete="off" autoCapitalize="words" returnKeyType="done"
              submitBehavior="submit" onSubmitEditing={() => { const match = matches[current]; if (match) select(match.konto) }}
              selectionColor={morning.accent} placeholderTextColor={morning.muted}
              style={[styles.input, { minHeight: target, fontSize: compact ? type.body : 16 }]} />
          </View>
          {!!term && <FlatList ref={list} data={matches} keyExtractor={member => String(member.konto)} extraData={current}
            onScrollToIndexFailed={({ index, averageItemLength }) => list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })}
            nativeID={listId} {...listbox} aria-label="Passende Mitglieder"
            keyboardShouldPersistTaps="handled" style={styles.list} contentContainerStyle={styles.suggestions}
            ListEmptyComponent={<Text style={[styles.label, styles.empty, meta]}>Niemand gefunden.</Text>}
            renderItem={({ item, index }) => (
              <Pressable nativeID={listId + item.konto} role="option" aria-selected={index === current} tabIndex={-1} onPress={() => select(item.konto)}
                onHoverIn={() => setActive(index)}
                style={[styles.person, { minHeight: compact ? 44 : 56 }, index === current && styles.top]}>
                <Avatar morning name={item.name} size={compact ? desktopLayout.avatar : 34} />
                <View style={styles.details}>
                  <Text style={[styles.name, compact && geist('list'), { fontSize: type.body }]} numberOfLines={1}>{item.name}</Text>
                  {!!item.ort && <Text style={[styles.label, meta]} numberOfLines={1}>{item.ort}</Text>}
                </View>
              </Pressable>
            )}
          />}
        </View>
      }
      composer={<MessageComposer draftKey={draftKey} members={room?.members ?? []} name={room?.name} beforeSend={ready} afterSend={open} />}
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
  list: { flexGrow: 0, flexShrink: 1, width: '100%', maxWidth: 360, marginTop: 8, borderRadius: 14, backgroundColor: morning.card,
    borderWidth: 1, borderColor: morning.line, boxShadow: '0px 5px 24px #3222101a' },
  suggestions: { padding: 6 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 9 },
  details: { flex: 1, minWidth: 0 },
  empty: { padding: 10 },
  top: { backgroundColor: morning.selected },
  label: { ...geist(), color: morning.muted },
  name: { ...geist(525), color: morning.text }
})
