import { useWorkspace } from '@/data/workspace'

import { Row, Section } from './list'
import { MorningIcon } from './morning-icon'
import { TaskRow } from './task-row'

export function Implementation({ id, create }: { id: string; create?: boolean }) {
  const { data } = useWorkspace()
  const tasks = data.aufgaben.filter(task => task.frage === id && task.status !== 'abgelehnt')
  const projects = data.projekte.filter(project => project.frage === id)
  if (!tasks.length && !projects.length && !create) return null
  return (
    <Section title="Umsetzung" action={create ? { label: 'Aufgabe', href: `/task/new/from-${id}` } : undefined}>
      {projects.map(project => <Row key={project.id} title={project.titel} leading={<MorningIcon name="project" />} href={`/project/${project.id}`} />)}
      {tasks.map(task => <TaskRow key={task.id} task={task} />)}
    </Section>
  )
}
