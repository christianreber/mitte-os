import { Link, router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Anchor } from '@/components/anchor'
import { Avatar } from '@/components/avatar'
import { Button, IconButton } from '@/components/button'
import { Comment } from '@/components/comment'
import { Composer } from '@/components/composer'
import { ComposerDock } from '@/components/composer-dock'
import { successFeedback } from '@/components/haptics'
import { Markdown } from '@/components/markdown'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PollCard } from '@/components/poll'
import { ReportableHeader } from '@/components/report-button'
import { TaskProperties } from '@/components/task-properties'
import { T } from '@/components/text'
import { WritingField } from '@/components/writing-field'
import { useFormDraft } from '@/data/drafts'
import { useComment } from '@/data/use-comment'
import { save, useWorkspace } from '@/data/workspace'
import { decisionOf } from '@/domain/discussions'
import { buildPoll } from '@/domain/polls'
import { applyTaskDraft, reviseTaskComment, taskProblem } from '@/domain/task-editor'
import { addComment } from '@/domain/submissions'
import { isDone, taskLabel } from '@/domain/tasks'
import type { Comment as Entry, Task } from '@/domain/types'
import { geist, morning, useMorning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { EventSourcePanel } from './events'
import { MissingScreen } from './missing'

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
    <Comment comment={entry} report={deleting ? undefined : { section: 'aufgaben', id, index }}>
      {entry.umfrage && <PollCard poll={entry.umfrage} path={`aufgaben/${id}/${index}`} closed={false} />}
      {draft && own ? (
        <>
          <WritingField label="Kommentar bearbeiten" value={draft.text} disabled={busy}
            change={text => setForm({ ...draft, text })} />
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
      ) : (own || profile.verwaltung) && (
        <View style={styles.actions}>
          {own && <Button variant="plain" label="Bearbeiten" onPress={() => setForm({ base: entry, text: entry.inhalt })} />}
          <Button variant="plain" label="Löschen" onPress={() => setDeleting(entry)} />
        </View>
      )}
    </Comment>
  )
}

export function TaskDetailScreen({ id }: { id: string }) {
  const { data, profile, pending } = useWorkspace()
  const { compact } = useMorning()
  const comment = Number(useLocalSearchParams().comment)
  const draftKey = `task/${profile.id}/${id}`
  const task = data.aufgaben.find(entry => entry.id === id)
  const { busy, send, poll, setPoll } = useComment(draftKey, task?.kommentare.length ?? 0, ({ content, now, images, poll, offset }) => {
    const entry = { person: profile.name, zeit: now, inhalt: content, ...(poll && { umfrage: buildPoll(poll) }) }
    return save('aufgaben', id, latest => addComment(latest, entry, offset), { images })
  })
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
      title={taskLabel(task)} fitFooter
      heading={
        <View style={styles.heading}>
          <T selectable role="heading" aria-level={1} style={[styles.title, !compact && styles.touchTitle]}>{task.titel}</T>
          {!locked && <IconButton label="Aufgabe bearbeiten" icon="edit" color={colors.text} onPress={() => router.push(`/task/${id}/edit`)} />}
        </View>
      }
      footer={
        <ComposerDock>
          <Composer draftKey={draftKey} placeholder="Kommentar schreiben" sendLabel="Kommentar senden" busy={busy} onSend={send}
            source={{ art: 'aufgabe', id }} poll={{ value: poll, onChange: setPoll }} />
        </ComposerDock>
      }
    >
      <ReportableHeader label="Aufgabenoptionen" report={{ section: 'aufgaben', id, author: task.erstelltVon }}>
        <View style={styles.author}>
          <Avatar name={task.erstelltVon} size={24} />
          <T variant="small" muted style={styles.value}>Erstellt von <T variant="small" style={styles.name}>{task.erstelltVon}</T></T>
        </View>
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
      <View>
        <T variant="heading" role="heading" aria-level={2} style={styles.comments}>
          {task.kommentare.length ? `Kommentare (${task.kommentare.filter(entry => !entry.geloescht).length})` : 'Kommentare'}
        </T>
        {task.kommentare.map((entry, index) => (
          <Anchor key={index} active={comment === index + 1}>
            <TaskComment id={id} entry={entry} index={index + 1} />
          </Anchor>
        ))}
      </View>
    </Page>
  )
}
const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingTop: spacing.lg },
  title: { ...geist(525), flex: 1, fontSize: 25, lineHeight: 31, letterSpacing: -0.55 },
  touchTitle: { ...geist(615), fontSize: 24, lineHeight: 30 },
  author: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { ...geist('list') },
  facts: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  value: { flex: 1, minWidth: 0 },
  comments: { marginTop: spacing.sm, paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: morning.line }
})
