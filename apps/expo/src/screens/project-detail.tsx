import { Link, router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { DiscussionRow } from '@/components/discussion-row'
import { Icon } from '@/components/icon'
import { Chips, Empty, Row } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { MorningIcon } from '@/components/morning-icon'
import { PhaseBadge, PlanningToolbar } from '@/components/planning'
import { ReleaseFilter, TaskStatusFilter } from '@/components/task-filters'
import { ListPage } from '@/components/page'
import { ProjectSymbol } from '@/components/project-symbol'
import { ReportButton } from '@/components/report-button'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { useWorkspace } from '@/data/workspace'
import { decisionOf, filterDiscussions } from '@/domain/discussions'
import { canEditProject, phaseNames, projectTasks } from '@/domain/projects'
import type { Discussion, Task } from '@/domain/types'
import { morning } from '@/theme/morning'
import { colors, isWeb, spacing } from '@/theme/tokens'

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
  const [tab, setTab] = useState<Tab>(initialTab)
  const [status, setStatus] = useState('')
  const [release, setRelease] = useState('')
  const project = data.projekte.find(entry => entry.id === id)
  if (!project) return <MissingScreen text="Dieses Projekt gibt es nicht mehr oder du kannst es nicht sehen." />
  const team = data.teams.find(entry => entry.id === project.team)
  const owner = data.konten.find(entry => entry.name === project.person && entry.status === 'aktiv')
  const tasks = projectTasks(data.aufgaben, id)
  const done = tasks.filter(task => task.status === 'fertig').length
  const discussions = data.fragen.filter(entry => entry.projekt === id)
  const visibleTasks = tasks.filter(task => (!status || task.status === status) && (!release || (task.release || 'none') === release))
  const items = tab === 'tasks' ? visibleTasks : tab === 'decisions' ? discussions.filter(decisionOf)
    : filterDiscussions(discussions, tab, profile.name)
  return (
    <ListPage<Task | Discussion>
      title={project.titel} data={items} keyOf={item => item.id}
      actions={tab === 'tasks'
        ? [{ label: 'Neue Aufgabe', icon: 'add', onPress: () => router.push({ pathname: '/task/new', params: { project: id, ...(release && release !== 'none' && { release }) } }) }]
        : tab === 'open' ? [{ label: 'Neue Frage', icon: 'add', onPress: () => router.push({ pathname: '/question/new', params: { project: id } }) }] : []}
      top={
        <>
          <View style={styles.info}>
            {!isWeb && <T variant="heading" role="heading">{project.titel}</T>}
            <View style={styles.links}>
              <ProjectSymbol value={project.symbol} size={23} />
              <PhaseBadge label={phaseNames[project.phase]} active={project.phase === 0} />
              <MorningIcon name="members" size={16} color={morning.muted} />
              {team ? <Link href={`/team/${team.id}`}><T variant="small" muted>{team.name}</T></Link>
                : <T variant="small" muted>Team noch offen</T>}
              {owner && <Avatar morning name={owner.name} size={23} />}
              {owner ? <Link href={`/members/${owner.konto}`}><T variant="small" muted>{owner.name}</T></Link>
                : <T variant="small" muted>{project.person || 'Verantwortung noch offen'}</T>}
              {!!tasks.length && <T variant="small" muted>{done} von {tasks.length} Aufgaben erledigt</T>}
            </View>
            {!!project.ziel.trim() && !profile.sperren?.includes(`projekte/${id}/0`) && <Markdown content={project.ziel} />}
            <View style={styles.links}>
              {project.frage && <Link href={`/decision/${project.frage}`}><T color={colors.accent}>Zur Begründung</T></Link>}
              {canEditProject(project, data.teams, profile) && <Button variant="secondary" label="Projekt bearbeiten" onPress={() => router.push(`/project/${id}/edit`)} />}
              <Link href={`/tasks/roadmap/${id}`}><T color={colors.accent}>Roadmap</T></Link>
              <ReportButton section="projekte" id={id} author={project.person} />
            </View>
          </View>
          <Chips label="Projektbereiche" options={tabs} value={tab} onChange={setTab} />
          {tab === 'tasks' && (
            <PlanningToolbar>
              <ReleaseFilter projects={[project]} value={release} onChange={setRelease} />
              <TaskStatusFilter value={status} onChange={setStatus} />
            </PlanningToolbar>
          )}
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
  info: { padding: isWeb ? spacing.sm : spacing.lg, gap: spacing.md },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }
})
