import { Link, router } from 'expo-router'
import { useMemo, useState, type ReactNode } from 'react'
import { FlatList, Pressable, StyleSheet, View } from 'react-native'

import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSelection } from '@/data/workspace'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, radius, spacing } from '@/theme/tokens'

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

function ArticleRail({ id, query, setQuery }: { id: string; query: string | null; setQuery: (value: string | null) => void }) {
  const { top } = useSafeAreaInsets()
  const { compact, target, type, header, split } = useMorning()
  const entries = useDocuments(query ?? '')
  return (
    <View role="navigation" aria-label="Artikel"
      style={[styles.rail, { paddingTop: top }, compact && { width: desktopLayout.sidebar }, !split && styles.inline]}>
      <View style={[styles.header, compact && { minHeight: header }]}>
        <Link href="/library" style={styles.content} numberOfLines={1}>
          <T variant="heading" style={!compact && styles.title}>Dokumentation</T>
        </Link>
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
                style={StyleSheet.flatten([selected ? styles.selected : styles.item, compact && { minHeight: target, paddingVertical: spacing.xs }])}>
                <MorningIcon name="book" size={desktopLayout.navIcon} color={selected ? morning.accent : morning.muted} />
                <T numberOfLines={2} style={[styles.label, compact && { fontSize: type.nav }]}>{item.titel}</T>
              </Pressable>
            </Link>
          )
        }} />
    </View>
  )
}

export function DocumentLayout({ children, id }: { children: ReactNode; id: string }) {
  const { compact, split } = useMorning()
  const [query, setQuery] = useState<string | null>(null)
  return (
    <View style={[styles.layout, compact && !split && styles.stacked]}>
      {/* Keep a focused search and its results above the article when the rail folds. */}
      {(split || (compact && query !== null)) && <ArticleRail id={id} query={query} setQuery={setQuery} />}
      <View style={styles.content}>{children}</View>
    </View>
  )
}

const entry = { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, minHeight: 44 } as const
const styles = StyleSheet.create({
  layout: { flexDirection: 'row', flex: 1, minHeight: 0 },
  content: { flex: 1, minWidth: 0, minHeight: 0 },
  stacked: { flexDirection: 'column' },
  inline: { width: '100%', maxHeight: '40%', borderRightWidth: 0 },
  rail: { width: 250, gap: spacing.sm, paddingHorizontal: spacing.md, borderRightWidth: 1, borderRightColor: morning.line, backgroundColor: morning.sidebar },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  title: { ...geist(615), fontSize: 15 },
  item: entry,
  selected: { ...entry, backgroundColor: morning.selected, borderRadius: radius.md },
  label: { ...geist('list'), fontSize: 13.5, lineHeight: 18, flex: 1, minWidth: 0 }
})
