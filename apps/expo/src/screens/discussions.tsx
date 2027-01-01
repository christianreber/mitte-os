import { router, useLocalSearchParams } from 'expo-router'
import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { Choice } from '@/components/choice'
import { DiscussionRow } from '@/components/discussion-row'
import { Chips, Empty } from '@/components/list'
import { ListPage } from '@/components/page'
import { useSelection } from '@/data/workspace'
import { inTopic, savedDiscussions } from '@/domain/discussion-workflow'
import { filterDiscussions, type DiscussionFilter } from '@/domain/discussions'
import { spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

type Filter = DiscussionFilter | 'saved'

export function TopicFilter({ label, path, topic }: { label: string; path: string; topic: string }) {
  const projects = useSelection(state => state.data.projekte)
  const options = [{ label: 'Alle Themen', value: '' }, { label: 'Allgemein', value: 'general' },
    ...(projects ?? []).map(project => ({ label: project.titel, value: project.id }))]
  return (
    <Choice label={label} options={options} value={topic}
      onChange={value => router.replace((path + (value ? '/' + value : '')) as Href)} />
  )
}

export function DiscussionsScreen({ initialFilter: filter = 'open' }: { initialFilter?: Filter }) {
  const { topic = '', member } = useLocalSearchParams<{ topic?: string; member?: string }>()
  const discussions = useSelection(state => state.data.fragen)
  const name = useSelection(state => state.profile.name)
  const id = useSelection(state => state.profile.id)
  const saved = useSelection(state => filter === 'saved' ? state.profile.persoenlich?.gemerkt : undefined)
  const person = useSelection(state => member ? state.data.konten.find(entry => String(entry.konto) === member) : undefined)
  if (!discussions || name === undefined || id === undefined) return null
  if (member && !person) return <MissingScreen text="Dieses Mitglied ist nicht verfügbar." />
  const intro = filter === 'introductions'
  const suffix = topic ? '/' + topic : ''
  const filters: { value: Filter; label: string; path: string }[] = [
    { value: 'open', label: 'Offene Fragen', path: '/questions' },
    { value: 'mine', label: 'Von mir erstellt', path: '/questions/created/' + id },
    { value: 'closed', label: 'Abgeschlossen', path: '/closed' },
    { value: 'saved', label: 'Gespeichert', path: '/saved' },
    { value: 'introductions', label: 'Vorstellungen', path: '/questions/introductions' }
  ]
  const visible = filter === 'saved' ? savedDiscussions(discussions, saved ?? [], topic)
    : filterDiscussions(discussions, filter, person?.name ?? name).filter(entry => inTopic(entry, topic))
  function change(next: Filter) {
    const path = filters.find(entry => entry.value === next)!.path
    router.replace((next === 'mine' || next === 'introductions' ? path : path + suffix) as Href)
  }
  const action = intro ? { label: 'Dich vorstellen', onPress: () => router.push('/question/new/introductions') }
    : { label: 'Neue Frage', onPress: () => router.push(('/question/new' + suffix) as Href) }
  const other = person && person.konto !== id
  return (
    <ListPage
      title={other ? 'Diskussionen von ' + person.name : 'Diskussionen'} large data={visible} keyOf={entry => entry.id}
      actions={[{ ...action, icon: 'add' }]}
      top={<View style={styles.filters}>
        <Chips label="Diskussionen filtern" options={filters} value={filter} onChange={change} />
        {!intro && filter !== 'mine' && (
          <TopicFilter label="Thema" topic={topic} path={filters.find(item => item.value === filter)!.path} />
        )}
      </View>}
      empty={<Empty icon="discussions" text={intro ? 'Hier kannst du dich als erste Person vorstellen.' :
        filter === 'saved' ? 'Keine gespeicherten Diskussionen.' : 'Hier gibt es gerade keine Diskussionen.'} />}
      renderItem={({ item }) => <DiscussionRow discussion={item} topicPath={topic} />}
    />
  )
}
const styles = StyleSheet.create({ filters: { paddingHorizontal: spacing.sm, gap: spacing.sm, paddingBottom: spacing.md } })
