import { router } from 'expo-router'

import { Button } from '@/components/button'
import { DateField } from '@/components/date-field'
import { Field } from '@/components/form'
import { Empty, Row, Section } from '@/components/list'
import { Page } from '@/components/page'
import { LoadingState } from '@/components/private-page'
import { T } from '@/components/text'
import { useFormDraft } from '@/data/drafts'
import { usePrivateResource, usePrivateWrite } from '@/data/private-resource'
import { useWorkspace } from '@/data/workspace'
import { applicationRestriction, applicationStatus, day, decided, today } from '@/domain/applications'
import type { ApplicationSummary } from '@/domain/applications'

export function ApplicationsScreen() {
  const { profile } = useWorkspace()
  const restriction = applicationRestriction(profile)
  const { value, error, reload } = usePrivateResource<ApplicationSummary[]>(restriction ? null : '/api/bewerbungen', 30_000)
  if (restriction) return <Page title="Bewerbungen"><T muted>{restriction}</T></Page>
  return (
    <Page title="Bewerbungen" actions={[{ label: 'Bewerbung eintragen', icon: 'add', onPress: () => router.push('/applications/new') }]}>
      {(!value || error) && <LoadingState error={error} reload={reload} />}
      {value && [false, true].map(done => {
        const entries = value.filter(entry => decided(entry) === done)
        return (
          <Section key={String(done)} title={done ? 'Entschieden' : 'Offen'}>
            {entries.map(entry => (
              <Row key={entry.id} title={entry.name} subtitle={applicationStatus(entry) + ' · Eingang ' + day(entry.eingang)}
                href={`/applications/${entry.id}`} />
            ))}
            {!entries.length && <Empty icon="members" text={done ? 'Noch keine Entscheidungen.' : 'Keine offenen Bewerbungen.'} />}
          </Section>
        )
      })}
      <Button label="Aktualisieren" variant="plain" onPress={reload} />
    </Page>
  )
}

export function NewApplicationScreen() {
  const { profile } = useWorkspace()
  const { busy, submit } = usePrivateWrite()
  const [draft, setDraft, clear] = useFormDraft('application/' + profile.id + '/new', { name: '', mail: '', date: today(), content: '' })
  const restriction = applicationRestriction(profile)
  if (restriction) return <Page title="Bewerbungen"><T muted>{restriction}</T></Page>
  async function save() {
    const result = await submit<{ id: number }>('/api/bewerbungen', {
      method: 'PUT', json: { aktion: 'eingang', name: draft.name, mail: draft.mail, eingang: draft.date, inhalt: draft.content }
    }, { 409: 'Zu dieser Adresse gibt es schon eine offene Bewerbung.' })
    if (!result) return
    clear()
    router.replace(`/applications/${result.id}`)
  }
  return (
    <Page title="Neue Bewerbung">
      <T muted>Übertrage nur, was ihr braucht. Lass Telefonnummern, Geburtsdaten und Anhänge weg. Es wird keine E-Mail verschickt.</T>
      <Field label="Name" value={draft.name} editable={!busy} maxLength={100} autoComplete="off" onChangeText={name => setDraft({ ...draft, name })} />
      <Field label="E-Mail-Adresse" value={draft.mail} editable={!busy} maxLength={254} autoComplete="off" autoCorrect={false}
        keyboardType="email-address" autoCapitalize="none" onChangeText={mail => setDraft({ ...draft, mail })} />
      <DateField label="Eingegangen am" value={draft.date} onChange={date => setDraft({ ...draft, date })} maximum={today()} disabled={busy} />
      <Field label="Bewerbungstext" value={draft.content} editable={!busy} maxLength={20000} multiline onChangeText={content => setDraft({ ...draft, content })} />
      <Button label="Bewerbung eintragen" busy={busy} onPress={save}
        disabled={!draft.name.trim() || !draft.mail.trim() || !draft.date || !draft.content.trim()} />
    </Page>
  )
}
