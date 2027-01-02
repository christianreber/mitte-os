import { randomUUID } from 'expo-crypto'
import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Choice } from '@/components/choice'
import { Field } from '@/components/form'
import { showError, showNotice } from '@/components/notice'
import { openLink } from '@/components/open-link'
import { AccountPage as Page } from '@/components/account-layout'
import { ApplicationAvatar } from '@/components/application-avatar'
import { PhaseBadge } from '@/components/planning'
import { LoadingState, Review } from '@/components/private-page'
import { T } from '@/components/text'
import { useFormDraft } from '@/data/drafts'
import { usePrivateResource, usePrivateWrite } from '@/data/private-resource'
import { useWorkspace } from '@/data/workspace'
import { applicationCommand, applicationRestriction, applicationStatus, applicationSteps, day, decided } from '@/domain/applications'
import type { Application, MailKind, MessageDraft, Step } from '@/domain/applications'
import { colors, isWeb, spacing } from '@/theme/tokens'

import { InvitationPreview } from './invite-member'

const historyLabels: Record<string, string> = {
  eingereicht: 'Bewerbung eingereicht', webantwort: 'Antwort über MITTE', mailantwort: 'Antwort per E-Mail',
  'mcp-bestaetigt': 'KI-Entwurf bestätigt', 'post-zusage': 'Zusage gesendet', 'post-frage': 'Rückfrage gesendet',
  'post-absage': 'Absage gesendet', 'post-nachricht': 'Nachricht gesendet', eingang: 'Bewerbung eingetragen',
  pruefung: 'Prüfung begonnen', rueckfrage: 'Rückfrage vermerkt', antwort: 'Antwort eingetragen',
  zusage: 'Zugesagt', absage: 'Abgesagt', oeffnen: 'Entscheidung wieder geöffnet', einladung: 'Einladung verschickt'
}
const actions: Record<Step, string> = {
  pruefung: 'Prüfung beginnen', antwort: 'Antwort vermerken', rueckfrage: 'Rückfrage vermerken', absage: 'Absage vermerken',
  zusage: 'Zusage vermerken', oeffnen: 'Entscheidung wieder öffnen', einladung: 'Einladung senden',
  senden: 'E-Mail senden', loeschen: 'Endgültig löschen', bestaetigen: 'Bestätigen und senden', verwerfen: 'Entwurf verwerfen'
}
const sequence = {
  frage: 'Der Stand wechselt zu „Rückfrage offen“.', absage: 'Die Bewerbung wird abgelehnt und geschlossen.',
  nachricht: 'Der Stand bleibt unverändert.', zusage: 'Du sagst zu. Die Einladung zur Registrierung verschickst du separat.'
}
const kinds = [{ value: 'frage', label: 'Rückfrage' }, { value: 'nachricht', label: 'Nachricht' }, { value: 'absage', label: 'Absage' }]

export function ApplicationDetailScreen({ id }: { id: string }) {
  const { profile } = useWorkspace()
  const restriction = applicationRestriction(profile) ?? (!/^[1-9]\d*$/.test(id) ? 'Ungültige Bewerbung.' : undefined)
  const { value, error, reload } = usePrivateResource<Application>(restriction ? null : '/api/bewerbungen?id=' + id, 30_000)
  if (restriction) return <Page title="Bewerbungen"><T muted>{restriction}</T></Page>
  return (
    <Page title={value?.name ?? 'Bewerbung'}>
      <View style={styles.actions}><Button variant="plain" label="Alle Bewerbungen" onPress={() => router.navigate('/applications')} /></View>
      {(!value || error) && <LoadingState error={error} reload={reload} />}
      {value && <ApplicationBody key={profile.id} entry={value} reload={reload} />}
    </Page>
  )
}

/** Submit only to the same-origin HTML preview. No mail addresses or message bodies in URLs. */
function preview(account: number, command: object) {
  const form = document.createElement('form')
  form.method = 'post'
  form.action = '/api/bewerbungen/vorschau'
  form.target = '_blank'
  form.rel = 'noopener noreferrer'
  for (const [name, value] of Object.entries({ profil: String(account), inhalt: JSON.stringify(command) })) {
    const field = document.createElement('input')
    field.type = 'hidden'
    field.name = name
    field.value = value
    form.append(field)
  }
  document.body.append(form)
  form.submit()
  form.remove()
}

