import { Link } from 'expo-router'
import { memo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useSelection } from '@/data/workspace'
import { projectById } from '@/domain/project-index'
import { isDone, priorityNames, statusNames, taskLabel } from '@/domain/tasks'
import type { Task, TaskPriority, TaskStatus } from '@/domain/types'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, spacing } from '@/theme/tokens'

import { Avatar } from './avatar'
import { MorningIcon } from './morning-icon'
import { T } from './text'

export function StatusMark({ status }: { status: TaskStatus }) {
  return (
    <View aria-hidden style={[styles.mark, status === 'offen' && styles.open, status === 'fertig' && styles.done, status === 'abgelehnt' && styles.rejected]}>
      {status === 'arbeit' && <View style={styles.half} />}
      {status === 'fertig' && <MorningIcon name="check" size={12} color={morning.white} />}
      {status === 'abgelehnt' && <MorningIcon name="close" size={12} color={morning.muted} />}
    </View>
  )
}

/** Projects use the marks of tasks. Later and planned phases have no equivalent there. */
export function PhaseMark({ phase }: { phase: number }) {
  if (phase === 0 || phase === 3) return <StatusMark status={phase === 0 ? 'arbeit' : 'fertig'} />
  return <View aria-hidden style={[styles.mark, phase === 1 ? styles.open : styles.rejected, phase === 2 && styles.later]} />
}

export function PriorityMark({ priority }: { priority: TaskPriority }) {
  const color = priority === 'hoch' ? morning.accent : morning.muted
  return (
    <View aria-hidden style={styles.priority}>
      <View style={[styles.bar, { height: 5, backgroundColor: color }]} />
      <View style={[styles.bar, { height: 9, backgroundColor: priority === 'niedrig' ? morning.line : color }]} />
      <View style={[styles.bar, { height: 13, backgroundColor: priority === 'hoch' ? color : morning.line }]} />
    </View>
  )
}

type RowProps = { task: Task; showHelp?: boolean; inProject?: boolean; inRelease?: boolean }

export const TaskRow = memo(function TaskRow({ task, showHelp, inProject, inRelease }: RowProps) {
  const { phone, desktop, wideRows, compact, type } = useMorning()
  const [hovered, setHovered] = useState(false)
  const project = useSelection(state => projectById(state.data.projekte, task.projekt))
  const release = project?.releases?.find(entry => entry.id === task.release)
  const label = taskLabel(task)
  const details = [label, task.titel, statusNames[task.status], 'Priorität ' + priorityNames[task.prioritaet], project?.titel, release?.version, task.person]
  const help = showHelp && task.hilfe
  const avatarSize = compact ? desktopLayout.avatar : phone ? 30 : 28
  return (
    <Link href={`/task/${task.id}`} asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={details.filter(Boolean).join(' · ')}
        onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
        style={StyleSheet.flatten([styles.row, compact ? styles.compact : { minHeight: phone ? 62 : 48 }, hovered && styles.hovered])}>
        <StatusMark status={task.status} />
        {wideRows && <T variant="small" muted style={styles.id}>{label}</T>}
        <View style={styles.content}>
          <T numberOfLines={compact ? undefined : 2} style={[styles.title, { fontSize: type.body }]} muted={isDone(task)}>{task.titel}</T>
          {!wideRows && <T variant="small" numberOfLines={1} muted>{[label, !inRelease && release?.version, !inProject && project?.titel].filter(Boolean).join(' · ')}</T>}
          {help && <T muted variant="small">{[help.faehigkeiten, help.aufwand, help.einstieg && 'Für den Einstieg geeignet', help.kontakt].filter(Boolean).join(' · ')}</T>}
        </View>
        {(desktop || (compact && wideRows)) && !inProject && <T muted variant="small" numberOfLines={1} style={styles.project}>{project?.titel}</T>}
        {wideRows && !inRelease && <T muted variant="small" numberOfLines={1} style={styles.version}>{release?.version}</T>}
        <PriorityMark priority={task.prioritaet} />
        <View style={{ width: avatarSize }}>{!!task.person && <Avatar morning name={task.person} size={avatarSize} />}</View>
      </Pressable>
    </Link>
  )
})

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: morning.line
  },
  compact: { minHeight: desktopLayout.taskHeight, paddingVertical: spacing.xs },
  hovered: { backgroundColor: morning.sidebar },
  content: { flex: 1, minWidth: 0, gap: 1 },
  title: { ...geist('list') },
  id: { width: 62, fontVariant: ['tabular-nums'] },
  project: { width: '14%' },
  version: { width: 55 },
  priority: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, marginHorizontal: spacing.xs },
  bar: { width: 3, borderRadius: 1 },
  mark: { width: 15, height: 15, borderRadius: 8, overflow: 'hidden', borderWidth: 1.5, borderColor: morning.green, alignItems: 'center', justifyContent: 'center' },
  open: { borderColor: morning.orange },
  half: { position: 'absolute', top: 0, right: 0, bottom: 0, width: '50%', backgroundColor: morning.green },
  done: { backgroundColor: morning.green },
  rejected: { borderColor: morning.muted },
  later: { borderStyle: 'dashed' }
})
