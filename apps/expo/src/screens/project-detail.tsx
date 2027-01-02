import { Link, router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { DiscussionRow } from '@/components/discussion-row'
import { Icon } from '@/components/icon'
import { Chips, Empty, Row } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { MorningIcon } from '@/components/morning-icon'
import { PlanningToolbar } from '@/components/planning'
import { ReleaseFilter, TaskStatusFilter } from '@/components/task-filters'
import { ListPage, type PageAction } from '@/components/page'
import { ProjectSymbol } from '@/components/project-symbol'
import { ReportableHeader } from '@/components/report-button'
import { PhaseMark, TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { useWorkspace } from '@/data/workspace'
import { decisionOf, filterDiscussions } from '@/domain/discussions'
import { canEditProject, phaseNames, projectTasks } from '@/domain/projects'
import type { Discussion, Task } from '@/domain/types'
import { morning, useMorning } from '@/theme/morning'
import { isWeb, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

type Tab = 'tasks' | 'open' | 'closed' | 'decisions'
const tabs: { value: Tab; label: string }[] = [
  { value: 'tasks', label: 'Aufgaben' },
  { value: 'open', label: 'Fragen' },
  { value: 'closed', label: 'Abgeschlossen' },
  { value: 'decisions', label: 'Entscheidungen' }
]
const empty = {
  tasks: 'Noch keine Aufgaben.', open: 'Keine offenen Fragen.',
  closed: 'Noch keine abgeschlossenen Fragen.', decisions: 'Noch keine Entscheidungen.'
}

export function ProjectDetailScreen({ id, initialTab = 'tasks' }: { id: string; initialTab?: Tab }) {
  const { data, profile } = useWorkspace()
  const { phone, compact } = useMorning()
  const [tab, setTab] = useState<Tab>(initialTab)
  const [status, setStatus] = useState('')
  const [release, setRelease] = useState('')
  const project = data.projekte.find(entry => entry.id === id)
  if (!project) return <MissingScreen text="Dieses Projekt gibt es nicht mehr oder du kannst es nicht sehen." />
  const team = data.teams.find(entry => entry.id === project.team)
  const owner = data.konten.find(entry => entry.name === project.person && entry.status === 'aktiv')
  const discussions = data.fragen.filter(entry => entry.projekt === id)
  const visibleTasks = projectTasks(data.aufgaben, id).filter(task => (!status || task.status === status) && (!release || (task.release || 'none') === release))
  const items = tab === 'tasks' ? visibleTasks : tab === 'decisions' ? discussions.filter(decisionOf)
    : filterDiscussions(discussions, tab, profile.name)
  const actions: PageAction[] = []
  if (canEditProject(project, data.teams, profile)) actions.push({ label: 'Projekt bearbeiten', icon: 'edit', onPress: () => router.push(`/project/${id}/edit`) })
  if (tab === 'tasks') actions.push({ label: 'Neue Aufgabe', icon: 'add', onPress: () => router.push({ pathname: '/task/new', params: { project: id, ...(release && release !== 'none' && { release }) } }) })
  if (tab === 'open') actions.push({ label: 'Neue Frage', icon: 'add', onPress: () => router.push({ pathname: '/question/new', params: { project: id } }) })
  return (
    <ListPage<Task | Discussion>
      title={project.titel} leading={<ProjectSymbol value={project.symbol} size={28} />} data={items} keyOf={item => item.id} actions={actions}
      top={
        <>
          <View style={styles.info}>
            {!!project.ziel.trim() && !profile.sperren?.includes(`projekte/${id}/0`) && <Markdown content={project.ziel} />}
            <ReportableHeader label="Projektoptionen" report={{ section: 'projekte', id, author: project.person }}>
              <View style={styles.meta}>
                <View style={styles.item}>
                  <PhaseMark phase={project.phase} />
                  <T variant="small" muted>{phaseNames[project.phase]}</T>
                </View>
                <View style={styles.item}>
                  <MorningIcon name="members" size={16} color={morning.muted} />
                  <T variant="small" muted>{team ? <Link href={`/team/${team.id}`}>{team.name}</Link> : 'Team noch offen'}</T>
                </View>
                <View style={styles.item}>
                  {owner && <Avatar morning name={owner.name} size={22} />}
                  <T variant="small" muted>{owner ? <Link href={`/members/${owner.konto}`}>{owner.name}</Link> : project.person || 'Verantwortung noch offen'}</T>
                </View>
                {project.frage && <T variant="small" muted><Link href={`/decision/${project.frage}`}>Zur Begründung</Link></T>}
              </View>
            </ReportableHeader>
          </View>
          <View style={compact && !phone && styles.inline}>
            <Chips label="Projektbereiche" options={tabs} value={tab} onChange={setTab} />
            {tab === 'tasks' && (
              <PlanningToolbar>
                <ReleaseFilter projects={[project]} value={release} onChange={setRelease} />
                <TaskStatusFilter value={status} onChange={setStatus} />
                <T variant="small" muted style={styles.roadmap}><Link href={`/tasks/roadmap/${id}`}>Roadmap</Link></T>
              </PlanningToolbar>
            )}
          </View>
        </>
      }
      empty={<Empty icon={tab === 'tasks' ? 'tasks' : 'discussions'} text={empty[tab]} />}
      renderItem={({ item }) => {
        if ('nummer' in item) return <TaskRow task={item} inProject />
        const decision = tab === 'decisions' && decisionOf(item)
        return decision
          ? <Row title={decision.ergebnis!} subtitle={item.titel} leading={<Icon name="decision" />} href={`/decision/${item.id}`} />
          : <DiscussionRow discussion={item} />
      }}
    />
  )
}

const styles = StyleSheet.create({
  info: { paddingHorizontal: isWeb ? 0 : spacing.lg, paddingBottom: spacing.xl, gap: spacing.lg },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.lg, rowGap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  inline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: spacing.lg },
  roadmap: { marginLeft: spacing.sm }
})
