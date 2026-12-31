import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { BotBadge } from '@/components/bot-badge'
import { Icon } from '@/components/icon'
import { Markdown } from '@/components/markdown'
import { PollCard } from '@/components/poll'
import { T } from '@/components/text'
import { useBots } from '@/data/use-bots'
import { useWorkspace } from '@/data/workspace'
import { deliveryNames, isLong, shorten } from '@/domain/chat'
import { plainText } from '@/domain/markdown'
import { clock, dayLabel } from '@/domain/time'
import { colors, isWeb, radius, spacing } from '@/theme/tokens'

import { ReactionChip } from './reaction-chip'
import type { ChatHandlers, ChatMessage } from './types'
import { useNames } from './use-names'

export function DaySeparator({ time }: { time: number }) {
  return <View style={styles.day}><T variant="small" muted style={styles.dayLabel}>{dayLabel(time)}</T></View>
}
export function UnreadLine() {
  return (
    <View style={styles.unread}>
      <View style={styles.unreadRule} /><T variant="small" color={colors.warning}>Ab hier neu</T><View style={styles.unreadRule} />
    </View>
  )
}

export function EmptyChat({ name, group }: { name: string; group: boolean }) {
  return (
    <View style={styles.empty}>
      <Icon name="messages" size={28} color={colors.textMuted} />
      <T variant="heading">Noch keine Nachrichten</T>
      <T muted style={styles.emptyText}>Schreibe {group ? 'der Gruppe' : name} die erste Nachricht.</T>
    </View>
  )
}

type Props = Pick<ChatHandlers, 'onReact' | 'onRetry' | 'onDiscard'> & {
  row: ChatMessage; group: boolean; account: number; highlighted: boolean
  onJump: (id: string) => void
  onNames: () => void
  /** Long press on parts that react to a tap themselves. Only phones use it. */
  onActions?: () => void
}

/** One message with its quote, reactions and delivery state. */
export function Bubble({ row, group, account, highlighted, onJump, onNames, onActions, onReact, onRetry, onDiscard }: Props) {
  const { message, own, hidden, first, last, delivery, reactions, quoted } = row
  const nameOf = useNames()
  const { profile: { name: me } } = useWorkspace()
  const { isBot } = useBots()
  const [expanded, setExpanded] = useState(false)
  const long = isLong(message.inhalt)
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
      {group && !own && <View style={styles.avatar}>{last && <Avatar name={message.von} size={28} />}</View>}
      <View style={[styles.column, own && styles.columnOwn]}>
        {group && !own && first && <View style={[styles.named, styles.sender]}><T variant="small" muted>{message.von}</T>{isBot(message.von) && <BotBadge />}</View>}
        <View style={[
          styles.bubble, own ? styles.own : styles.other,
          !first && (own ? styles.joinTopOwn : styles.joinTop), !last && (own ? styles.joinBottomOwn : styles.joinBottom),
          highlighted && styles.highlighted
        ]}>
          {quoted && (
            <Pressable
              accessibilityRole="button" accessibilityHint="Springt zur ursprünglichen Nachricht" onPress={() => onJump(quoted.message.id)}
              onLongPress={onActions} delayLongPress={280}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.quote, (pressed || hovered) && styles.quoteActive]}
            >
              <View style={styles.named}>
                <T variant="small" style={styles.quoteName}>{quoted.message.von === me ? 'Du' : quoted.message.von}</T>
                {isBot(quoted.message.von) && <BotBadge />}
              </View>
              <T variant="small" muted numberOfLines={2}>{quoted.hidden ? hiddenText : plainText(quoted.message.inhalt) || 'Nachricht ansehen'}</T>
            </Pressable>
          )}
          {quoted === null && <View style={styles.quote}><T variant="small" muted>Nicht mehr verfügbar</T></View>}
          {hidden ? <T muted style={styles.hidden}>{hiddenText}</T>
            : <Markdown selectable={isWeb} content={long && !expanded ? shorten(message.inhalt) : message.inhalt} />}
          {long && !hidden && (
            <Pressable accessibilityRole="button" aria-expanded={expanded} onPress={() => setExpanded(!expanded)} hitSlop={8}>
              <T variant="small" color={colors.accent}>{expanded ? 'Weniger anzeigen' : 'Mehr anzeigen'}</T>
            </Pressable>
          )}
          {message.umfrage && !hidden && <PollCard poll={message.umfrage} path={`nachrichten/${message.id}`} closed={false} />}
        </View>
        {reactions.length > 0 && !hidden && (
          <View style={[styles.reactions, own && styles.reactionsOwn]}>
            {reactions.map(([emoji, accounts]) => {
              const active = accounts.includes(account)
              return (
                <ReactionChip
                  key={emoji} emoji={emoji} names={accounts.map(nameOf)} active={active}
                  onPress={() => onReact(message, emoji, !active)} onNames={onNames}
                />
              )
            })}
          </View>
        )}
        {delivery === 'failed' ? (
          <View style={styles.failed}>
            <T variant="small" color={colors.badge}>{row.error ?? deliveryNames.failed}</T>
            <View style={styles.failedActions}>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onRetry(message)}><T variant="small" color={colors.accent}>Erneut senden</T></Pressable>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onDiscard(message)}><T variant="small" muted>Verwerfen</T></Pressable>
            </View>
          </View>
        ) : last && (
          <T variant="small" muted style={styles.meta}>
            {clock(message.zeit)}{delivery ? ` · ${deliveryNames[delivery]}` : ''}
          </T>
        )}
      </View>
    </View>
  )
}

