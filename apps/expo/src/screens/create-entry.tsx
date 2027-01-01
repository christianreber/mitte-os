import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { successFeedback } from '@/components/haptics'
import { Chips } from '@/components/list'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { T } from '@/components/text'
import { createDiscussion, createTask } from '@/data/actions'
import { setDraft, useDraft } from '@/data/drafts'
import { useWorkspace } from '@/data/workspace'

const texts = {
  task: { page: 'Neue Aufgabe', title: 'Titel', body: 'Beschreibung', submit: 'Aufgabe anlegen', hint: 'Alle Mitglieder können die Aufgabe sehen.' },
  discussion: { page: 'Neue Frage', title: 'Deine Frage', body: 'Hintergrund', submit: 'Frage veröffentlichen', hint: 'Alle Mitglieder können die Frage sehen und antworten.' }
}

/** One form for both kinds. The draft survives closing the screen and failed requests. */
export function CreateEntryScreen({ kind }: { kind: 'task' | 'discussion' }) {
  const { data, profile } = useWorkspace()
  const params = useLocalSearchParams<{ project?: string; question?: string }>()
  const bound = profile.projektprobe && kind === 'task' ? data.projekte.find(p => p.id === params.project) : undefined
  const source = bound && data.fragen.find(q => q.id === params.question && q.projekt === bound.id)
  const draft = bound ? kind + '/' + bound.id + '/' + (source?.id ?? '') : kind
  const title = useDraft(`${draft}/title`).text
  const body = useDraft(`${draft}/body`).text
  const [project, setProject] = useState('')
  const [assignee, setAssignee] = useState<'me' | 'open'>('open')
  const [busy, setBusy] = useState(false)
  const text = texts[kind]

  async function submit() {
    setBusy(true)
    const fields = { titel: title, projekt: bound?.id ?? project }
    const { id, result } = kind === 'task'
      ? await createTask({ ...fields, ...(source && { frage: source.id }), inhalt: body, person: assignee === 'me' ? profile.name : '' })
      : await createDiscussion({ ...fields, grund: body })
    setBusy(false)
    if (!result.ok) return showError(result.message)
    successFeedback()
    setDraft(`${draft}/title`, { text: '' })
    setDraft(`${draft}/body`, { text: '' })
    router.replace(kind === 'task' ? `/task/${id}` : `/question/${id}`)
  }
  return (
    <Page title={text.page}>
      <Field label={text.title} value={title} maxLength={160} autoFocus onChangeText={value => setDraft(`${draft}/title`, { text: value })} />
      <Field label={text.body} value={body} multiline onChangeText={value => setDraft(`${draft}/body`, { text: value })} />
      {bound ? <T muted>{bound.titel}{source ? ' · ' + source.titel : ''}</T> : profile.projektprobe && kind === 'discussion' ? null : <View>
        <T variant="label">Projekt</T>
        <Chips
          label="Projekt" value={project} onChange={setProject}
          options={[{ value: '', label: kind === 'task' ? 'Kein Projekt' : 'Allgemein' }, ...data.projekte.map(entry => ({ value: entry.id, label: entry.titel }))]}
        />
      </View>}
      {kind === 'task' && (
        <View>
          <T variant="label">Verantwortlich</T>
          <Chips label="Verantwortlich" value={assignee} onChange={setAssignee} options={[{ value: 'open', label: 'Noch niemand' }, { value: 'me', label: 'Ich' }]} />
        </View>
      )}
      <T variant="small" muted>{text.hint}</T>
      <Button label={text.submit} busy={busy} disabled={!title.trim()} onPress={() => { void submit() }} />
    </Page>
  )
}
