import { decisionOf, isClosed, latestActivity, newDiscussion } from './discussions.ts'
import { buildPoll, pollProblem } from './polls.ts'
import type { PollDraft } from './polls.ts'
import type { Discussion, Profile, Reply } from './types.ts'

export const inTopic = (entry: Discussion, topic: string) =>
  !topic || (topic === 'general' ? !entry.projekt && !entry.vorstellung : entry.projekt === topic)

export const savedDiscussions = (all: Discussion[], ids: string[], topic: string) => {
  const saved = new Set(ids)
  return all.filter(entry => saved.has(entry.id) && inTopic(entry, topic))
    .sort((a, b) => Number(isClosed(a)) - Number(isClosed(b)) || latestActivity(b) - latestActivity(a))
}

export const decisions = (all: Discussion[], topic: string) =>
  all.filter(entry => decisionOf(entry) && inTopic(entry, topic))
    .sort((a, b) => decisionOf(b)!.zeit - decisionOf(a)!.zeit)

export const subscribed = (entry: Discussion, profile: Profile) =>
  !profile.persoenlich?.stumm?.includes(entry.id) &&
  (profile.persoenlich?.abos?.includes(entry.id) || profile.name === entry.person || entry.beitraege.some(reply => reply.person === profile.name))

export const restricted = (id: string, profile: Profile, index = 0) => !!profile.sperren?.includes('fragen/' + id + '/' + index)

export const canEdit = (entry: Discussion, profile: Profile) =>
  profile.name === entry.person && !restricted(entry.id, profile) && !isClosed(entry) && !entry.umfrage && !entry.beitraege.some(reply => reply.umfrage)

export type DiscussionDraft = {
  id: string
  title: string
  body: string
  project: string
  introduction: boolean
  poll?: PollDraft
  original?: Pick<Discussion, 'titel' | 'grund'>
}

export function discussionProblem(draft: DiscussionDraft, now = Date.now()) {
  if (!draft.title.trim() || draft.title.length > 160) return 'Gib einen Titel mit bis zu 160 Zeichen ein.'
  if (draft.body.length > 100000) return 'Dein Beitrag darf höchstens 100.000 Zeichen enthalten.'
  if (draft.introduction && !draft.body.trim()) return 'Bitte erzähle etwas über dich.'
  if (draft.introduction && (draft.project || draft.poll)) return 'Vorstellungen können kein Projekt und keine Umfrage enthalten.'
  if (draft.poll && (draft.original || draft.poll.title !== undefined)) return 'Diese Umfrage kann nicht gespeichert werden.'
  return pollProblem(draft.poll, now)
}

/** A retry after a lost response must preserve replies and concurrent votes. */
export function writeDiscussion(current: Discussion | undefined, draft: DiscussionDraft, profile: Profile, now: number): Discussion | null {
  if (discussionProblem(draft, now)) return null
  const titel = draft.title.trim()
  const grund = draft.body.trim()
  if (current) {
    if (current.id !== draft.id || current.person !== profile.name || current.projekt !== draft.project || !!current.vorstellung !== draft.introduction) return null
    if (current.titel === titel && current.grund === grund) {
      if (draft.original || (!current.umfrage && !draft.poll)) return current
      if (!draft.poll || !current.umfrage) return null
      const poll = buildPoll(draft.poll)
      return current.umfrage.mehrfach === poll.mehrfach && current.umfrage.ohneNamen === poll.ohneNamen &&
        current.umfrage.zentral === poll.zentral && current.umfrage.frist === poll.frist &&
        JSON.stringify(current.umfrage.optionen) === JSON.stringify(poll.optionen) ? current : null
    }
    if (!canEdit(current, profile) || draft.original?.titel !== current.titel || draft.original.grund !== current.grund) return null
    return { ...current, titel, grund, bearbeitet: true }
  }
  if (draft.original) return null
  return {
    ...newDiscussion({ id: draft.id, titel, grund, projekt: draft.project, person: profile.name, zeit: now }),
    ...(draft.introduction && { vorstellung: true }),
    ...(draft.poll && { umfrage: buildPoll(draft.poll) })
  }
}

