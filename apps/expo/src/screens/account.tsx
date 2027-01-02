import * as ImagePicker from 'expo-image-picker'
import { useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { Row } from '@/components/list'
import { showError, showNotice } from '@/components/notice'
import { NotificationSetting } from '@/components/notification-setting'
import { openLink } from '@/components/open-link'
import { MorningIcon } from '@/components/morning-icon'
import { Page } from '@/components/page'
import { Photo } from '@/components/photo'
import { LoadingState } from '@/components/private-page'
import { T } from '@/components/text'
import { Toggle } from '@/components/toggle'
import { useFormDraft } from '@/data/drafts'
import { usePrivateResource, usePrivateWrite } from '@/data/private-resource'
import { savePersonal, synchronize, useWorkspace } from '@/data/workspace'
import { contactLabels, preferences, profileChanges, valuesOf } from '@/domain/profile'
import type { Member } from '@/domain/types'
import { morning } from '@/theme/morning'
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
    <T variant="heading" role="heading" aria-level={2}>Kontakt und Links</T>
    {Object.entries(contactLabels).map(([field, label]) => <Field key={field} label={label} editable={!busy}
      autoCapitalize="none" autoCorrect={false} value={values[field] ?? ''} maxLength={field === 'telefon' ? 30 : field === 'kontaktmail' ? 254 : field.startsWith('webseite') ? 200 : 2048} onChangeText={update(field)} />)}
    <View style={styles.actions}>
      <Button label="Profil speichern" busy={busy} disabled={picking || !dirty || changes.ort === ''} onPress={save} />
      {dirty && <Button variant="plain" label="Änderungen verwerfen" disabled={busy || picking} onPress={clear} />}
    </View>
  </Page>
}

type Session = { nummer: string; geraet?: string; aktuell: boolean; aktiv?: string }
export function SecurityScreen() {
  const { profile } = useWorkspace()
  const { value, error, reload } = usePrivateResource<Session[]>('/api/sitzungen')
  const { busy, submit } = usePrivateWrite()
  const others = value?.filter(session => !session.aktuell) ?? []
  /** Without a session, every other device is signed out. This one always stays signed in. */
  async function end(session?: Session) {
    const path = session ? '/api/sitzungen/' + encodeURIComponent(session.nummer) + '/beenden' : '/api/sitzungen/beenden'
    if (!await submit(path, { method: 'PUT' })) return
    showNotice(session ? 'Sitzung beendet.' : 'Alle anderen Sitzungen beendet.')
    await reload()
  }
  return <Page title="Sicherheit">
    <T variant="heading">Anmeldung und Datenschutz</T>
    {profile.testbetrieb || profile.terminTestpost ? <T muted>Passkeys und Kontowiederherstellung verwaltest du mit deinem MITTE-Konto auf mitte.de.</T>
      : <Row leading={<MorningIcon name="lock" />} title="Passkeys, Wiederherstellung und Datenschutz im Web"
          trailing={<MorningIcon name="next" size={16} />} onPress={() => openLink('/os/konto/sicherheit?classic=1')} />}
    <View style={styles.devices}>
      <T variant="heading" style={styles.grow}>Angemeldete Geräte</T>
      {others.length > 0 && <Button label="Alle anderen Sitzungen beenden" variant="secondary" disabled={busy} onPress={() => end()} />}
    </View>
    {(!value || error) && <LoadingState error={error} reload={reload} />}
    <View>
      {value?.map(session => <View key={session.nummer} style={styles.setting}>
        <MorningIcon name={/iPhone|iPad|Android|iOS/i.test(session.geraet ?? '') ? 'phone' : 'monitor'} color={morning.muted} />
        <View style={styles.name}>
          <T>{session.geraet || 'Unbekanntes Gerät'}</T>
          <T variant="small" color={session.aktuell ? morning.green : morning.muted}>
            {session.aktuell ? 'Diese Sitzung' : session.aktiv ? 'Zuletzt aktiv am ' + new Date(session.aktiv).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : 'Frühere Anmeldung'}
          </T>
        </View>
        {!session.aktuell && <Button label="Beenden" accessibilityLabel={'Sitzung beenden: ' + (session.geraet || 'Unbekanntes Gerät')}
          disabled={busy} variant="plain" onPress={() => end(session)} />}
      </View>)}
    </View>
  </Page>
}

export function NotificationScreen() {
  const { profile } = useWorkspace()
  const { submit } = usePrivateWrite()
  // Show a change at once and keep every other switch usable while it is saved.
  const [changes, setChanges] = useState<Record<string, boolean>>({})
  const wanted = useRef(new Map<string, boolean>())
  const mail = profile.persoenlich?.mail ?? {}
  async function write(key: string, value: boolean) {
    if (key !== 'preview') {
      if (await savePersonal({ art: 'mail', schalter: key, aktiv: value })) return true
      showError('Die Einstellung konnte nicht gespeichert werden.')
      return false
    }
    if (!await submit('/api/mailvorschau', { method: 'PUT', json: { aktiv: value } })) return false
    await synchronize(true)
    return true
  }
  async function toggle(key: string, value: boolean) {
    const saving = wanted.current.has(key)
    wanted.current.set(key, value)
    setChanges(current => ({ ...current, [key]: value }))
    if (saving) return
    // Save one after the other, so the last position always wins.
    let saved: boolean | undefined
    while (saved !== wanted.current.get(key)) {
      saved = wanted.current.get(key)!
      if (!await write(key, saved)) break
    }
    wanted.current.delete(key)
    setChanges(({ [key]: _, ...rest }) => rest)
  }
  const options = Object.entries(preferences).filter(([key]) =>
    (key !== 'feedback' || profile.verwaltung) && (key !== 'termin' || profile.terminversand) && (key !== 'morgen' || profile.staging))
  if (profile.staging) options.push(['preview', 'E-Mail-Vorschau'])
  return <Page title="Benachrichtigungen">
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
                <Toggle accessibilityLabel={label} onValueChange={value => { void toggle(key, value) }}
                  value={changes[key] ?? (key === 'preview' ? !!profile.mailvorschau : (mail[key] ?? key !== 'morgen'))} />
              </View>
            ))}
          </View>
        )
      })}
    </>}
  </Page>
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  photo: { width: 64, height: 64, borderRadius: 32 },
  name: { flex: 1, minWidth: 0 },
  start: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  devices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  grow: { flexGrow: 1 },
  setting: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: morning.line
  },
  groupTitle: { paddingVertical: spacing.sm }
})
