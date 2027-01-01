import type { Profile } from './types.ts'

/** A private pointer to something new. It never contains text of the post itself. */
export type Notice = { id: string; art: string; ziel: string; zeit?: number }

const subjects: Record<string, string> = {
  feedback: 'Neues Feedback zu MITTE OS',
  artikel: 'Neuer Kommentar zu einem Artikel',
  erwaehnung: 'Du wurdest erwähnt',
  zuweisung: 'Dir wurde eine Aufgabe zugewiesen',
  antwort: 'Es gibt eine neue Antwort',
  aufgabe: 'Eine Aufgabe wurde aktualisiert',
  diskussion: 'Eine neue Diskussion wurde eröffnet',
  entscheidung: 'Eine Entscheidung wurde festgehalten',
  projekt: 'Es gibt Neuigkeiten im Projekt'
}
export const noticeSubject = (notice: Notice) => subjects[notice.art] ?? 'Neuer Eintrag im Posteingang'

type NoticeProfile = Pick<Profile, 'persoenlich' | 'hinweise'>

export function openNotices(profile: NoticeProfile): Notice[] {
  const personal = profile.persoenlich
  const known = new Set(personal?.post)
  const readBefore = personal?.frueherGelesen ?? personal?.gelesen
  return (profile.hinweise ?? [])
    .map(notice => ({ id: String(notice.id), art: notice.art, ziel: notice.ziel, zeit: notice.zeit }))
    .filter(notice => {
      if (!(notice.art in subjects) || known.has(notice.id)) return false
      if (notice.art !== 'antwort' && notice.art !== 'diskussion') return true
      // Before notices had their own state, reading a discussion also confirmed them.
      const [path = '', query] = notice.ziel.split('?')
      const [area, id = ''] = path.split('/')
      const read = area === 'frage' ? readBefore?.[id] : undefined
      if (!read) return true
      return notice.art === 'antwort' && read < (Number(new URLSearchParams(query).get('kommentar')) || Infinity)
    })
    .slice(0, 100)
}

/** Returns only ids that appeared since the last call. The first call after a sign-in stays silent. */
export function createNewsTracker() {
  let known: Set<string> | null = null
  let account = 0
  return (currentAccount: number, ids: string[]): string[] => {
    const first = !known || account !== currentAccount
    const seen: Set<string> = first ? new Set() : known!
    const fresh = first ? [] : ids.filter(id => !seen.has(id))
    for (const id of ids) seen.add(id)
    known = seen
    account = currentAccount
    return fresh
  }
}
