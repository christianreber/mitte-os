import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Comment } from '@/components/comment'
import { Composer } from '@/components/composer'
import { ComposerDock } from '@/components/composer-dock'
import { successFeedback } from '@/components/haptics'
import { Chips, Row } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PollCard } from '@/components/poll'
import { T } from '@/components/text'
import { commentTask, setTaskStatus } from '@/data/actions'
import { toUploads, withAttachments } from '@/data/attachments'
import { getDraft, setDraft } from '@/data/drafts'
import { useWorkspace } from '@/data/workspace'
import { priorityNames, statusNames, taskLabel } from '@/domain/tasks'
import type { TaskStatus } from '@/domain/types'
import { colors, radius, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'
import { WorkshopTask } from './workshop'

const statusOptions = (Object.keys(statusNames) as TaskStatus[]).map(value => ({ value, label: statusNames[value] }))

export function TaskDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const task = data.aufgaben.find(entry => entry.id === id)
  if (!task) return <MissingScreen text="Diese Aufgabe gibt es nicht mehr oder du kannst sie nicht sehen." />
  const draftKey = `task/${id}`
  const project = data.projekte.find(entry => entry.id === task.projekt)
  const source = profile.projektprobe && data.fragen.find(q => q.id === task.frage)
  const release = project?.releases?.find(entry => entry.id === task.release)

  async function changeStatus(status: TaskStatus) {
    const result = await setTaskStatus(id, status)
    if (!result.ok) showError(result.message)
    else if (status === 'fertig') successFeedback()
  }
  async function send() {
    const draft = getDraft(draftKey)
    setBusy(true)
    const result = await commentTask(id, withAttachments(draft.text, draft.images), toUploads(draft.images))
    setBusy(false)
    if (result.ok) setDraft(draftKey, { text: '', images: [] })
    else showError(result.message)
  }
  const facts: [string, string][] = [
    ['Projekt', project?.titel ?? 'Kein Projekt'],
    ...(release ? [['Release', `${release.version} · ${release.titel}`] as [string, string]] : []),
    ['Priorität', priorityNames[task.prioritaet]], ['Erstellt von', task.erstelltVon]
  ]
  const details = (
    <>
      <View style={styles.bleed}><Chips label="Status" options={statusOptions} value={task.status} onChange={status => { void changeStatus(status) }} /></View>
      <View style={styles.facts}>
        <View style={styles.fact}>
          <T variant="small" muted style={styles.name}>Verantwortlich</T>
          {task.person ? <><Avatar name={task.person} size={22} /><T style={styles.value}>{task.person}</T></> : <T muted>Noch niemand</T>}
        </View>
        {facts.map(([name, value]) => (
          <View key={name} style={styles.fact}><T variant="small" muted style={styles.name}>{name}</T><T style={styles.value}>{value}</T></View>
        ))}
      </View>
    </>
  )
  const comments = (
    <View>
      <T variant="heading" role="heading" aria-level={2} style={styles.comments}>
        {task.kommentare.length ? `Kommentare (${task.kommentare.filter(entry => !entry.geloescht).length})` : 'Noch keine Kommentare'}
      </T>
      {task.kommentare.map((comment, index) => (
        <Comment key={index} comment={comment}>
          {comment.umfrage && <PollCard poll={comment.umfrage} path={`aufgaben/${id}/${index + 1}`} closed={false} />}
        </Comment>
      ))}
    </View>
  )
  if (profile.projektprobe?.workshop) {
    return <WorkshopTask task={task} details={details} comments={comments} send={send} busy={busy} />
  }
  return (
    <Page
      title={taskLabel(task)}
      footer={<ComposerDock><Composer draftKey={draftKey} placeholder="Kommentar schreiben" sendLabel="Kommentar senden" busy={busy} onSend={() => { void send() }} /></ComposerDock>}
    >
      <T variant="title" selectable role="heading" aria-level={2}>{task.titel}</T>
      {source && <Row title={source.titel} subtitle="Zum Gespräch" href={`/question/${source.id}`} />}
      {profile.projektprobe && project && <Row title={project.titel} subtitle="Zum Projekt" href={`/project/${project.id}`} />}
      {details}
      {task.inhalt.trim() ? <Markdown content={task.inhalt} /> : null}
      {task.umfrage && <PollCard poll={task.umfrage} path={`aufgaben/${id}`} closed={false} />}
      {comments}
    </Page>
  )
}
const styles = StyleSheet.create({
  bleed: { marginHorizontal: -spacing.lg },
  facts: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.lg, gap: spacing.sm },
  fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
  name: { width: 112 },
  value: { flex: 1 },
  comments: { paddingBottom: spacing.sm }
})