export type Resolution = { result: string; reason: string; by: string }

export function recordDecision(current: Discussion | undefined, profile: Profile, steps: number, decision: Resolution | null, now: number): Discussion | null {
  if (!current || !profile.verwaltung || current.vorstellung || current.verlauf.length !== steps || !!decisionOf(current) === !!decision) return null
  const step = decision
    ? { person: decision.by.trim(), grund: decision.reason.trim(), ergebnis: decision.result.trim(), zeit: now }
    : { person: profile.name, zeit: now }
  if (decision && (!step.person || step.person.length > 100 || !step.grund || step.grund.length > 100000 || !step.ergebnis || step.ergebnis.length > 500)) return null
  return { ...current, zeit: now, verlauf: [...current.verlauf, step] }
}

export function changeClosed(current: Discussion | undefined, profile: Profile, steps: number, closed: boolean, now = Date.now()): Discussion | null {
  if (!current || current.vorstellung || decisionOf(current) || (!profile.verwaltung && current.person !== profile.name)) return null
  if (isClosed(current) === closed) return current
  if (current.verlauf.length !== steps) return null
  return { ...current, zeit: now, verlauf: [...current.verlauf, { person: profile.name, zeit: now, abgeschlossen: closed }] }
}

export function correctReply(current: Discussion | undefined, profile: Profile, index: number, original: Reply, text: string | null): Discussion | null {
  if (!current || restricted(current.id, profile, index + 1)) return null
  const entry = current.beitraege[index]
  if (!entry || original.person !== entry.person || original.zeit !== entry.zeit) return null
  const own = profile.name === entry.person && !isClosed(current)
  if (text === null) {
    if (!own && !profile.verwaltung) return null
    if (entry.geloescht) return current
    if (entry.inhalt !== original.inhalt) return null
    const deleted: Reply = {
      person: entry.person, zeit: entry.zeit, inhalt: 'Dieser Kommentar wurde gelöscht.', geloescht: true, anzahl: 0, zustimmung: []
    }
    return { ...current, beitraege: current.beitraege.with(index, deleted) }
  }
  if (!own || entry.geloescht || !text.trim() || text.length > 100000) return null
  if (text.trim() === entry.inhalt) return current
  if (entry.inhalt !== original.inhalt) return null
  return { ...current, beitraege: current.beitraege.with(index, { ...entry, inhalt: text.trim(), bearbeitet: true }) }
}

export function appendReply(current: Discussion | undefined, profile: Profile, offset: number,
  content: string, replyTo: number | undefined, poll: PollDraft | undefined, now: number): Discussion | null {
  if (!current || isClosed(current) || !content.trim() || content.length > 100000 || offset > current.beitraege.length) return null
  if (poll && (current.vorstellung || poll.central || !poll.title || pollProblem(poll, now))) return null
  if (replyTo !== undefined) {
    const target = current.beitraege[replyTo - 1]
    if (!target || target.geloescht || restricted(current.id, profile, replyTo)) return null
  }
  const reply: Reply = {
    person: profile.name, zeit: now, inhalt: content, anzahl: 0, zustimmung: [],
    ...(replyTo && { antwortAuf: replyTo }), ...(poll && { umfrage: buildPoll(poll) })
  }
  // Another tab or a previous attempt may already have appended this answer.
  if (current.beitraege.slice(offset).some(other => other.person === reply.person && other.inhalt === reply.inhalt &&
    other.antwortAuf === reply.antwortAuf && !other.geloescht &&
    JSON.stringify(other.umfrage) === JSON.stringify(reply.umfrage))) return current
  return { ...current, zeit: now, beitraege: [...current.beitraege, reply] }
}
