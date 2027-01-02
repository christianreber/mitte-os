import type { Profile } from './types.ts'

export const states = {
  eingegangen: 'Eingegangen', pruefung: 'In Prüfung', rueckfrage: 'Rückfrage offen', zugesagt: 'Zugesagt', abgesagt: 'Abgesagt'
}
export type ApplicationSummary = {
  id: number; name: string; mail: string; eingang: string; zustand: keyof typeof states; eingeladen: boolean; beigetreten: boolean
}
export type MailKind = 'frage' | 'nachricht' | 'absage'
export type Application = ApplicationSummary & {
  inhalt: string
  profil?: { foto?: string; x?: string; linkedin?: string }
  direkt: boolean
  entwurf?: { id: string; app: string; art: 'frage' | 'absage' | 'zusage'; nachricht: string; bis: string }
  verlauf: { aktion: string; notiz: string; person: string; zeit: string }[]
}

export const applicationRestriction = (profile: Pick<Profile, 'verwaltung' | 'testbetrieb' | 'staging'>) => {
  if (!profile.verwaltung) return 'Nur die Verwaltung kann Bewerbungen sehen.'
  if (profile.testbetrieb) return 'Die Testversion zeigt keine Bewerbungen.'
  if (!profile.staging) return 'In der lokalen Version gibt es keine Bewerbungen.'
}
export const canInvite = (profile: Pick<Profile, 'testbetrieb' | 'terminversand' | 'staging'>) =>
  !!profile.staging && (!profile.testbetrieb || !!profile.terminversand)
export const applicationStatus = (entry: ApplicationSummary) =>
  states[entry.zustand] + (entry.beigetreten ? ' · Beigetreten' : entry.eingeladen ? ' · Eingeladen' : '')
export const decided = (entry: ApplicationSummary) => ['zugesagt', 'abgesagt'].includes(entry.zustand)
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' })
export const day = (value: string) => new Date(value + 'T12:00:00').toLocaleDateString('de-DE', { dateStyle: 'medium' })

export type MessageDraft = { text: string; kind: MailKind; note: string; revision: number; reference: string }
export type Step = 'pruefung' | 'antwort' | 'rueckfrage' | 'absage' | 'zusage' | 'oeffnen' | 'einladung' | 'loeschen' | 'senden' | 'bestaetigen' | 'verwerfen'

export function applicationSteps(entry: ApplicationSummary): Step[] {
  const steps: Step[] = []
  if (entry.zustand === 'eingegangen') steps.push('pruefung')
  else if (!entry.beigetreten) {
    if (!decided(entry)) steps.push(entry.zustand === 'rueckfrage' ? 'antwort' : 'rueckfrage', 'absage', 'zusage')
    if (decided(entry) && !entry.eingeladen) steps.push('oeffnen')
    if (entry.zustand === 'zugesagt') steps.push('einladung')
    steps.push('senden')
  }
  return steps
}

/** Separate internal notes, outbound mail and the immutable confirmation ID of a proposed response. */
export function applicationCommand(entry: Application, action: Step, draft: MessageDraft) {
  const id = entry.id
  if (action === 'loeschen') return { aktion: action, id }
  if (action === 'verwerfen' || action === 'bestaetigen') {
    if (!entry.entwurf || (action === 'bestaetigen' && (draft.text.trim() || draft.note.trim()))) return null
    return { aktion: action, id, entwurf: entry.entwurf.id }
  }
  if (!applicationSteps(entry).includes(action)) return null
  if (action === 'senden') {
    if (draft.note.trim() || !draft.text.trim() || (decided(entry) && draft.kind !== 'nachricht')) return null
    return { aktion: action, id, art: draft.kind, nachricht: draft.text.trim(), stand: draft.revision, referenz: draft.reference }
  }
  if (draft.text.trim()) return null
  if (['antwort', 'rueckfrage'].includes(action) && !draft.note.trim()) return null
  if (['antwort', 'rueckfrage', 'zusage', 'absage'].includes(action)) return { aktion: action, id, notiz: draft.note.trim() }
  if (draft.note.trim()) return null
  return { aktion: action, id }
}
