import { useState, type ReactNode } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Icon } from '@/components/icon'
import { Chips, Row } from '@/components/list'
import { MorningIcon } from '@/components/morning-icon'
import { Photo } from '@/components/photo'
import { PhaseBadge } from '@/components/planning'
import { T } from '@/components/text'
import { useBuildImage, type useDevelopment } from '@/data/development'
import { useWorkspace } from '@/data/workspace'
import { deployment, proposedLabel, release, type Channel, type Detail, type Development, type Device } from '@/domain/development'
import { dateTime } from '@/domain/time'
import { morning, useMorning } from '@/theme/morning'
import { radius, spacing } from '@/theme/tokens'

type Client = ReturnType<typeof useDevelopment>
type Actions = Pick<Client, 'submit' | 'busy'>
type Candidate = Actions & { session: Detail; candidate: string }
type Preview = Pick<Client, 'reject'> & { id: string; checksum: string }

export function BuildAction({ session, candidate, busy, submit }: Candidate) {
  const status = session.build?.status
  if (status === 'ready') return <PhaseBadge label="Web-Build geprüft" active />
  if (status === 'building') return (
    <View style={styles.row}>
      <ActivityIndicator size="small" color={morning.accent} />
      <T role="status" variant="small">Web-Build läuft</T>
      {session.owned && <Button variant="plain" label="Build abbrechen" disabled={busy}
        onPress={() => submit({ action: 'cancelBuild', candidateCommit: candidate })} />}
    </View>
  )
  return (
    <>
      {status === 'failed' && <T variant="small" role="status" color={morning.accent}>Web-Build fehlgeschlagen</T>}
      {session.owned && <Button variant="secondary" label="Web-Build starten" icon="cloud" disabled={busy}
        onPress={() => submit({ action: 'build', candidateCommit: candidate })} />}
    </>
  )
}

const devices = [{ value: 'mobile', label: 'Mobil' }, { value: 'desktop', label: 'Desktop' }] satisfies { value: Device; label: string }[]

export function BuildPreview(props: Preview) {
  const { desktop } = useMorning()
  const [device, setDevice] = useState<Device>(desktop ? 'desktop' : 'mobile')
  return (
    <View style={styles.group}>
      <T variant="label" role="heading">Aufnahme aus dem Web-Build</T>
      <Chips label="Bildschirm" options={devices} value={device} onChange={setDevice} />
      <Screenshot key={props.checksum + device} {...props} device={device} />
    </View>
  )
}

function Screenshot({ id, checksum, device, reject }: Preview & { device: Device }) {
  const { profile } = useWorkspace()
  const { image, failed, retry, onError } = useBuildImage(profile.id, id, checksum, device, reject)
  const [width, setWidth] = useState(0)
  const [zoom, setZoom] = useState(false)
  if (failed) return (
    <View style={styles.row}>
      <T role="alert" variant="small">Aufnahme nicht verfügbar.</T>
      <Button label="Erneut laden" variant="secondary" onPress={retry} />
    </View>
  )
  if (!image) return <ActivityIndicator accessibilityLabel="Aufnahme laden" color={morning.accent} />
  const label = device === 'mobile' ? 'Web-Vorschau · Mobil' : 'Web-Vorschau · Desktop'
  return (
    <View style={styles.group}>
      <View style={styles.frame}>
        {zoom ? <ScrollView horizontal style={{ width: '100%' }}>
          <Photo source={image} label={label} style={{ width }} onError={onError} />
        </ScrollView> : <Photo source={image} label={label} style={{ width: '100%', maxWidth: width || undefined }}
          onSize={setWidth} onError={onError} />}
      </View>
      {width > 0 && <View style={styles.row}>
        <Button label={zoom ? 'Einpassen' : 'Originalgröße'} variant="plain" onPress={() => setZoom(value => !value)} />
      </View>}
    </View>
  )
}

const decisionLabels = { approved: 'Freigegeben', changes: 'Änderungen angefordert' }

export function CandidateReview({ session, channel, busy, submit }: Actions & { session: Detail; channel: Channel }) {
  const version = release(channel, session)
  const command = deployment(channel, session)
  const { reviewGrant } = session
  const active = session.active
  if (!version) return <T muted variant="small">{session.owned
    ? 'Der Web-Build prüft die Änderung und erstellt Aufnahmen für Mobil und Desktop. Danach ist die Freigabe zur Bereitstellung möglich.'
    : 'Nach einem erfolgreichen Web-Build kannst du die Änderung freigeben oder Änderungen anfordern.'}</T>
  return (
    <View style={styles.group}>
      <View style={styles.row}>
        <PhaseBadge label={session.review ? decisionLabels[session.review.status] : 'Prüfung offen'} active={session.review?.status === 'approved'} />
        {active && <PhaseBadge label="Im Testkanal" active />}
      </View>
      <T selectable variant="small" muted>SHA-256 · {version.checksum}</T>
      {!!session.decisions?.length && <View style={styles.group}>
        <T variant="label">Entscheidungen</T>
        {session.decisions.map((decision, index) => (
          <T key={index} variant="small">{decision.author} · {decisionLabels[decision.status]} · {dateTime(Date.parse(decision.at))}</T>
        ))}
      </View>}
      {!session.owned && !!reviewGrant && <>
        {active && <T variant="small">Wenn du Änderungen anforderst, wird der Testkanal auf die Standardanzeige zurückgesetzt.</T>}
        <View style={styles.row}>
          <Button label="Änderung freigeben" icon="check" disabled={busy} onPress={() => submit({ action: 'approveReview', reviewGrant, ...version })} />
          <Button label="Änderungen anfordern" variant="secondary" disabled={busy} onPress={() => submit({ action: 'requestChanges', reviewGrant, ...version })} />
        </View>
      </>}
      {command && <ReleaseAction key={[command.action, command.channelRevision, command.checksum].join('/')}
        command={command} session={session} channel={channel} busy={busy} submit={submit} />}
    </View>
  )
}

