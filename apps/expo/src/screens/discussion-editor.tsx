import { randomUUID } from 'expo-crypto'
import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import { useRef, useState } from 'react'

import { Button } from '@/components/button'
import { Choice } from '@/components/choice'
import { EditorImages } from '@/components/editor-images'
import { Field } from '@/components/form'
import { successFeedback } from '@/components/haptics'
import { Chips } from '@/components/list'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PollEditor } from '@/components/poll-editor'
import { T } from '@/components/text'
import { toUploads, withAttachments } from '@/data/attachments'
import { setDraft, useDraft, useFormDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { canEdit, discussionProblem, writeDiscussion, type DiscussionDraft } from '@/domain/discussion-workflow'
import { startPoll } from '@/domain/polls'
import { colors } from '@/theme/tokens'

import { MissingScreen } from './missing'

export function DiscussionEditor({ edit = false }: { edit?: boolean }) {
  const { id, topic, project, poll } = useLocalSearchParams<{ id?: string; topic?: string; project?: string; poll?: string }>()
  const { data, profile } = useWorkspace()
  const navigation = useNavigation()
  const current = edit ? data.fragen.find(item => item.id === id) : undefined
  const introduction = edit ? !!current?.vorstellung : topic === 'introductions'
  const central = !edit && !introduction && poll === '1'
  const initialProject = current?.projekt ?? (introduction ? '' : data.projekte.find(item => item.id === (topic ?? project))?.id ?? '')
  const draftKey = ['question-editor', profile.id, edit ? id : 'new', introduction ? 'intro' : central ? 'poll' : 'question', initialProject].join('/')
  const [newId] = useState(randomUUID)
  const [draft, set, clear] = useFormDraft<DiscussionDraft>(draftKey, {
    id: current?.id ?? newId, title: current?.titel ?? (introduction ? 'Hallo, ich bin ' + profile.name : ''),
    body: current?.grund ?? '', introduction, project: initialProject,
    poll: central ? startPoll(true, true) : undefined,
    original: current && { titel: current.titel, grund: current.grund }
  })
  const { images } = useDraft(draftKey)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const sending = useRef(false)
  if (edit && (!current || !canEdit(current, profile))) return <MissingScreen text="Du kannst diesen Startbeitrag nicht bearbeiten." />
  const changed = current && (current.grund !== draft.original?.grund || current.titel !== draft.original.titel)
  const title = edit ? 'Startbeitrag bearbeiten' : introduction ? 'Dich vorstellen' : central ? 'Neue Abstimmung' : 'Neue Frage'
  const next = { ...draft, body: withAttachments(draft.body, images) }
  const problem = discussionProblem(next)
  function update(patch: Partial<DiscussionDraft>) {
    if (!sending.current) set(value => ({ ...value, ...patch }))
  }
  async function submit() {
    if (sending.current || picking || changed || discussionProblem(next)) return
    sending.current = true
    setBusy(true)
    const now = Date.now()
    const result = await save('fragen', draft.id, latest => writeDiscussion(latest, next, profile, now), { images: toUploads(images) })
    sending.current = false
    setBusy(false)
    if (!result.ok) return showError(result.message)
    setDraft(draftKey, { images: [] })
    clear()
    if (!navigation.isFocused()) return
    successFeedback()
    if (edit && router.canGoBack()) router.back()
    else router.replace(`/question/${draft.id}`)
  }
  const options = [{ label: 'Allgemein', value: '' }, ...data.projekte.map(item => ({ label: item.titel, value: item.id }))]
  const select = { label: 'Projekt', value: draft.project, options, onChange: (value: string) => update({ project: value }) }
  return (
    <Page title={title}>
      <Field label={introduction ? 'Titel deiner Vorstellung' : central ? 'Worüber möchtest du abstimmen?' : 'Titel'}
        maxLength={160} value={draft.title} onChangeText={value => update({ title: value })} editable={!busy} />
      {introduction ? <T>Was führt dich zu MITTE? Erzähl uns, was dich bewegt, was du gern verändern und wie du dich einbringen möchtest.</T>
        : edit ? <T>{options.find(item => item.value === draft.project)?.label}</T>
          : options.length > 6 ? <Choice {...select} /> : <Chips {...select} />}
      <Field label={introduction ? 'Deine Vorstellung' : 'Hintergrund'} multiline maxLength={100000}
        value={draft.body} onChangeText={body => update({ body })} editable={!busy} />
      <EditorImages draftKey={draftKey} disabled={busy} onPicking={setPicking} />
      {!edit && !introduction && <PollEditor opening central={central} value={draft.poll} onChange={value => update({ poll: value })} />}
      {changed && current && <>
        <T role="alert">Dieser Beitrag wurde inzwischen geändert. Vergleiche deinen Entwurf mit dem aktuellen Stand.</T>
        <T selectable>{current.titel}{'\n'}{current.grund}</T>
        <Button label="Entwurf auf neuen Stand übertragen" variant="secondary"
          onPress={() => update({ original: { titel: current.titel, grund: current.grund } })} />
      </>}
      <T variant="small" muted>Alle Mitglieder können diesen Beitrag sehen.</T>
      {problem && draft.title.trim() && !draft.poll ? <T variant="small" color={colors.warning}>{problem}</T> : null}
      <Button label={edit ? 'Änderungen speichern' : introduction ? 'Vorstellung teilen' : draft.poll?.central ? 'Abstimmung starten' : 'Frage veröffentlichen'}
        disabled={!!problem || changed || picking} busy={busy} onPress={() => { void submit() }} />
    </Page>
  )
}
