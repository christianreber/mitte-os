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

/** Everything about one entry belongs to one topic, whichever comment a notice points to. */
export function noticeTopic(target: string) {
  const [area, id] = target.split('?')[0]!.split('/')
  return area && id ? area + '/' + id : undefined
}

type NoticeProfile = Pick<Profile, 'persoenlich' | 'hinweise'>

export function activityNotices(profile: NoticeProfile) {
  const personal = profile.persoenlich
  const known = new Set(personal?.post)
  const readBefore = personal?.frueherGelesen ?? personal?.gelesen
  function isRead(notice: Notice) {
    if (known.has(notice.id)) return true
    if (notice.art !== 'antwort' && notice.art !== 'diskussion') return false
    // Before notices had their own state, reading a discussion also confirmed them.
    const [path = '', query] = notice.ziel.split('?')
    const [area, id = ''] = path.split('/')
    const read = area === 'frage' ? readBefore?.[id] : undefined
    if (!read) return false
    return notice.art === 'diskussion' || read >= (Number(new URLSearchParams(query).get('kommentar')) || Infinity)
  }

  return (profile.hinweise ?? [])
    .filter(notice => Object.hasOwn(subjects, notice.art))
    .slice(0, 100)
    .map(({ id, art, ziel, zeit }) => {
      const notice = { id: String(id), art, ziel, zeit }
      return { ...notice, read: isRead(notice) }
    })
}

export function openNotices(profile: NoticeProfile): Notice[] {
  return activityNotices(profile).filter(notice => !notice.read)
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
