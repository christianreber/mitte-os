import { decisionOf, isClosed } from './discussions.ts'
import { taskLabel } from './tasks.ts'
import type { Profile, WorkspaceData } from './types.ts'
import type { Selection } from './writing.ts'

export type Reference = {
  title: string
  href: string
  icon: 'account' | 'knowledge' | 'projects' | 'tasks' | 'discussions' | 'decision' | 'chat' | 'teams'
  detail?: string
  symbol?: string
}

export function referenceQuery(text: string, { start, end }: Selection) {
  if (start !== end) return
  const match = /(?:^|[^\p{L}\p{N}_.+%/[-])@((?:[^\s@][^\n@]{0,79})?)$/u.exec(text.slice(Math.max(0, end - 100), end))
  if (match) return { start: end - match[1].length - 1, end, query: match[1] }
}

export function referenceText(entry: Reference, after: string) {
  const title = entry.title.replace(/[\\[\]*_\x60~<&]/g, '\\$&')
  return '[@' + title + '](' + entry.href + ')' + (/^[\s.,;:!?)]/.test(after) ? '' : ' ')
}

export function references(query: string, data: WorkspaceData, profile: Profile) {
  const search = query.toLowerCase()
  const rank = ({ title }: Reference) => {
    const name = title.toLowerCase()
    return name === search ? 0 : name.startsWith(search) ? 1 : name.includes(' ' + search) ? 2 : 3
  }
  const pick = (items: Reference[], count: number) => items.sort((a, b) => rank(a) - rank(b)).slice(0, count)
  const members: Reference[] = []
  const pages: Reference[] = []
  const hidden = new Set(profile.sperren)
  const blocked = (section: string, id: string, revision = 0) =>
    hidden.has(section + '/' + id + '/0') || hidden.has(section + '/' + id + '/' + -revision)
  for (const member of data.konten) {
    if (member.status === 'aktiv' && member.konto && member.name.toLowerCase().includes(search)) {
      members.push({ title: member.name, href: '/os/mitglieder/' + member.konto, icon: 'account' })
    }
  }
  function page(href: string, title: string | undefined, icon: Reference['icon'], detail: string, symbol?: string) {
    if (!title || !(title.toLowerCase().includes(search) ||
      (icon === 'tasks' && /\d/.test(search) && detail.toLowerCase().startsWith(search)))) return
    pages.push({ title: title.replace(/\s+/g, ' '), href: '/os/' + href, icon, detail, symbol })
  }
  for (const item of data.dokumente) if (!blocked('dokumente', item.id, item.fassungen.length)) {
    page('wissen/' + item.id, item.fassungen.at(-1)?.titel, 'knowledge', 'Dokumentation')
  }
  for (const item of data.projekte) if (!blocked('projekte', item.id)) page('projekt/' + item.id, item.titel, 'projects', 'Projekt', item.symbol)
  for (const item of data.aufgaben) if (!blocked('aufgaben', item.id)) page('aufgabe/' + item.id, item.titel, 'tasks', taskLabel(item))
  for (const item of data.fragen) if (!blocked('fragen', item.id, item.verlauf.length)) {
    if (decisionOf(item)) page('entscheidung/' + item.id, item.titel, 'decision', 'Entscheidung')
    else page('frage/' + item.id, item.titel, 'discussions', isClosed(item) ? 'Abgeschlossen' : 'Offene Frage')
  }
  for (const item of data.feedback) if (!blocked('feedback', item.id)) page('feedback/' + item.id, item.titel, 'chat', 'Feedback')
  for (const item of data.teams) if (!blocked('teams', item.id)) page('teams/' + item.id, item.name, 'teams', 'Team')
  return [...pick(members, 5), ...pick(pages, 8)]
}
