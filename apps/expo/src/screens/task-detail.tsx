import { Link, router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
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
import { ProjectSymbol } from '@/components/project-symbol'
import { PriorityMark, StatusMark } from '@/components/task-row'
import { ReportButton } from '@/components/report-button'
import { T } from '@/components/text'
import { setTaskStatus } from '@/data/actions'
import { useFormDraft } from '@/data/drafts'
import { useComment } from '@/data/use-comment'
import { save, useWorkspace } from '@/data/workspace'
import { decisionOf } from '@/domain/discussions'
import { buildPoll } from '@/domain/polls'
import { reviseTaskComment } from '@/domain/task-editor'
import { addComment } from '@/domain/submissions'
import { isDone, priorityNames, statusNames, taskLabel } from '@/domain/tasks'
import type { Comment as Entry, TaskStatus } from '@/domain/types'
import { georgia, morning, useMorning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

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
  const { desktop, duo, type } = useMorning()
  const comment = Number(useLocalSearchParams().comment)
  const draftKey = `task/${profile.id}/${id}`
  const task = data.aufgaben.find(entry => entry.id === id)
  const { busy, send, poll, setPoll } = useComment(draftKey, task?.kommentare.length ?? 0, ({ content, now, images, poll, offset }) => {
    const entry = { person: profile.name, zeit: now, inhalt: content, ...(poll && { umfrage: buildPoll(poll) }) }
    return save('aufgaben', id, latest => addComment(latest, entry, offset), { images })
  })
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

  return (
    <Page
      title={taskLabel(task)}
      footer={<ComposerDock><Composer draftKey={draftKey} placeholder="Kommentar schreiben" sendLabel="Kommentar senden" busy={busy} onSend={send} /></ComposerDock>}
    >
      <T selectable role="heading" aria-level={2} style={[georgia(), { fontSize: type.title, lineHeight: type.titleLine }]}>{task.titel}</T>
      <View style={styles.fact}>
        <Avatar morning name={task.erstelltVon} size={22} />
        <T variant="small" muted style={styles.value}>Erstellt von {task.erstelltVon}</T>
      </View>
      <View style={styles.status}>
        <View style={styles.fact}>
          <StatusMark status={task.status} />
          <T variant="small" muted>Status</T>
        </View>
        <View style={styles.statusOptions}>
          <Chips label="Status" options={statusOptions} value={task.status} onChange={status => { void changeStatus(status) }} />
        </View>
      </View>
      {!task.person && task.status === 'offen' && <T variant="small" muted>Mit „In Arbeit“ übernimmst du diese Aufgabe.</T>}
      <View style={[styles.overview, desktop && styles.sideBySide]}>
        <View style={[styles.facts, desktop && !locked && !!task.inhalt.trim() && styles.sidePanel, duo && styles.columns]}>
          <View style={[styles.group, duo && styles.value]}>
            <View style={styles.fact}>
              <T variant="small" muted style={styles.name}>Priorität</T>
              <PriorityMark priority={task.prioritaet} />
              <T style={styles.value}>{priorityNames[task.prioritaet]}</T>
            </View>
            <View style={styles.fact}>
              <T variant="small" muted style={styles.name}>Verantwortlich</T>
              {task.person ? <><Avatar morning name={task.person} size={22} /><T style={styles.value}>{task.person}</T></> : <T muted style={styles.value}>Noch niemand</T>}
            </View>
          </View>
          <View style={[styles.group, duo && styles.value]}>
            <View style={styles.fact}>
              <T variant="small" muted style={styles.name}>Projekt</T>
              {project ? (
                <>
                  <ProjectSymbol value={project.symbol} size={18} />
                  <Link href={`/project/${project.id}`} style={styles.value}><T>{project.titel}</T></Link>
                </>
              ) : <T style={styles.value}>Kein Projekt</T>}
            </View>
            {project && release && (
              <View style={styles.fact}>
                <T variant="small" muted style={styles.name}>Release</T>
                <Link href={`/tasks/roadmap/${project.id}`} style={styles.value}><T>{release.version} · {release.titel}</T></Link>
              </View>
            )}
          </View>
        </View>
        {!locked && !!task.inhalt.trim() && (
          <View style={[styles.group, desktop && styles.value]}>
            <T variant="heading" role="heading" aria-level={2}>Beschreibung</T>
            <Markdown content={task.inhalt} />
          </View>
        )}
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
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
  statusOptions: { flex: 1, minWidth: 200 },
  overview: { gap: spacing.lg },
  sideBySide: { flexDirection: 'row-reverse', justifyContent: 'flex-end' },
  sidePanel: { width: '43%', borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: morning.line, paddingLeft: spacing.lg },
  columns: { flexDirection: 'row', gap: spacing.lg },
  facts: { gap: spacing.sm },
  group: { gap: spacing.sm, minWidth: 0 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 28 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  name: { width: 100 },
  value: { flex: 1, minWidth: 0 },
  comments: { paddingVertical: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: morning.line }
})
