import { Link, router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { DiscussionRow } from '@/components/discussion-row'
import { Icon } from '@/components/icon'
import { Chips, Empty, Row } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { openLink } from '@/components/open-link'
import { ListPage } from '@/components/page'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { useWorkspace } from '@/data/workspace'
import { decisionOf, filterDiscussions } from '@/domain/discussions'
import { canEditProject, phaseNames, projectTasks } from '@/domain/projects'
import type { Discussion, Task } from '@/domain/types'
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

export function ProjectDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const [tab, setTab] = useState<Tab>('tasks')
  const project = data.projekte.find(entry => entry.id === id)
  if (!project) return <MissingScreen text="Dieses Projekt gibt es nicht mehr oder du kannst es nicht sehen." />
  const team = data.teams.find(entry => entry.id === project.team)
  const owner = data.konten.find(entry => entry.name === project.person && entry.status === 'aktiv')
  const tasks = projectTasks(data.aufgaben, id)
  const done = tasks.filter(task => task.status === 'fertig').length
  const discussions = data.fragen.filter(entry => entry.projekt === id)
  const items = tab === 'tasks' ? tasks : tab === 'decisions' ? discussions.filter(decisionOf)
    : filterDiscussions(discussions, tab, profile.name)
  return (
    <ListPage<Task | Discussion>
      title={project.titel} data={items} keyOf={item => item.id}
      actions={tab === 'tasks'
        ? [{ label: 'Neue Aufgabe', icon: 'add', onPress: () => router.push({ pathname: '/task/new', params: { project: id } }) }]
        : tab === 'open' ? [{ label: 'Neue Frage', icon: 'add', onPress: () => router.push({ pathname: '/question/new', params: { project: id } }) }] : []}
      top={
        <>
          <View style={styles.info}>
            {!isWeb && <T variant="heading" role="heading">{project.titel}</T>}
            <T variant="small" muted>{phaseNames[project.phase]}{tasks.length ? ` · ${done} von ${tasks.length} Aufgaben erledigt` : ''}</T>
            {!!project.ziel.trim() && <Markdown content={project.ziel} />}
            <View style={styles.links}>
              {team ? <T color={colors.accent} accessibilityRole="link" onPress={() => { void openLink(`/os/teams/${team.id}`) }}>{team.name}</T>
                : <T muted>Team noch offen</T>}
              {owner ? <Link href={`/members/${owner.konto}`}><T color={colors.accent}>{owner.name}</T></Link>
                : <T muted>{project.person || 'Verantwortung noch offen'}</T>}
              {project.frage && <T color={colors.accent} accessibilityRole="link" onPress={() => { void openLink(`/os/entscheidung/${project.frage}`) }}>Zur Begründung</T>}
            </View>
            <View style={styles.links}>
              {canEditProject(project, data.teams, profile) && <Button variant="secondary" label="Projekt bearbeiten" onPress={() => router.push(`/project/${id}/edit`)} />}
              <Button variant="plain" label="Projekt im Web öffnen" icon="link" onPress={() => { void openLink(`/os/projekt/${id}/arbeit`) }} />
            </View>
          </View>
          <Chips label="Projektbereiche" options={tabs} value={tab} onChange={setTab} />
        </>
      }
      empty={<Empty icon={tab === 'tasks' ? 'tasks' : 'discussions'} text={empty[tab]} />}
      renderItem={({ item }) => {
        if ('nummer' in item) return <TaskRow task={item} />
        const decision = tab === 'decisions' && decisionOf(item)
        return decision
          ? <Row title={decision.ergebnis!} subtitle={item.titel} leading={<Icon name="decision" />} onPress={() => { void openLink(`/os/entscheidung/${item.id}`) }} />
          : <DiscussionRow discussion={item} />
      }}
    />
  )
}

const styles = StyleSheet.create({
  info: { padding: isWeb ? spacing.sm : spacing.lg, gap: spacing.md },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, alignItems: 'center' }
})
