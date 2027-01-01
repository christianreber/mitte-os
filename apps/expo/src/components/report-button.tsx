import { useRef, useState } from 'react'
import { Switch, View } from 'react-native'

import { connectionError, request, writeError } from '@/data/http'
import { currentRevision, synchronize, useWorkspace } from '@/data/workspace'
import type { Section } from '@/domain/types'
import { spacing } from '@/theme/tokens'

import { Button } from './button'
import { Field } from './form'
import { showError, showNotice } from './notice'
import { T } from './text'

type Props = { section: Section | 'termine' | 'aufnahmen' | 'profil'; id: string; author?: string; index?: number; revision?: number; onClose?: () => void }
export function ReportButton({ section, id, index = 0, author, revision, onClose }: Props) {
  const { profile } = useWorkspace()
  const revisionOf = () => revision ?? (section === 'termine' || section === 'aufnahmen' || section === 'profil' ? undefined : currentRevision(section, id))
  const [version, setVersion] = useState<number | undefined>(() => onClose ? revisionOf() : undefined)
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  if (!profile.sperren || author === profile.name || !id) return null
  if (profile.sperren.includes([section, id, index].join('/'))) return <T muted>In Prüfung</T>
  const sensitive = ['nachrichten', 'termine', 'aufnahmen'].includes(section)
  function close() {
    onClose?.()
    setVersion(undefined)
    setReason('')
    setConfirmed(false)
  }
  async function submit() {
    if (sending.current || !confirmed || reason.trim().length < 5) return
    sending.current = true
    setBusy(true)
    try {
      const response = await request('/api/meldungen', { method: 'PUT', account: profile.id, json: {
        aktion: 'melden', bereich: section, eintrag: id, nr: index, fassung: version,
        grund: reason.trim(), bestaetigt: true, privat: sensitive
      } })
      if (!response.ok) return showError(writeError(response))
      close()
      showNotice('Meldung zur Prüfung übermittelt.')
      await synchronize(true)
    } catch { showError(connectionError) }
    finally { sending.current = false; setBusy(false) }
  }
  if (version === undefined) return (
    <Button label="Melden" variant="plain" onPress={() => setVersion(revisionOf())} />
  )
  return (
    <View style={{ gap: spacing.sm }}>
      <T>Die Verwaltung erhält deine Meldung mit deinem Namen. Die erste Meldung blendet den Inhalt bis zur Prüfung für alle aus.</T>
      {sensitive && <T>{section === 'nachrichten' ? 'Diese einzelne Nachricht samt Anhängen' : section === 'termine' ? 'Titel und Ort dieses Termins' : 'Diese private Aufnahme'} wird zur Prüfung weitergegeben.</T>}
      <Field label="Was sollen wir prüfen?" value={reason} onChangeText={setReason} multiline maxLength={500} editable={!busy} />
      <T>Ich melde nach bestem Wissen und Gewissen und stimme der Weitergabe zur Prüfung zu.</T>
      <Switch accessibilityLabel="Meldung bestätigen" value={confirmed} onValueChange={setConfirmed} disabled={busy} />
      <Button label="Meldung senden" disabled={!confirmed || reason.trim().length < 5} busy={busy} onPress={submit} />
      <Button label="Abbrechen" variant="plain" onPress={close} disabled={busy} />
    </View>
  )
}
