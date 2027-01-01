import { Link, router } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Choice } from '@/components/choice'
import { Field } from '@/components/form'
import { Icon } from '@/components/icon'
import { Chips, Empty, Row } from '@/components/list'
import { MorningIcon } from '@/components/morning-icon'
import { Page } from '@/components/page'
import { PhaseBadge } from '@/components/planning'
import { T } from '@/components/text'
import { WorkspaceHeader } from '@/components/workspace-header'
import { useDevelopment } from '@/data/development'
import { useFormDraft } from '@/data/drafts'
import { useWorkspace } from '@/data/workspace'
import {
  approval, currentConnection, hasCommitPreview, isActive, isSessionId, proposedLabel, statusLabel,
  type Detail, type Development, type Session, type Variant
} from '@/domain/development'
import { commitLabel } from '@/domain/development-commit'
import { clock } from '@/domain/time'
import { morning, useMorning } from '@/theme/morning'
import { colors, isWeb, radius, spacing } from '@/theme/tokens'

import { BuildAction, BuildPreview, CandidateReview, Deployments } from './development-delivery'
import { MissingScreen } from './missing'

type Client = ReturnType<typeof useDevelopment>
type Actions = Pick<Client, 'submit' | 'busy'>
type ProjectProps = Actions & { project: Development }
type DetailProps = ProjectProps & { session: Detail }

const prompts = {
  original: 'Ergänze vor der siebenstelligen Commit-ID das Wort „Ausgangscommit“. Die Kopierfunktion soll weiterhin die vollständige ID übernehmen.',
  basis: 'Zeige die ersten zehn Zeichen der Commit-ID mit der Beschriftung „Basis“. Die Kopierfunktion soll weiterhin die vollständige ID übernehmen.'
}
const variants = [{ value: 'original', label: 'Ausgangscommit · 7 Zeichen' }, { value: 'basis', label: 'Basis · 10 Zeichen' }]
const sections = [{ value: 'sessions', label: 'Sessions' }, { value: 'deployments', label: 'Deployments' }]
const reports = [{ value: 'diff', label: 'Diff' }, { value: 'preview', label: 'Vorschau' }, { value: 'tests', label: 'Tests' }]
const tabs = [{ value: 'session', label: 'Session' }, ...reports]

export function DevelopmentScreen({ id }: { id?: string }) {
  const { profile } = useWorkspace()
  if (!isWeb || profile.development !== true || (id !== undefined && !isSessionId(id))) {
    return <MissingScreen text="Entwicklung ist für dieses Profil nicht verfügbar." />
  }
  return <Workspace key={profile.id + '/' + id} account={profile.id} id={id} />
}

function Workspace({ account, id }: { account: number; id?: string }) {
  const { project, session, busy, offline, failure, denied, retry, submit, reject } = useDevelopment(account, id)
  useEffect(() => { document.title = 'Entwicklung · MITTE OS' }, [])
  if (denied) return (
    <Page title="Kein Zugriff">
      <T>Diese Session ist nicht mehr verfügbar oder wurde nicht für dich freigegeben.</T>
      {id && <Link href="/entwicklung"><T color={colors.accent}>Alle Sessions</T></Link>}
    </Page>
  )
  return (
    <View style={styles.fill}>
      {offline && <View role="status" style={styles.banner}>
        <T variant="small" style={styles.shrink}>Verbindung unterbrochen. Der Stand kann veraltet sein.</T>
        <Button label="Erneut versuchen" variant="plain" onPress={retry} />
      </View>}
      {!!failure && <T role="alert" style={styles.banner}>{failure}</T>}
      {!project || (id && !session)
        ? <ActivityIndicator style={styles.fill} color={morning.accent} accessibilityLabel="Sessions laden" />
        : session ? <>
            <WorkspaceHeader title="MITTE OS" />
            <SessionView key={session.reviewGrant ?? session.id} project={project} session={session} submit={submit} busy={busy} reject={reject} />
          </>
          : <Overview project={project} submit={submit} busy={busy} />}
    </View>
  )
}

