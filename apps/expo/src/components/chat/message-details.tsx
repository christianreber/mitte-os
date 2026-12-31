import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { Icon } from '@/components/icon'
import { showNotice } from '@/components/notice'
import { T } from '@/components/text'
import { reportMessage } from '@/data/actions'
import { useWorkspace } from '@/data/workspace'
import { messageFacts } from '@/domain/chat'
import { colors, radius, spacing } from '@/theme/tokens'

import type { ChatMessage } from './types'
import { useNames } from './use-names'

export function MessageDetails({ row }: { row: ChatMessage }) {
  const { profile } = useWorkspace()
  const nameOf = useNames()
  const { message, delivery, reactions } = row
  return (
    <View style={styles.content}>
      {messageFacts({ message, me: profile.name, delivery, reactions, nameOf }).map(([label, value]) => (
        <View key={label} style={styles.fact}>
          <T variant="small" muted style={styles.label}>{label}</T>
          <T selectable style={styles.value}>{value}</T>
        </View>
      ))}
      {Array.isArray(message.an) && <T variant="small" muted>In Gruppen zeigt MITTE OS nicht, wer eine Nachricht gelesen hat.</T>}
    </View>
  )
}

/** Same wording and conditions as the report of the web app. */
export function ReportForm({ row, onClose }: { row: ChatMessage; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = reason.trim().length >= 5 && confirmed

  async function submit() {
    setBusy(true)
    setError('')
    const result = await reportMessage(row.message.id, reason)
    setBusy(false)
    if (!result.ok) return setError(result.message)
    showNotice(result.hidden ? 'Meldung gesendet. Die Nachricht ist bis zur Entscheidung ausgeblendet.' : 'Meldung gesendet.')
    onClose()
  }
  return (
    <View style={styles.content}>
      <T variant="small" muted>
        Die Verwaltung erhält genau diese Nachricht mit Anhängen, keinen weiteren Chatverlauf. Die erste Meldung blendet den Inhalt für alle aus, bis die Verwaltung entscheidet. Wer den Fall prüft, sieht deinen Namen. Andere Mitglieder sehen ihn in der Meldung nicht.
      </T>
      <Field
        label="Was sollen wir prüfen?" multiline maxLength={500} value={reason} onChangeText={setReason}
        placeholder="Beschreibe kurz die Stelle und den Grund."
      />
      <Pressable role="checkbox" aria-checked={confirmed} onPress={() => setConfirmed(!confirmed)} style={styles.consent}>
        <View style={[styles.box, confirmed && styles.checked]}>{confirmed && <Icon name="check" size={14} color={colors.onAccent} />}</View>
        <T variant="small" style={styles.value}>Ich melde nach bestem Wissen und Gewissen. Dieser Inhalt darf zur Prüfung weitergegeben werden.</T>
      </Pressable>
      {!!error && <T role="alert" variant="small" color={colors.badge}>{error}</T>}
      <View style={styles.buttons}>
        <Button label="Meldung senden" busy={busy} disabled={!ready} onPress={() => { void submit() }} />
        <Button label="Abbrechen" variant="secondary" onPress={onClose} />
      </View>
    </View>
  )
}
const styles = StyleSheet.create({
  content: { gap: spacing.md },
  fact: { flexDirection: 'row', gap: spacing.md },
  label: { width: 84, paddingTop: 2 },
  value: { flex: 1, minWidth: 0 },
  consent: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  box: { width: 20, height: 20, borderRadius: radius.sm / 2, borderWidth: 1, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.accent, borderColor: colors.accent },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }
})
