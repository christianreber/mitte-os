import { memo } from 'react'

import { useRelativeTime } from '@/data/use-now'
import { useSelection } from '@/data/workspace'
import { projectById } from '@/domain/project-index'
import { decisionOf, existingReplies, isClosed, latestActivity } from '@/domain/discussions'
import type { Discussion } from '@/domain/types'
import { colors } from '@/theme/tokens'

import { Avatar } from './avatar'
import { Icon } from './icon'
import { Badge, Row } from './list'
import { T } from './text'

export const DiscussionRow = memo(function DiscussionRow({ discussion, topicPath }: { discussion: Discussion; topicPath?: string }) {
  const name = useSelection(state => state.profile.name)
  const read = useSelection(state => state.profile.persoenlich?.gelesen?.[discussion.id] ?? 0)
  const title = useSelection(state => projectById(state.data.projekte, discussion.projekt)?.titel)
  const replies = existingReplies(discussion)
  const when = useRelativeTime(latestActivity(discussion))
  const unread = discussion.beitraege.slice(read).filter(reply => reply.person !== name && !reply.geloescht).length
  const topic = discussion.vorstellung ? 'Vorstellungen' : title ?? 'Allgemein'
  const latest = replies.at(-1)
  const closed = isClosed(discussion)
  const activity = closed
    ? (decisionOf(discussion) ? 'Mit Entscheidung' : 'Abgeschlossen')
    : latest ? `Antwort von ${latest.person}` : `Von ${discussion.person}`
  return (
    <Row
      title={discussion.titel} strong={unread > 0} href={topicPath ? `/question/${discussion.id}/${topicPath}` : `/question/${discussion.id}`}
      subtitle={[discussion.umfrage && 'Umfrage', topic, activity, when].filter(Boolean).join(' · ')}
      leading={closed ? <Icon name="check" color={colors.success} /> : <Avatar name={latest?.person ?? discussion.person} />}
      trailing={unread ? <Badge count={unread} /> : <T variant="small" muted>{replies.length || ''}</T>}
    />
  )
})
