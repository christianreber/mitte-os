import { Link, router, useIsFocused, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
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
import { ReportableHeader } from '@/components/report-button'
import { T } from '@/components/text'
import { Votes } from '@/components/votes'
import { setDraft, useDraftField } from '@/data/drafts'
import { useComment } from '@/data/use-comment'
import { save, savePersonal, useWorkspace } from '@/data/workspace'
import { appendReply, canEdit, changeClosed, inTopic, restricted, subscribed } from '@/domain/discussion-workflow'
import { decisionOf, existingReplies, filterDiscussions, isClosed } from '@/domain/discussions'
import { fullDate, relativeTime } from '@/domain/time'
import { geist, morning } from '@/theme/morning'
import { isWeb, radius, spacing } from '@/theme/tokens'

import { Implementation } from './decision'
import { EventSourcePanel } from './events'
import { MissingScreen } from './missing'

export function DiscussionDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const { comment, topic = '' } = useLocalSearchParams<{ comment?: string; topic?: string }>()
  const focused = useIsFocused()
  const [history, setHistory] = useState(false)
  const [privateChange, setPrivateChange] = useState(false)
  const draftKey = 'question/' + profile.id + '/' + id
  const replyTo = useDraftField(draftKey, 'replyTo')
  const discussion = data.fragen.find(entry => entry.id === id)
  const count = discussion?.beitraege.length ?? 0
  const visibleReplies = discussion ? existingReplies(discussion).length : 0
  const read = profile.persoenlich?.gelesen?.[id] ?? 0

  const { busy, send, poll, setPoll } = useComment(draftKey, count, ({ content, now, images, replyTo, poll, offset }) =>
    save('fragen', id, latest =>
      appendReply(latest, profile, offset, content, replyTo ? Number(replyTo) : undefined, poll, now), { images }))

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
  const target = quote(Number(replyTo))
  const next = closed ? filterDiscussions(data.fragen, 'open', profile.name).find(entry => inTopic(entry, topic)) : undefined
  const prior = closed ? discussion.verlauf.slice(0, -1) : discussion.verlauf
  async function toggleClosed() {
    const result = await save('fragen', id, latest => changeClosed(latest, profile, steps, !closed))
    if (!result.ok) showError(result.message)
  }
  async function toggle(kind: 'gemerkt' | 'abos', active: boolean) {
    setPrivateChange(true)
    if (!await savePersonal({ art: kind, id, aktiv: active })) showError('Die Einstellung konnte nicht gespeichert werden. Versuche es erneut.')
    setPrivateChange(false)
  }
  const footer = closed ? undefined : (
    <ComposerDock>
      <Composer
        poll={!discussion.vorstellung ? { value: poll, onChange: setPoll } : undefined}
        draftKey={draftKey} placeholder="Antwort schreiben" sendLabel="Antwort senden" busy={busy} disabled={busy}
        onSend={send}
        above={replyTo && (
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
        <ReportableHeader label="Diskussionsoptionen" report={{ section: 'fragen', id, author: discussion.person }}
          busy={privateChange} items={[
            { label: saved ? 'Aus „Gespeichert“ entfernen' : 'Speichern', icon: 'document', toggle: () => { void toggle('gemerkt', !saved) } },
            { label: following ? 'Abonnement beenden' : 'Abonnieren', icon: 'bell', toggle: () => { void toggle('abos', !following) } }
          ]}>
          <View style={styles.author}>
            <Avatar morning name={discussion.person} size={28} />
            <T variant="small" muted style={styles.flex}>
              <T variant="small" style={styles.name}>
                {author ? <Link href={`/members/${author.konto}`}>{discussion.person}</Link> : discussion.person}
              </T>
              {' · '}{project ? <Link href={`/project/${project.id}`}><T variant="small" muted>{project.titel}</T></Link>
                : discussion.vorstellung ? <Link href="/questions/introductions">Vorstellungen</Link> : 'Allgemein'}
              {discussion.bearbeitet ? ' · bearbeitet' : ''}
              {' · '}{relativeTime(discussion.zeit)}
            </T>
            <Votes discussion={id} number={0} item={discussion} closed={closed || suppressed} />
          </View>
        </ReportableHeader>
        <View style={styles.actions}>
          {canEdit(discussion, profile) && <Button variant="plain" label="Startbeitrag bearbeiten" onPress={() => router.push(`/question/${id}/edit`)} />}
          {mayClose && <Button variant="secondary" label={closed ? 'Wieder öffnen' : 'Abschließen'} icon={closed ? 'clock' : 'check'} onPress={() => { void toggleClosed() }} />}
          {!discussion.vorstellung && !decision && <>
            <Button label="Aufgabe" variant="plain" icon="add" onPress={() => router.push(`/task/new/from-${id}`)} />
          </>}
        </View>
        {!suppressed && !!discussion.grund && <Markdown content={discussion.grund} />}
        {!suppressed && discussion.umfrage && <PollCard poll={discussion.umfrage} path={id} closed={closed} />}
      </View>
      {decision && !restricted(id, profile, -steps) && (
        <View style={styles.decision}>
          <ReportableHeader label="Entscheidungsoptionen" report={{ section: 'fragen', id, author: decision.person, index: -steps }}>
            <Link href={`/decision/${id}`}><T variant="label" color={morning.accent}>Entscheidung ansehen · {fullDate(decision.zeit)}</T></Link>
          </ReportableHeader>
          <T>{decision.ergebnis}</T>
          {!!decision.grund && <Markdown content={decision.grund} />}
        </View>
      )}
      {closed && !decision && <T muted>Abgeschlossen von {discussion.verlauf.at(-1)!.person} · {fullDate(discussion.verlauf.at(-1)!.zeit)}</T>}
      {prior.length > 0 && <Button variant="plain" label={history ? 'Verlauf ausblenden' : 'Verlauf'} onPress={() => setHistory(!history)} />}
      {history && prior.map((step, index) => restricted(id, profile, -index - 1) ? <T key={index} muted>In Prüfung</T> : (
        <View key={index} style={styles.opening}>
          <ReportableHeader label="Entscheidungsoptionen"
            report={step.ergebnis ? { section: 'fragen', id, author: step.person, index: -index - 1 } : undefined}>
            <T muted>{step.ergebnis ? 'Entscheidung' : step.abgeschlossen ? 'Abgeschlossen' : 'Wieder geöffnet'} von {step.person} · {fullDate(step.zeit)}</T>
          </ReportableHeader>
          {step.ergebnis && <T variant="label">{step.ergebnis}</T>}
          {step.grund && <Markdown content={step.grund} />}
        </View>
      ))}
      {next && <Link href={topic ? `/question/${next.id}/${topic}` : `/question/${next.id}`}><T color={morning.accent}>Nächste offene Frage</T></Link>}
      {!discussion.vorstellung && <Implementation id={id} />}
      <View>
        <View style={styles.replies}>
          <T variant="label" role="heading" aria-level={2} style={styles.name}>
            {visibleReplies === 0 ? 'Noch keine Antwort' : visibleReplies === 1 ? '1 Antwort' : `${visibleReplies} Antworten`}
          </T>
          {!discussion.vorstellung && !decision && profile.verwaltung &&
            <Button label="Entscheidung festhalten" variant="plain" onPress={() => router.push(`/resolution/${id}`)} />}
        </View>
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
  name: { ...geist(525), color: morning.text },
  flex: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  decision: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: morning.sidebar },
  replies: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  target: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }
})
