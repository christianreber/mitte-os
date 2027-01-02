import { router, useLocalSearchParams, usePathname, type Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { changeFilter, Chips, Empty } from '@/components/list'
import { ListPage } from '@/components/page'
import { PlanningToolbar } from '@/components/planning'
import { FilterChoice } from '@/components/filter-choice'
import { ReleaseFilter, TaskStatusFilter } from '@/components/task-filters'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { useSelection } from '@/data/workspace'
import { filterTasks, groupByStatus } from '@/domain/tasks'
import type { TaskFilter } from '@/domain/tasks'
import { useMorning } from '@/theme/morning'
import { isWeb, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

const filters: { value: TaskFilter | 'roadmap'; label: string }[] = [
  { value: 'roadmap', label: 'Roadmap' }, { value: 'all', label: 'Alle Aufgaben' }, { value: 'mine', label: 'Meine Aufgaben' },
  { value: 'created', label: 'Von mir erstellt' }, { value: 'help', label: 'Mithelfen' }
]
const statuses: { value: TaskFilter; label: string }[] = [
  { value: 'all', label: 'Alle Status' }, { value: 'open', label: 'Offen' }, { value: 'in-progress', label: 'In Arbeit' },
  { value: 'done', label: 'Erledigt' }, { value: 'rejected', label: 'Abgelehnt' }
]
export const taskFilterFromPath = (segment: string) =>
  segment !== 'roadmap' && segment !== 'created' && [...filters, ...statuses].some(filter => filter.value === segment) ? segment as TaskFilter : null

export function TaskTabs({ active, author }: { active: TaskFilter | 'roadmap'; author?: string }) {
  const id = useSelection(state => state.profile.id)
  const name = useSelection(state => state.profile.name)
  const { phone } = useMorning()
  const options = author && author !== name
    ? filters.map(option => option.value === 'created' ? { ...option, label: 'Von ' + author } : option)
    : filters
  function change(next: string) {
    if (next !== active) changeFilter((next === 'created' ? '/tasks/created/' + id : '/tasks/' + next) as Href)
  }
  const value = statuses.some(option => option.value === active) ? 'all' : active
  if (isWeb && phone) return <FilterChoice label="Aufgaben filtern" options={options} value={value} onChange={change} />
  return <Chips label="Aufgaben filtern" options={options} value={value} onChange={change} />
}

export function TasksScreen({ initialFilter: filter = 'all', member }: { initialFilter?: TaskFilter; member?: number }) {
  const entries = useSelection(state => state.data.aufgaben)
  const projects = useSelection(state => state.data.projekte)
  const path = usePathname()
  const { project = '', release = '', status = '' } = useLocalSearchParams<{ project?: string; release?: string; status?: string }>()
  function filterBy(next: { project?: string; release?: string; status?: string }, pathname = path) {
    const params = { project, release, status, ...next }
    if (!isWeb && pathname === path) return router.setParams(params)
    changeFilter({ pathname, params: Object.fromEntries(Object.entries(params).filter(([, value]) => value)) } as Href)
  }
  const author = useSelection(({ data, profile }) =>
    member !== undefined ? data.konten.find(entry => entry.konto === member)?.name : profile.name)
  if (!entries || !projects) return null
  if (!author) return <MissingScreen text="Dieses Mitglied ist nicht verfügbar." />
  const byStatus = statuses.some(option => option.value === filter)
  const tasks = filterTasks(entries, filter, author).filter(task =>
    (!project || task.projekt === project) && (!release || (task.release || 'none') === release) &&
    (byStatus || !status || task.status === status))
  const lines = groupByStatus(tasks).flatMap(group => group.tasks)
  return (
    <ListPage
      title="Aufgaben" large data={lines} keyOf={line => line.id}
      actions={[{ label: 'Neue Aufgabe', icon: 'add', onPress: () => router.push({ pathname: '/task/new', params: {
        from: filter, ...(project && { project }), ...(project && release && release !== 'none' && { release })
      } }) }]}
      top={
        <View style={styles.top}>
          <TaskTabs active={filter} author={member ? author : undefined} />
          <PlanningToolbar>
            <FilterChoice label="Nach Projekt filtern" options={[{ label: 'Alle Projekte', value: '' }, ...projects.map(entry => ({ label: entry.titel, value: entry.id }))]}
              value={project} onChange={value => filterBy({ project: value, release: '' })} />
            {byStatus
              ? <FilterChoice label="Aufgabenstatus" options={statuses} value={filter}
                  onChange={next => filterBy({ status: '' }, '/tasks/' + next)} />
              : <TaskStatusFilter value={status} onChange={value => filterBy({ status: value })} />}
            <ReleaseFilter projects={project ? projects.filter(entry => entry.id === project) : projects} value={release} onChange={value => filterBy({ release: value })} />
            <T variant="small" muted style={styles.count}>{tasks.length} {tasks.length === 1 ? 'Aufgabe' : 'Aufgaben'}</T>
          </PlanningToolbar>
          {filter === 'help' && <T muted style={styles.hint}>Such dir eine Aufgabe aus und schreib im Kommentar, was du übernehmen möchtest.</T>}
        </View>
      }
      empty={<Empty icon="tasks" text="Hier gibt es gerade keine Aufgaben." />}
      renderItem={({ item }) => <TaskRow task={item} inProject={!!project} showHelp={filter === 'help'} />}
    />
  )
}
const styles = StyleSheet.create({
  top: { gap: spacing.sm },
  count: { marginLeft: 'auto' },
  hint: { paddingVertical: spacing.md }
})