const hiddenText = 'Nachricht in Prüfung'
const tight = 6
const styles = StyleSheet.create({
  day: { alignItems: 'center', paddingVertical: spacing.md },
  dayLabel: { backgroundColor: colors.background, paddingHorizontal: spacing.md, paddingVertical: 2, borderRadius: radius.full, overflow: 'hidden' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.xl },
  emptyText: { textAlign: 'center' },
  unread: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  unreadRule: { flex: 1, height: 1, backgroundColor: colors.warning, opacity: 0.35 },
  call: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  line: { flexDirection: 'row', gap: spacing.sm, marginTop: 2, maxWidth: '86%', alignSelf: 'flex-start' },
  lineOwn: { alignSelf: 'flex-end' },
  lineFirst: { marginTop: spacing.md },
  avatar: { width: 28, justifyContent: 'flex-end', paddingBottom: 20 },
  column: { flexShrink: 1, alignItems: 'flex-start' },
  columnOwn: { alignItems: 'flex-end' },
  named: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sender: { marginLeft: spacing.md, marginBottom: 2 },
  bubble: { borderRadius: radius.xl, paddingHorizontal: isWeb ? 12 : 14, paddingVertical: isWeb ? 7 : 9, gap: spacing.sm, maxWidth: '100%' },
  own: { backgroundColor: colors.accentSoft },
  other: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  joinTop: { borderTopLeftRadius: tight },
  joinBottom: { borderBottomLeftRadius: tight },
  joinTopOwn: { borderTopRightRadius: tight },
  joinBottomOwn: { borderBottomRightRadius: tight },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: spacing.sm },
  quoteActive: { opacity: 0.7 },
  hidden: { fontStyle: 'italic' },
  highlighted: { ...(isWeb ? ({ boxShadow: `0 0 0 2px ${colors.accent}` } as object) : { borderWidth: 2, borderColor: colors.accent }) },
  quoteName: { fontWeight: '600' },
  reactions: { flexDirection: 'row', gap: 4, marginTop: -6, marginLeft: spacing.sm },
  reactionsOwn: { marginLeft: 0, marginRight: spacing.sm },
  meta: { marginTop: 2, marginHorizontal: spacing.xs, fontSize: 12, lineHeight: 16 },
  failed: { marginTop: 4, gap: 2, alignItems: 'flex-end' },
  failedActions: { flexDirection: 'row', gap: spacing.lg }
})
