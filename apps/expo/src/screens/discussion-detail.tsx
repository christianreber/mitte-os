import { Link, router, useIsFocused, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Anchor } from '@/components/anchor'
import { Avatar } from '@/components/avatar'
import { Button, IconButton } from '@/components/button'
import { Composer } from '@/components/composer'
import { ComposerDock } from '@/components/composer-dock'
import { DiscussionReply, Quote } from '@/components/discussion-reply'
import { Markdown } from '@/components/markdown'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PollCard } from '@/components/poll'
import { ReportButton } from '@/components/report-button'
import { T } from '@/components/text'
import { Votes } from '@/components/votes'
import { toUploads, withAttachments } from '@/data/attachments'
import { getDraft, setDraft, useDraft, useFormDraft } from '@/data/drafts'
import { save, savePersonal, useWorkspace } from '@/data/workspace'
import { appendReply, canEdit, changeClosed, inTopic, restricted, subscribed } from '@/domain/discussion-workflow'
import { decisionOf, existingReplies, filterDiscussions, isClosed } from '@/domain/discussions'
import { pollProblem, type PollDraft } from '@/domain/polls'
import { fullDate } from '@/domain/time'
import { colors, isWeb, radius, spacing } from '@/theme/tokens'

import { Implementation } from './decision'
import { EventSourcePanel } from './events'
import { MissingScreen } from './missing'

