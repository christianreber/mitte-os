import type { Discussion, Votes } from './types.ts'

export function isClosed(discussion: Discussion): boolean {
  const last = discussion.verlauf.at(-1)
  return !!(last?.ergebnis || last?.abgeschlossen)
}
export const decisionOf = (discussion: Discussion) => {
  const last = discussion.verlauf.at(-1)
  return last?.ergebnis ? last : undefined
}
export const existingReplies = (discussion: Discussion) => discussion.beitraege.filter(reply => !reply.geloescht)
export const latestActivity = (discussion: Discussion) =>
  discussion.beitraege.findLast(reply => !reply.geloescht)?.zeit ?? discussion.beitraege.at(-1)?.zeit ?? discussion.zeit

export type DiscussionFilter = 'open' | 'mine' | 'closed' | 'introductions'
export function filterDiscussions(all: Discussion[], filter: DiscussionFilter, me: string): Discussion[] {
  const matches = all.filter(discussion => {
    if (filter === 'introductions') return !!discussion.vorstellung && !isClosed(discussion)
    if (discussion.vorstellung) return false
    if (filter === 'mine') return discussion.person === me
    return isClosed(discussion) === (filter === 'closed')
  })
  return matches.sort((a, b) => latestActivity(b) - latestActivity(a))
}

export const score = (item: Votes) =>
  (item.anzahl ?? 0) + (item.zustimmung?.length ?? 0) - (item.ablehnung?.length ?? 0)
export const scoreText = (value: number) => (value < 0 ? `−${-value}` : String(value))
export type Choice = 1 | 0 | -1
export function ownVote(item: Votes, me: string): Choice {
  if (item.zustimmung?.includes(me)) return 1
  return item.ablehnung?.includes(me) ? -1 : 0
}

/** Sets the wanted vote instead of toggling, so a retry never reverses it. */
export function withVote<T extends Votes>(item: T, me: string, choice: Choice): T {
  if (ownVote(item, me) === choice) return item
  const without = (names: string[] = []) => names.filter(name => name !== me)
  const next: T = { ...item, zustimmung: without(item.zustimmung) }
  if (choice === 1) next.zustimmung = [...without(item.zustimmung), me]
  if (item.ablehnung || choice === -1) next.ablehnung = without(item.ablehnung)
  if (choice === -1) next.ablehnung = [...without(item.ablehnung), me]
  return next
}

/** Reply numbers start at 1, 0 means the opening post. Null when no vote is possible any more. */
export function voteOn(discussion: Discussion, number: number, me: string, choice: Choice): Discussion | null {
  if (isClosed(discussion)) return null
  if (!number) return withVote(discussion, me, choice)
  const reply = discussion.beitraege[number - 1]
  if (!reply || reply.geloescht) return null
  return { ...discussion, beitraege: discussion.beitraege.with(number - 1, withVote(reply, me, choice)) }
}

export const newDiscussion = (
  fields: { id: string; titel: string; grund: string; projekt: string; person: string; zeit: number }
): Discussion => ({ ...fields, titel: fields.titel.trim(), entwurf: '', verlauf: [], beitraege: [] })