// Remount on a channel revision or build change. A confirmation never follows a new version.
function ReleaseAction({ command, session, channel, busy, submit }: Actions & {
  command: NonNullable<ReturnType<typeof deployment>>; session: Detail; channel: Channel
}) {
  const [confirm, setConfirm] = useState(false)
  const reset = command.action === 'rollback'
  if (!confirm) return <View style={styles.row}>
    <Button label={reset ? 'Zurücksetzen' : 'Im Testkanal bereitstellen'} variant={reset ? 'secondary' : 'primary'}
      disabled={busy} onPress={() => setConfirm(true)} />
  </View>
  return (
    <View style={styles.card}>
      <T variant="label" role="heading">{reset ? 'Testkanal zurücksetzen?' : 'Im privaten Testkanal bereitstellen?'}</T>
      <T variant="small" selectable>{command.candidateCommit}</T>
      <T>{reset
        ? 'Alle eingeladenen Testprofile sehen wieder die siebenstellige ID ohne Beschriftung. Die Freigabe verfällt.'
        : 'Alle eingeladenen Testprofile sehen die Beschriftung „' + proposedLabel(session.variant ?? 'original', session.baseCommit) + '“. Auftrag und Quellcode bleiben privat.'}</T>
      {!reset && channel.current && <T selectable variant="small">Ersetzt Version {channel.current.candidateCommit}. Deren Freigabe verfällt.</T>}
      <View style={styles.row}>
        <Button label={reset ? 'Jetzt zurücksetzen' : 'Jetzt bereitstellen'} disabled={busy}
          onPress={async () => { if (await submit(command)) setConfirm(false) }} />
        <Button label="Abbrechen" variant="plain" disabled={busy} onPress={() => setConfirm(false)} />
      </View>
    </View>
  )
}

export function Deployments({ channel, project, children }: { channel: Channel; project: Development; children: ReactNode }) {
  const { current, history } = channel
  const eligible = project.sessions.filter(item => item.baseCommit === project.baseCommit && deployment(channel, item))
  return (
    <>
      <View style={styles.group}>
        <View style={styles.row}>
          <MorningIcon name="lock" size={16} /><T role="heading" variant="heading">Privater Testkanal</T>
          <PhaseBadge label={current ? 'Bereitgestellt' : 'Standardanzeige'} active={!!current} />
        </View>
        <T muted>Alle eingeladenen Testprofile können hier die Commit-Anzeige ausprobieren. Dev und Produktion bleiben unverändert.</T>
      </View>
      <View style={styles.card}>
        {children}
        {current && <>
          <T muted variant="small">Bereitgestellt am {dateTime(Date.parse(current.at))}</T>
          <T selectable variant="small">Version {current.candidateCommit}</T>
        </>}
      </View>
      <View style={styles.group}>
        <T role="heading" variant="heading">Deine Versionen</T>
        {eligible.length ? eligible.map(item => (
          <Row key={item.id} href={`/entwicklung/${item.id}`} title={item.title}
            subtitle={(item.active ? 'Zurücksetzen' : 'Bereitstellen') + ' · ' + item.candidateCommit?.slice(0, 10)}
            trailing={<Icon name="next" size={15} />} />
        )) : <T muted>Hier erscheinen deine Änderungen, sobald der Web-Build geprüft ist und eine andere Person die Version freigegeben hat.</T>}
      </View>
      {history.length > 0 && <View style={styles.group}>
        <View style={styles.row}>
          <MorningIcon name="history" /><T variant="heading" role="heading">Verlauf</T>
        </View>
        {history.map((event, index) => <View style={styles.entry} key={index}>
          <T variant="label">{event.action === 'deploy' ? 'Bereitgestellt' : 'Zurückgesetzt'} · {dateTime(Date.parse(event.at))}</T>
          <T selectable muted variant="small">{event.candidateCommit}</T>
        </View>)}
      </View>}
      <T muted variant="small">GitHub, öffentliche Web-Deployments und Builds für iOS, Android, macOS und Windows sind im Testbetrieb nicht verfügbar.</T>
    </>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  group: { gap: spacing.sm },
  card: { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: morning.sidebar, gap: spacing.sm },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: morning.line, paddingVertical: spacing.sm, gap: spacing.xs },
  frame: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: morning.line, borderRadius: radius.md, overflow: 'hidden' }
})