export function DiscussionDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const { comment, topic = '' } = useLocalSearchParams<{ comment?: string; topic?: string }>()
  const focused = useIsFocused()
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState(false)
  const [privateChange, setPrivateChange] = useState(false)
  const sending = useRef(false)
  const draftKey = 'question/' + profile.id + '/' + id
  const draft = useDraft(draftKey)
  const [poll, setPoll, clearPoll] = useFormDraft<PollDraft | undefined>(draftKey + '/poll', undefined)
  const discussion = data.fragen.find(entry => entry.id === id)
  const count = discussion?.beitraege.length ?? 0
  const read = profile.persoenlich?.gelesen?.[id] ?? 0
  const [attempt, setAttempt, clearAttempt] = useFormDraft(draftKey + '/send', { offset: count, signature: '' })

  useEffect(() => {
    if (!focused || count <= read) return
    const timer = setTimeout(() => { void savePersonal({ art: 'gelesen', id, anzahl: count }) }, 1500)
    return () => clearTimeout(timer)
  }, [focused, id, count, read])

  if (!discussion) return <MissingScreen text="Diese Diskussion gibt es nicht mehr oder du kannst sie nicht sehen." />
  const closed = isClosed(discussion)
  const decision = decisionOf(discussion)
  const steps = discussion.verlauf.length
  const author = data.konten.find(member => member.name === discussion.person)
  const project = !discussion.vorstellung && data.projekte.find(entry => entry.id === discussion.projekt)
  const mayClose = !discussion.vorstellung && !decision && (profile.verwaltung || discussion.person === profile.name)
  const saved = !!profile.persoenlich?.gemerkt?.includes(id)
  const following = subscribed(discussion, profile)
  const suppressed = restricted(id, profile)
  const quote = (number?: number) => !number || restricted(id, profile, number) ? undefined : discussion.beitraege[number - 1]
  const target = quote(Number(draft.replyTo))
  const next = closed ? filterDiscussions(data.fragen, 'open', profile.name).find(entry => inTopic(entry, topic)) : undefined
  const prior = closed ? discussion.verlauf.slice(0, -1) : discussion.verlauf
  async function send() {
    if (sending.current) return
    const current = getDraft(draftKey)
    const issue = pollProblem(poll)
    if (issue) return showError(issue)
    const body = withAttachments(current.text, current.images)
    const now = Date.now()
    const signature = JSON.stringify([body, current.replyTo, poll])
    const offset = attempt.signature === signature ? attempt.offset : count
    sending.current = true
    setBusy(true)
    setAttempt({ signature, offset })
    const result = await save('fragen', id, latest =>
      appendReply(latest, profile, offset, body, current.replyTo ? Number(current.replyTo) : undefined, poll, now),
      { images: toUploads(current.images) })
    sending.current = false
    setBusy(false)
    if (!result.ok) return showError(result.message)
    if (getDraft(draftKey) === current) setDraft(draftKey, { text: '', images: [], replyTo: undefined })
    clearPoll()
    clearAttempt()
  }
  async function toggleClosed() {
    const result = await save('fragen', id, latest => changeClosed(latest, profile, steps, !closed))
    if (!result.ok) showError(result.message)
  }
  async function toggle(art: 'gemerkt' | 'abos', aktiv: boolean) {
    setPrivateChange(true)
    if (!await savePersonal({ art, id, aktiv })) showError('Die Einstellung konnte nicht gespeichert werden. Versuche es erneut.')
    setPrivateChange(false)
  }
  const footer = closed ? undefined : (
    <ComposerDock>
      <Composer
        poll={!discussion.vorstellung ? { value: poll, onChange: setPoll } : undefined}
        draftKey={draftKey} placeholder="Antwort schreiben" sendLabel="Antwort senden" busy={busy} disabled={busy}
        onSend={() => { void send() }}
        above={draft.replyTo && (
          <View style={styles.target}>
            <View style={styles.flex}>{target ? <Quote original={target} /> : <T muted>Dieser Beitrag ist nicht mehr verfügbar.</T>}</View>
            <IconButton label="Bezug entfernen" icon="close" onPress={() => setDraft(draftKey, { replyTo: undefined })} />
          </View>
        )}
      />
    </ComposerDock>
  )
  return (
    <Page title={isWeb ? discussion.titel : 'Diskussion'} footer={footer}>
      <View style={styles.opening}>
        {!isWeb && <T variant="title" selectable role="heading">{discussion.titel}</T>}
        <View style={styles.author}>
          <Avatar name={discussion.person} size={28} />
          <T variant="small" muted style={styles.flex}>
            {author ? <Link href={`/members/${author.konto}`}>{discussion.person}</Link> : discussion.person}
            {' · '}{project ? <Link href={`/project/${project.id}`}><T variant="small" color={colors.accent}>{project.titel}</T></Link>
              : discussion.vorstellung ? <Link href="/questions/introductions">Vorstellungen</Link> : 'Allgemein'}
            {discussion.bearbeitet ? ' · bearbeitet' : ''}
          </T>
        </View>
        <View style={styles.actions}>
          <Button variant="plain" label={saved ? 'Gespeichert' : 'Speichern'} icon={saved ? 'check' : undefined}
            aria-pressed={saved} disabled={privateChange} onPress={() => { void toggle('gemerkt', !saved) }} />
          <Button variant="plain" icon="bell" label={following ? 'Abonniert' : 'Abonnieren'} aria-pressed={following}
            disabled={privateChange} onPress={() => { void toggle('abos', !following) }} />
          {canEdit(discussion, profile) && <Button variant="plain" label="Startbeitrag bearbeiten" onPress={() => router.push(`/question/${id}/edit`)} />}
          <ReportButton section="fragen" id={id} author={discussion.person} />
        </View>
        {!suppressed && !!discussion.grund && <Markdown content={discussion.grund} />}
        {!suppressed && discussion.umfrage && <PollCard poll={discussion.umfrage} path={id} closed={closed} />}
        <View style={styles.actions}>
          <Votes discussion={id} number={0} item={discussion} closed={closed || suppressed} />
          {mayClose && <Button variant="secondary" label={closed ? 'Wieder öffnen' : 'Abschließen'} icon={closed ? 'clock' : 'check'} onPress={() => { void toggleClosed() }} />}
          {!discussion.vorstellung && !decision && <>
            <Button label="Aufgabe" variant="plain" icon="add" onPress={() => router.push(`/task/new/from-${id}`)} />
            {profile.verwaltung && <Button label="Entscheidung festhalten" variant="plain" icon="decision" onPress={() => router.push(`/resolution/${id}`)} />}
          </>}
        </View>
      </View>
      {decision && !restricted(id, profile, -steps) && (
        <View style={styles.decision}>
          <Link href={`/decision/${id}`}><T variant="label" color={colors.accent}>Entscheidung ansehen · {fullDate(decision.zeit)}</T></Link>
          <T>{decision.ergebnis}</T>
          {!!decision.grund && <Markdown content={decision.grund} />}
          <ReportButton section="fragen" id={id} author={decision.person} index={-steps} />
        </View>
      )}
      {closed && !decision && <T muted>Abgeschlossen von {discussion.verlauf.at(-1)!.person} · {fullDate(discussion.verlauf.at(-1)!.zeit)}</T>}
      {prior.length > 0 && <Button variant="plain" label={history ? 'Verlauf ausblenden' : 'Verlauf'} onPress={() => setHistory(!history)} />}
      {history && prior.map((step, index) => restricted(id, profile, -index - 1) ? <T key={index} muted>In Prüfung</T> : (
        <View key={index} style={styles.opening}>
          <T muted>{step.ergebnis ? 'Entscheidung' : step.abgeschlossen ? 'Abgeschlossen' : 'Wieder geöffnet'} von {step.person} · {fullDate(step.zeit)}</T>
          {step.ergebnis && <T variant="label">{step.ergebnis}</T>}
          {step.grund && <Markdown content={step.grund} />}
          {step.ergebnis && <ReportButton section="fragen" id={id} index={-index - 1} author={step.person} />}
        </View>
      ))}
      {next && <Link href={topic ? `/question/${next.id}/${topic}` : `/question/${next.id}`}><T color={colors.accent}>Nächste offene Frage</T></Link>}
      {!discussion.vorstellung && <Implementation id={id} />}
      <View>
        <T variant="heading" role="heading" aria-level={2} style={styles.replies}>
          {count ? `Antworten (${existingReplies(discussion).length})` : 'Noch keine Antwort'}
        </T>
        {discussion.beitraege.map((entry, index) => (
          <Anchor key={index} active={Number(comment) === index + 1}>
            <DiscussionReply id={id} number={index + 1} entry={entry} quoted={quote(entry.antwortAuf)} draftKey={draftKey} closed={closed} />
          </Anchor>
        ))}
      </View>
      <EventSourcePanel source={{ art: 'frage', id }} />
    </Page>
  )
}
const styles = StyleSheet.create({
  opening: { gap: spacing.md },
  author: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  decision: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.accentSoft },
  replies: { paddingBottom: spacing.sm },
  target: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }
})
