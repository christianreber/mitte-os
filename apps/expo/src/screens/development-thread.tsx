import { Link } from 'expo-router'
import { useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Choice } from '@/components/choice'
import { Field } from '@/components/form'
import { Icon } from '@/components/icon'
import { Chips } from '@/components/list'
import { MorningIcon } from '@/components/morning-icon'
import { T } from '@/components/text'
import type { useDevelopment } from '@/data/development'
import { useFormDraft } from '@/data/drafts'
import { approval, currentConnection, hasCommitPreview, isActive, isSessionId, statusLabel, type Detail, type Development } from '@/domain/development'
import { morning, useMorning } from '@/theme/morning'
import { radius, spacing } from '@/theme/tokens'

import { BuildAction, BuildPreview, CandidateReview } from './development-delivery'
import { Commit, Connection, Settings, Status } from './development-shared'

type Client = ReturnType<typeof useDevelopment>
type DetailProps = Pick<Client, 'submit' | 'busy'> & { project: Development; session: Detail }
type ThreadProps = DetailProps & Pick<Client, 'reject'> & { footer: ReactNode }

const reports = [{ value: 'diff', label: 'Diff' }, { value: 'preview', label: 'Vorschau' }, { value: 'tests', label: 'Tests' }]
const tabs = [{ value: 'session', label: 'Session' }, ...reports]

export function SessionView({ footer, reject, ...props }: ThreadProps) {
  const { desktop, compact, inset, contentWidth } = useMorning()
  const { project, session, submit, busy } = props
  const [tab, setTab] = useState('session')
  const history = useRef<ComponentRef<typeof ScrollView>>(null)
  const following = useRef(!session.previous?.length)
  const anchored = useRef(false)
  const running = isActive(session)
  const planned = session.status === 'planned'
  const result = !!session.candidateCommit
  const split = desktop && result
  const report = tab === 'session' ? 'diff' : tab
  const showThread = !result || split || tab === 'session'
  const currentBase = project.baseCommit === session.baseCommit
  const padding = compact ? inset : spacing.lg
  return (
    <View style={[styles.root, { paddingHorizontal: padding, maxWidth: split ? 1380 : contentWidth + padding * 2 }]}>
      <View style={[styles.header, desktop && styles.row]}>
        <View style={[styles.row, styles.summary]}>
          <T variant="heading" role="heading" aria-level={1} numberOfLines={1} style={styles.title}>{session.title}</T>
          <Status item={session} />
        </View>
        <View style={styles.row}>
          <Commit value={session.baseCommit} />
          {!!session.candidateCommit && currentBase && project.channel &&
            <BuildAction session={session} candidate={session.candidateCommit} submit={submit} busy={busy} />}
          {session.owned && running && session.status !== 'stopping' &&
            <Button label="Stoppen" variant="secondary" busy={busy} onPress={() => submit({ action: 'stop' })} />}
        </View>
      </View>
      {result && !split && <View><Chips label="Session-Bereiche" options={tabs} value={tab} onChange={setTab} /></View>}
      <View style={styles.columns}>
        <View style={[styles.fill, split && styles.gutter, !showThread && styles.hidden]}>
          <ScrollView ref={history} style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
            scrollEventThrottle={100} onScroll={({ nativeEvent: e }) => {
              following.current = e.contentSize.height - e.contentOffset.y - e.layoutMeasurement.height < 48
            }} onContentSizeChange={() => {
              if (running && following.current) history.current?.scrollToEnd({ animated: false })
            }}>
            {session.owned && !!session.previous?.length && <EarlierTurns session={session} />}
            {session.owned && session.parentId && isSessionId(session.parentId) && <View onLayout={event => {
              if (anchored.current || !history.current) return
              anchored.current = true
              history.current.scrollTo({ y: Math.max(0, event.nativeEvent.layout.y - spacing.md), animated: false })
            }}>
              <Link href={`/entwicklung/${session.parentId}`} asChild>
                <Pressable accessibilityRole="link" style={styles.row}>
                  <MorningIcon name="previous" size={14} color={morning.muted} />
                  <T muted variant="small">Vorherige Session</T>
                </Pressable>
              </Link>
            </View>}
            <Conversation session={session} project={project} />
            {!!session.candidateCommit && <Review key={session.candidateCommit} {...props} candidate={session.candidateCommit} />}
          </ScrollView>
          {showThread && session.owned && <View style={styles.dock}>
            {planned || running
              ? <Approval {...props} />
              : currentBase ? footer : <Link href="/entwicklung"><T variant="label" color={morning.accent}>Mit aktueller Basis starten</T></Link>}
          </View>}
        </View>
        {(split || !showThread) && <View style={[styles.fill, split && styles.inspector]}>
          {split && <View><Chips label="Ergebnis" options={reports} value={report} onChange={setTab} /></View>}
          <ScrollView key={report} style={styles.fill} contentContainerStyle={styles.content}>
            <Report session={session} report={report} reject={reject} />
          </ScrollView>
        </View>}
      </View>
    </View>
  )
}

