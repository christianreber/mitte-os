import { useLocalSearchParams } from 'expo-router'
import { useWindowDimensions } from 'react-native'

import { Row, Section } from '@/components/list'
import { Page } from '@/components/page'
import { ProjectTree } from '@/components/project-tree'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { Participation } from '@/components/workshop-entry'
import { useProject } from '@/data/projects'
import { MissingScreen } from '@/screens/missing'
import { isWeb } from '@/theme/tokens'

export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { project, data, profile } = useProject(id)
  const { width } = useWindowDimensions()
  if (!profile.projektprobe || !project) return <MissingScreen text="Projekt nicht verfügbar." />
  const tasks = data.aufgaben.filter(t => t.projekt === id)
  const team = data.teams.find(t => t.id === project.team)
  return (
    <Page title={project.titel}>
      {!!project.ziel && !tasks.some(t => t.titel === project.ziel) && <T>{project.ziel}</T>}
      {team && <Row title={team.name} subtitle="Team" href={`/team-room/${team.id}`} />}
      {!!project.frage && <Row title="Zur ursprünglichen Diskussion" href={`/question/${project.frage}`} />}
      {profile.projektprobe.workshop && <Participation project={project} />}
      {!profile.projektprobe.workshop && <Section title="Gespräche"><ProjectTree key={id} id={id} /></Section>}
      <Section title="Aufgaben" action={{ label: 'Neue Aufgabe', href: { pathname: '/task/new', params: { project: id } } }}>
        {tasks.map(task => <TaskRow key={task.id} task={task} />)}
        {!tasks.length && <T muted>Noch keine Aufgaben.</T>}
      </Section>
      {profile.projektprobe.workshop && (!isWeb || width < 820) && <Section title="Gespräche"><ProjectTree key={id} id={id} /></Section>}
    </Page>
  )
}
