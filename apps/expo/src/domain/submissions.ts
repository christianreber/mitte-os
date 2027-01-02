import type { Comment, Document, Feedback, Message, Poll, Profile, Reply, Task } from './types.ts'

function samePoll(a?: Poll, b?: Poll) {
  if (!a || !b) return a === b
  return a.titel === b.titel && a.frist === b.frist && a.zentral === b.zentral &&
    a.mehrfach === b.mehrfach && a.ohneNamen === b.ohneNamen &&
    a.optionen.length === b.optionen.length && a.optionen.every((option, i) => option === b.optionen[i])
}

// The service assigns times and can reorder JSON fields. Only replies after the
// original cursor can acknowledge this attempt. A later intentional repeat starts
// with a new cursor. Image IDs are included in the Markdown body.
export function alreadyAppended(entries: Reply[], offset: number, reply: Reply) {
  return entries.slice(offset).some(other => !other.geloescht && other.person === reply.person &&
    other.inhalt === reply.inhalt && other.antwortAuf === reply.antwortAuf && samePoll(other.umfrage, reply.umfrage))
}

export function addComment<T extends Task | Document | Feedback>(current: T | undefined, comment: Comment, offset: number): T | null {
  if (!current) return null
  const comments = current.kommentare ?? []
  if (offset > comments.length) return null
  if (alreadyAppended(comments, offset, comment)) return current
  return { ...current, kommentare: [...comments, comment] }
}

/** Positions are permanent. Deletion strips the attachment and the original text. */
export function reviseComment<T extends Task | Document | Feedback>(
  current: T | undefined, index: number, before: Comment, profile: Pick<Profile, 'name' | 'verwaltung'>, text: string | null
): T | null {
  const old = current?.kommentare?.[index]
  if (!old || old.geloescht || old.zeit !== before.zeit || old.person !== before.person || old.inhalt !== before.inhalt) return null
  if (old.person !== profile.name && !(text === null && profile.verwaltung)) return null
  if (text !== null && (!text.trim() || text.length > 100000)) return null
  if (text === old.inhalt) return current
  const next: Comment = text === null
    ? { person: old.person, zeit: old.zeit, inhalt: 'Dieser Kommentar wurde gelöscht.', geloescht: true }
    : { ...old, inhalt: text, bearbeitet: true }
  return { ...current, kommentare: current.kommentare!.with(index, next) }
}

/** Ignore updated read receipts and server timestamps, never the sender or payload. */
export function sameMessage(local: Message, stored: Message) {
  return local.id === stored.id && local.von === stored.von && local.inhalt === stored.inhalt &&
    local.antwortAuf === stored.antwortAuf && local.anruf === stored.anruf && samePoll(local.umfrage, stored.umfrage) &&
    JSON.stringify(local.an) === JSON.stringify(stored.an)
}
