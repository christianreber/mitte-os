import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import { useSelection } from '@/data/workspace'
import { projectById } from '@/domain/project-index'
import { priorityNames, statusNames, taskLabel } from '@/domain/tasks'
import type { Task, TaskStatus } from '@/domain/types'
import { colors } from '@/theme/tokens'

import { Avatar } from './avatar'
import { Icon } from './icon'
import { Row } from './list'
import { T } from './text'

export function StatusMark({ status }: { status: TaskStatus }) {
  const filled = status === 'fertig' || status === 'abgelehnt'
  return (
    <View aria-hidden style={[
      styles.mark, status === 'arbeit' && styles.active, status === 'fertig' && styles.done, status === 'abgelehnt' && styles.rejected
    ]}>
      {filled ? <Icon name={status === 'fertig' ? 'check' : 'close'} size={12} color={colors.onAccent} /> : status === 'arbeit' && <View style={styles.dot} />}
    </View>
  )
}

export const TaskRow = memo(function TaskRow({ task, showHelp }: { task: Task; showHelp?: boolean }) {
  const project = useSelection(state => projectById(state.data.projekte, task.projekt))
  const release = project?.releases?.find(entry => entry.id === task.release)
  const details = [taskLabel(task), statusNames[task.status], task.prioritaet === 'hoch' && `Priorität ${priorityNames.hoch}`, project?.titel, release?.version]
  return (
    <>
      <Row
        title={task.titel} subtitle={details.filter(Boolean).join(' · ')} href={`/task/${task.id}`}
        leading={<StatusMark status={task.status} />} trailing={task.person ? <Avatar name={task.person} size={26} /> : undefined}
      />
      {showHelp && task.hilfe && (
        <T muted variant="small" style={styles.help}>{[task.hilfe.faehigkeiten, task.hilfe.aufwand,
          task.hilfe.einstieg && 'Für den Einstieg geeignet', task.hilfe.kontakt].filter(Boolean).join(' · ')}</T>
      )}
    </>
  )
})
const styles = StyleSheet.create({
  help: { paddingLeft: 44, paddingBottom: 8 },
  mark: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center' },
  active: { borderColor: colors.warning },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.warning },
  done: { borderColor: colors.success, backgroundColor: colors.success },
  rejected: { borderColor: colors.textMuted, backgroundColor: colors.textMuted }
})
