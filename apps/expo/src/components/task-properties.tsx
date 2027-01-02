import { Link } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import { orderedReleases } from '@/domain/roadmap'
import { priorityNames, statusNames } from '@/domain/tasks'
import type { Member, Task, TaskPriority, TaskStatus, WorkspaceData } from '@/domain/types'
import { colors, spacing, useDensity } from '@/theme/tokens'

import { Avatar } from './avatar'
import { Choice } from './choice'
import { Icon } from './icon'
import { MorningIcon } from './morning-icon'
import { ProjectSymbol } from './project-symbol'
import { PriorityMark, StatusMark } from './task-row'

const priorities = Object.entries(priorityNames).map(([value, label]) => ({ value, label }))
const statuses = Object.entries(statusNames).map(([value, label]) => ({ value, label }))

export function taskPeople(members: Member[], selected: string) {
  const people = members.filter(member => member.status === 'aktiv').map(member => ({ label: member.name, value: member.name }))
  return [
    { value: '', label: 'Noch niemand' },
    ...(selected && !people.some(item => item.value === selected) ? [{ label: selected + ' (inaktiv)', value: selected }] : []),
    ...people
  ]
}

type Props = {
  task: Task
  data: Pick<WorkspaceData, 'projekte' | 'konten'>
  disabled: boolean
  links?: boolean
  onChange: (patch: Partial<Pick<Task, 'status' | 'prioritaet' | 'person' | 'projekt' | 'release'>>) => void
}

/** The same controls edit a local draft or save a property directly on the task. */
export function TaskProperties({ task, data, disabled, links, onChange }: Props) {
  const { touchTarget } = useDensity()
  const project = data.projekte.find(entry => entry.id === task.projekt)
  const releases = orderedReleases(project)
  const release = releases.find(entry => entry.id === task.release)
  const projectIcon = <ProjectSymbol value={project?.symbol} size={16} />
  const releaseIcon = <MorningIcon name="history" size={16} />
  const linkStyle = { ...styles.link, width: touchTarget, minHeight: touchTarget - 2 }
  return (
    <View style={styles.row}>
      <Choice label="Status" icon={<StatusMark status={task.status} />} options={statuses} value={task.status}
        disabled={disabled} onChange={status => onChange({ status: status as TaskStatus })} />
      <Choice label="Priorität" icon={<PriorityMark priority={task.prioritaet} />} options={priorities}
        value={task.prioritaet} disabled={disabled} onChange={priority => onChange({ prioritaet: priority as TaskPriority })} />
      <Choice label="Verantwortlich" options={taskPeople(data.konten, task.person)} value={task.person} disabled={disabled}
        icon={task.person ? <Avatar name={task.person} size={18} /> : <Icon name="account" size={16} color={colors.textMuted} />}
        onChange={person => onChange({ person })} />
      <Choice label="Projekt" value={task.projekt} disabled={disabled}
        options={[{ value: '', label: 'Kein Projekt' }, ...data.projekte.map(entry => ({ value: entry.id, label: entry.titel }))]}
        icon={links && project ? undefined : projectIcon}
        shortcut={links && project && <Link asChild href={`/project/${project.id}`}>
          <Pressable accessibilityRole="link" accessibilityLabel={project.titel} style={linkStyle}>{projectIcon}</Pressable>
        </Link>}
        onChange={projekt => { if (projekt !== task.projekt) onChange({ projekt, release: '' }) }} />
      <Choice label="Release" value={task.release ?? ''} disabled={disabled || !releases.length}
        options={[{ value: '', label: 'Ohne Release' }, ...releases.map(entry => ({ value: entry.id, label: entry.version + ' · ' + entry.titel }))]}
        icon={links && release ? undefined : releaseIcon}
        shortcut={links && project && release && <Link asChild href={`/tasks/roadmap/${project.id}`}>
          <Pressable accessibilityRole="link" accessibilityLabel={release.version + ' · ' + release.titel} style={linkStyle}>{releaseIcon}</Pressable>
        </Link>}
        onChange={release => onChange({ release })} />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  link: { justifyContent: 'center', alignItems: 'center' }
})
