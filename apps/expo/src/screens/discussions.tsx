import { router, useLocalSearchParams } from 'expo-router'
import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { FilterChoice } from '@/components/filter-choice'
import { filters, questionsPath, useQuestions, type Filter } from '@/components/discussion-filters'
import { DiscussionRow } from '@/components/discussion-row'
import { changeFilter, Chips, Empty } from '@/components/list'
import { ListPage } from '@/components/page'
import { useSelection } from '@/data/workspace'
import { useMorning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

function TopicFilter({ label, path, topic }: { label: string; path: string; topic: string }) {
  const projects = useSelection(state => state.data.projekte)
  const options = [{ label: 'Alle Themen', value: '' }, { label: 'Allgemein', value: 'general' },
    ...(projects ?? []).map(project => ({ label: project.titel, value: project.id }))]
  return (
    <FilterChoice label={label} options={options} value={topic}
      onChange={value => changeFilter((path + (value ? '/' + value : '')) as Href)} />
  )
}

export function DiscussionsScreen({ initialFilter: filter = 'open' }: { initialFilter?: Filter }) {
  const { topic = '', member } = useLocalSearchParams<{ topic?: string; member?: string }>()
  const { wideRows } = useMorning()
  const id = useSelection(state => state.profile.id)
  const person = useSelection(state => member ? state.data.konten.find(entry => String(entry.konto) === member) : undefined)
  const visible = useQuestions(filter, topic, person?.name)
  if (id === undefined) return null
  if (member && !person) return <MissingScreen text="Dieses Mitglied ist nicht verfügbar." />
  const intro = filter === 'introductions'
  const suffix = topic ? '/' + topic : ''
  const change = (next: string) => changeFilter(questionsPath(next as Filter, id, topic) as Href)
  const control = { label: 'Diskussionen filtern', options: filters, value: filter, onChange: change }
  const action = intro ? { label: 'Dich vorstellen', onPress: () => router.push('/question/new/introductions') }
    : { label: 'Neue Frage', onPress: () => router.push(('/question/new' + suffix) as Href) }
  const other = person && person.konto !== id
  return (
    <ListPage
      title={other ? 'Diskussionen von ' + person.name : 'Diskussionen'} large data={visible} keyOf={entry => entry.id}
      actions={[{ ...action, icon: 'add' }]}
      top={<View style={[styles.filters, wideRows && styles.wide]}>
        <View style={[styles.tabs, wideRows && styles.flex]}>
          {wideRows ? <Chips {...control} /> : <FilterChoice {...control} />}
        </View>
        {!intro && filter !== 'mine' && (
          <View style={styles.topic}><TopicFilter label="Thema" topic={topic} path={questionsPath(filter, id, '')} /></View>
        )}
      </View>}
      empty={<Empty icon="discussions" text={intro ? 'Hier kannst du dich als erste Person vorstellen.' :
        filter === 'saved' ? 'Keine gespeicherten Diskussionen.' : 'Hier gibt es gerade keine Diskussionen.'} />}
      renderItem={({ item }) => <DiscussionRow discussion={item} topicPath={topic} />}
    />
  )
}
const styles = StyleSheet.create({
  filters: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingBottom: spacing.sm },
  wide: { flexWrap: 'wrap' },
  tabs: { flexShrink: 1, minWidth: 0 },
  topic: { flexShrink: 1, minWidth: 0, maxWidth: '46%' },
  flex: { flex: 1 }
})
