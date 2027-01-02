import type { Member, Profile, WorkspaceData } from './types.ts'

export type EventSource = { art: 'frage' | 'aufgabe' | 'wissen' | 'chat'; id: string }
export type Place = { art: 'livekit' } | { art: 'adresse' | 'link'; wert: string }
export type Answer = 'ja' | 'vielleicht' | 'nein'
export type Meeting = {
  id: string; titel: string; ort: Place; quelle?: EventSource; von: number; kreis: number[]; zeiten: number[]
  dauer: number; zeit?: number; abgesagt?: boolean; folge: number; version: number; vorschlagsversion?: number
  antworten: Record<number, (Answer | null)[]>; teilnahmen?: Record<number, { wahl: Answer; stand: number }>
  teilnehmerMails?: Record<number, string>; kalenderstand?: number
}
export type EventDraft = {
  operation: string; revision?: number; title: string; duration: string; fixed: boolean; times: string[]
  place: Place['art']; location: string; guests: number[]; all: boolean
}

export function deliveryNotice(profile: Profile) {
  if (profile.terminTestpost) return 'Lokaler Test. Alle E-Mails bleiben im Testpostfach.'
  if (!profile.terminversand) return 'Es wird keine E-Mail verschickt.'
  return 'Je nach Einstellung erhalten du und die betroffenen Gäste eine E-Mail oder Kalendereinladung.'
}

