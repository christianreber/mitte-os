import { Link, router } from 'expo-router'
import { useMemo, useState, type ReactNode } from 'react'
import { FlatList, Pressable, StyleSheet, View } from 'react-native'

import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSelection } from '@/data/workspace'
import { geist, morning, useMorning } from '@/theme/morning'
import { radius, spacing } from '@/theme/tokens'

import { IconButton } from './button'
import { Field } from './form'
import { Empty } from './list'
import { MorningIcon } from './morning-icon'
import { T } from './text'

export function useDocuments(query: string) {
  const documents = useSelection(state => state.data.dokumente)
  const hidden = useSelection(state => state.profile.sperren)
  const term = query.trim().toLocaleLowerCase('de')
  return useMemo(() => (documents ?? []).flatMap(article => {
    const current = article.fassungen.at(-1)
    if (!current || hidden?.includes(['dokumente', article.id, -article.fassungen.length].join('/'))) return []
    if (term && !(current.titel + ' ' + current.inhalt).toLocaleLowerCase('de').includes(term)) return []
    return [{ ...current, article: article.id, comments: article.kommentare?.filter(item => !item.geloescht).length ?? 0 }]
  }).sort((a, b) => b.zeit - a.zeit), [documents, hidden, term])
}

function ArticleRail({ id }: { id: string }) {
  const { top } = useSafeAreaInsets()
  const [query, setQuery] = useState<string | null>(null)
  const entries = useDocuments(query ?? '')
  return (
    <View role="navigation" aria-label="Artikel" style={[styles.rail, { paddingTop: top }]}>
      <View style={styles.header}>
        <Link href="/library" style={styles.content} numberOfLines={1}><T style={styles.title}>Dokumentation</T></Link>
        <IconButton label="Artikel suchen" icon={query === null ? 'search' : 'close'} aria-expanded={query !== null}
          onPress={() => setQuery(query === null ? '' : null)} />
        <IconButton label="Neuer Artikel" icon="add" color={morning.accent} onPress={() => router.push('/library/new')} />
      </View>
      {query !== null && <Field label="Artikel suchen" autoFocus value={query} onChangeText={setQuery}
        onKeyPress={event => { if (event.nativeEvent.key === 'Escape') setQuery(null) }} />}
      <FlatList data={entries} keyExtractor={item => item.article}
        ListEmptyComponent={<Empty text="Keine passenden Artikel." icon="knowledge" />}
        renderItem={({ item }) => {
          const selected = id === item.article
          return (
            <Link href={'/library/' + item.article} asChild replace>
              <Pressable accessibilityRole="link" aria-current={selected ? 'page' : undefined}
                style={selected ? styles.selected : styles.item}>
                <MorningIcon name="book" size={16} color={selected ? morning.accent : morning.muted} />
                <T numberOfLines={2} style={styles.label}>{item.titel}</T>
              </Pressable>
            </Link>
          )
        }} />
    </View>
  )
}

export function DocumentLayout({ children, id }: { children: ReactNode; id: string }) {
  const { phone } = useMorning()
  return (
    <View style={styles.layout}>
      {!phone && <ArticleRail id={id} />}
      <View style={styles.content}>{children}</View>
    </View>
  )
}

const entry = { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, minHeight: 44 } as const
const styles = StyleSheet.create({
  layout: { flexDirection: 'row', flex: 1, minHeight: 0 },
  content: { flex: 1, minWidth: 0, minHeight: 0 },
  rail: { width: 250, gap: spacing.sm, paddingHorizontal: spacing.md, borderRightWidth: 1, borderRightColor: morning.line, backgroundColor: morning.sidebar },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  title: { ...geist(615), fontSize: 15 },
  item: entry,
  selected: { ...entry, backgroundColor: morning.selected, borderRadius: radius.md },
  label: { ...geist('list'), fontSize: 13.5, lineHeight: 18, flex: 1, minWidth: 0 }
})
