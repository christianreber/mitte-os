import type { Conversation } from './conversations.ts'
import { eventTime, type Meeting } from './events.ts'
import { activityNotices, noticeTopic, openNotices, type Notice } from './notifications.ts'
import type { Profile, WorkspaceData } from './types.ts'

export function noticeTitle(path: string, data: WorkspaceData) {
  const [area, id] = path.split('?')[0]!.split('/')
  if (area === 'frage' || area === 'entscheidung') return data.fragen.find(entry => entry.id === id)?.titel
  if (area === 'aufgabe') return data.aufgaben.find(entry => entry.id === id)?.titel
  if (area === 'projekt') return data.projekte.find(entry => entry.id === id)?.titel
  if (area === 'feedback') return data.feedback.find(entry => entry.id === id)?.titel
  if (area === 'wissen') return data.dokumente.find(entry => entry.id === id)?.fassungen.at(-1)?.titel
}

export function inbox(profile: Profile, data: WorkspaceData, view: 'unread' | 'feed' = 'unread') {
  const groups = new Map<string, { key: string; title: string; notices: (Notice & { read: boolean; author?: string })[] }>()
  const hidden = new Set(profile.sperren)
  const sections: Record<string, string> = {
    frage: 'fragen', entscheidung: 'fragen', aufgabe: 'aufgaben', feedback: 'feedback', wissen: 'dokumente', projekt: 'projekte'
  }
  for (const notice of activityNotices(profile)) {
    if (view === 'unread' && notice.read) continue
    const [path, query] = notice.ziel.split('?')
    const [area, id] = path!.split('/')
    const key = noticeTopic(notice.ziel)
    if (!area || !id || !key) continue
    const comment = Number(new URLSearchParams(query).get('kommentar'))
    if (hidden.size) {
      // Moderation numbers comments from 1 and revisions from -1. Check both the target and the displayed title.
      const location = sections[area] + '/' + id + '/'
      if (hidden.has(location + 0) || hidden.has(location + comment)) continue
      const revision = area === 'wissen' ? data.dokumente.find(entry => entry.id === id)?.fassungen.length
        : area === 'entscheidung' ? data.fragen.find(entry => entry.id === id)?.verlauf.length : 0
      if (revision && hidden.has(location + -revision)) continue
    }
    let author: string | undefined
    if (comment > 0) {
      const comments = area === 'frage' ? data.fragen.find(entry => entry.id === id)?.beitraege
        : (area === 'wissen' ? data.dokumente : area === 'feedback' ? data.feedback : data.aufgaben)
          .find(entry => entry.id === id)?.kommentare
      const entry = comments?.[comment - 1]
      if (!entry || entry.geloescht) continue
      author = entry.person
    }
    let group = groups.get(key)
    if (!group) {
      // Old pointers can outlive a removed item or a member's access to it.
      const title = noticeTitle(path!, data)
      if (!title) continue
      group = { key, title, notices: [] }
      groups.set(key, group)
    }
    group.notices.push({ ...notice, author })
  }
  // Keep the server's order and one row per target. An old mention must never
  // take precedence over a fresh unread reply or be confirmed a second time.
  return [...groups.values()].map(group => {
    const unread = group.notices.filter(notice => !notice.read)
    return { ...group, read: !unread.length, notices: unread.length ? unread : group.notices }
  })
}

/** Counts topics like the bell. Hidden tabs receive pointers to entries that are not loaded yet,
 * so leave out only notices that the bell is known to skip. */
export function countTopics(notices: Pick<Notice, 'id' | 'ziel'>[], profile: Profile, data: WorkspaceData) {
  const shown = new Set(inbox(profile, data).flatMap(group => group.notices.map(notice => notice.id)))
  const skipped = new Set(openNotices(profile).map(notice => notice.id).filter(id => !shown.has(id)))
  const topics = notices.filter(notice => !skipped.has(notice.id)).map(notice => noticeTopic(notice.ziel))
  return new Set(topics.filter(Boolean)).size
}

