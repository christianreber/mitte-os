import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { relativeTime } from '@/domain/time'
import type { Comment as CommentEntry } from '@/domain/types'
import { geist, useMorning } from '@/theme/morning'
import { desktopLayout, spacing } from '@/theme/tokens'

import { Avatar } from './avatar'
import type { ReplyActions } from './discussion-options'
import { Markdown } from './markdown'
import { ReportableHeader } from './report-button'
import { T } from './text'

type CommentProps = {
  comment: CommentEntry; quote?: ReactNode; children?: ReactNode
  reply?: ReplyActions
  report?: { section: 'fragen' | 'aufgaben' | 'dokumente' | 'feedback'; id: string; index: number }
}

/** A post in a discussion or a comment on a task. A deleted one keeps its place and its number. */
export function Comment({ comment, quote, report, reply, children }: CommentProps) {
  const { phone, compact, target } = useMorning()
  const size = compact ? desktopLayout.avatar : phone ? 28 : 30
  return (
    <View role="article" style={styles.comment}>
      <Avatar morning name={comment.person} size={size} />
      <View style={[styles.body, reply && { gap: spacing.xs, marginTop: (size - target) / 2 }]}>
        <ReportableHeader label={reply ? 'Antwortoptionen' : 'Kommentaroptionen'} reply={comment.geloescht ? undefined : reply}
          report={report && !comment.geloescht ? { ...report, author: comment.person } : undefined}>
          <View style={[styles.head, reply && { minHeight: target, alignContent: 'center' }]}>
            <T variant="label" style={styles.author}>{comment.person}</T>
            <T variant="small" muted>{reply && '·  '}{relativeTime(comment.zeit)}{comment.bearbeitet ? ' · bearbeitet' : ''}</T>
          </View>
        </ReportableHeader>
        {comment.geloescht ? <T muted style={styles.deleted}>Dieser Kommentar wurde gelöscht.</T> : (
          <>{quote}<Markdown content={comment.inhalt} />{children}</>
        )}
      </View>
    </View>
  )
}
const styles = StyleSheet.create({
  comment: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.md },
  author: { ...geist(525), flexShrink: 1 },
  body: { flex: 1, minWidth: 0, gap: spacing.sm },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  deleted: { fontStyle: 'italic' }
})
