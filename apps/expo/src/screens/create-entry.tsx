import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { TransferNotice } from '@/components/bot-status'
import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { successFeedback } from '@/components/haptics'
import { Chips } from '@/components/list'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { T } from '@/components/text'
import { createDiscussion, createTask } from '@/data/actions'
import { setDraft, useDraft } from '@/data/drafts'
import { useBots } from '@/data/use-bots'
import { useWorkspace } from '@/data/workspace'
import { transferNotice } from '@/domain/bots'

const texts = {
  task: { page: 'Neue Aufgabe', title: 'Titel', body: 'Beschreibung', submit: 'Aufgabe anlegen', hint: 'Alle Mitglieder können die Aufgabe sehen.' },
  discussion: { page: 'Neue Frage', title: 'Deine Frage', body: 'Hintergrund', submit: 'Frage veröffentlichen', hint: 'Alle Mitglieder können die Frage sehen und antworten.' }
}

/** One form for both kinds. The draft survives closing the screen and failed requests. */
export function CreateEntryScreen({ kind }: { kind: 'task' | 'discussion' }) {
  const { data, profile } = useWorkspace()
  const title = useDraft(`${kind}/title`).text
  const body = useDraft(`${kind}/body`).text
  const [project, setProject] = useState('')
  const [assignee, setAssignee] = useState<'me' | 'open'>('open')
  const [busy, setBusy] = useState(false)
  const text = texts[kind]
  const { bots, ready } = useBots()

  async function submit() {
    setBusy(true)
    const fields = { titel: title, projekt: project }
    const { id, result } = kind === 'task'
      ? await createTask({ ...fields, inhalt: body, person: assignee === 'me' ? profile.name : '' })
      : await createDiscussion({ ...fields, grund: body })
    setBusy(false)
    if (!result.ok) return showError(result.message)
    successFeedback()
    setDraft(`${kind}/title`, { text: '' })
    setDraft(`${kind}/body`, { text: '' })
    router.replace(kind === 'task' ? `/task/${id}` : `/question/${id}`)
  }
  return (
    <Page title={text.page}>
      <Field label={text.title} value={title} maxLength={160} autoFocus onChangeText={value => setDraft(`${kind}/title`, { text: value })} />
      <Field label={text.body} value={body} multiline onChangeText={value => setDraft(`${kind}/body`, { text: value })} />
      <View>
        <T variant="label">Projekt</T>
        <Chips
          label="Projekt" value={project} onChange={setProject}
          options={[{ value: '', label: kind === 'task' ? 'Kein Projekt' : 'Allgemein' }, ...data.projekte.map(entry => ({ value: entry.id, label: entry.titel }))]}
        />
      </View>
      {kind === 'task' && (
        <View>
          <T variant="label">Verantwortlich</T>
          <Chips label="Verantwortlich" value={assignee} onChange={setAssignee} options={[{ value: 'open', label: 'Noch niemand' }, { value: 'me', label: 'Ich' }]} />
        </View>
      )}
      <T variant="small" muted>{text.hint}</T>
      {kind === 'discussion' && <TransferNotice text={transferNotice({ text: `${title}\n${body}`, bots, ready, place: { kind: 'discussion' } })} />}
      <Button label={text.submit} busy={busy} disabled={!title.trim()} onPress={() => { void submit() }} />
    </Page>
  )
}
