import { Link, router } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { Byline } from '@/components/byline'
import { CommentComposer, Comments } from '@/components/comments'
import { successFeedback } from '@/components/haptics'
import { Markdown } from '@/components/markdown'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PollCard } from '@/components/poll'
import { ReportableHeader } from '@/components/report-button'
import { TaskProperties } from '@/components/task-properties'
import { T } from '@/components/text'
import { save, useWorkspace } from '@/data/workspace'
import { decisionOf } from '@/domain/discussions'
import { applyTaskDraft, taskProblem } from '@/domain/task-editor'
import { isDone, taskLabel } from '@/domain/tasks'
import type { Task } from '@/domain/types'
import { colors, spacing } from '@/theme/tokens'

import { EventSourcePanel } from './events'
import { MissingScreen } from './missing'

export function TaskDetailScreen({ id }: { id: string }) {
  const { data, profile, pending } = useWorkspace()
  const task = data.aufgaben.find(entry => entry.id === id)
  if (!task) return <MissingScreen text="Diese Aufgabe gibt es nicht mehr oder du kannst sie nicht sehen." />
  const source = data.fragen.find(entry => entry.id === task.frage)
  const contact = data.konten.find(member => member.name === task.hilfe?.kontakt && member.status === 'aktiv')
  const locked = profile.sperren?.includes(`aufgaben/${id}/0`)

  async function change(patch: Partial<Task>) {
    if (!task || locked) return
    const next = { ...task, ...patch }
    if (patch.status === 'arbeit' && !task.person) next.person = profile.name
    const problem = taskProblem(next, task, data)
    if (problem) return showError(problem)
    const result = await save('aufgaben', id, latest => applyTaskDraft(task, next, latest))
    if (!result.ok) showError(result.message)
    else if (patch.status === 'fertig') successFeedback()
  }

  return (
    <Page
      title={taskLabel(task)} heading={task.titel} fitFooter
      actions={locked ? [] : [{ label: 'Aufgabe bearbeiten', icon: 'edit', onPress: () => router.push(`/task/${id}/edit`) }]}
      footer={<CommentComposer section="aufgaben" entry={task} />}
    >
      <ReportableHeader label="Aufgabenoptionen" report={{ section: 'aufgaben', id, author: task.erstelltVon }}>
        <Byline person={task.erstelltVon} prefix="Erstellt von" />
      </ReportableHeader>
      <TaskProperties task={task} data={data} links disabled={!!locked || pending.has('aufgaben/' + id)} onChange={change} />
      {!locked && !task.person && task.status === 'offen' && <T variant="small" muted>Mit „In Arbeit“ übernimmst du diese Aufgabe.</T>}
      {!locked && !!task.inhalt.trim() && <Markdown content={task.inhalt} />}
      {!locked && task.hilfe && !isDone(task) && (
        <View style={styles.facts}>
          <T variant="heading">Hier wird Unterstützung gesucht</T>
          <T>{[task.hilfe.faehigkeiten, task.hilfe.aufwand, task.hilfe.einstieg && 'Für den Einstieg geeignet'].filter(Boolean).join(' · ')}</T>
          {contact && <Link href={`/members/${contact.konto}`}><T color={colors.accent}>Kontakt · {contact.name}</T></Link>}
        </View>
      )}
      {!locked && task.umfrage && <PollCard poll={task.umfrage} path={`aufgaben/${id}`} closed={false} />}
      {source && <Link href={decisionOf(source) ? `/decision/${source.id}` : `/question/${source.id}`}><T color={colors.accent}>Zur Begründung · {source.titel}</T></Link>}
      <EventSourcePanel source={{ art: 'aufgabe', id }} />
      <Comments section="aufgaben" entry={task} />
    </Page>
  )
}
const styles = StyleSheet.create({
  facts: { gap: spacing.sm }
})