function Approval({ project, session, submit, busy }: DetailProps) {
  if (session.status === 'stopping') return null
  function approve() {
    const command = approval(currentConnection(project.connection, Date.now()))
    if (command) void submit(command)
  }
  return (
    <View style={[styles.row, styles.approval]}>
      <Connection key={project.connection?.revision} project={project} busy={busy} submit={submit} />
      {session.status === 'planned' && <View style={styles.row}>
        <Button label="Plan freigeben" icon="check" disabled={busy || !session.plan || !approval(project.connection)} onPress={approve} />
        <Button label="Plan verwerfen" variant="plain" disabled={busy} onPress={() => submit({ action: 'stop' })} />
      </View>}
    </View>
  )
}

function EarlierTurns({ session }: { session: Detail }) {
  return <View style={styles.earlier}>
    {session.previous?.map(({ id, prompt, preview, status }) => {
      const verified = status === 'completed' && hasCommitPreview({
        preview, baseCommit: session.baseCommit, variant: preview?.startsWith('Basis ') ? 'basis' : 'original'
      })
      return <View key={id} style={styles.group}>
        <View style={[styles.bubble, styles.previousBubble]}><T selectable variant="small">{prompt}</T></View>
        <View style={styles.row}>
          <Icon name="code" color={morning.muted} size={15} />
          <T selectable muted variant="small" style={styles.shrink}>OpenCode · {verified ? preview : statusLabel[status]}</T>
        </View>
      </View>
    })}
  </View>
}

function Conversation({ session, project }: Pick<DetailProps, 'session' | 'project'>) {
  if (!session.owned) return <T muted>Du kannst diese Änderung prüfen und kommentieren. Der Auftrag und der Verlauf bleiben privat.</T>
  const planned = session.status === 'planned'
  const running = isActive(session)
  const last = session.events.at(-1)?.message
  return <>
    <View style={styles.bubble}><T selectable>{session.prompt}</T></View>
    <View style={styles.group}>
      <View style={styles.row}>
        <Icon name="code" size={17} />
        <T variant="label" role="heading">OpenCode</T>
      </View>
      {(planned || running) && <T selectable>{session.plan}</T>}
      {planned && <Settings project={project} />}
      {!planned && <>
        <Progress project={project} session={session} />
        {session.candidateCommit
          ? <T selectable>{hasCommitPreview(session)
              ? 'Die Commit-Anzeige im Entwurf lautet „' + session.preview + '“. Beim Kopieren bleibt die vollständige ID erhalten.'
              : 'Die Änderung und die Testergebnisse liegen vor.'}</T>
          : <View style={styles.row} role="status" aria-live="polite">
              {running && <ActivityIndicator size="small" color={morning.accent} />}
              <T selectable style={styles.shrink}>{last}</T>
            </View>}
      </>}
    </View>
  </>
}

function Progress({ project, session }: Pick<DetailProps, 'project' | 'session'>) {
  const [open, setOpen] = useState(false)
  const { target } = useMorning()
  const count = session.events.length
  const limit = project.connection?.maxRequests
  return (
    <View style={styles.group}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(value => !value)} style={[styles.row, { minHeight: target }]}>
        <MorningIcon name={open ? 'down' : 'next'} size={14} color={morning.muted} />
        <T muted variant="small">{count === 1 ? '1 Schritt' : count + ' Schritte'}</T>
        {limit !== undefined && session.modelRequests !== undefined &&
          <T muted variant="small">{session.modelRequests} von {limit} Modellanfragen</T>}
      </Pressable>
      {open && <View style={styles.events}>
        {!isActive(session) && !!session.plan && <T selectable muted variant="small">{session.plan}</T>}
        {session.events.map(event => <T key={event.id} selectable variant="small">{event.message}</T>)}
        {!!session.candidateCommit && <T selectable style={styles.code}>{session.candidateCommit}</T>}
      </View>}
    </View>
  )
}

