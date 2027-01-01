/**
 * One reversible map for Expo Router, OS links, and rollback to the classic web app.
 * Keep the two namespaces distinct: identical addresses would redirect to themselves
 * on deployments without the web export.
 */
const segments = {
  id: '(?!neu(?:/|$)|new(?:/|$))[A-Za-z0-9-]+',
  project: '[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}',
  number: '[0-9]+',
  name: '[^/?#]+'
}
type Pair = [previous: string, current: string]
const paths: Pair[] = [
  ['start', 'home'], ['suche', 'search'], ['posteingang', 'inbox'], ['posteingang/ungelesen', 'inbox/unread'],
  ['konto', 'account'], ['konto/profil', 'account/profile'], ['konto/sicherheit', 'account/security'],
  ['konto/benachrichtigungen', 'account/notifications'], ['konto/verwaltung', 'account/admin'],
  ['konto/mitglieder', 'account/members'], ['konto/pruefen/:number', 'account/review/:number'],
  ['konto/freigabe/:number', 'account/approval/:number'],
  ['aufgaben', 'tasks'], ['aufgaben/meine', 'tasks/mine'], ['aufgaben/mithelfen', 'tasks/help'],
  ['aufgaben/offen', 'tasks/open'], ['aufgaben/alle', 'tasks/all'], ['aufgaben/arbeit', 'tasks/in-progress'],
  ['aufgaben/fertig', 'tasks/done'], ['aufgaben/abgelehnt', 'tasks/rejected'],
  ['aufgaben/erstellt/:number', 'tasks/created/:number'], ['aufgaben/roadmap', 'tasks/roadmap'],
  ['aufgaben/roadmap/:project', 'tasks/roadmap/:project'],
  ['aufgabe/neu', 'task/new'], ['aufgabe/neu/aus-:id', 'task/new/from-:id'], ['aufgabe/neu/:project', 'task/new/:project'],
  ['aufgabe/:id', 'task/:id'], ['aufgabe/:id/bearbeiten', 'task/:id/edit'],
  ['fragen/vorstellungen', 'questions/introductions'], ['fragen/erstellt/:number', 'questions/created/:number'],
  ['frage/neu', 'question/new'], ['frage/neu/vorstellungen', 'question/new/introductions'],
  ['frage/neu/allgemein', 'question/new/general'], ['frage/neu/:project', 'question/new/:project'],
  ['frage/:id', 'question/:id'], ['frage/:id/bearbeiten', 'question/:id/edit'],
  ['frage/:id/vorstellungen', 'question/:id/introductions'], ['frage/:id/allgemein', 'question/:id/general'],
  ['frage/:id/:project', 'question/:id/:project'],
  ['abstimmungen', 'polls'], ['abstimmungen/beendet', 'polls/ended'],
  ['entscheidung/:id', 'decision/:id'], ['beschluss/:id', 'resolution/:id'],
  ['nachrichten', 'messages'], ['nachrichten/neu', 'messages/new'],
  ['nachrichten/mitglied-:name', 'messages/member-:name'], ['nachrichten/gruppe-:id', 'messages/group-:id'],
  ['nachrichten/runde-:id', 'messages/circle-:id'],
  ['projekte', 'projects'], ['projekt/neu', 'project/new'], ['projekt/neu/:id', 'project/new/:id'],
  ['projekt/:project', 'project/:project'], ['projekt/:project/bearbeiten', 'project/:project/edit'],
  ['projekt/:project/arbeit', 'project/:project/tasks'], ['projekt/:project/fragen', 'project/:project/questions'],
  ['projekt/:project/entscheidungen', 'project/:project/decisions'],
  ['teams', 'team'], ['teams/neu', 'team/new'], ['teams/:id', 'team/:id'], ['teams/:id/bearbeiten', 'team/:id/edit'],
  ['mitglieder', 'members'], ['mitglieder/einladen', 'members/invite'], ['mitglieder/:number', 'members/:number'],
  ['mitglieder/bewerbungen', 'applications'], ['mitglieder/bewerbungen/neu', 'applications/new'],
  ['mitglieder/bewerbungen/:number', 'applications/:number'],
  ['termine', 'events'], ['termine/archiv', 'events/archive'], ['termine/:id', 'events/:id'],
  ['wissen', 'library'], ['wissen/neu', 'library/new'], ['wissen/:id', 'library/:id'],
  ['wissen/:id/kommentare', 'library/:id/comments'], ['wissen/:id/bearbeiten', 'library/:id/edit'],
  ['wissen/:id/historie', 'library/:id/history'], ['wissen/:id/v:number', 'library/:id/v:number'],
  ['feedback', 'support'], ['feedback/neu', 'support/new'], ['feedback/erledigt', 'support/closed'],
  ['feedback/:id', 'support/:id'], ['neuigkeiten', 'updates'], ['info', 'about']
]
const filters: Pair[] = [['fragen', 'questions'], ['gespeichert', 'saved'], ['abgeschlossen', 'closed'], ['entscheidungen', 'decisions']]
for (const [previous, current] of filters) {
  paths.push([previous, current], [previous + '/allgemein', current + '/general'], [previous + '/:project', current + '/:project'])
}

const queries: Pair[] = [['kommentar', 'comment'], ['nachricht', 'message'], ['abstimmung', 'poll']]
const bookmarks = new Map([
  ['roadmap', 'aufgaben/roadmap'], ['aufgaben/frei', 'aufgaben'], ['agenten', 'aufgaben'], ['konto/ort', 'konto/profil']
])
function compile(reverse: boolean) {
  const rules = new Map<string, { pattern: RegExp; target: string }[]>()
  const labels = new Map(queries.map(([a, b]) => reverse ? [b, a] : [a, b]))
  for (const [previous, current] of paths) {
    const [path, target] = reverse ? [current, previous] : [previous, current]
    const area = path.split('/')[0]!
    const pattern = new RegExp('^' + path.replace(/:(\w+)/g, (_, key: keyof typeof segments) => '(' + segments[key] + ')') + '$')
    if (!rules.has(area)) rules.set(area, [])
    rules.get(area)!.push({ pattern, target })
  }
  return (inside: string): string | null => {
    const [, raw = '', search = '', hash = ''] = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(inside) ?? []
    if (!reverse && /[?&]classic=1(?:&|$)/.test(search)) return null
    const clean = raw.replace(/\/$/, '')
    const path = reverse ? clean : bookmarks.get(clean) ?? clean
    for (const { pattern, target } of rules.get(path.split('/')[0]!) ?? []) {
      const match = pattern.exec(path)
      if (!match) continue
      let index = 0
      const query = search.replace(/([?&])([a-z]+)(?==)/g, (original, separator, key) =>
        labels.has(key) ? separator + labels.get(key) : original)
      return target.replace(/:\w+/g, () => match[++index]!) + query + hash
    }
    return null
  }
}
export const toCurrentRoute = compile(false)
export const toPreviousRoute = compile(true)
export const currentRoute = (inside: string) => toCurrentRoute(inside) ?? (toPreviousRoute(inside) === null ? null : inside)
