import { dayKey } from './time.ts'
import { isClosed } from './discussions.ts'
import type { Discussion, Poll } from './types.ts'

export type PollDraft = {
  title?: string
  options: string[]
  multiple: boolean
  hideNames: boolean
  deadline: string
  central?: boolean
}

export function localDeadline(value: Date) {
  const pad = (part: number) => String(part).padStart(2, '0')
  return dayKey(value.getTime()) + 'T' + pad(value.getHours()) + ':' + pad(value.getMinutes())
}

export function startPoll(opening = false, central = false, now = Date.now()): PollDraft {
  return {
    ...(!opening && { title: '' }), options: ['', ''], multiple: false, hideNames: false, central,
    deadline: central ? localDeadline(new Date(now + 7 * 86400000)) : ''
  }
}

function timestamp(value: string) {
  const parts = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(value)
  if (!parts) return null
  const [, year, month, day, hour, minute] = parts.map(Number)
  const date = new Date(year!, month! - 1, day!, hour!, minute!)
  return localDeadline(date) === value ? date.getTime() : null
}

export function pollProblem(value?: PollDraft, now = Date.now()) {
  if (!value) return null
  if (value.title !== undefined && (!value.title.trim() || value.title.length > 160)) return 'Bitte gib eine Frage mit bis zu 160 Zeichen ein.'
  if (value.options.length < 2 || value.options.length > 10 || value.options.some(option => !option.trim() || option.trim().length > 100)) {
    return 'Gib zwei bis zehn Antworten mit jeweils bis zu 100 Zeichen ein.'
  }
  const normalized = value.options.map(option => option.trim().replace(/\s+/gu, ' ').normalize('NFC').toLocaleLowerCase('de'))
  if (new Set(normalized).size !== normalized.length) return 'Die Antworten müssen unterschiedlich sein.'
  if (value.central || value.deadline.trim()) {
    const time = timestamp(value.deadline.trim())
    if (!time || time <= now) return 'Wähle eine gültige Frist in der Zukunft.'
  }
  return null
}

export function buildPoll(value: PollDraft): Poll {
  return {
    ...(value.title !== undefined && { titel: value.title.trim() }),
    ...(value.central && { zentral: true }),
    optionen: value.options.map(option => option.trim()), mehrfach: value.multiple, ohneNamen: value.hideNames,
    frist: timestamp(value.deadline.trim())
  }
}

export function endsAt(discussion: Discussion) {
  const deadline = discussion.umfrage?.frist ?? Infinity
  return isClosed(discussion) ? Math.min(deadline, discussion.verlauf.at(-1)!.zeit) : deadline
}

/** Only central polls appear in the membership-wide poll list. */
export function ballots(discussions: Discussion[], ended: boolean, now: number) {
  return discussions.filter(item => item.umfrage?.zentral && (endsAt(item) <= now) === ended)
    .sort((a, b) => (ended ? -1 : 1) * (endsAt(a) - endsAt(b)))
}