type SearchKind = 'project' | 'question' | 'decision' | 'task' | 'event' | 'document' | 'team' | 'member' | 'feedback' | 'conversation'
export type SearchResult = { kind: SearchKind; title: string; subtitle: string; href: string }
const normalize = (text: string) => text.toLocaleLowerCase('de-DE').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ß', 'ss')

/** Search only the signed-in snapshot. Never send queries or private snippets to a search service. */
export function searchWorkspace(query: string, data: WorkspaceData, rooms: Conversation[], profile: Profile, meetings: Meeting[] = []) {
  const terms = normalize(query.trim()).split(/\s+/)
  const results: SearchResult[] = []
  if (!terms[0]) return results
  const matches = (value: string) => {
    const text = normalize(value)
    return terms.every(term => text.includes(term))
  }
  const hidden = new Set(profile.sperren)
  function add(kind: SearchKind, title: string, subtitle: string, href: string, body = '') {
    if (matches(title + ' ' + subtitle + ' ' + body)) results.push({ kind, title, subtitle, href })
  }
  const teams = new Map(data.teams.map(team => [team.id, team.name]))
  for (const project of data.projekte) {
    if (hidden.has('projekte/' + project.id + '/0')) continue
    const team = teams.get(project.team)
    add('project', project.titel, team ? 'Projekt · ' + team : 'Projekt', '/project/' + project.id, project.ziel)
  }
  for (const entry of data.fragen) {
    const path = 'fragen/' + entry.id + '/'
    if (hidden.has(path + 0)) continue
    const label = entry.vorstellung ? 'Vorstellung' : 'Diskussion'
    if (matches(entry.titel + ' ' + label + ' ' + entry.grund)) {
      const count = entry.beitraege.filter((reply, index) => !reply.geloescht && !hidden.has(path + (index + 1))).length
      const subtitle = label + ' · ' + (count === 1 ? '1 Antwort' : count + ' Antworten')
      results.push({ kind: 'question', title: entry.titel, subtitle, href: '/question/' + entry.id })
    }
    const result = entry.verlauf.at(-1)?.ergebnis
    if (result && !hidden.has(path + -entry.verlauf.length)) add('decision', result, 'Entscheidung', '/decision/' + entry.id)
  }
  for (const task of data.aufgaben) {
    if (hidden.has('aufgaben/' + task.id + '/0')) continue
    add('task', task.titel, 'Aufgabe · MIT-' + String(task.nummer).padStart(2, '0'), '/task/' + task.id, task.inhalt)
  }
  for (const event of meetings) {
    if (!profile.konferenz || !event.kreis.includes(profile.id) || !matches(event.titel)) continue
    const subtitle = event.abgesagt ? 'Termin · Abgesagt' : event.zeit ? 'Termin · ' + eventTime(event.zeit) : 'Terminfindung'
    results.push({ kind: 'event', title: event.titel, subtitle, href: '/events/' + event.id })
  }
  for (const doc of data.dokumente) {
    const current = doc.fassungen.at(-1)
    if (current && !hidden.has('dokumente/' + doc.id + '/' + -doc.fassungen.length)) {
      add('document', current.titel, 'Dokumentation', '/library/' + doc.id, 'Bibliothek ' + current.inhalt)
    }
  }
  for (const team of data.teams) add('team', team.name, 'Team', '/team/' + team.id)
  for (const member of data.konten) {
    if (member.status === 'aktiv') add('member', member.name, 'Mitglied', '/members/' + member.konto, member.ort)
  }
  for (const item of data.feedback) {
    if (!hidden.has('feedback/' + item.id + '/0')) add('feedback', item.titel, 'Feedback', '/support/' + item.id, item.inhalt)
  }
  for (const room of rooms) {
    const found = room.messages.findLast(message => !hidden.has('nachrichten/' + message.id + '/0') && matches(message.inhalt))
    if (found || (room.messages.length && matches(room.name))) {
      const href = '/messages/' + encodeURIComponent(room.slug) + (found ? '?message=' + encodeURIComponent(found.id) : '')
      results.push({ kind: 'conversation', title: room.name, subtitle: 'Nachrichten', href })
    }
  }
  return results
}
