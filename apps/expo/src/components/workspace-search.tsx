import { Link, router, type Href } from 'expo-router'
import { useDeferredValue, useMemo, useRef, useState, type ComponentRef } from 'react'
import { FlatList, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View, type TextInputKeyPressEvent } from 'react-native'

import { noteActivity } from '@/data/polling'
import { useConversations } from '@/data/use-conversations'
import { useMeetings } from '@/data/use-meetings'
import { useWorkspace } from '@/data/workspace'
import { searchWorkspace, type SearchResult } from '@/domain/discovery'
import { geist, georgia, morning, useMorning } from '@/theme/morning'
import { desktopLayout } from '@/theme/tokens'

import { MorningIcon } from './morning-icon'
import { PanelClose } from './morning-panel'
import type { IconProps } from './morning-paths'

const icons: Record<SearchResult['kind'], IconProps['name']> = {
  project: 'project', question: 'discussions', task: 'tasks', event: 'calendar', document: 'document',
  decision: 'check', team: 'members', member: 'members', feedback: 'discussions', conversation: 'messages'
}

type Props = { close: () => void; dismiss?: () => void; standalone?: boolean }

export function WorkspaceSearch({ close, dismiss = close, standalone }: Props) {
  const { phone, desktop, compact, header, type, target } = useMorning()
  const touchPhone = phone && !compact
  const iconSize = compact ? desktopLayout.navIcon : phone ? 19 : 17
  const { fontScale } = useWindowDimensions()
  const { data, profile } = useWorkspace()
  const rooms = useConversations()
  const [query, setQuery] = useState('')
  const term = useDeferredValue(query.trim())
  const { value: meetings } = useMeetings(!!profile.konferenz && !!term)
  const results = useMemo(() => searchWorkspace(term, data, rooms, profile, meetings), [term, data, rooms, profile, meetings])
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const list = useRef<FlatList<SearchResult>>(null)
  const scroll = useRef({ offset: 0, height: 0 })
  const [selection, select] = useState<string>()
  const active = Math.max(0, selection ? results.findIndex(item => item.href === selection) : 0)
  const minimum = compact ? desktopLayout.discussionHeight : phone ? 74 : desktop ? 61 : 58
  const rowHeight = Math.max(minimum, Math.ceil((type.body + type.meta + 10) * fontScale) + 10)
  const meta = [styles.meta, { fontSize: type.meta }]

  function change(text: string) {
    setQuery(text)
    select(undefined)
    list.current?.scrollToOffset({ offset: 0, animated: false })
  }

  function onKeyPress(event: TextInputKeyPressEvent) {
    const key = event.nativeEvent as unknown as KeyboardEvent
    if (key.isComposing || !results.length || (key.key !== 'ArrowUp' && key.key !== 'ArrowDown')) return
    event.preventDefault()
    const next = (active + (key.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
    select(results[next]!.href)
    // Keep focus in the field and move the list only when crossing a visible edge.
    const { offset, height } = scroll.current
    const top = next * rowHeight
    if (top < offset || top + rowHeight > offset + height) {
      list.current?.scrollToOffset({ offset: top < offset ? top : top + rowHeight - height, animated: false })
    }
  }

  function submit(text: string) {
    // An immediate Return after paste can precede the deferred render.
    const result = text.trim() === term ? results[active] : searchWorkspace(text, data, rooms, profile, meetings)[0]
    if (!result) return
    close()
    router.push(result.href as Href)
  }

  return (
    <View style={[styles.panel, touchPhone && styles.phone]}>
      {standalone && !touchPhone && <Text role="heading" aria-level={1} style={styles.srOnly}>Suche</Text>}
      {touchPhone && <View style={styles.heading}>
        <Text role="heading" aria-level={standalone ? 1 : 2} style={[styles.title, { fontSize: type.title, lineHeight: type.titleLine }]}>Suche</Text>
        <PanelClose onPress={dismiss} />
      </View>}
      <View nativeID="workspace-search-field" style={[styles.field, touchPhone ? styles.phoneField : styles.border, compact && { minHeight: header }]}>
        <MorningIcon name="search" color={morning.muted} size={iconSize} />
        <TextInput
          ref={input} autoFocus autoCorrect={false} autoCapitalize="none" returnKeyType="search" blurOnSubmit={false}
          aria-label="Arbeitsbereich durchsuchen" placeholder="Name, Thema oder MIT-Nummer" placeholderTextColor={morning.muted}
          selectionColor={morning.accent} style={[styles.input, { minHeight: target, fontSize: compact ? type.body : 16 }]}
          value={query} onChange={noteActivity} onChangeText={change} onKeyPress={onKeyPress}
          onSubmitEditing={event => submit(event.nativeEvent.text)}
        />
        {!!query && <Pressable
          accessibilityRole="button" accessibilityLabel="Suchtext löschen"
          onPress={() => { change(''); input.current?.focus() }} style={[styles.control, { width: target, minHeight: target }]}
        ><MorningIcon name="clear" size={17} color={morning.muted} /></Pressable>}
        {(compact || desktop) && <Pressable
          accessibilityRole="button" accessibilityLabel="Schließen" onPress={dismiss}
          style={[styles.control, { minWidth: target, minHeight: target }]}
        ><Text style={styles.esc}>esc</Text></Pressable>}
        {!compact && !phone && !desktop && <PanelClose onPress={dismiss} />}
      </View>
      <Text accessibilityLiveRegion="polite" style={[meta, styles.count, touchPhone && styles.phoneCount]}>
        {term ? results.length ? results.length + ' Treffer' : 'Keine Treffer.' : 'Finde Aufgaben, Projekte, Personen, Beiträge und Nachrichten.'}
      </Text>
      <FlatList
        ref={list} data={results} extraData={active} keyExtractor={item => item.href} style={styles.list}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        getItemLayout={(_, index) => ({ index, length: rowHeight, offset: rowHeight * index })}
        onLayout={event => { scroll.current.height = event.nativeEvent.layout.height }}
        onScroll={event => { scroll.current.offset = event.nativeEvent.contentOffset.y }} scrollEventThrottle={16}
        renderItem={({ item, index }) => {
          const selected = index === active
          const color = selected ? morning.accent : morning.muted
          return (
            <Link href={item.href as Href} asChild>
              <Pressable
                accessibilityRole="link" aria-current={selected ? 'true' : undefined}
                onPress={close} onFocus={() => select(item.href)}
                onPointerMove={event => { if (!selected && event.nativeEvent.pointerType === 'mouse') select(item.href) }}
                style={StyleSheet.flatten([styles.row, { height: rowHeight }, selected && styles.selected])}
              >
                <MorningIcon name={icons[item.kind]} color={color} size={iconSize} />
                <View style={styles.texts}>
                  <Text numberOfLines={1} style={[styles.result, { fontSize: type.body }]}>{item.title}</Text>
                  <Text numberOfLines={1} style={meta}>{item.subtitle}</Text>
                </View>
                <MorningIcon name={selected && !touchPhone ? 'return' : 'next'} color={touchPhone ? morning.muted : color} size={14} />
              </Pressable>
            </Link>
          )
        }}
      />
      {!phone && <View style={styles.footer}>
        <View style={styles.hint}>
          <MorningIcon name="arrowUp" size={13} color={morning.muted} />
          <MorningIcon name="arrowDown" size={13} color={morning.muted} />
          <Text style={meta}>Auswählen</Text>
        </View>
        <View style={styles.hint}>
          <MorningIcon name="return" size={13} color={morning.muted} />
          <Text style={meta}>Öffnen</Text>
        </View>
        <Text style={[meta, styles.scope]}>MITTE OS durchsuchen</Text>
      </View>}
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { flex: 1, minHeight: 0, paddingHorizontal: 16 },
  phone: { paddingHorizontal: 20, paddingTop: 10 },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  title: { ...georgia(), color: morning.text, letterSpacing: -0.8 },
  field: { flexDirection: 'row', alignItems: 'center', paddingLeft: 10, gap: 8 },
  phoneField: { minHeight: 44, backgroundColor: morning.sidebar, borderRadius: 16, paddingLeft: 12 },
  border: { borderBottomWidth: 1, borderColor: morning.line, minHeight: 60, paddingRight: 4 },
  input: { ...geist(), color: morning.text, flex: 1, minWidth: 0, padding: 0 },
  control: { alignItems: 'center', justifyContent: 'center' },
  esc: { ...geist(525), fontSize: 12, color: morning.muted, backgroundColor: morning.sidebar, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7 },
  count: { paddingHorizontal: 6, paddingTop: 12, paddingBottom: 9 },
  phoneCount: { paddingTop: 18, paddingBottom: 12 },
  list: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderRadius: 11 },
  selected: { backgroundColor: morning.selected },
  texts: { flex: 1, minWidth: 0, gap: 3 },
  result: { ...geist('list'), color: morning.text },
  meta: { ...geist(), color: morning.muted },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 20, borderTopWidth: 1, borderColor: morning.line, minHeight: 44, paddingHorizontal: 6 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  scope: { flex: 1, textAlign: 'right' }
})
