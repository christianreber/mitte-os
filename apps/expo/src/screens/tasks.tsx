import { router } from 'expo-router'
import type { Href } from 'expo-router'
import { StyleSheet, View, useWindowDimensions } from 'react-native'

import { Choice } from '@/components/choice'
import { Chips, Empty } from '@/components/list'
import { ListPage } from '@/components/page'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { useSelection } from '@/data/workspace'
import { filterTasks, groupByStatus, statusNames } from '@/domain/tasks'
import type { TaskFilter } from '@/domain/tasks'
import type { Task, TaskStatus } from '@/domain/types'
import { isWeb, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

const filters: { value: TaskFilter | 'roadmap'; label: string }[] = [
  { value: 'roadmap', label: 'Roadmap' }, { value: 'all', label: 'Alle' }, { value: 'mine', label: 'Meine' },
  { value: 'created', label: 'Von mir erstellt' }, { value: 'help', label: 'Mithelfen' }, { value: 'open', label: 'Offen' },
  { value: 'in-progress', label: 'In Arbeit' }, { value: 'done', label: 'Erledigt' }, { value: 'rejected', label: 'Abgelehnt' }
]
export const taskFilterFromPath = (segment?: string): TaskFilter =>
  segment !== 'roadmap' && filters.some(filter => filter.value === segment) ? segment as TaskFilter : 'all'

export function TaskTabs({ active, author }: { active: TaskFilter | 'roadmap'; author?: string }) {
  const id = useSelection(state => state.profile.id)
  const name = useSelection(state => state.profile.name)
  const { width } = useWindowDimensions()
  const options = author && author !== name
    ? filters.map(option => option.value === 'created' ? { ...option, label: 'Von ' + author } : option)
    : filters
  function change(next: string) {
    if (next !== active) router.replace((next === 'created' ? '/tasks/created/' + id : '/tasks/' + next) as Href)
  }
  // Keep the active filter visible after navigating on small screens.
  if (isWeb && width < 720) {
    return <Choice label="Aufgaben filtern" options={options} value={active} onChange={change} />
  }
  return <Chips label="Aufgaben filtern" options={options} value={active} onChange={change} />
}

type Line = { id: string; status: TaskStatus; count: number } | Task
export function TasksScreen({ initialFilter: filter = 'all', member }: { initialFilter?: TaskFilter; member?: number }) {
  const entries = useSelection(state => state.data.aufgaben)
  const author = useSelection(({ data, profile }) =>
    member !== undefined ? data.konten.find(entry => entry.konto === member)?.name : profile.name)
  if (!entries) return null
  if (!author) return <MissingScreen text="Dieses Mitglied ist nicht verfügbar." />
  const tasks = filterTasks(entries, filter, author)
  const lines: Line[] = groupByStatus(tasks).flatMap(group => [{ id: group.status, status: group.status, count: group.tasks.length }, ...group.tasks])
  return (
    <ListPage<Line>
      title="Aufgaben" large data={lines} keyOf={line => line.id}
      actions={[{ label: 'Neue Aufgabe', icon: 'add', onPress: () => router.push({ pathname: '/task/new', params: { from: filter } }) }]}
      top={
        <>
          <TaskTabs active={filter} author={member ? author : undefined} />
          {filter === 'help' && <T muted style={styles.hint}>Such dir eine Aufgabe aus und schreib im Kommentar, was du übernehmen möchtest.</T>}
        </>
      }
      empty={<Empty icon="tasks" text="Hier gibt es gerade keine Aufgaben." />}
      renderItem={({ item }) => 'count' in item
        ? <View style={styles.head}><T variant="heading" role="heading" aria-level={2}>{statusNames[item.status]}</T><T variant="small" muted>{item.count}</T></View>
        : <TaskRow task={item} showHelp={filter === 'help'} />}
    />
  )
}
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, paddingHorizontal: isWeb ? spacing.md : spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xs },
  hint: { padding: spacing.md }
})
