import * as ImagePicker from 'expo-image-picker'
import { useState } from 'react'
import { StyleSheet, Switch, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { Row, Section } from '@/components/list'
import { showError, showNotice } from '@/components/notice'
import { NotificationSetting } from '@/components/notification-setting'
import { openLink } from '@/components/open-link'
import { AccountLinks, AccountPage as Page } from '@/components/account-layout'
import { MorningIcon } from '@/components/morning-icon'
import { Photo } from '@/components/photo'
import { LoadingState, openServicePage, Review } from '@/components/private-page'
import { T } from '@/components/text'
import { useFormDraft } from '@/data/drafts'
import { usePrivateResource, usePrivateWrite } from '@/data/private-resource'
import { savePersonal, synchronize, useWorkspace } from '@/data/workspace'
import { applicationRestriction } from '@/domain/applications'
import { contactLabels, preferences, profileChanges, valuesOf } from '@/domain/profile'
import type { Member } from '@/domain/types'
import { morning, useMorning } from '@/theme/morning'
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
  const [contacts, setContacts] = useState(false)
  const { split } = useMorning()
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
    <View style={styles.identity}>
      {photo ? <Photo source={photo.uri} label="Vorschau" style={styles.photo} /> : <Avatar morning name={member.name} size={64} />}
      <View style={styles.name}>
        <T variant="heading">{member.name}</T>
        <T variant="small" muted>{profile.mail}</T>
        <View style={styles.start}>
          <Button variant="plain" label="Foto auswählen" busy={picking} disabled={busy} onPress={pick} />
        </View>
      </View>
    </View>
    <T muted variant="small">Foto, Ort, Beitrag und Kontaktangaben sind für alle Mitglieder sichtbar. Dein Foto kann in E-Mails erscheinen.</T>
    <Field label="Ort" editable={!busy} value={values.ort} maxLength={60} onChangeText={update('ort')} />
    <Field label="Wo möchtest du unterstützen?" editable={!busy} value={values.beitrag} maxLength={300} multiline onChangeText={update('beitrag')} />
    <Row title="Kontakt und Links" onPress={() => setContacts(open => !open)}
      trailing={<MorningIcon name={contacts ? 'down' : 'next'} size={16} color={morning.muted} />} />
    {contacts && Object.entries(contactLabels).map(([field, label]) => <Field key={field} label={label} editable={!busy}
      autoCapitalize="none" autoCorrect={false} value={values[field] ?? ''} maxLength={field === 'telefon' ? 30 : field === 'kontaktmail' ? 254 : field.startsWith('webseite') ? 200 : 2048} onChangeText={update(field)} />)}
    <View style={styles.actions}>
      <Button label="Profil speichern" busy={busy} disabled={picking || !dirty || changes.ort === ''} onPress={save} />
      {dirty && <Button variant="plain" label="Änderungen verwerfen" disabled={busy || picking} onPress={clear} />}
    </View>
    {!split && <AccountLinks inline />}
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
    <T variant="heading">Anmeldung und Datenschutz</T>
    {profile.testbetrieb || profile.terminTestpost ? <T muted>Passkeys und Kontowiederherstellung verwaltest du mit deinem MITTE-Konto auf mitte.de.</T>
      : <Row leading={<MorningIcon name="lock" />} title="Passkeys, Wiederherstellung und Datenschutz im Web"
          trailing={<MorningIcon name="next" size={16} />} onPress={() => openLink('/os/konto/sicherheit?classic=1')} />}
    <T variant="heading">Angemeldete Geräte</T>
    {!value && <LoadingState error={error} reload={reload} />}
    {value?.map(session => <View key={session.nummer} style={styles.session}>
      <View style={styles.setting}>
        <MorningIcon name="phone" color={morning.muted} />
        <T style={styles.name}>{session.geraet || 'Unbekanntes Gerät'}</T>
        <T variant="small" color={session.aktuell ? morning.green : morning.muted} style={styles.lastSeen}>
          {session.aktuell ? 'Diese Sitzung' : session.aktiv ? 'Zuletzt aktiv am ' + new Date(session.aktiv).toLocaleString('de-DE') : 'Frühere Anmeldung'}
        </T>
      </View>
      {!session.aktuell && (selected === session.nummer
        ? <Review busy={busy} confirm="Gerät abmelden" onCancel={() => select(undefined)} onConfirm={() => end(session)}>
          <T>Die Sitzung auf diesem Gerät wird beendet. Nicht gespeicherte Änderungen können verloren gehen.</T>
        </Review>
        : <Button label="Sitzung beenden" disabled={busy} variant="secondary" onPress={() => select(session.nummer)} />)}
    </View>)}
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
    {isWeb && <NotificationSetting />}
    {profile.testbetrieb && !profile.terminversand ? <T>In der Testumgebung werden keine E-Mails verschickt.</T> : <>
      {!profile.versand && <T muted>Vorschau mit Testpostfach. Es werden keine externen E-Mails verschickt.</T>}
      {['Sofort per E-Mail', 'Rückblicke', 'Vorschau'].map((title, index) => {
        const entries = options.filter(([key]) => (key === 'preview' ? 2 : ['tag', 'morgen', 'woche'].includes(key) ? 1 : 0) === index)
        if (!entries.length) return null
        return (
          <View key={title}>
            <T variant="heading" role="heading" aria-level={2} style={styles.groupTitle}>{title}</T>
            {entries.map(([key, label]) => (
              <View key={key} style={styles.setting}>
                <T style={styles.name}>{label}</T>
                <Switch accessibilityLabel={label} value={key === 'preview' ? !!profile.mailvorschau : (mail[key] ?? key !== 'morgen')}
                  trackColor={{ true: morning.accent, false: morning.badge }} thumbColor={morning.white}
                  disabled={!!pending || busy} onValueChange={value => toggle(key, value)} />
              </View>
            ))}
          </View>
        )
      })}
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
    {profile.testbetrieb || profile.terminTestpost ? <T>Zugänge können im Testbetrieb nicht geändert werden.</T>
      : <Button label="Einladungen und Zugänge im Web verwalten" icon="link" onPress={() => openServicePage('/verwaltung')} />}
  </Page>
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  photo: { width: 64, height: 64, borderRadius: 32 },
  name: { flex: 1, minWidth: 0 },
  start: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  session: { gap: spacing.sm },
  lastSeen: { flexShrink: 1, maxWidth: '50%', textAlign: 'right' },
  setting: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: morning.line
  },
  groupTitle: { paddingVertical: spacing.sm }
})
