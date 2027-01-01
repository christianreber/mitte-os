import type { Member } from './types.ts'

export const contactLabels = {
  telefon: 'Telefon', kontaktmail: 'Öffentliche E-Mail-Adresse', instagram: 'Instagram', x: 'X',
  linkedin: 'LinkedIn', crunchbase: 'Crunchbase', github: 'GitHub', webseite1: 'Website', webseite2: 'Weitere Website'
}

export function valuesOf(member: Member): Record<string, string> {
  return { ...member.kontakt, ort: member.ort ?? '', beitrag: member.beitrag ?? '' }
}

/** Submit only changed fields and the values seen before editing, as required by /api/profil. */
export function profileChanges(previous: Record<string, string>, values: Record<string, string>) {
  const change: Record<string, string> = {}
  for (const field of ['ort', 'beitrag', ...Object.keys(contactLabels)]) {
    const next = values[field]?.trim() ?? ''
    const old = previous[field] ?? ''
    if (next === old) continue
    change[field] = next
    change[field === 'ort' ? 'alterOrt' : field === 'beitrag' ? 'alterBeitrag' : 'bisher-' + field] = old
  }
  return change
}

export const preferences: Record<string, string> = {
  direkt: 'Direkt- und Gruppennachrichten', erwaehnung: 'Persönliche Erwähnungen', termin: 'Termine',
  diskussion: 'Neue Diskussionen', antwort: 'Antworten auf meine Beiträge und Abonnements',
  zuweisung: 'Neue Zuweisungen', aufgabe: 'Änderungen an meinen Aufgaben', entscheidung: 'Entscheidungen',
  feedback: 'Neues Feedback', tag: 'Täglicher Rückblick', morgen: 'Rückblick um 8 Uhr um Vorstellungen und Neuigkeiten erweitern',
  woche: 'Wochenrückblick am Montag'
}
