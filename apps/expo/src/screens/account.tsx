import * as ImagePicker from 'expo-image-picker'
import { useState } from 'react'
import { Switch, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { Row, Section } from '@/components/list'
import { showError, showNotice } from '@/components/notice'
import { openLink } from '@/components/open-link'
import { Page } from '@/components/page'
import { Photo } from '@/components/photo'
import { LoadingState, openServicePage, Review } from '@/components/private-page'
import { T } from '@/components/text'
import { useFormDraft } from '@/data/drafts'
import { usePrivateResource, usePrivateWrite } from '@/data/private-resource'
import { savePersonal, synchronize, useWorkspace } from '@/data/workspace'
import { applicationRestriction } from '@/domain/applications'
import { contactLabels, preferences, profileChanges, valuesOf } from '@/domain/profile'
import type { Member } from '@/domain/types'
import { isWeb, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

type Draft = { previous: Record<string, string>; values: Record<string, string>; originalPhoto?: string; photo?: ImagePicker.ImagePickerAsset }

export function ProfileScreen() {
  const { profile, data } = useWorkspace()
  const member = data.konten.find(entry => entry.konto === profile.id)
  return member ? <EditProfile member={member} /> : <MissingScreen text="Dein Profil ist nicht verfügbar." />
}

function EditProfile({ member }: { member: Member }) {
  const { profile } = useWorkspace()
  const { busy, submit } = usePrivateWrite()
  const [picking, setPicking] = useState(false)
  const [draft, set, clear] = useFormDraft<Draft>('profile/' + profile.id, {
    previous: valuesOf(member), values: valuesOf(member), originalPhoto: member.foto
  })
  const { previous, values, photo } = draft
  const changes = profileChanges(previous, values)
  const dirty = Object.keys(changes).length > 0 || !!photo
  const update = (key: string) => (value: string) => set(old => ({ ...old, values: { ...old.values, [key]: value } }))
  async function pick() {
    setPicking(true)
    try {
      const selection = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 })
      const file = selection.assets?.[0]
      if (!file) return
      if ((file.fileSize ?? 0) > 10 * 1024 * 1024) return showError('Das Profilfoto darf höchstens 10 MB groß sein.')
      set(old => ({ ...old, photo: file }))
    } catch { showError('Das Bild konnte nicht geöffnet werden.') }
    finally { setPicking(false) }
  }
  async function save() {
    const body = new FormData()
    for (const [field, value] of Object.entries(changes)) body.append(field, value)
    if (photo) {
      body.append('altesFoto', draft.originalPhoto ?? '')
      if (isWeb && photo.file) body.append('foto', photo.file)
      else if (!isWeb) body.append('foto', { uri: photo.uri, type: photo.mimeType ?? 'image/jpeg', name: photo.fileName ?? 'Foto.jpg' } as unknown as Blob)
      else return showError('Bitte wähle das Bild erneut aus.')
    }
    const result = await submit('/api/profil', { method: 'PUT', multipart: body })
    if (!result) return
    await synchronize(true)
    clear()
    showNotice('Profil gespeichert.')
  }
  return <Page title="Mein Profil">
    <View style={{ alignItems: 'center', gap: spacing.sm }}>
      {photo ? <Photo source={photo.uri} label="Vorschau" style={{ width: 84, height: 84, borderRadius: 42 }} /> : <Avatar name={member.name} size={84} />}
      <T variant="heading">{member.name}</T>
      <T muted>{profile.mail}</T>
      <Button variant="plain" label="Foto auswählen" busy={picking} disabled={busy} onPress={pick} />
    </View>
    <T muted>Foto, Ort, Beitrag und Kontaktangaben sind für alle Mitglieder sichtbar. Dein Foto kann in E-Mails erscheinen.</T>
    <Field label="Ort" editable={!busy} value={values.ort} maxLength={60} onChangeText={update('ort')} />
    <Field label="Wo möchtest du unterstützen?" editable={!busy} value={values.beitrag} maxLength={300} multiline onChangeText={update('beitrag')} />
    <T variant="heading">Kontakt und Links</T>
    {Object.entries(contactLabels).map(([field, label]) => <Field key={field} label={label} editable={!busy}
      autoCapitalize="none" autoCorrect={false} value={values[field] ?? ''} maxLength={field === 'telefon' ? 30 : field === 'kontaktmail' ? 254 : field.startsWith('webseite') ? 200 : 2048} onChangeText={update(field)} />)}
    <Button label="Profil speichern" busy={busy} disabled={picking || !dirty || changes.ort === ''} onPress={save} />
    {dirty && <Button variant="plain" label="Änderungen verwerfen" disabled={busy || picking} onPress={clear} />}
  </Page>
}

