import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Icon } from '@/components/icon'
import { Markdown } from '@/components/markdown'
import { PollCard } from '@/components/poll'
import { T } from '@/components/text'
import { useMembers } from '@/data/workspace'
import { deliveryNames, isLong, reactionNames, shorten } from '@/domain/chat'
import { plainText } from '@/domain/markdown'
import { clock, dayLabel } from '@/domain/time'
import { geist, morning } from '@/theme/morning'
import { colors, desktopLayout, radius, spacing, useDensity } from '@/theme/tokens'

import type { ChatHandlers, ChatMessage } from './types'

export function DaySeparator({ time }: { time: number }) {
  return <View style={styles.day}><T variant="small" muted>{dayLabel(time)}</T></View>
}
export function UnreadLine() {
  return (
    <View style={styles.unread}>
      <View style={styles.unreadRule} /><T variant="small" color={morning.accent}>Ab hier neu</T><View style={styles.unreadRule} />
    </View>
  )
}

type Props = Pick<ChatHandlers, 'onReact' | 'onRetry' | 'onDiscard'> & {
  row: ChatMessage; group: boolean; account: number
  /** Missing while leaving this place would lose input. */
  onJump?: (id: string) => void
  /** The quote takes the touch, so it has to pass on a long press. Only phones use it. */
  onActions?: () => void
}

/** One message with its quote, reactions and delivery state. */
export function Bubble({ row, group, account, onJump, onActions, onReact, onRetry, onDiscard }: Props) {
  const { message, own, first, last, delivery, reactions, quoted } = row
  const { compact, touchTarget } = useDensity()
  const members = useMembers()
  const [expanded, setExpanded] = useState(false)
  const poll = delivery === 'sending' || delivery === 'failed' ? undefined : message.umfrage
  const long = isLong(message.inhalt)
  const nameOf = (id: number) => members.find(member => member.konto === id)?.name ?? 'Ehemaliges Mitglied'
  if (message.anruf) {
    return (
      <View style={styles.call}>
        <Icon name="phone" size={16} color={colors.textMuted} />
        <T variant="small" muted>{own ? 'Nicht angenommener Anruf' : 'Verpasster Anruf'} · {clock(message.zeit)}</T>
      </View>
    )
  }
  return (
    <View style={[styles.line, own && styles.lineOwn, first && styles.lineFirst]}>
      {group && !own && <View style={styles.avatar}>{first && <Avatar morning name={message.von} size={compact ? desktopLayout.avatar : 28} />}</View>}
      <View style={[styles.column, own && styles.columnOwn]}>
        {group && !own && first && <View style={styles.sender}>
          <T variant="small" numberOfLines={1} style={styles.author}>{message.von}</T>
          <T variant="small" muted>{clock(message.zeit)}</T>
        </View>}
        <View style={[
          styles.bubble, compact && styles.compact, own ? styles.own : styles.other,
          !first && (own ? styles.joinTopOwn : styles.joinTop), !last && (own ? styles.joinBottomOwn : styles.joinBottom)
        ]}>
          {quoted && (
            <Pressable accessibilityRole="button" accessibilityHint="Zeigt die ursprüngliche Nachricht" disabled={!onJump}
              onPress={() => onJump?.(quoted.id)} onLongPress={onActions} delayLongPress={280} style={[styles.quote, { minHeight: touchTarget }]}>
              <T variant="small" style={styles.quoteName}>{quoted.von}</T>
              <T variant="small" muted numberOfLines={2}>{plainText(quoted.inhalt) || 'Nachricht ansehen'}</T>
            </Pressable>
          )}
          {!message.inhalt && delivery === 'failed'
            ? <T muted>Kein Anhang verfügbar</T>
            : message.inhalt !== poll?.titel && <Markdown content={long && !expanded ? shorten(message.inhalt) : message.inhalt} />}
          {long && (
            <Pressable accessibilityRole="button" style={[styles.textAction, { minHeight: touchTarget }]} aria-expanded={expanded} onPress={() => setExpanded(!expanded)} hitSlop={8}>
              <T variant="small" color={colors.accent}>{expanded ? 'Weniger anzeigen' : 'Mehr anzeigen'}</T>
            </Pressable>
          )}
          {poll && <PollCard poll={poll} path={`nachrichten/${message.id}`} closed={false} />}
        </View>
        {reactions.length > 0 && (
          <View style={[styles.reactions, own && styles.reactionsOwn]}>
            {reactions.map(([emoji, accounts]) => {
              const active = accounts.includes(account)
              const names = accounts.map(nameOf).join(', ')
              return (
                <Pressable
                  key={emoji} role="button" aria-pressed={active} hitSlop={4} aria-label={`${reactionNames[emoji] ?? emoji}: ${names}`}
                  onPress={() => onReact(message, emoji, !active)} style={[styles.reaction, { minHeight: touchTarget, minWidth: touchTarget }, active && styles.reactionActive]}
                >
                  <T variant="small">{emoji}{accounts.length > 1 ? ` ${accounts.length}` : ''}</T>
                </Pressable>
              )
            })}
          </View>
        )}
        {delivery === 'failed' ? (
          <View style={styles.failed}>
            <T variant="small" color={colors.badge}>{row.error ?? deliveryNames.failed}</T>
            <View style={styles.failedActions}>
              {!!message.inhalt && <Pressable accessibilityRole="button" style={[styles.textAction, { minHeight: touchTarget }]} onPress={() => onRetry(message)}><T variant="small" color={colors.accent}>Erneut senden</T></Pressable>}
              <Pressable accessibilityRole="button" style={[styles.textAction, { minHeight: touchTarget }]} onPress={() => onDiscard(message)}><T variant="small" muted>Verwerfen</T></Pressable>
            </View>
          </View>
        ) : last && (!group || own || !first) && (
          <T variant="small" muted style={[styles.meta, !compact && styles.touchMeta]}>
            {clock(message.zeit)}{delivery ? ` · ${deliveryNames[delivery]}` : ''}
          </T>
        )}
      </View>
    </View>
  )
}