export const answerNames: Record<Answer, string> = { ja: 'Ja', vielleicht: 'Vielleicht', nein: 'Nein' }
export const attendanceNames: Record<Answer, string> = { ja: 'Zugesagt', vielleicht: 'Vielleicht', nein: 'Abgelehnt' }
export const placeName = (place: Place) => place.art === 'livekit' ? 'MITTE Video · LiveKit' : place.wert
export const eventTime = (time: number) => new Date(time).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })
export const localTime = (time: number) => new Date(time - new Date(time).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

export function parseTime(value: string, original?: number) {
  // Retain which of two identical wall times the organizer picked when daylight saving ends.
  if (original && value === localTime(original)) return original
  const time = Date.parse(value)
  return Number.isFinite(time) && localTime(time) === value ? time : NaN
}

export function nextDay(value: string, now: number) {
  const time = parseTime(value)
  const date = new Date(time > now ? time : Math.ceil(now / 3_600_000) * 3_600_000)
  date.setDate(date.getDate() + 1)
  return localTime(date.getTime())
}

const end = (meeting: Meeting) => meeting.zeit ? meeting.zeit + meeting.dauer * 60_000 : meeting.zeiten.at(-1)!
export const expired = (meeting: Meeting, now: number) => !!meeting.abgesagt || end(meeting) <= now
export const admission = (meeting: Meeting) => meeting.zeit ? meeting.zeit - 15 * 60_000 : Infinity
export function joinTarget(meeting: Meeting, conference: string | undefined, now: number) {
  if (!conference || expired(meeting, now) || !meeting.zeit || now < admission(meeting)) return null
  if (meeting.ort.art === 'link') return safeLink(meeting.ort.wert) ? meeting.ort.wert : null
  if (meeting.ort.art === 'livekit' && conference !== 'fehlt') return `/os/konferenz/${meeting.id}` as const
  return null
}
export function eventList(entries: Meeting[], now: number, archive: boolean) {
  const next = (entry: Meeting) => entry.zeit ?? entry.zeiten.find(time => time > now)!
  return entries.filter(entry => expired(entry, now) === archive)
    .sort((a, b) => archive ? end(b) - end(a) : next(a) - next(b))
}
export function relevantEvent(meeting: Meeting, account: number, now: number) {
  if (expired(meeting, now)) return false
  if (meeting.zeit) return meeting.teilnahmen?.[account]?.wahl !== 'nein'
  return meeting.von === account || meeting.zeiten.some((time, index) => time > now && !meeting.antworten[account]?.[index])
}
export function eventStatus(meeting: Meeting, account: number, now: number) {
  if (meeting.abgesagt) return meeting.zeit ? 'Abgesagt' : 'Abgebrochen'
  if (expired(meeting, now)) return 'Vorbei'
  if (!meeting.zeit) return relevantEvent(meeting, account, now) ? 'Terminfindung' : 'Geantwortet'
  const reply = meeting.teilnahmen?.[account]?.wahl
  return reply ? attendanceNames[reply] : 'Fester Termin'
}

/** A slot belongs to a timestamp, not just its position in the poll. */
export function answerCommand(meeting: Meeting, account: number, choice: Answer, now: number, slot?: number) {
  if (expired(meeting, now) || !meeting.kreis.includes(account)) return null
  if (meeting.zeit) {
    const old = meeting.teilnahmen?.[account]
    if (slot !== undefined || meeting.von === account || old?.wahl === choice) return null
    return { aktion: 'teilnahme', version: meeting.version, wahl: choice, folge: meeting.folge, vorher: old?.stand ?? null }
  }
  if (!slot || slot <= now) return null
  const index = meeting.zeiten.indexOf(slot)
  const old = meeting.antworten[account]?.[index] ?? null
  if (index < 0 || old === choice) return null
  return { aktion: 'antwort', version: meeting.version, zeit: slot, wahl: choice, vorher: old }
}

function participants(data: WorkspaceData, source: EventSource): { title: string; names: string[] } | null {
  const find = (entry: { id: string }) => entry.id === source.id
  if (source.art === 'chat') {
    const message = data.nachrichten.find(find)
    return message ? { title: '', names: [message.von, ...[message.an].flat()] } : null
  }
  const task = source.art === 'aufgabe' && data.aufgaben.find(find)
  const discussion = source.art === 'frage' && data.fragen.find(find)
  const document = source.art === 'wissen' && data.dokumente.find(find)
  const post = task || discussion || (document && document.fassungen.at(-1))
  if (!post) return null
  const comments = discussion ? discussion.beitraege : task ? task.kommentare : document ? document.kommentare : []
  const names = [post.person, ...(comments ?? []).filter(entry => !entry.geloescht).map(entry => entry.person)]
  if (task) names.push(task.erstelltVon)
  return { title: post.titel, names }
}

export function guestOptions(data: WorkspaceData, profile: Profile, source?: EventSource) {
  const context = source && participants(data, source)
  const involved = new Set(context?.names)
  const members = data.konten.filter(member => member.konto && member.status === 'aktiv' && member.konto !== profile.id &&
    (source?.art !== 'chat' || involved.has(member.name)))
  return {
    available: !source || (!!context && (source.art !== 'chat' || involved.has(profile.name))),
    members, suggested: members.filter(member => involved.has(member.name)).map(member => member.konto), title: context?.title ?? ''
  }
}

function safeLink(value: string) {
  if (!/^https:\/\//i.test(value) || /\s/.test(value) || value.length > 1000) return false
  try {
    const url = new URL(value)
    return !url.password && !url.username && url.protocol === 'https:'
  } catch { return false }
}

type EventInput = {
  draft: EventDraft; members: Member[]; profile: Profile; now: number; source?: EventSource; meeting?: Meeting
}

/** Preserve the service's strict command shapes, including opt-in mail and concurrency fields. */
export function planEvent({ draft, members, profile, now, source, meeting }: EventInput) {
  if (meeting && (meeting.von !== profile.id || expired(meeting, now) || draft.revision !== meeting.version)) {
    return { error: 'Der Termin hat sich geändert. Prüfe den aktuellen Stand.' }
  }
  const title = draft.title.trim()
  const duration = Number(draft.duration)
  if (!title || title.length > 160 || /[\r\n]/.test(title)) return { error: 'Bitte gib einen Titel an.' }
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) return { error: 'Wähle eine Dauer von 5 bis 480 Minuten.' }
  const guests = draft.guests
  const before = meeting?.kreis.filter(id => id !== profile.id) ?? []
  const different = before.length !== guests.length || before.some(id => !guests.includes(id))
  if (!meeting?.zeit && !guests.length) return { error: 'Wähle mindestens eine weitere Person aus.' }
  if (guests.length > 500 || guests.length !== new Set(guests).size ||
    guests.some(id => !members.some(member => member.konto === id) && !before.includes(id))) {
    return { error: 'Prüfe die ausgewählten Gäste.' }
  }
  if ((!meeting || different) && source?.art !== 'chat' && !profile.verwaltung && guests.length > 1 && members.every(member => guests.includes(member.konto))) {
    return { error: 'Nur die Verwaltung kann alle Mitglieder gleichzeitig einladen.' }
  }
  const location = draft.location.trim()
  const place: Place = draft.place === 'livekit' ? { art: 'livekit' } : { art: draft.place, wert: location }
  if (draft.place === 'livekit' && (!profile.konferenz || profile.konferenz === 'fehlt')) return { error: 'MITTE Video ist hier nicht eingerichtet.' }
  if (draft.place === 'adresse' && (!location || location.length > 160)) return { error: 'Bitte gib die Adresse an.' }
  if (draft.place === 'link' && !safeLink(location)) return { error: 'Gib einen gültigen Videolink mit https:// ohne Zugangsdaten ein.' }
  const chosen = draft.fixed ? draft.times.slice(0, 1) : draft.times
  const times = chosen.map((value, i) => parseTime(value, draft.fixed ? meeting?.zeit : meeting?.zeiten[i])).sort((a, b) => a - b)
  const start = times[0]
  if (!start || times.length > 12 || new Set(times).size !== times.length ||
    times.some(time => !Number.isFinite(time) || (time <= now && !(draft.fixed ? time === meeting?.zeit : meeting?.zeiten.includes(time)))) ||
    (!draft.fixed && times.at(-1)! <= now)) return { error: 'Wähle unterschiedliche, gültige Zeiten in der Zukunft.' }
  const delivery = profile.terminversand ? { perMail: true } : {}
  if (!meeting) return { command: {
    vorgang: draft.operation, titel: title, dauer: duration, ort: place, zeiten: times, gaeste: guests,
    ...(draft.fixed && { fest: true }), ...(draft.all && { alle: true }), ...(source && { quelle: source }), ...delivery
  } }
  const revision = { version: meeting.version, ...delivery }
  const changes = different ? { gaeste: guests } : {}
  if (!draft.fixed) {
    if (meeting.zeit || meeting.zeiten.some(time => time <= now && !times.includes(time))) return { error: 'Vergangene Vorschläge bleiben erhalten.' }
    const changed = times.length !== meeting.zeiten.length || times.some((time, i) => time !== meeting.zeiten[i])
    if (changed) return { command: { aktion: 'vorschlaege', zeiten: times, ...changes, ...revision } }
    if (different) return { command: { aktion: 'gaeste', gaeste: guests, ...revision } }
  } else {
    if (!meeting.zeit && !meeting.zeiten.includes(start)) return { error: 'Wähle einen der Terminvorschläge aus.' }
    const moved = place.art !== meeting.ort.art || (place.art !== 'livekit' && meeting.ort.art !== 'livekit' && place.wert !== meeting.ort.wert)
    if (meeting.zeit && meeting.zeit <= now && (moved || start !== meeting.zeit)) return { error: 'Bei laufenden Terminen kannst du nur die Gäste ändern.' }
    if (different || moved || start !== meeting.zeit) return { command: { aktion: 'festlegen', zeit: start, ort: place, ...changes, ...revision } }
  }
  return { error: 'Es gibt noch keine Änderungen.' }
}