function Commit({ value, preview, channel }: { value: string; preview?: string; channel?: boolean }) {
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

function Status({ item }: { item: Session }) {
  return <PhaseBadge label={statusLabel[item.status]} active={item.status === 'completed' || item.status === 'running'} />
}

function Settings({ project, used }: { project: Development; used?: number }) {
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

function Connection({ project, submit, busy }: ProjectProps) {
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

function Overview({ project, submit, busy }: ProjectProps) {
  const [section, setSection] = useState('sessions')
  const key = 'development/' + project.viewer.id + '/'
  const [variant, setVariant, clearVariant] = useFormDraft<Variant>(key + 'variant', 'original')
  const [prompt, setPrompt, clearPrompt] = useFormDraft(key + 'prompt/' + variant, prompts[variant])
  const current = project.channel?.current
  const creating = section === 'new'
  async function create() {
    const response = await submit({ prompt: prompt.trim(), baseCommit: project.baseCommit, variant })
    if (response) {
      clearPrompt()
      clearVariant()
      router.push(`/entwicklung/${response.id}`)
    }
  }
  return (
    <Page title={creating ? 'Neue Session' : 'Entwicklung'}
      actions={creating ? [] : [{ label: 'Neue Session', icon: 'add', onPress: () => setSection('new') }]}>
      {creating ? <>
        <View style={styles.row}>
          <Icon name="code" /><T variant="label">MITTE OS</T>
          <T variant="small" muted>Basis</T><Commit key={project.baseCommit} value={project.baseCommit} />
        </View>
        <Settings project={project} />
        {project.channel && <View style={styles.group}>
          <Choice label="Änderung" value={variant} options={variants} onChange={value => {
            if (!busy && (value === 'original' || value === 'basis')) setVariant(value)
          }} />
          <T selectable style={styles.code}>{proposedLabel(variant, project.baseCommit)}</T>
        </View>}
        <Field label="Auftrag" multiline value={prompt} onChangeText={setPrompt} maxLength={2000} editable={!busy} />
        <T muted>Das Testmodell führt nur die gewählte Änderung aus. Prüfe den Plan, bevor du den Lauf freigibst.</T>
        <T muted variant="small">Dein Auftrag bleibt privat. Die Session wird nach 24 Stunden gelöscht.</T>
        <View style={styles.row}>
          <Button label="Plan erstellen" icon="send" disabled={!prompt.trim()} busy={busy} onPress={create} />
          <Button label="Abbrechen" variant="plain" disabled={busy} onPress={() => setSection('sessions')} />
        </View>
      </> : <>
        <View style={styles.group}>
          <View style={styles.row}>
            <Icon name="code" /><T variant="label">MITTE OS</T><Settings project={project} />
          </View>
          <Connection key={project.connection?.revision} project={project} submit={submit} busy={busy} />
        </View>
        <Chips label="Entwicklung" options={sections} value={section} onChange={setSection} />
        {section === 'sessions' ? (
          project.sessions.length ? <View>{project.sessions.map(item => (
            <Row key={item.id} href={`/entwicklung/${item.id}`} title={item.title}
              subtitle={[item.owned ? 'Von dir' : 'Mit dir geteilt', new Date(item.updatedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })].join(' · ')}
              trailing={<Status item={item} />} />
          ))}</View> : <Empty icon="code" text="Noch keine Sessions. Starte deinen ersten Testlauf für MITTE OS mit „Neue Session“." />
        ) : project.channel ? <Deployments channel={project.channel} project={project}>
          <Commit channel key={project.channel.revision} value={project.baseCommit}
            preview={current && proposedLabel(current.variant, project.baseCommit)} />
        </Deployments> : <>
          <View style={styles.row}><MorningIcon name="lock" /><T variant="heading">Deployments gesperrt</T></View>
          <T>Im Testbetrieb bleiben alle Änderungen in ihrer Session. Für ein Web-Deployment fehlen die GitHub-Anbindung, ein geprüfter Merge und die Freigabe für Dev.</T>
          <T muted>Builds für iOS, Android, macOS und Windows sind noch nicht verfügbar.</T>
        </>}
      </>}
    </Page>
  )
}

function SessionView({ reject, ...props }: DetailProps & Pick<Client, 'reject'>) {
  const { desktop, compact, inset, type } = useMorning()
  const { session, project, submit, busy } = props
  const [tab, setTab] = useState('session')
  const report = tab === 'session' ? 'diff' : tab
  const canStop = session.owned && isActive(session) && session.status !== 'stopping'
  return (
    <View style={[styles.detail, compact && { paddingHorizontal: inset }]}>
      <T variant="title" role="heading" aria-level={1} numberOfLines={2} style={[styles.title, { fontSize: type.title, lineHeight: type.titleLine }]}>{session.title}</T>
      <View style={styles.row}>
        <Status item={session} />
        <Commit value={session.baseCommit} />
        {!!session.candidateCommit && session.baseCommit === project.baseCommit && project.channel && <BuildAction session={session} candidate={session.candidateCommit}
          submit={submit} busy={busy} />}
        {canStop && <Button variant="secondary" label="Stoppen" onPress={() => submit({ action: 'stop' })} busy={busy} />}
        {session.owned && !canStop && !session.sharedWith?.length && <View style={styles.row}><MorningIcon name="lock" size={13} color={morning.muted} /><T muted variant="small">Privat</T></View>}
      </View>
      {!desktop && <View><Chips label="Session-Bereiche" options={tabs} value={tab} onChange={setTab} /></View>}
      <View style={styles.split}>
        <ScrollView style={[styles.fill, !desktop && tab !== 'session' && styles.hidden]}
          keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, desktop && styles.gutter]}>
          <Timeline {...props} />
          {!!session.candidateCommit && <Review key={session.candidateCommit} {...props} candidate={session.candidateCommit} />}
        </ScrollView>
        <View style={[styles.fill, desktop && styles.inspector, !desktop && tab === 'session' && styles.hidden]}>
          {desktop && <View><Chips label="Ergebnis" options={reports} value={report} onChange={setTab} /></View>}
          <ScrollView key={report} contentContainerStyle={styles.content}>
            <Report session={session} report={report} reject={reject} />
          </ScrollView>
        </View>
      </View>
    </View>
  )
}

