import type { Comment, Document, Feedback, Profile } from './types.ts'

export type Edition = Document['fassungen'][number]

/** A revision may be appended only to the version the author actually saw. */
export function appendEdition(current: Document | undefined, id: string, base: string | undefined, edition: Edition) {
  const last = current?.fassungen.at(-1)
  if (last?.id === edition.id) return last.titel === edition.titel && last.inhalt === edition.inhalt ? current! : null
  if (last?.id !== base || (current && current.id !== id)) return null
  if (last && last.titel === edition.titel && last.inhalt === edition.inhalt) return current!
  return { ...(current ?? { id, kommentare: [] }), fassungen: [...(current?.fassungen ?? []), edition] }
}

export function addComment<T extends Document | Feedback>(current: T | undefined, comment: Comment) {
  if (!current) return null
  const comments = current.kommentare ?? []
  if (comments.some(entry => entry.person === comment.person && entry.zeit === comment.zeit && entry.inhalt === comment.inhalt)) return current
  return { ...current, kommentare: [...comments, comment] }
}

export function createTicket(current: Feedback | undefined, draft: Feedback): Feedback | null {
  if (!current) return draft
  // Server timestamps, status and subsequent comments do not change the original submission.
  return current.id === draft.id && current.titel === draft.titel && current.inhalt === draft.inhalt &&
    current.person === draft.person && current.art === draft.art ? current : null
}

export const canCloseTicket = (ticket: Feedback, profile: Pick<Profile, 'name' | 'verwaltung'>) =>
  profile.verwaltung || ticket.person === profile.name