function Review({ session, project, busy, submit, candidate }: DetailProps & { candidate: string }) {
  const [writing, setWriting] = useState(!session.owned)
  const [selected, setSelected] = useState('')
  const [text, setText, clearText] = useFormDraft(['development', project.viewer.id, session.id, candidate, session.reviewGrant ?? 'owner'].join('/'), '')
  const shared = session.sharedWith ?? []
  const outdated = session.baseCommit !== project.baseCommit
  const reviewers = project.reviewers.filter(person => person.id !== project.viewer.id)
  const available = reviewers.filter(person => !shared.includes(person.id))
  const reviewer = available.find(person => person.id === selected)
  async function comment() {
    const result = await submit({ action: 'comment', candidateCommit: candidate, text: text.trim() })
    if (result) {
      clearText()
      if (session.owned) setWriting(false)
    }
  }
  return (
    <View style={styles.review}>
      {(!session.owned || !!shared.length) && <View style={styles.group}>
        <T variant="label" role="heading">Änderung prüfen</T>
        <T selectable style={styles.code}>{candidate}</T>
      </View>}
      {outdated ? <T role="status">Diese Änderung basiert auf einem älteren Stand. Für eine neue Prüfung und Bereitstellung ist eine neue Session erforderlich.</T>
        : project.channel && (!session.owned || !!shared.length) && <CandidateReview channel={project.channel} session={session} busy={busy} submit={submit} />}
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
      {writing ? <View style={styles.group}>
        <Field label="Kommentar schreiben" multiline value={text} onChangeText={setText} maxLength={1000} editable={!busy} />
        <T variant="small" muted>Kommentare sind für alle sichtbar, die diese Änderung prüfen dürfen.</T>
        <View style={styles.row}>
          <Button label="Kommentieren" icon="send" disabled={busy || !text.trim()} onPress={comment} />
          {session.owned && <Button label="Schließen" variant="plain" disabled={busy} onPress={() => setWriting(false)} />}
        </View>
      </View> : <View style={styles.row}>
        <Button label="Kommentar hinzufügen" icon="discussions" variant="plain" onPress={() => setWriting(true)} />
      </View>}
    </View>
  )
}

function Report({ session, report, reject }: { session: Detail; report: string } & Pick<Client, 'reject'>) {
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
  root: { flex: 1, minHeight: 0, width: '100%', alignSelf: 'center' },
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  hidden: { display: 'none' },
  shrink: { minWidth: 0, flexShrink: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  header: { paddingVertical: spacing.sm, gap: spacing.xs },
  summary: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  title: { flex: 1, minWidth: 0 },
  columns: { flex: 1, minHeight: 0, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  gutter: { paddingRight: spacing.xl },
  inspector: { borderLeftWidth: StyleSheet.hairlineWidth, borderColor: morning.line, paddingLeft: spacing.xl, paddingTop: spacing.sm },
  content: { paddingTop: spacing.xl, paddingBottom: spacing.xl, gap: spacing.xl },
  group: { gap: spacing.sm },
  bubble: { alignSelf: 'flex-end', maxWidth: '88%', paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderRadius: radius.xl, backgroundColor: morning.selected },
  earlier: { gap: spacing.lg, paddingBottom: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  previousBubble: { backgroundColor: morning.sidebar },
  events: { borderLeftWidth: 2, borderColor: morning.line, paddingLeft: spacing.md, gap: spacing.sm, marginLeft: spacing.sm },
  dock: { paddingTop: spacing.sm, paddingBottom: spacing.lg },
  approval: { justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderColor: morning.line, paddingTop: spacing.md },
  review: { gap: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: morning.line, paddingTop: spacing.lg },
  prompt: { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: morning.sidebar },
  code: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 13, lineHeight: 20 },
  line: { paddingHorizontal: spacing.sm },
  added: { color: morning.green, backgroundColor: '#E1EFE7' },
  removed: { color: morning.accent, backgroundColor: morning.selected },
  hunk: { color: morning.muted, backgroundColor: morning.sidebar }
})