function Timeline({ session, project, busy, submit }: DetailProps) {
  if (!session.owned) return <T muted>Du kannst diese Änderung prüfen und kommentieren. Der Auftrag und der Verlauf bleiben privat.</T>
  const planned = session.status === 'planned'
  function approve() {
    const command = approval(currentConnection(project.connection, Date.now()))
    if (command) void submit(command)
  }
  return (
    <>
      <View style={styles.prompt}>
        <T variant="label">{project.viewer.name}</T>
        <T selectable>{session.prompt}</T>
      </View>
      <View style={styles.group}>
        <View style={styles.row}><Icon name="code" /><T role="heading" variant="heading">Plan</T></View>
        <Settings project={project} used={planned ? undefined : session.modelRequests} />
        <T selectable>{session.plan}</T>
        {(planned || session.status === 'queued' || session.status === 'running') &&
          <Connection key={project.connection?.revision} project={project} submit={submit} busy={busy} />}
        {planned && <View style={styles.row}>
          <Button label="Plan freigeben" icon="check" disabled={busy || !session.plan || !approval(project.connection)} onPress={approve} />
          <Button label="Plan verwerfen" variant="plain" disabled={busy} onPress={() => submit({ action: 'stop' })} />
        </View>}
      </View>
      {session.status !== 'planned' && <View aria-live="polite" style={styles.group}>
        <View style={styles.row}><MorningIcon name="history" /><T role="heading" variant="heading">Verlauf</T></View>
        {session.events.map(event => (
          <View style={styles.event} key={event.id}>
            <View style={styles.dot} />
            <T variant="small" selectable style={styles.shrink}>{event.message}</T>
          </View>
        ))}
        {isActive(session) && <View style={styles.row}>
          <ActivityIndicator color={morning.accent} size="small" />
          <T variant="small" muted style={styles.shrink}>Du kannst den Tab schließen und später zurückkehren.</T>
        </View>}
      </View>}
    </>
  )
}

function Review({ session, project, busy, submit, candidate }: DetailProps & { candidate: string }) {
  const [selected, setSelected] = useState('')
  const [text, setText, clearText] = useFormDraft(['development', project.viewer.id, session.id, candidate, session.reviewGrant ?? 'owner'].join('/'), '')
  const shared = session.sharedWith ?? []
  const outdated = session.baseCommit !== project.baseCommit
  const reviewers = project.reviewers.filter(person => person.id !== project.viewer.id)
  const available = reviewers.filter(person => !shared.includes(person.id))
  const reviewer = available.find(person => person.id === selected)
  async function comment() {
    const result = await submit({ action: 'comment', candidateCommit: candidate, text: text.trim() })
    if (result) clearText()
  }
  return (
    <View style={[styles.content, styles.review]}>
      <View style={styles.group}>
        <T variant="heading" role="heading">Änderung prüfen</T>
        <T variant="small" muted>Kandidat</T>
        <T selectable style={styles.code}>{candidate}</T>
      </View>
      {outdated ? <T role="status">Diese Änderung basiert auf einem älteren Stand. Für eine neue Prüfung und Bereitstellung ist eine neue Session erforderlich.</T>
        : project.channel && <CandidateReview channel={project.channel} session={session} busy={busy} submit={submit} />}
      {session.owned && <>
        {reviewers.filter(person => shared.includes(person.id)).map(person => (
          <View key={person.id} style={styles.row}>
            <T variant="label" style={styles.shrink}>{person.name}</T>
            <Button label="Zugriff entziehen" variant="secondary" disabled={busy}
              onPress={() => submit({ action: 'revoke', reviewerId: person.id, candidateCommit: candidate })} />
          </View>
        ))}
        {!outdated && available.length > 0 && <View style={styles.group}>
          <Choice label="Zur Prüfung einladen" value={reviewer?.id ?? ''} onChange={setSelected}
            options={[{ label: 'Person auswählen', value: '' }, ...available.map(person => ({ label: person.name, value: person.id }))]} />
          {!!reviewer && <>
            <T variant="small" muted>{reviewer.name} sieht Diff, Tests, Vorschau und Kommentare und kann die Änderung {project.channel ? 'prüfen, freigeben und kommentieren' : 'kommentieren'}.</T>
            <View style={styles.row}>
              <Button label="Zur Prüfung teilen" variant="secondary" disabled={busy}
                onPress={() => submit({ action: 'share', reviewerId: reviewer.id, candidateCommit: candidate })} />
            </View>
          </>}
        </View>}
      </>}
      {session.comments.map((comment, index) => (
        <View key={index} style={styles.group}>
          <T variant="label">{comment.author}</T>
          <T selectable>{comment.text}</T>
        </View>
      ))}
      <View style={styles.group}>
        <Field label="Kommentar schreiben" multiline value={text} onChangeText={setText} maxLength={1000} editable={!busy} />
        <T variant="small" muted>Kommentare sind für alle sichtbar, die diese Änderung prüfen dürfen.</T>
        <View style={styles.row}>
          <Button label="Kommentieren" icon="send" disabled={busy || !text.trim()} onPress={comment} />
        </View>
      </View>
    </View>
  )
}

