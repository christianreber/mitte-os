import { useBots } from '@/data/use-bots'
import { useWorkspace } from '@/data/workspace'
import { decisionOf, existingReplies, isClosed, latestActivity } from '@/domain/discussions'
import { relativeTime } from '@/domain/time'
import type { Discussion } from '@/domain/types'
import { colors } from '@/theme/tokens'

import { Avatar } from './avatar'
import { BotBadge } from './bot-badge'
import { Icon } from './icon'
import { Badge, Row } from './list'
import { T } from './text'

export function DiscussionRow({ discussion }: { discussion: Discussion }) {
  const { data, profile } = useWorkspace()
  const { isBot } = useBots()
  const replies = existingReplies(discussion)
  const read = profile.persoenlich?.gelesen?.[discussion.id] ?? 0
  const unread = discussion.beitraege.slice(read).filter(reply => reply.person !== profile.name && !reply.geloescht).length
  const topic = discussion.vorstellung ? 'Vorstellungen' : data.projekte.find(entry => entry.id === discussion.projekt)?.titel ?? 'Allgemein'
  const latest = replies.at(-1)
  const activity = isClosed(discussion)
    ? (decisionOf(discussion) ? 'Mit Entscheidung' : 'Abgeschlossen')
    : latest ? `Antwort von ${latest.person}` : `Von ${discussion.person}`
  const byBot = !isClosed(discussion) && !!latest && isBot(latest.person)
  // The mark stands in front, so the answer of a bot moves to the start of the line.
  const facts = byBot ? [activity, topic] : [topic, activity]
  return (
    <Row
      title={discussion.titel} strong={unread > 0} href={`/question/${discussion.id}`}
      subtitleMark={byBot && <BotBadge />}
      subtitle={[...(byBot ? facts : []), discussion.umfrage && 'Umfrage', ...(byBot ? [] : facts), relativeTime(latestActivity(discussion))].filter(Boolean).join(' · ')}
      leading={isClosed(discussion) ? <Icon name="check" color={colors.success} /> : <Avatar name={latest?.person ?? discussion.person} />}
      trailing={unread ? <Badge count={unread} /> : <T variant="small" muted>{replies.length || ''}</T>}
    />
  )
}
