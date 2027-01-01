import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Icon } from '@/components/icon'
import { MorningIcon } from '@/components/morning-icon'
import { PhaseBadge } from '@/components/planning'
import { T } from '@/components/text'
import type { useDevelopment } from '@/data/development'
import { statusLabel, type Development, type Session } from '@/domain/development'
import { commitLabel } from '@/domain/development-commit'
import { clock } from '@/domain/time'
import { morning, useMorning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

type ProjectProps = Pick<ReturnType<typeof useDevelopment>, 'busy' | 'submit'> & { project: Development }

export function Commit({ value, preview, channel }: { value: string; preview?: string; channel?: boolean }) {
  const [feedback, setFeedback] = useState<'copied' | 'manual'>()
  const { target } = useMorning()
  useEffect(() => {
    if (feedback !== 'copied') return
    const timer = setTimeout(() => setFeedback(undefined), 2500)
    return () => clearTimeout(timer)
  }, [feedback])
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setFeedback('copied')
    } catch {
      setFeedback('manual')
    }
  }
  return (
    <View style={styles.shrink}>
      <Pressable accessibilityRole="button" accessibilityLabel={channel ? 'Commit-ID im Testkanal kopieren' : preview ? 'Commit-ID in der Vorschau kopieren' : 'Commit-ID kopieren'} onPress={copy}
        style={({ pressed }) => [styles.row, { minHeight: target }, pressed && styles.pressed]}>
        <T style={styles.code}>{preview ?? commitLabel(value)}</T>
        <MorningIcon name={feedback === 'copied' ? 'check' : 'copy'} color={feedback === 'copied' ? morning.green : morning.muted} size={15} />
        {feedback === 'copied' && <T variant="small" role="status" color={morning.green}>Kopiert</T>}
      </Pressable>
      {feedback === 'manual' && <T role="status" variant="small" muted>Bitte die Commit-ID markieren und kopieren.</T>}
      {(channel || feedback === 'manual') && <T selectable style={styles.code}>{value}</T>}
    </View>
  )
}

export function Status({ item }: { item: Session }) {
  return <PhaseBadge label={statusLabel[item.status]} active={item.status === 'completed' || item.status === 'running'} />
}

export function Settings({ project, used }: { project: Development; used?: number }) {
  const limit = project.connection?.maxRequests
  return (
    <View style={styles.settings}>
      <View style={styles.row}>
        <Icon name="cloud" size={16} color={morning.muted} />
        <T muted variant="small" style={styles.shrink}>{project.provider} · max. {project.timeoutSeconds} s · 0 €</T>
      </View>
      {limit !== undefined && <T muted variant="small">
        {used === undefined ? limit + ' Modellanfragen pro Lauf' : used + ' von ' + limit + ' Modellanfragen'}
      </T>}
    </View>
  )
}

export function Connection({ project, submit, busy }: ProjectProps) {
  const [confirming, setConfirming] = useState(false)
  const connection = project.connection
  if (!connection) return null
  const { status, revision, expiresAt } = connection
  if (status !== 'connected' || !expiresAt) return (
    <View style={styles.row}>
      <Button label="Testmodell verbinden" variant="secondary" disabled={busy}
        onPress={() => submit({ action: 'connect', connectionRevision: revision })} />
      <T variant="small" role="status" muted>{status === 'expired' ? 'Abgelaufen · ' : ''}15 Min. nur für dich</T>
    </View>
  )
  if (confirming) return (
    <View style={styles.group}>
      <T role="alert">Beim Trennen wird dein laufender Auftrag gestoppt. Deine Pläne bleiben erhalten.</T>
      <View style={styles.row}>
        <Button label="Jetzt trennen" variant="secondary" disabled={busy}
          onPress={() => submit({ action: 'disconnect', connectionRevision: revision })} />
        <Button label="Abbrechen" variant="plain" disabled={busy} onPress={() => setConfirming(false)} />
      </View>
    </View>
  )
  return (
    <View style={styles.row}>
      <T variant="small" color={morning.green} role="status">Verbunden bis {clock(Date.parse(expiresAt))} Uhr</T>
      <Button label="Verbindung trennen" variant="plain" disabled={busy} onPress={() => setConfirming(true)} />
    </View>
  )
}

const styles = StyleSheet.create({
  shrink: { minWidth: 0, flexShrink: 1 },
  pressed: { opacity: 0.7 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  group: { gap: spacing.sm },
  settings: { gap: spacing.xs, flexShrink: 1 },
  code: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 13, lineHeight: 20 }
})