function Report({ session, report, reject }: { session: Detail; report: string } & Pick<Client, 'reject'>) {
  if (!session.candidateCommit) {
    const pending = session.status === 'planned' || isActive(session)
    return <Empty icon="code" text={pending ? 'Hier erscheinen die Ergebnisse nach einem erfolgreichen Lauf.' : 'Für diesen Lauf liegt kein Ergebnis vor.'} />
  }
  if (report === 'tests') return session.tests?.length ? (
    <View style={styles.group}>
      {session.tests.map((test, index) => <T key={index} style={styles.code} selectable>{test}</T>)}
    </View>
  ) : <T muted>Keine Tests dokumentiert.</T>
  if (report === 'preview') return <>
    {hasCommitPreview(session) ? (
      <View style={styles.group}>
        <T role="heading" variant="label">Komponentenvorschau</T>
        <View style={styles.prompt}>
          <Commit value={session.baseCommit} preview={session.preview} />
        </View>
        <T muted variant="small">Probiere aus, ob sich die vollständige ID des Ausgangscommits kopieren lässt.</T>
      </View>
    ) : (
      <View style={styles.group}>
        <T variant="label">Dateivorschau</T>
        <T selectable style={styles.code}>{session.preview || 'Keine Vorschau verfügbar.'}</T>
      </View>
    )}
    {session.build?.status === 'ready' && !!session.build.checksum &&
      <BuildPreview id={session.id} checksum={session.build.checksum} reject={reject} />}
  </>
  if (!session.patch) return <T muted>Keine Änderungen.</T>
  return (
    <View>
      {session.patch.split('\n').map((line, index) => (
        <T selectable style={[styles.code, styles.line, line.startsWith('+') && styles.added, line.startsWith('-') && styles.removed,
          line.startsWith('@@') && styles.hunk]} key={index}>{line || ' '}</T>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  shrink: { minWidth: 0, flexShrink: 1 },
  hidden: { display: 'none' },
  pressed: { opacity: 0.7 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', gap: spacing.sm },
  detail: { flex: 1, minHeight: 0, width: '100%', maxWidth: 1350, alignSelf: 'center', paddingHorizontal: spacing.lg, gap: spacing.xs },
  title: { letterSpacing: -0.75 },
  split: { flex: 1, minHeight: 0, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  gutter: { paddingRight: spacing.xl },
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xl },
  group: { gap: spacing.sm },
  settings: { gap: spacing.xs, flexShrink: 1 },
  prompt: { gap: spacing.xs, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: morning.sidebar },
  banner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.warningSoft, padding: spacing.sm },
  event: { flexDirection: 'row', gap: spacing.sm },
  dot: { width: 6, height: 6, marginTop: 6, borderRadius: 3, backgroundColor: morning.muted },
  inspector: { borderLeftWidth: StyleSheet.hairlineWidth, borderColor: morning.line, paddingLeft: spacing.xl, paddingTop: spacing.sm },
  review: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  code: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 13, lineHeight: 20 },
  line: { paddingHorizontal: spacing.sm },
  added: { color: morning.green, backgroundColor: '#E1EFE7' },
  removed: { color: morning.accent, backgroundColor: morning.selected },
  hunk: { color: morning.muted, backgroundColor: morning.sidebar }
})