function ApplicationBody({ entry, reload }: { entry: Application; reload: () => Promise<void> }) {
  const { profile } = useWorkspace()
  const { submit, busy } = usePrivateWrite()
  const revision = entry.verlauf.length
  const [draft, setDraft, clear] = useFormDraft<MessageDraft>(`application/${profile.id}/${entry.id}`, {
    note: '', text: '', kind: decided(entry) ? 'nachricht' : 'frage', reference: '', revision
  })
  const [review, setReview] = useState<{ action: Step; revision: number; suggestion?: string }>()
  const suggestion = entry.entwurf
  const steps = applicationSteps(entry)
  const changed = draft.revision !== revision || (review && (review.revision !== revision || review.suggestion !== suggestion?.id))
  const action = review?.action
  const label = (step: Step) => step === 'einladung' && entry.eingeladen ? 'Einladung erneut senden' : actions[step]
  const command = action && applicationCommand(entry, action, draft)
  const message = action === 'bestaetigen' ? suggestion?.nachricht : draft.text
  const kind = action === 'bestaetigen' ? suggestion?.art : draft.kind
  const noteLabel = steps.includes('antwort') ? 'Antwort' : 'Rückfrage'

  function update(fields: Partial<MessageDraft>) {
    setDraft({ ...draft, ...fields, reference: randomUUID(), revision })
  }
  function check(step: Step) {
    if (!applicationCommand(entry, step, draft)) {
      if (step === 'antwort' || step === 'rueckfrage') return showError('Bitte trage die ' + noteLabel + ' ein.')
      if (step === 'senden' && !draft.text.trim()) return showError('Schreibe zuerst deine Nachricht.')
      return showError('Schließe zuerst deinen anderen Entwurf ab. Interne Notizen werden nie mitgesendet.')
    }
    setReview({ action: step, revision, suggestion: suggestion?.id })
  }
  async function save() {
    if (!command || changed) return
    const saved = await submit<{ id: number }>('/api/bewerbungen', { method: 'PUT', json: command },
      { 409: 'Stand oder Freigabe nicht mehr aktuell. Prüfe den Verlauf und deine Eingaben.' })
    if (saved && action !== 'verwerfen') clear()
    if (saved && action === 'loeschen') {
      showNotice('Bewerbung gelöscht.')
      return router.replace('/applications')
    }
    setReview(undefined)
    await reload()
  }

  return (
    <>
      <View style={styles.identity}>
        <ApplicationAvatar name={entry.name} photo={entry.profil?.foto} />
        <View style={styles.contact}>
          <T selectable>{entry.mail}</T>
          <T muted variant="small">Eingang {day(entry.eingang)}</T>
        </View>
        <PhaseBadge label={applicationStatus(entry)} active={entry.zustand === 'zugesagt'} />
      </View>
      <View style={styles.group}>
        {([entry.profil?.linkedin, entry.profil?.x]).map(link => link && /^https:\/\//i.test(link) &&
          <T key={link} color={colors.accent} role="link" onPress={() => openLink(link)}>{link}</T>)}
        <T variant="heading" role="heading" aria-level={2}>Wie möchtest du mithelfen?</T>
        <T selectable>{entry.inhalt}</T>
      </View>
      {changed ? (
        <View style={styles.group}>
          <T role="alert">Der Verlauf hat sich geändert. Prüfe die neuen Einträge, bevor du fortfährst.</T>
          {!!draft.text && <T selectable>E-Mail-Entwurf · {draft.text}</T>}
          {!!draft.note && <T selectable>Interne Notiz · {draft.note}</T>}
          <Button variant="secondary" label="Entwurf behalten und erneut prüfen" onPress={() => {
            setReview(undefined)
            update({ kind: decided(entry) ? 'nachricht' : draft.kind })
          }} />
          <Button label="Eigene Eingaben verwerfen" variant="plain" onPress={() => { clear(); setReview(undefined) }} />
        </View>
      ) : action && command ? (
        <Review confirm={label(action)} busy={busy} onCancel={() => setReview(undefined)} onConfirm={save}>
          {action === 'loeschen' ? (
            <T>Text, Kontaktdaten und Verlauf werden gelöscht. In den Tagessicherungen bleiben sie noch rund 31 Tage. {entry.eingeladen && 'Die Einladung bleibt gültig.'}</T>
          ) : action === 'einladung' ? (
            <>
              <T variant="label">Einladung an {entry.name} · {entry.mail}</T>
              <T>Du gibst die Registrierung frei. Die E-Mail enthält einen Registrierungslink. Die Entscheidung ist danach endgültig. Notizen bleiben intern.</T>
              <InvitationPreview />
            </>
          ) : action === 'verwerfen' ? (
            <T>Der Entwurf von {suggestion?.app} wird verworfen. Es wird keine E-Mail verschickt.</T>
          ) : (action === 'senden' || action === 'bestaetigen') && kind ? (
            <>
              <T variant="label">An {entry.name} · {entry.mail}</T>
              <T selectable>{'Hallo ' + entry.name + ',\n\n' + message?.trim() + '\n\nViele Grüße vom MITTE-Team'}</T>
              <T>MITTE ergänzt einen persönlichen Antwortlink. {sequence[kind]}</T>
              {isWeb && action === 'senden' && <Button variant="plain" icon="link" label="E-Mail ansehen" onPress={() => preview(profile.id, command)} />}
            </>
          ) : (
            <>
              <T variant="heading">{label(action)} · {entry.name}</T>
              {!!draft.note.trim() && <T selectable>Interne Notiz · {draft.note}</T>}
              <T>Es wird keine E-Mail verschickt. Auch nach einer Zusage erfolgt die Einladung separat.</T>
            </>
          )}
        </Review>
      ) : (
        <>
          {suggestion && (
            <View style={styles.group}>
              <T variant="heading">Entwurf von {suggestion.app}</T>
              <T muted>Gültig bis {new Date(suggestion.bis).toLocaleString('de-DE')} · {sequence[suggestion.art]}</T>
              <T selectable>{suggestion.nachricht}</T>
              <Button label="Entwurf prüfen" onPress={() => check('bestaetigen')} />
              <Button label="Entwurf verwerfen" variant="plain" onPress={() => check('verwerfen')} />
            </View>
          )}
          {entry.beigetreten && <T>Die Person ist beigetreten.</T>}
          {steps.length > 0 && (
            <View style={styles.group}>
              <T variant="heading" role="heading" aria-level={2}>Nächster Schritt</T>
              {!decided(entry) && <T muted>Interne Entscheidung. Es wird keine E-Mail verschickt. Die Einladung folgt erst nach der Zusage separat.</T>}
              {steps.includes('zusage') && <Field label={noteLabel + ' oder interne Begründung'} value={draft.note} multiline maxLength={5000} onChangeText={note => update({ note })} />}
              <View style={styles.actions}>
                {steps.filter(step => step !== 'senden').map(step => (
                  <Button key={step} label={label(step)} variant={['zusage', 'pruefung', 'einladung'].includes(step) ? 'primary' : 'secondary'} onPress={() => check(step)} />
                ))}
              </View>
            </View>
          )}
          {steps.includes('senden') && (
            <View style={styles.group}>
              <T variant="heading" role="heading" aria-level={2}>E-Mail an {entry.name}</T>
              <T muted>{entry.mail} · {entry.direkt ? 'Antworten per E-Mail oder über den Link erscheinen im Verlauf.' : 'Antworten über den Link erscheinen im Verlauf. Direkte Antworten gehen an Christian.'}</T>
              {!decided(entry) && <Choice label="Nachrichtentyp" options={kinds} value={draft.kind} onChange={kind => update({ kind: kind as MailKind })} />}
              <Field label="Dein Text" multiline maxLength={20000} value={draft.text} placeholder="Anrede und Gruß ergänzt MITTE." onChangeText={text => update({ text })} />
              <T muted>{sequence[draft.kind]}</T>
              <Button label="E-Mail prüfen" variant="secondary" onPress={() => check('senden')} />
            </View>
          )}
          {(!!draft.note || !!draft.text) && <Button label="Eigene Eingaben verwerfen" variant="plain" onPress={clear} />}
        </>
      )}
      <View style={styles.actions}>
        <T variant="heading" role="heading" aria-level={2}>Verlauf</T>
        <Button label="Aktualisieren" variant="plain" onPress={reload} disabled={busy} />
      </View>
      {entry.verlauf.map((step, index) => (
        <View key={index} style={styles.group}>
          <T variant="label">{historyLabels[step.aktion] ?? step.aktion}</T>
          <T muted variant="small">{step.person} · {new Date(step.zeit).toLocaleString('de-DE')}</T>
          {!!step.notiz && <T selectable>{step.notiz}</T>}
        </View>
      ))}
      {!review && !changed && <Button label="Bewerbung löschen" variant="plain" onPress={() => check('loeschen')} />}
    </>
  )
}
const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  group: { gap: spacing.sm, paddingBottom: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  identity: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
  contact: { flexGrow: 1, flexBasis: 160, minWidth: 0 }
})
