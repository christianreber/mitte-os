import { randomUUID } from 'expo-crypto'
import { router, useNavigation } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Choice } from '@/components/choice'
import { DiscussionTitle, DiscussionBody } from '@/components/discussion-editor-fields'
import { Field } from '@/components/form'
import { successFeedback } from '@/components/haptics'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PlanningActions } from '@/components/planning'
import { PollEditor } from '@/components/poll-editor'
import { taskPeople, TaskProperties } from '@/components/task-properties'
import { T } from '@/components/text'
import { Toggle } from '@/components/toggle'
import { toUploads, withAttachments } from '@/data/attachments'
import { setDraft, useDraft, useFormDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { buildPoll, pollProblem, startPoll } from '@/domain/polls'
import type { PollDraft } from '@/domain/polls'
import { applyTaskDraft, reviewTaskDraft, taskProblem } from '@/domain/task-editor'
import { newTask, priorityNames, statusNames } from '@/domain/tasks'
import type { Task } from '@/domain/types'
import { colors, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

type Draft = { base?: Task; fields: Task; poll?: PollDraft }
type Props = { id?: string; project?: string; release?: string; discussion?: string; mine?: boolean; help?: boolean }
const emptyHelp = () => ({ faehigkeiten: '', aufwand: '', kontakt: '', einstieg: false, zeit: Date.now() })

export function TaskEditor({ id, project, release, discussion, mine, help }: Props) {
  const { data, profile, pending } = useWorkspace()
  const navigation = useNavigation()
  const [newId] = useState(() => id ?? randomUUID())
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const source = discussion ? data.fragen.find(entry => entry.id === discussion) : undefined
  const existing = id ? data.aufgaben.find(entry => entry.id === id) : undefined
  const key = ['task-editor', profile.id, id ?? 'new', project, release, discussion, mine, help].join('/')
  const { images } = useDraft(key)
  const [draft, setForm, clear] = useFormDraft<Draft>(key, {
    base: existing,
    fields: existing ?? {
      ...newTask({ id: newId, nummer: 1, titel: '', inhalt: '', erstelltVon: profile.name,
        projekt: project ?? source?.projekt ?? '', person: mine ? profile.name : '' }),
      ...(release && { release }), ...(source && { frage: source.id }), ...(help && { hilfe: emptyHelp() })
    }
  })
  const { fields, base, poll } = draft
  const current = data.aufgaben.find(entry => entry.id === fields.id)
  if (id && (!current || profile.sperren?.includes('aufgaben/' + id + '/0'))) {
    return <MissingScreen text="Diese Aufgabe ist nicht verfügbar." />
  }
  if (discussion && !source) return <MissingScreen text="Die zugehörige Diskussion ist nicht verfügbar." />

  const saving = busy || pending.has('aufgaben/' + fields.id)
  const problem = pollProblem(poll)
  const submission: Task = {
    ...fields,
    // Creation uses a provisional number. The database supplies the definitive number.
    ...(!base && { nummer: data.aufgaben.reduce((max, task) => Math.max(max, task.nummer), 0) + 1 }),
    ...(images.length && { inhalt: withAttachments(fields.inhalt, images) }),
    ...(poll && !problem && { umfrage: buildPoll(poll) })
  }
  const next = applyTaskDraft(base, submission, current)
  const issue = next && taskProblem(next, current, data)

  function update(patch: Partial<Task>) {
    if (!saving) setForm(previous => ({ ...previous, fields: { ...previous.fields, ...patch } }))
  }
  function updateHelp(patch: Partial<Task['hilfe']>) {
    if (fields.hilfe) update({ hilfe: { ...fields.hilfe, ...patch } })
  }
  async function submit() {
    if (!next || issue || saving || picking) return
    const invalidPoll = pollProblem(poll)
    if (invalidPoll) return showError(invalidPoll)
    setBusy(true)
    const result = await save('aufgaben', fields.id, latest => applyTaskDraft(base, submission, latest), { images: toUploads(images) })
    setBusy(false)
    if (!result.ok) return showError(result.message)
    clear()
    setDraft(key, { images: [] })
    if (!navigation.isFocused()) return
    successFeedback()
    if (id && router.canGoBack()) router.back()
    else router.replace(`/task/${fields.id}`)
  }
  return (
    <Page title={id ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'}>
      <DiscussionTitle label="Titel" value={fields.titel} disabled={saving} change={title => update({ titel: title })} />
      {source && <T muted>Aus „{source.titel}“</T>}
      <TaskProperties task={fields} data={data} disabled={saving} onChange={update} />
      <DiscussionBody label="Beschreibung" value={fields.inhalt} disabled={saving} draftKey={key}
        actions={base?.umfrage || poll ? undefined : { addPoll: () => setForm(previous => ({ ...previous, poll: startPoll() })) }}
        change={description => update({ inhalt: description })} onPicking={setPicking} />
      <View style={styles.toggle}>
        <T style={styles.name}>Hier wird Unterstützung gesucht</T>
        <Toggle accessibilityLabel="Hier wird Unterstützung gesucht" value={!!fields.hilfe} disabled={saving}
          onValueChange={enabled => update({ hilfe: enabled ? base?.hilfe ?? emptyHelp() : undefined })} />
      </View>
      {fields.hilfe && (
        <>
          <Field label="Gesuchte Fähigkeiten" maxLength={120} value={fields.hilfe.faehigkeiten} editable={!saving} onChangeText={skills => updateHelp({ faehigkeiten: skills })} />
          <Field label="Aufwand" maxLength={60} value={fields.hilfe.aufwand} editable={!saving} onChangeText={effort => updateHelp({ aufwand: effort })} />
          <Choice label="Kontakt" options={taskPeople(data.konten, fields.hilfe.kontakt)} value={fields.hilfe.kontakt} onChange={contact => updateHelp({ kontakt: contact })} />
          <View style={styles.toggle}>
            <T style={styles.name}>Für den Einstieg geeignet</T>
            <Toggle accessibilityLabel="Für den Einstieg geeignet" value={fields.hilfe.einstieg} disabled={saving} onValueChange={beginnerFriendly => updateHelp({ einstieg: beginnerFriendly })} />
          </View>
        </>
      )}
      {base?.umfrage
        ? <T muted>Die Umfrage „{base.umfrage.titel}“ bleibt unverändert.</T>
        : poll && <PollEditor value={poll} onChange={value => { if (!saving) setForm({ ...draft, poll: value }) }} />}
      {!next && current && (
        <View style={styles.review}>
          <T role="alert">Diese Aufgabe wurde inzwischen geändert. Prüfe den neuen Stand, bevor du speicherst.</T>
          <T selectable>{current.titel} · {statusNames[current.status]} · {priorityNames[current.prioritaet]} · {current.person || 'Noch niemand'}</T>
          <T selectable>{data.projekte.find(entry => entry.id === current.projekt)?.titel || 'Kein Projekt'}</T>
          {!!current.inhalt && <T selectable>{current.inhalt}</T>}
          {base && <Button variant="secondary" label="Entwurf auf neuen Stand übertragen" onPress={() =>
            setForm({ base: current, fields: reviewTaskDraft(base, fields, current), poll: current.umfrage ? undefined : poll })} />}
          <Button variant="plain" label="Aktuellen Stand übernehmen" onPress={clear} />
        </View>
      )}
      {!!issue && !!fields.titel.trim() && <T role="alert" color={colors.warning}>{issue}</T>}
      <T variant="small" muted>Alle Mitglieder können die Aufgabe sehen.</T>
      <PlanningActions>
        <Button label="Abbrechen" variant="plain" disabled={saving || picking}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/tasks/all')} />
        <Button label={id ? 'Speichern' : 'Aufgabe anlegen'} icon={id ? undefined : 'add'} busy={saving}
          disabled={!!issue || !!problem || !next || picking} onPress={() => { void submit() }} />
      </PlanningActions>
    </Page>
  )
}
const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1 },
  review: { gap: spacing.sm, backgroundColor: colors.muted, padding: spacing.md }
})
