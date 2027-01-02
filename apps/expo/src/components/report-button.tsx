import { useRef, useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { useUnsavedInput } from '@/data/drafts'
import { connectionError, request, writeError } from '@/data/http'
import { currentRevision, synchronize, useSelection, useWorkspace } from '@/data/workspace'
import type { Profile, Section } from '@/domain/types'
import { spacing } from '@/theme/tokens'

import { Button } from './button'
import { DiscussionOptions, type ReplyActions } from './discussion-options'
import { Field } from './form'
import { showError, showNotice } from './notice'
import { T } from './text'
import { Toggle } from './toggle'

type Target = { section: Section | 'termine' | 'aufnahmen' | 'profil'; id: string; author?: string; index?: number; revision?: number }
type Props = Target & { onClose?: () => void }

function reportStatus(profile: Profile, { section, id, index = 0, author }: Target) {
  if (!profile.sperren || author === profile.name || !id) return 'hidden'
  return profile.sperren.includes([section, id, index].join('/')) ? 'pending' : 'available'
}

type HeaderProps = { label: string; report?: Target; reply?: ReplyActions; children: ReactNode }

/** The form stays in the page after the menu closes. */
export function ReportableHeader({ label, report, reply, children }: HeaderProps) {
  const status = useSelection(({ profile }) => report && reportStatus(profile, report))
  const target = report && status === 'available' ? [report.section, report.id, report.index ?? 0].join('/') : undefined
  const [openFor, setOpenFor] = useState<string>()
  // A newly published edition must never inherit a report for the preceding one.
  if (openFor && openFor !== target) setOpenFor(undefined)
  const hasActions = target || reply?.onEdit || reply?.onDelete
  if (!hasActions && status !== 'pending') return children
  return <>
    <View style={styles.header}>
      <View style={styles.details}>{children}</View>
      {hasActions && !openFor && <DiscussionOptions label={label} reply={reply}
        onReport={target ? () => setOpenFor(target) : undefined} />}
    </View>
    {status === 'pending' && <T muted>In Prüfung</T>}
    {report && openFor && openFor === target && <ReportButton {...report} onClose={() => setOpenFor(undefined)} />}
  </>
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  details: { flex: 1, minWidth: 0 }
})

export function ReportButton({ section, id, index = 0, author, revision, onClose }: Props) {
  const { profile } = useWorkspace()
  const revisionOf = () => revision ?? (section === 'termine' || section === 'aufnahmen' || section === 'profil' ? undefined : currentRevision(section, id))
  const [version, setVersion] = useState<number | undefined>(() => onClose ? revisionOf() : undefined)
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const status = reportStatus(profile, { section, id, index, author })
  useUnsavedInput(status === 'available' && !!reason)
  if (status === 'hidden') return null
  if (status === 'pending') return <T muted>In Prüfung</T>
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
      <Toggle accessibilityLabel="Meldung bestätigen" value={confirmed} onValueChange={setConfirmed} disabled={busy} />
      <Button label="Meldung senden" disabled={!confirmed || reason.trim().length < 5} busy={busy} onPress={submit} />
      <Button label="Abbrechen" variant="plain" onPress={close} disabled={busy} />
    </View>
  )
}
