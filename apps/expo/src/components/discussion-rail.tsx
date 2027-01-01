import { Link, router, type Href } from 'expo-router'
import { useState } from 'react'
import { FlatList, Pressable, StyleSheet, View } from 'react-native'

import { useRelativeTime } from '@/data/use-now'
import { useSelection } from '@/data/workspace'
import { isClosed, latestActivity } from '@/domain/discussions'
import type { Discussion } from '@/domain/types'
import { geist, morning } from '@/theme/morning'
import { radius, spacing } from '@/theme/tokens'

import { IconButton } from './button'
import { FilterChoice } from './filter-choice'
import { filters, questionsPath, useQuestions, type Filter } from './discussion-filters'
import { T } from './text'

function Entry({ item, selected, topic }: { item: Discussion; selected: boolean; topic: string }) {
  const when = useRelativeTime(latestActivity(item))
  const href = topic ? `/question/${item.id}/${topic}` as const : `/question/${item.id}` as const
  return (
    <Link href={href} asChild replace>
      <Pressable accessibilityRole="link" aria-current={selected ? 'page' : undefined} style={selected ? styles.selected : styles.row}>
        <T numberOfLines={2} style={selected ? styles.current : styles.title}>{item.titel}</T>
        <View style={styles.summary}>
          <T variant="small" muted numberOfLines={1} style={styles.name}>{item.person}</T>
          <T variant="small" muted>{when}</T>
        </View>
      </Pressable>
    </Link>
  )
}

/** Keep the Duo list mounted while switching between discussions. */
export function DiscussionRail({ id, topic = '' }: { id: string; topic?: string }) {
  const current = useSelection(state => state.data.fragen.find(item => item.id === id))
  const account = useSelection(state => state.profile.id)
  const [picked, pick] = useState<Filter>()
  const filter = picked ?? (current && isClosed(current) ? 'closed' : current?.vorstellung ? 'introductions' : 'open')
  const scope = filter === 'introductions' || filter === 'mine' ? '' : topic
  const entries = useQuestions(filter, scope)
  if (account === undefined) return null
  const newPath = filter === 'introductions' ? '/question/new/introductions' : '/question/new' + (scope ? '/' + scope : '')
  return (
    <View role="navigation" aria-label="Diskussionen" style={styles.rail}>
      <View style={styles.top}>
        <Link href={questionsPath(filter, account, scope) as Href} replace>
          <T style={styles.current}>‹  {filter === 'open' ? 'Diskussionen' : filters.find(item => item.value === filter)?.label}</T>
        </Link>
        <IconButton label={filter === 'introductions' ? 'Dich vorstellen' : 'Neue Frage'} icon="add"
          color={morning.accent} onPress={() => router.push(newPath as Href)} />
      </View>
      <FilterChoice label="Diskussionen filtern" options={filters} value={filter} onChange={value => pick(value as Filter)} />
      <FlatList data={entries} keyExtractor={item => item.id} contentContainerStyle={styles.list}
        ListEmptyComponent={<T variant="small" muted>Keine Diskussionen.</T>}
        renderItem={({ item }) => <Entry item={item} selected={item.id === id} topic={scope} />} />
    </View>
  )
}

const styles = StyleSheet.create({
  rail: { flex: 1, width: 250, gap: spacing.sm, backgroundColor: morning.sidebar, borderRightWidth: 1, borderRightColor: morning.line, paddingHorizontal: spacing.md },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  row: { gap: 5, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: morning.line },
  selected: { gap: 5, padding: spacing.md, backgroundColor: morning.selected, borderRadius: radius.md },
  title: { ...geist('list'), fontSize: 14, lineHeight: 19 },
  current: { ...geist(615), fontSize: 14, lineHeight: 19 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  name: { flex: 1, minWidth: 0 },
  list: { paddingVertical: spacing.sm }
})
