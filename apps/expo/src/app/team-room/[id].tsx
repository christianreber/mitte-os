import { useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { View } from 'react-native'

import { Button } from '@/components/button'
import { Comment } from '@/components/comment'
import { Field } from '@/components/form'
import { Row, Section } from '@/components/list'
import { showError } from '@/components/notice'
import { openLink } from '@/components/open-link'
import { Page } from '@/components/page'
import { T } from '@/components/text'
import { setDraft, useDraft } from '@/data/drafts'
import { request } from '@/data/http'
import { changeProject, newId } from '@/data/projects'
import { useWorkspace } from '@/data/workspace'
import { dateTime } from '@/domain/time'
import { MissingScreen } from '@/screens/missing'
import { spacing } from '@/theme/tokens'

type Meeting = { id: string; titel: string; zeit: number; abgesagt?: boolean }

export default function TeamRoom() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { profile, data } = useWorkspace()
  const team = data.teams.find(t => t.id === id)
  const room = profile.projektprobe?.rooms[id]
  const key = 'team/' + id
  const draft = useDraft(key)
  const [busy, setBusy] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [title, setTitle] = useState('')
  const [place, setPlace] = useState('')
  const [date, setDate] = useState('')
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const eventIds = profile.projektprobe?.events[id]?.join(',') ?? ''
  useEffect(() => {
    let current = true
    if (eventIds) void request('/api/termine', { account: profile.id }).then(async response => {
      if (!response.ok) return
      const events: Meeting[] = await response.json()
      if (current) setMeetings(events.filter(e => !e.abgesagt && eventIds.split(',').includes(e.id)))
    }).catch(() => { if (current) showError('Termine konnten nicht geladen werden.') })
    return () => { current = false }
  }, [eventIds, profile.id])
  if (!profile.projektprobe || !team) return <MissingScreen text="Team nicht verfügbar." />
  const projects = data.projekte.filter(p => p.team === id)
  const people = team.mitglieder.filter(n => data.konten.some(k => k.status === 'aktiv' && k.name === n))
  async function submit(meeting: boolean) {
    if (busy) return
    const start = new Date(date.trim().replace(' ', 'T'))
    const time = start.getTime()
    const local = new Date(time - start.getTimezoneOffset() * 60000)
    if (meeting && (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(date) || !(time > Date.now()) || local.toISOString().slice(0, 16) !== date.replace(' ', 'T'))) return showError('Bitte gib einen gültigen zukünftigen Beginn ein.')
    setBusy(true)
    const result = await changeProject(meeting
      ? { kind: 'meeting', team: id, id: newId(), name: title, place, time }
      : { kind: 'post', team: id, id: newId(), text: draft.text })
    setBusy(false)
    if (!result.ok) return showError(result.message)
    if (meeting) { setTitle(''); setDate(''); setPlace(''); setPlanning(false) }
    else setDraft(key, { text: '' })
  }
  return (
    <Page title={team.name}>
      <T muted>{people.join(' · ')}</T>
      {room && people.length > 1 && <>
        <Button label={planning ? 'Abbrechen' : 'Termin planen'} icon="calendar" variant="secondary" onPress={() => setPlanning(!planning)} />
        {planning && <View style={{ gap: spacing.sm }}>
          <Field label="Termin" value={title} onChangeText={setTitle} maxLength={60} />
          <Field label="Beginn (JJJJ-MM-TT HH:MM)" value={date} onChangeText={setDate} placeholder="2027-01-15 18:30" />
          <Field label="Ort" placeholder="Adresse oder HTTPS-Link zum Treffen" value={place} onChangeText={setPlace} maxLength={160} />
          <T variant="small" muted>45 Minuten · {people.join(', ')} · Keine E-Mail</T>
          <Button label="Termin anlegen" busy={busy} disabled={!title.trim() || !place.trim()} onPress={() => { void submit(true) }} />
        </View>}
        {meetings.map(event => <Row key={event.id} title={event.titel} subtitle={dateTime(event.zeit)}
          onPress={() => { void openLink('/os/termine/' + event.id) }} />)}
        <Section title="Teamchat">
          {room.map(post => <Comment key={post.id} comment={post}>{null}</Comment>)}
        </Section>
        <Field label="Nachricht ans Team" multiline value={draft.text} editable={!busy} maxLength={4000}
          onChangeText={text => setDraft(key, { text })} />
        <Button label="Ans Team senden" disabled={!draft.text.trim()} busy={busy} onPress={() => { void submit(false) }} />
      </>}
      {!room && <T muted>Nur Teammitglieder können am Teamchat teilnehmen.</T>}
      {room && people.length === 1 && <T muted>Für einen Teamchat braucht es ein weiteres aktives Mitglied.</T>}
      {!!projects.length && <Section title="Projekte">
        {projects.map(p => <Row key={p.id} title={p.titel} href={`/project/${p.id}`} />)}
      </Section>}
    </Page>
  )
}
