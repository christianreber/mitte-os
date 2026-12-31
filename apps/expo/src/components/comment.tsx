import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { useBots } from '@/data/use-bots'
import { relativeTime } from '@/domain/time'
import type { Comment as CommentEntry } from '@/domain/types'
import { colors, spacing } from '@/theme/tokens'

import { Avatar } from './avatar'
import { BotBadge } from './bot-badge'
import { Markdown } from './markdown'
import { T } from './text'

/** A post in a discussion or a comment on a task. A deleted one keeps its place and its number. */
export function Comment({ comment, quote, children }: { comment: CommentEntry; quote?: ReactNode; children?: ReactNode }) {
  const { isBot } = useBots()
  return (
    <View role="article" style={styles.comment}>
      <Avatar name={comment.person} size={32} />
      <View style={styles.body}>
        <View style={styles.head}>
          <T variant="label">{comment.person}</T>
          {isBot(comment.person) && <BotBadge />}
          <T variant="small" muted>{relativeTime(comment.zeit)}{comment.bearbeitet ? ' · bearbeitet' : ''}</T>
        </View>
        {comment.geloescht ? <T muted style={styles.deleted}>Dieser Kommentar wurde gelöscht.</T> : (
          <>{quote}<Markdown content={comment.inhalt} />{children}</>
        )}
      </View>
    </View>
  )
}
const styles = StyleSheet.create({
  comment: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  body: { flex: 1, minWidth: 0, gap: spacing.sm },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  deleted: { fontStyle: 'italic' }
})
