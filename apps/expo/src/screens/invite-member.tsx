import { setStringAsync } from 'expo-clipboard'
import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { Section } from '@/components/list'
import { showError, showNotice } from '@/components/notice'
import { AccountPage as Page } from '@/components/account-layout'
import { LoadingState, openServicePage, Review } from '@/components/private-page'
import { T } from '@/components/text'
import { useFormDraft } from '@/data/drafts'
import { readPrivate, usePrivateResource, usePrivateWrite } from '@/data/private-resource'
import { useWorkspace } from '@/data/workspace'
import { canInvite } from '@/domain/applications'
import { colors, radius, spacing } from '@/theme/tokens'

type Invitations = { link: string; einladungen: { name: string; von: string }[] }

// The service returns a personal invitation link only on POST. Never share a cached copy.
function readInvitations(path: string, account: number, signal: AbortSignal) {
  return readPrivate<Invitations>(path, account, signal, { method: 'POST', form: {} })
}


export function InvitationPreview() {
  return <Button label="Vorschau der E-Mail" variant="plain" icon="link" onPress={() => openServicePage('/api/einladung')} />
}

export function InviteMemberScreen() {
  const { profile } = useWorkspace()
  const enabled = canInvite(profile)
  const { value, error, reload, replace } = usePrivateResource<Invitations>(enabled ? '/api/einladungslink' : null, 0, { read: readInvitations })
  const { busy, submit } = usePrivateWrite()
  const [review, setReview] = useState<'mail' | { link: string }>()
  const [mail, setMail, clear] = useFormDraft('invite/' + profile.id, '')
  const recipient = mail.trim()

  async function renew(link: string) {
    const result = await submit<Invitations>('/api/einladungslink', { method: 'POST', form: { ersetzen: new URL(link).hash.slice(1) } })
    setReview(undefined)
    replace(result)
    if (!result) return reload()
    showNotice('Dein neuer Link ist bereit. Der alte ist ungültig.')
  }
  async function copy(link: string) {
    try {
      if (await setStringAsync(link)) return showNotice('Link kopiert.')
    } catch { /* The link remains selectable even if clipboard access is blocked. */ }
    showError('Bitte markiere und kopiere den Link manuell.')
  }
  async function invite() {
    const sent = await submit<boolean>('/api/einladung', { method: 'POST', form: { mail: recipient } },
      { 409: 'Für diese Adresse besteht bereits ein Konto oder eine Sperre.' })
    if (!sent) return
    clear()
    setReview(undefined)
    showNotice(profile.verwaltung ? 'Einladung verschickt.' : 'Einladung angefordert. Neue Adressen erhalten eine E-Mail.')
  }

  return (
    <Page title="Mitglied einladen">
      {!enabled ? (
        <>
          <T muted>In dieser Umgebung ist der Versand von Einladungen deaktiviert.</T>
          {!profile.testbetrieb && <InvitationPreview />}
        </>
      ) : (
        <>
          <T variant="heading" role="heading" aria-level={2}>Dein persönlicher Link</T>
          <T muted>Alle mit diesem Link können beitreten. Teile ihn nur persönlich mit Personen, die darum gebeten haben.</T>
          {!profile.produktiverVersand && <T muted>Nur freigegebene Testadressen können Bestätigungscodes empfangen.</T>}
          {value ? (
            <>
              <T selectable style={styles.link}>{value.link}</T>
              {review && review !== 'mail' ? (
                <Review confirm="Neuen Link erstellen" busy={busy} onCancel={() => setReview(undefined)} onConfirm={() => renew(review.link)}>
                  <T>Der bisherige Link und laufende Registrierungen darüber werden ungültig. Bestehende Konten bleiben erhalten.</T>
                </Review>
              ) : (
                <>
                  <View style={styles.actions}>
                    <Button label="Link kopieren" icon="copy" onPress={() => copy(value.link)} />
                    <Button label="Link erneuern" variant="plain" disabled={!!review} onPress={() => setReview({ link: value.link })} />
                  </View>
                </>
              )}
            </>
          ) : <LoadingState error={error} reload={reload} />}
          <T variant="heading" role="heading" aria-level={2}>Per E-Mail einladen</T>
          {review === 'mail' ? (
            <Review confirm="Einladung senden" busy={busy} onCancel={() => setReview(undefined)} onConfirm={invite}>
              <T variant="label">An {recipient}</T>
              <T>Die Einladung nennt deinen Namen und enthält den Link zur Registrierung mit dieser E-Mail-Adresse.</T>
              <InvitationPreview />
            </Review>
          ) : (
            <>
              <Field label="E-Mail-Adresse" value={mail} onChangeText={setMail} autoCapitalize="none" autoComplete="off"
                keyboardType="email-address" autoCorrect={false} maxLength={254} />
              <Button label="Einladung prüfen" disabled={!!review || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)} onPress={() => setReview('mail')} />
            </>
          )}
          {value && (
            <Section title={profile.verwaltung ? 'Wer hat wen eingeladen?' : 'Von dir eingeladen'}>
              {value.einladungen.map((entry, index) => (
                <View key={index} style={{ padding: spacing.md }}>
                  <T variant="label">{entry.name}</T>
                  {profile.verwaltung && <T muted>Eingeladen von {profile.name === entry.von ? 'dir' : entry.von}</T>}
                </View>
              ))}
              {!value.einladungen.length && <T muted style={{ padding: spacing.md }}>Noch niemand beigetreten.</T>}
            </Section>
          )}
        </>
      )}
      <Button variant="plain" label="Zurück zu den Mitgliedern" onPress={() => router.navigate('/members')} />
    </Page>
  )
}

const styles = StyleSheet.create({
  link: { backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }
})
