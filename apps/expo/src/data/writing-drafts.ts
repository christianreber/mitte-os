import type { PollDraft } from '../domain/polls.ts'
import type { Message, Task } from '../domain/types.ts'

export function validPoll(value: PollDraft | undefined) {
  return value === undefined || (!!value && Array.isArray(value.options) &&
    value.options.every(option => typeof option === 'string') &&
    (value.title === undefined || typeof value.title === 'string') &&
    typeof value.deadline === 'string' && typeof value.hideNames === 'boolean' &&
    typeof value.multiple === 'boolean' && (value.central === undefined || typeof value.central === 'boolean'))
}

const strings = (...values: unknown[]) => values.every(value => typeof value === 'string')

const attachment = /!\[[^\]\n]*\]\((?:bild|pdf|video|md):[a-z0-9]+\)/gi
export const withoutAttachments = (text: string) => text.replace(attachment, '').trim()

/** Keep only what is needed to send a message again. Uploads are never stored. */
export function unsentMessage(value: Message): Message[] {
  if (!value || typeof value !== 'object') return []
  const { id, an, von, zeit, inhalt, antwortAuf, umfrage } = value
  if (!strings(id, von, inhalt, antwortAuf ?? '') || !Number.isSafeInteger(zeit)) return []
  if (Array.isArray(an) ? !an.length || !strings(...an) : typeof an !== 'string') return []
  if (umfrage && (!Array.isArray(umfrage.optionen) || !strings(umfrage.titel ?? '', ...umfrage.optionen) ||
      typeof umfrage.mehrfach !== 'boolean' || typeof umfrage.ohneNamen !== 'boolean' ||
      (umfrage.frist !== null && !Number.isFinite(umfrage.frist)))) return []
  return [{ id, an, von, zeit, inhalt, gelesen: [], ...(antwortAuf && { antwortAuf }), ...(umfrage && { umfrage }) }]
}

// Project only known writing fields, on both save and restore. Never serialize
// whole records, uploaded files, contact forms, invitations or moderation reports.
export function writingForm(account: number, entry: [string, unknown]): [string, unknown][] {
  const [name, value] = entry
  if (typeof name !== 'string' || !value || typeof value !== 'object') return []
  const [area, member, target] = name.split('/')
  const fields = value as Record<string, unknown>
  const { id, title, body, version, base, original, project, introduction } = fields
  const poll = fields.poll as PollDraft | undefined
  if (!validPoll(poll)) return []
  if (area === 'task-editor' && member === String(account) && target === 'new' && !base && fields.fields) {
    const { id, titel, inhalt, erstelltVon, person, projekt, prioritaet, status, release, frage, hilfe } = fields.fields as Task
    if (!strings(id, titel, inhalt, erstelltVon, person, projekt, release ?? '', frage ?? '') ||
        !['hoch', 'normal', 'niedrig'].includes(prioritaet) || !['offen', 'arbeit', 'fertig', 'abgelehnt'].includes(status)) return []
    if (hilfe && (!strings(hilfe.faehigkeiten, hilfe.aufwand, hilfe.kontakt) ||
        typeof hilfe.einstieg !== 'boolean' || !Number.isFinite(hilfe.zeit))) return []
    return [[name, { fields: { id, titel, inhalt, erstelltVon, person, projekt, prioritaet, status, release, frage, hilfe,
      nummer: 1, fertig: status === 'fertig', kommentare: [] }, poll }]]
  }
  if (!strings(id, title, body)) return []
  if (area === String(account) && member === 'article' && strings(version, base ?? '')) {
    return [[name, { id, title, body, version, base, kind: 'fehler' }]]
  }
  if (area === 'question-editor' && member === String(account) && strings(project) && typeof introduction === 'boolean') {
    const source = original as { titel: string; grund: string } | undefined
    if (source !== undefined && (!source || !strings(source.titel, source.grund))) return []
    return [[name, { id, title, body, project, introduction, poll,
      original: source && { titel: source.titel, grund: source.grund } }]]
  }
  return []
}
