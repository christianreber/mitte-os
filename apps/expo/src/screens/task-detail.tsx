import { Link, router, useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Anchor } from '@/components/anchor'
import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { Comment } from '@/components/comment'
import { Composer } from '@/components/composer'
import { ComposerDock } from '@/components/composer-dock'
import { Field } from '@/components/form'
import { successFeedback } from '@/components/haptics'
import { Chips } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PollCard } from '@/components/poll'
import { PollEditor } from '@/components/poll-editor'
import { ReportButton } from '@/components/report-button'
import { T } from '@/components/text'
import { setTaskStatus } from '@/data/actions'
import { toUploads, withAttachments } from '@/data/attachments'
import { getDraft, setDraft, useFormDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { decisionOf } from '@/domain/discussions'
import { buildPoll, pollProblem } from '@/domain/polls'
import type { PollDraft } from '@/domain/polls'
import { reviseTaskComment } from '@/domain/task-editor'
import { isDone, priorityNames, statusNames, taskLabel, withComment } from '@/domain/tasks'
import type { Comment as Entry, TaskStatus } from '@/domain/types'
import { colors, radius, spacing } from '@/theme/tokens'

import { EventSourcePanel } from './events'
import { MissingScreen } from './missing'

const statusOptions = (Object.keys(statusNames) as TaskStatus[]).map(value => ({ value, label: statusNames[value] }))

function TaskComment({ id, entry, index }: { id: string; entry: Entry; index: number }) {
  const { profile } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<Entry>()
  const [draft, setForm, clear] = useFormDraft<{ base: Entry; text: string } | undefined>(`edit-comment/${profile.id}/${id}/${index}`, undefined)
  async function submit(base: Entry, text: string | null) {
    if (busy) return
    setBusy(true)
    const result = await save('aufgaben', id, latest => latest ? reviseTaskComment(latest, index - 1, base, profile, text) : null)
    setBusy(false)
    if (!result.ok) return showError(result.message)
    setDeleting(undefined)
    clear()
  }
  if (profile.sperren?.includes(`aufgaben/${id}/${index}`)) return <T muted>Kommentar in Prüfung.</T>
  const own = profile.name === entry.person
  return (
    <Comment comment={entry}>
      {entry.umfrage && <PollCard poll={entry.umfrage} path={`aufgaben/${id}/${index}`} closed={false} />}
      {draft && own ? (
        <>
          <Field label="Kommentar bearbeiten" value={draft.text} multiline editable={!busy} maxLength={100000}
            onChangeText={text => setForm({ ...draft, text })} />
          <View style={styles.actions}>
            <Button label="Abbrechen" variant="plain" disabled={busy} onPress={clear} />
            <Button label="Speichern" busy={busy} disabled={!draft.text.trim() || draft.text === entry.inhalt} onPress={() => { void submit(draft.base, draft.text) }} />
          </View>
        </>
      ) : deleting ? (
        <>
          <T>Kommentar und zugehörige Anhänge endgültig löschen?</T>
          <View style={styles.actions}>
            <Button label="Abbrechen" variant="plain" disabled={busy} onPress={() => setDeleting(undefined)} />
            <Button label="Endgültig löschen" busy={busy} onPress={() => { void submit(deleting, null) }} />
          </View>
        </>
      ) : (
        <View style={styles.actions}>
          {own && <Button variant="plain" label="Bearbeiten" onPress={() => setForm({ base: entry, text: entry.inhalt })} />}
          {(own || profile.verwaltung) && <Button variant="plain" label="Löschen" onPress={() => setDeleting(entry)} />}
          <ReportButton section="aufgaben" id={id} index={index} author={entry.person} />
        </View>
      )}
    </Comment>
  )
}

export function TaskDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const comment = Number(useLocalSearchParams().comment)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const draftKey = `task/${profile.id}/${id}`
  const [poll, setPoll, clearPoll] = useFormDraft<PollDraft | undefined>(draftKey, undefined)
  const task = data.aufgaben.find(entry => entry.id === id)
  if (!task) return <MissingScreen text="Diese Aufgabe gibt es nicht mehr oder du kannst sie nicht sehen." />
  const project = data.projekte.find(entry => entry.id === task.projekt)
  const release = project?.releases?.find(entry => entry.id === task.release)
  const source = data.fragen.find(entry => entry.id === task.frage)
  const contact = data.konten.find(member => member.name === task.hilfe?.kontakt && member.status === 'aktiv')
  const locked = profile.sperren?.includes(`aufgaben/${id}/0`)

  async function changeStatus(status: TaskStatus) {
    if (status === 'arbeit' && task?.person && !data.konten.some(member => member.name === task.person && member.status === 'aktiv')) {
      showError('Bitte wähle eine aktive verantwortliche Person aus.')
      router.push(`/task/${id}/edit`)
      return
    }
    const result = await setTaskStatus(id, status)
    if (!result.ok) showError(result.message)
    else if (status === 'fertig') successFeedback()
  }

  async function send() {
    if (sending.current) return
    const issue = pollProblem(poll)
    if (issue) return showError(issue)
    const draft = getDraft(draftKey)
    const content = withAttachments(draft.text, draft.images)
    if (!content) return
    const entry = { person: profile.name, zeit: Date.now(), inhalt: content, ...(poll && { umfrage: buildPoll(poll) }) }
    sending.current = true
    setBusy(true)
    const result = await save('aufgaben', id, latest => latest ? withComment(latest, entry) : null, { images: toUploads(draft.images) })
    sending.current = false
    setBusy(false)
    if (!result.ok) return showError(result.message)
    if (getDraft(draftKey) === draft) setDraft(draftKey, { text: '', images: [] })
    clearPoll()
  }

  return (
    <Page
      title={taskLabel(task)}
      footer={<ComposerDock><Composer draftKey={draftKey} placeholder="Kommentar schreiben" sendLabel="Kommentar senden" busy={busy} onSend={() => { void send() }} /></ComposerDock>}
    >
      <T variant="title" selectable role="heading" aria-level={2}>{task.titel}</T>
      <View style={styles.bleed}><Chips label="Status" options={statusOptions} value={task.status} onChange={status => { void changeStatus(status) }} /></View>
      {!task.person && task.status === 'offen' && <T variant="small" muted>Mit „In Arbeit“ übernimmst du diese Aufgabe.</T>}
      <View style={styles.facts}>
        <View style={styles.fact}>
          <T variant="small" muted style={styles.name}>Verantwortlich</T>
          {task.person ? <><Avatar name={task.person} size={22} /><T style={styles.value}>{task.person}</T></> : <T muted>Noch niemand</T>}
        </View>
        <View style={styles.fact}>
          <T variant="small" muted style={styles.name}>Projekt</T>
          {project ? <Link href={`/project/${project.id}`} style={styles.value}><T color={colors.accent}>{project.titel}</T></Link> : <T>Kein Projekt</T>}
        </View>
        {project && release && (
          <View style={styles.fact}>
            <T variant="small" muted style={styles.name}>Release</T>
            <Link href={`/tasks/roadmap/${project.id}`} style={styles.value}><T color={colors.accent}>{release.version} · {release.titel}</T></Link>
          </View>
        )}
        <View style={styles.fact}>
          <T variant="small" muted style={styles.name}>Priorität</T><T style={styles.value}>{priorityNames[task.prioritaet]}</T>
        </View>
        <View style={styles.fact}>
          <T variant="small" muted style={styles.name}>Erstellt von</T><T style={styles.value}>{task.erstelltVon}</T>
        </View>
      </View>
      <View style={styles.actions}>
        {!locked && <Button label="Aufgabe bearbeiten" variant="secondary" onPress={() => router.push(`/task/${id}/edit`)} />}
        <ReportButton section="aufgaben" id={id} author={task.erstelltVon} />
      </View>
      {!locked && task.hilfe && !isDone(task) && (
        <View style={styles.facts}>
          <T variant="heading">Hier wird Unterstützung gesucht</T>
          <T>{[task.hilfe.faehigkeiten, task.hilfe.aufwand, task.hilfe.einstieg && 'Für den Einstieg geeignet'].filter(Boolean).join(' · ')}</T>
          {contact && <Link href={`/members/${contact.konto}`}><T color={colors.accent}>Kontakt · {contact.name}</T></Link>}
        </View>
      )}
      {!locked && task.inhalt.trim() ? <Markdown content={task.inhalt} /> : null}
      {!locked && task.umfrage && <PollCard poll={task.umfrage} path={`aufgaben/${id}`} closed={false} />}
      {source && <Link href={decisionOf(source) ? `/decision/${source.id}` : `/question/${source.id}`}><T color={colors.accent}>Zur Begründung · {source.titel}</T></Link>}
      <EventSourcePanel source={{ art: 'aufgabe', id }} />
      <View>
        <T variant="heading" role="heading" aria-level={2} style={styles.comments}>
          {task.kommentare.length ? `Kommentare (${task.kommentare.filter(entry => !entry.geloescht).length})` : 'Noch keine Kommentare'}
        </T>
        {task.kommentare.map((entry, index) => (
          <Anchor key={index} active={comment === index + 1}>
            <TaskComment id={id} entry={entry} index={index + 1} />
          </Anchor>
        ))}
      </View>
      <PollEditor value={poll} onChange={value => { if (!busy) setPoll(value) }} />
    </Page>
  )
}
const styles = StyleSheet.create({
  bleed: { marginHorizontal: -spacing.lg },
  facts: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.lg, gap: spacing.sm },
  fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  name: { width: 112 },
  value: { flex: 1 },
  comments: { paddingBottom: spacing.sm }
})
