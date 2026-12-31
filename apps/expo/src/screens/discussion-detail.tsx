import { useIsFocused } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { BotBadge } from '@/components/bot-badge'
import { BotStatus, TransferNotice } from '@/components/bot-status'
import { Button, IconButton } from '@/components/button'
import { Comment } from '@/components/comment'
import { Composer } from '@/components/composer'
import { ComposerDock } from '@/components/composer-dock'
import { Icon } from '@/components/icon'
import { Markdown } from '@/components/markdown'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PollCard } from '@/components/poll'
import { T } from '@/components/text'
import { Votes } from '@/components/votes'
import { reply, setClosed } from '@/data/actions'
import { toUploads, withAttachments } from '@/data/attachments'
import { getDraft, setDraft, useDraft } from '@/data/drafts'
import { useBots } from '@/data/use-bots'
import { savePersonal, useWorkspace } from '@/data/workspace'
import { sessionsOfDiscussion, transferNotice } from '@/domain/bots'
import { decisionOf, existingReplies, isClosed } from '@/domain/discussions'
import { plainText } from '@/domain/markdown'
import { linkMentions } from '@/domain/mentions'
import { fullDate } from '@/domain/time'
import type { Reply } from '@/domain/types'
import { colors, isWeb, radius, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

function Quote({ original }: { original?: Reply }) {
  const { isBot } = useBots()
  if (!original) return null
  return (
    <View style={styles.quote}>
      <View style={styles.named}>
        <T variant="small" style={styles.quoteName}>{original.person}</T>
        {isBot(original.person) && <BotBadge />}
      </View>
      <T variant="small" muted numberOfLines={2}>
        {original.geloescht ? 'Dieser Kommentar wurde gelöscht.' : plainText(original.inhalt) || 'Beitrag ansehen'}
      </T>
    </View>
  )
}

export function DiscussionDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const focused = useIsFocused()
  const [busy, setBusy] = useState(false)
  const draftKey = `question/${id}`
  const draft = useDraft(draftKey)
  const { bots, ready, sessions } = useBots()
  const discussion = data.fragen.find(entry => entry.id === id)
  const count = discussion?.beitraege.length ?? 0
  const read = profile.persoenlich?.gelesen?.[id] ?? 0

  useEffect(() => {
    if (!focused || count <= read) return
    // Opening a long discussion by accident should not mark it as read.
    const timer = setTimeout(() => { void savePersonal({ art: 'gelesen', id, anzahl: count }) }, 1500)
    return () => clearTimeout(timer)
  }, [focused, id, count, read])

  if (!discussion) return <MissingScreen text="Diese Diskussion gibt es nicht mehr oder du kannst sie nicht sehen." />
  const closed = isClosed(discussion)
  const decision = decisionOf(discussion)
  const topic = discussion.vorstellung ? 'Vorstellungen' : data.projekte.find(entry => entry.id === discussion.projekt)?.titel ?? 'Allgemein'
  const mayClose = !discussion.vorstellung && !decision && (profile.verwaltung || discussion.person === profile.name)
  const target = draft.replyTo ? discussion.beitraege[Number(draft.replyTo) - 1] : undefined

  const mentions = {
    members: data.konten.filter(member => member.status === 'aktiv' && member.konto && member.konto !== profile.id)
      .map(member => ({ account: member.konto, name: member.name, bot: !!member.bot })),
    present: [discussion.person, ...discussion.beitraege.map(entry => entry.person)]
  }

  async function send() {
    const current = getDraft(draftKey)
    setBusy(true)
    const result = await reply(id, withAttachments(linkMentions(current.text, current.mentions ?? []), current.images), toUploads(current.images), current.replyTo ? Number(current.replyTo) : undefined)
    setBusy(false)
    if (result.ok) setDraft(draftKey, { text: '', images: [], replyTo: undefined, mentions: undefined })
    else showError(result.message)
  }
  async function toggleClosed() {
    const result = await setClosed(id, !closed)
    if (!result.ok) showError(result.message)
  }
  const footer = closed ? undefined : (
    <ComposerDock>
      <BotStatus sessions={sessionsOfDiscussion(sessions, id)} kind="Beiträge" />
      <TransferNotice text={transferNotice({ text: draft.text, bots, ready, place: { kind: 'discussion' } })} />
      <Composer
        mentions={mentions}
        draftKey={draftKey} placeholder="Antwort schreiben" sendLabel="Antwort senden" busy={busy} onSend={() => { void send() }}
        above={target && (
          <View style={styles.target}>
            <View style={styles.flex}><Quote original={target} /></View>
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
            {discussion.person} · {topic}{discussion.bearbeitet ? ' · bearbeitet' : ''}
          </T>
        </View>
        {!!discussion.grund && <Markdown content={discussion.grund} />}
        {discussion.umfrage && <PollCard poll={discussion.umfrage} path={id} closed={closed} />}
        <View style={styles.actions}>
          <Votes discussion={id} number={0} item={discussion} closed={closed} />
          <View style={styles.flex} />
          {mayClose && <Button variant="secondary" label={closed ? 'Wieder öffnen' : 'Abschließen'} icon={closed ? 'clock' : 'check'} onPress={() => { void toggleClosed() }} />}
        </View>
      </View>
      {decision && (
        <View style={styles.decision}>
          <Icon name="decision" color={colors.accent} />
          <View style={styles.flex}>
            <T variant="label">Entscheidung vom {fullDate(decision.zeit)}</T>
            <T>{decision.ergebnis}</T>
            {!!decision.grund && <Markdown content={decision.grund} />}
          </View>
        </View>
      )}
      <View>
        <T variant="heading" role="heading" aria-level={2} style={styles.replies}>
          {count ? `Antworten (${existingReplies(discussion).length})` : 'Noch keine Antwort'}
        </T>
        {discussion.beitraege.map((entry, index) => (
          <Comment key={index} comment={entry} quote={entry.antwortAuf ? <Quote original={discussion.beitraege[entry.antwortAuf - 1]} /> : undefined}>
            {entry.umfrage && <PollCard poll={entry.umfrage} path={`fragen/${id}/${index + 1}`} closed={closed} />}
            <View style={styles.actions}>
              <Votes discussion={id} number={index + 1} item={entry} closed={closed} />
              {!closed && (
                <Pressable
                  accessibilityRole="button" accessibilityLabel={`${entry.person} antworten`} hitSlop={8}
                  onPress={() => setDraft(draftKey, { replyTo: String(index + 1) })}
                ><T variant="small" muted>Antworten</T></Pressable>
              )}
            </View>
          </Comment>
        ))}
      </View>
    </Page>
  )
}
const styles = StyleSheet.create({
  opening: { gap: spacing.md },
  author: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  decision: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.accentSoft },
  replies: { paddingBottom: spacing.sm },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: spacing.sm },
  named: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  quoteName: { fontWeight: '600' },
  target: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm }
})