const tight = 6
const styles = StyleSheet.create({
  day: { alignItems: 'center', paddingVertical: spacing.md },
  unread: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  unreadRule: { flex: 1, height: 1, backgroundColor: morning.accent, opacity: 0.5 },
  call: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  line: { flexDirection: 'row', flexShrink: 1, minWidth: 0, gap: spacing.sm, marginTop: 2, maxWidth: '86%', alignSelf: 'flex-start' },
  lineOwn: { alignSelf: 'flex-end' },
  lineFirst: { marginTop: spacing.md },
  avatar: { width: 28, alignItems: 'center' },
  column: { flexShrink: 1, minWidth: 0, alignItems: 'flex-start' },
  columnOwn: { alignItems: 'flex-end' },
  sender: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 4, paddingTop: 2 },
  author: { ...geist(615), flexShrink: 1 },
  bubble: { borderRadius: 16, paddingHorizontal: 13, paddingVertical: 8, gap: spacing.sm, maxWidth: '100%' },
  compact: { paddingHorizontal: spacing.md, paddingVertical: 7 },
  textAction: { justifyContent: 'center' },
  own: { backgroundColor: morning.selected },
  other: { backgroundColor: morning.sidebar },
  joinTop: { borderTopLeftRadius: tight },
  joinBottom: { borderBottomLeftRadius: tight },
  joinTopOwn: { borderTopRightRadius: tight },
  joinBottomOwn: { borderBottomRightRadius: tight },
  quote: { justifyContent: 'center', borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: spacing.sm },
  quoteName: { ...geist(615), color: morning.accent },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -6, marginLeft: spacing.sm },
  reactionsOwn: { marginLeft: 0, marginRight: spacing.sm },
  reaction: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7, paddingVertical: 1, borderRadius: radius.full, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  reactionActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  meta: { marginTop: 2, marginHorizontal: spacing.xs },
  touchMeta: { fontSize: 12, lineHeight: 16 },
  failed: { marginTop: 4, gap: 2, alignItems: 'flex-end' },
  failedActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg }
})
