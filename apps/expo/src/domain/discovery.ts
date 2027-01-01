import type { Conversation } from './conversations.ts'
import { openNotices, noticeSubject, type Notice } from './notifications.ts'
import type { Profile, WorkspaceData } from './types.ts'

export function noticeTitle(path: string, data: WorkspaceData) {
  const [area, id] = path.split('?')[0]!.split('/')
  if (area === 'frage' || area === 'entscheidung') return data.fragen.find(entry => entry.id === id)?.titel
  if (area === 'aufgabe') return data.aufgaben.find(entry => entry.id === id)?.titel
  if (area === 'projekt') return data.projekte.find(entry => entry.id === id)?.titel
  if (area === 'feedback') return data.feedback.find(entry => entry.id === id)?.titel
  if (area === 'wissen') return data.dokumente.find(entry => entry.id === id)?.fassungen.at(-1)?.titel
}

export function inbox(profile: Profile, data: WorkspaceData) {
  const groups = new Map<string, { title: string; notices: (Notice & { author?: string })[] }>()
  for (const notice of openNotices(profile)) {
    const [path, query] = notice.ziel.split('?')
    const [area, id] = path!.split('/')
    const index = Number(new URLSearchParams(query).get('kommentar')) - 1
    let author: string | undefined
    if (index >= 0) {
      const comments = area === 'frage' ? data.fragen.find(entry => entry.id === id)?.beitraege
        : (area === 'wissen' ? data.dokumente : area === 'feedback' ? data.feedback : data.aufgaben)
          .find(entry => entry.id === id)?.kommentare
      if (comments?.[index]?.geloescht) continue
      author = comments?.[index]?.person
    }
    const key = area + '/' + id
    const group = groups.get(key) ?? { title: noticeTitle(path!, data) || noticeSubject(notice), notices: [] }
    group.notices.push({ ...notice, author })
    groups.set(key, group)
  }
  return [...groups.values()]
}

export type SearchResult = { title: string; subtitle: string; href: string }
const normalize = (text: string) => text.toLocaleLowerCase('de-DE').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ß', 'ss')

/** Search only the signed-in snapshot. Never send queries or private snippets to a search service. */
export function searchWorkspace(query: string, data: WorkspaceData, rooms: Conversation[]) {
  const terms = normalize(query.trim()).split(/\s+/)
  const results: SearchResult[] = []
  if (!terms[0]) return results
  const matches = (value: string) => {
    const text = normalize(value)
    return terms.every(term => text.includes(term))
  }
  function add(title: string, subtitle: string, href: string, body = '') {
    if (matches(title + ' ' + subtitle + ' ' + body)) results.push({ title, subtitle, href })
  }
  for (const task of data.aufgaben) add(task.titel, 'MIT-' + String(task.nummer).padStart(2, '0') + ' · Aufgabe', '/task/' + task.id, task.inhalt)
  for (const project of data.projekte) add(project.titel, 'Projekt', '/project/' + project.id, project.ziel)
  for (const entry of data.fragen) {
    add(entry.titel, entry.vorstellung ? 'Vorstellung' : 'Diskussion', '/question/' + entry.id, entry.grund)
    const result = entry.verlauf.at(-1)?.ergebnis
    if (result) add(result, 'Entscheidung', '/decision/' + entry.id)
  }
  for (const team of data.teams) add(team.name, 'Team', '/team/' + team.id)
  for (const member of data.konten) add(member.name, 'Mitglied', '/members/' + member.konto, member.ort)
  for (const doc of data.dokumente) {
    const current = doc.fassungen.at(-1)
    if (current) add(current.titel, 'Bibliothek', '/library/' + doc.id, current.inhalt)
  }
  for (const item of data.feedback) add(item.titel, 'Feedback', '/support/' + item.id, item.inhalt)
  for (const room of rooms) {
    const found = room.messages.findLast(message => matches(message.inhalt))
    if (found || (room.messages.length && matches(room.name))) {
      results.push({ title: room.name, subtitle: 'Nachrichten', href: '/messages/' + encodeURIComponent(room.slug) + (found ? '?message=' + found.id : '') })
    }
  }
  return results
}
