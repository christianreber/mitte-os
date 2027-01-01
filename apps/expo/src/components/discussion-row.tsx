import { Link } from 'expo-router'
import { memo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useRelativeTime } from '@/data/use-now'
import { useSelection } from '@/data/workspace'
import { restricted } from '@/domain/discussion-workflow'
import { decisionOf, existingReplies, isClosed, latestActivity } from '@/domain/discussions'
import { plainText } from '@/domain/markdown'
import { projectById } from '@/domain/project-index'
import type { Discussion } from '@/domain/types'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, radius, spacing } from '@/theme/tokens'

import { Avatar } from './avatar'
import { MorningIcon } from './morning-icon'
import { T } from './text'
import { Votes } from './votes'

function PollTag() {
  return (
    <View style={styles.tag}>
      <MorningIcon name="poll" color={morning.accent} size={12} />
      <T variant="small" color={morning.accent} style={styles.tagText}>Umfrage</T>
    </View>
  )
}

export const DiscussionRow = memo(function DiscussionRow({ discussion, topicPath }: { discussion: Discussion; topicPath?: string }) {
  const { phone, compact, type } = useMorning()
  const stacked = phone && !compact
  const [hover, setHover] = useState(false)
  const name = useSelection(state => state.profile.name)
  const suppressed = useSelection(state => restricted(discussion.id, state.profile))
  const read = useSelection(state => state.profile.persoenlich?.gelesen?.[discussion.id] ?? 0)
  const title = useSelection(state => projectById(state.data.projekte, discussion.projekt)?.titel)
  const replies = existingReplies(discussion)
  const when = useRelativeTime(latestActivity(discussion))
  const unread = discussion.beitraege.slice(read).filter(reply => reply.person !== name && !reply.geloescht).length
  const topic = discussion.vorstellung ? 'Vorstellungen' : title ?? 'Allgemein'
  const closed = isClosed(discussion)
  const state = closed ? decisionOf(discussion) ? 'Mit Entscheidung' : 'Abgeschlossen' : ''
  const person = discussion.vorstellung ? discussion.person : replies.at(-1)?.person ?? discussion.person
  const meta = [person, topic, state].filter(Boolean).join(' · ')
  const count = replies.length + (replies.length === 1 ? ' Antwort' : ' Antworten')
  const href = topicPath ? `/question/${discussion.id}/${topicPath}` as const : `/question/${discussion.id}` as const
  const avatar = (
    <View>
      <Avatar morning name={person} size={compact ? desktopLayout.avatar : phone ? 28 : 34} />
      {unread > 0 && <View style={styles.dot} />}
    </View>
  )
  const heading = (
    <T numberOfLines={compact ? undefined : stacked ? 3 : 2} style={[styles.title, unread > 0 && geist(compact ? desktopLayout.sectionWeight : 615), { fontSize: type.body, lineHeight: type.body + 6 }]}>
      {discussion.titel}
    </T>
  )
  if (discussion.vorstellung) return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.introduction, compact && styles.compactIntro])}>
        <View style={styles.meta}>
          {avatar}
          <T variant="label" style={styles.flex}>{discussion.person}</T>
          <T variant="small" muted>{when}</T>
        </View>
        <View style={compact ? styles.compactSummary : phone ? styles.preview : styles.summary}>
          {heading}
          {!suppressed && <T muted numberOfLines={3}>{plainText(discussion.grund)}</T>}
          <View style={styles.meta}>
            <MorningIcon name="discussions" size={14} color={morning.accent} />
            <T variant="small" color={morning.accent}>{count}</T>
          </View>
        </View>
      </Pressable>
    </Link>
  )
  return (
    <View style={[styles.row, stacked && styles.phone, compact && styles.compact, hover && styles.hover]}>
      <Link href={href} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={[discussion.titel, meta, when, count, unread ? unread + ' neu' : ''].filter(Boolean).join(', ')}
          onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
          style={stacked ? styles.phoneLink : compact ? styles.compactLink : styles.link}>
          {stacked ? <>
            <View style={styles.meta}>
              {avatar}
              <T variant="small" muted numberOfLines={1} style={styles.flex}>{meta}</T>
              <T variant="small" muted>{when}</T>
            </View>
            {heading}
          </> : <>
            {avatar}
            <View style={[styles.body, compact && styles.compactBody]}>
              <View style={styles.meta}>
                {heading}
                {!!discussion.umfrage && <PollTag />}
              </View>
              <T variant="small" muted numberOfLines={1}>{meta} · {when}</T>
            </View>
          </>}
        </Pressable>
      </Link>
      <View style={[styles.actions, stacked && styles.phoneActions, compact && styles.compactActions]}>
        <Votes discussion={discussion.id} number={0} item={discussion} closed={closed || !!suppressed} />
        <View style={styles.comments} accessible accessibilityLabel={count}>
          <MorningIcon name="discussions" color={morning.muted} size={15} />
          <T variant="small" muted>{stacked ? count : replies.length}</T>
        </View>
        {stacked && !!discussion.umfrage && <PollTag />}
      </View>
    </View>
  )
})
const link = { flexDirection: 'row', alignItems: 'center', minWidth: 0, gap: spacing.md } as const
const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderBottomWidth: 1, borderBottomColor: morning.line },
  compact: { flexWrap: 'wrap', minHeight: desktopLayout.discussionHeight, rowGap: spacing.xs, paddingVertical: 6 },
  phone: { flexDirection: 'column', alignItems: 'stretch', paddingVertical: spacing.lg, gap: spacing.sm },
  introduction: { paddingVertical: spacing.lg, borderBottomWidth: 1, borderBottomColor: morning.line, gap: spacing.sm },
  compactIntro: { paddingVertical: spacing.sm },
  compactSummary: { paddingLeft: desktopLayout.avatar + spacing.sm, gap: spacing.xs },
  preview: { gap: 6 },
  summary: { paddingLeft: 42, gap: spacing.xs },
  hover: { backgroundColor: morning.sidebar },
  link: { ...link, flex: 1, paddingVertical: 14 },
  compactLink: { ...link, flexGrow: 1, flexShrink: 1, flexBasis: 280 },
  compactBody: { gap: 1 },
  phoneLink: { gap: spacing.sm },
  body: { flex: 1, minWidth: 0, gap: spacing.xs },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...geist('list'), color: morning.text, flexShrink: 1, minWidth: 0 },
  dot: { position: 'absolute', top: -1, right: -1, width: 9, height: 9, borderRadius: 5, borderColor: morning.background, borderWidth: 1, backgroundColor: morning.accent },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  compactActions: { marginLeft: 'auto', gap: spacing.sm },
  phoneActions: { flexWrap: 'wrap', gap: spacing.md },
  comments: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 36 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.full, backgroundColor: morning.selected },
  tagText: { ...geist(525), fontSize: 11.5, lineHeight: 16 }
})