type Session = { nummer: string; geraet?: string; aktuell: boolean; aktiv?: string }
export function SecurityScreen() {
  const { profile } = useWorkspace()
  const { value, error, reload } = usePrivateResource<Session[]>('/api/sitzungen')
  const [selected, select] = useState<string>()
  const { busy, submit } = usePrivateWrite()
  async function end(session: Session) {
    if (session.aktuell || selected !== session.nummer) return
    const result = await submit('/api/sitzungen/' + encodeURIComponent(session.nummer) + '/beenden', { method: 'PUT' })
    if (result) { select(undefined); await reload() }
  }
  return <Page title="Sicherheit">
    <T variant="heading">Angemeldete Geräte</T>
    {!value && <LoadingState error={error} reload={reload} />}
    {value?.map(session => <View key={session.nummer} style={{ gap: spacing.sm }}>
      <T>{session.geraet || 'Unbekanntes Gerät'}</T>
      <T muted>{session.aktuell ? 'Diese Sitzung' : session.aktiv ? 'Zuletzt aktiv am ' + new Date(session.aktiv).toLocaleString('de-DE') : 'Frühere Anmeldung'}</T>
      {!session.aktuell && (selected === session.nummer
        ? <Review busy={busy} confirm="Gerät abmelden" onCancel={() => select(undefined)} onConfirm={() => end(session)}>
          <T>Die Sitzung auf diesem Gerät wird beendet. Nicht gespeicherte Änderungen können verloren gehen.</T>
        </Review>
        : <Button label="Sitzung beenden" disabled={busy} variant="secondary" onPress={() => select(session.nummer)} />)}
    </View>)}
    <T variant="heading">Anmeldung und Datenschutz</T>
    {profile.testbetrieb ? <T muted>Passkeys und Kontowiederherstellung verwaltest du mit deinem MITTE-Konto auf mitte.de.</T>
      : <Button variant="secondary" icon="link" label="Passkeys, Wiederherstellung und Datenschutz im Web" onPress={() => openLink('/os/konto/sicherheit?classic=1')} />}
  </Page>
}

export function NotificationScreen() {
  const { profile } = useWorkspace()
  const [pending, setPending] = useState('')
  const { busy, submit } = usePrivateWrite()
  const mail = profile.persoenlich?.mail ?? {}
  async function toggle(key: string, value: boolean) {
    setPending(key)
    try {
      if (key === 'preview') {
        if (await submit('/api/mailvorschau', { method: 'PUT', json: { aktiv: value } })) await synchronize(true)
      } else if (!await savePersonal({ art: 'mail', schalter: key, aktiv: value })) showError('Die Einstellung konnte nicht gespeichert werden.')
    } finally { setPending('') }
  }
  const options = Object.entries(preferences).filter(([key]) =>
    (key !== 'feedback' || profile.verwaltung) && (key !== 'termin' || profile.terminversand) && (key !== 'morgen' || profile.staging))
  if (profile.staging) options.push(['preview', 'E-Mail-Vorschau'])
  return <Page title="Benachrichtigungen">
    <Row title="Posteingang" href="/inbox" />
    {profile.testbetrieb && !profile.terminversand ? <T>In der Testumgebung werden keine E-Mails verschickt.</T> : <>
      <T variant="heading">E-Mail</T>
      {!profile.versand && <T muted>Vorschau mit Testpostfach. Es werden keine externen E-Mails verschickt.</T>}
      {options.map(([key, label]) => <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <T style={{ flex: 1 }}>{label}</T>
        <Switch accessibilityLabel={label} value={key === 'preview' ? !!profile.mailvorschau : (mail[key] ?? key !== 'morgen')}
          disabled={!!pending || busy} onValueChange={value => toggle(key, value)} />
      </View>)}
    </>}
  </Page>
}

export function AdministrationScreen() {
  const { profile } = useWorkspace()
  if (!profile.verwaltung) return <MissingScreen text="Nur die Verwaltung hat hier Zugriff." />
  return <Page title="Verwaltung">
    <Section title="Mitglieder">
      {!applicationRestriction(profile) && <Row title="Bewerbungen" href="/applications" />}
      <Row title="Mitglied einladen" href="/members/invite" />
      <Row title="Mitgliederverzeichnis" href="/members" />
    </Section>
    {profile.testbetrieb ? <T>Zugänge können im Testbetrieb nicht geändert werden.</T>
      : <Button label="Einladungen und Zugänge im Web verwalten" icon="link" onPress={() => openServicePage('/verwaltung')} />}
  </Page>
}
