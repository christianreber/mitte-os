/**
 * Addresses of the ported pages. The service, notifications, mails and MCP links still use the
 * German addresses of the previous interface. The service redirects between both, see
 * apps/staging/expo-web.mjs. Everything that is not listed keeps the previous interface.
 */
type Table = Record<string, string>
type Area = { path: string; pages?: Table; ids?: RegExp; prefixes?: Table }

const id = /^[A-Za-z0-9-]+$/
const areas: Record<string, Area> = {
  start: { path: 'home' },
  konto: { path: 'account' },
  abgeschlossen: { path: 'closed' },
  aufgaben: { path: 'tasks', pages: { meine: 'mine', mithelfen: 'help', offen: 'open', alle: 'all' } },
  aufgabe: { path: 'task', pages: { neu: 'new' }, ids: id },
  fragen: { path: 'questions', pages: { vorstellungen: 'introductions' } },
  frage: { path: 'question', pages: { neu: 'new' }, ids: id },
  nachrichten: { path: 'messages', pages: { neu: 'new' }, prefixes: { 'mitglied-': 'member-', 'gruppe-': 'group-', 'runde-': 'circle-' } },
  projekte: { path: 'projects' },
  projekt: { path: 'project', pages: { neu: 'new' }, ids: /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i },
  mitglieder: { path: 'members', ids: /^\d+$/ }
}
/** These areas have no page of their own without a second segment. */
const detailOnly = new Set(['aufgabe', 'frage', 'projekt'])
const queries: Table = { kommentar: 'comment', nachricht: 'message' }

const swap = (table: Table): Table => Object.fromEntries(Object.entries(table).map(([from, to]) => [to, from]))
const own = (table: Table | undefined, key: string) => table && Object.hasOwn(table, key) ? table[key] : undefined

function translateQuery(search: string, table: Table) {
  return search.replace(/([?&])([a-z]+)(?==)/g, (match, separator: string, key: string) => separator + (own(table, key) ?? key))
}

function translate(inside: string, toEnglish: boolean): string | null {
  const [, path = '', search = '', hash = ''] = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(inside) ?? []
  const [first = '', second, ...rest] = path.replace(/\/$/, '').split('/')
  const german = toEnglish ? first : Object.keys(areas).find(key => areas[key]!.path === first)
  if (!german || !Object.hasOwn(areas, german)) return null
  const area = areas[german]!
  const query = translateQuery(search, toEnglish ? queries : swap(queries)) + hash
  const start = toEnglish ? area.path : german
  if (german === 'projekt' && toEnglish && /[?&]classic=1(?:&|$)/.test(search)) return null
  if (rest.length) {
    // Keep creation from a decision and all other project tabs in the previous app.
    if (german !== 'projekt' || !area.ids?.test(second ?? '') || rest.length !== 1 || rest[0] !== (toEnglish ? 'bearbeiten' : 'edit')) return null
    return `${start}/${second}/${toEnglish ? 'edit' : 'bearbeiten'}${query}`
  }
  if (second === undefined) return detailOnly.has(german) ? null : start + query
  // Polls are still created with the form of the previous interface.
  if (german === 'frage' && /[?&]abstimmung=/.test(search)) return null
  const direction = (table: Table = {}) => toEnglish ? table : swap(table)
  const page = own(direction(area.pages), second)
  if (page) return `${start}/${page}${query}`
  const prefix = Object.keys(direction(area.prefixes)).find(entry => second.startsWith(entry) && second.length > entry.length)
  if (prefix) return `${start}/${direction(area.prefixes)[prefix]}${second.slice(prefix.length)}${query}`
  // A page name of the other language is no id.
  if (!area.ids?.test(second) || own(direction(swap(area.pages ?? {})), second)) return null
  return `${start}/${second}${query}`
}

/** `frage/1?kommentar=2` becomes `question/1?comment=2`. Returns null if the page is not ported. */
export const toCurrentRoute = (inside: string) => translate(inside, true)
/** The opposite direction, for browsers and apps that get the previous interface. */
export const toPreviousRoute = (inside: string) => translate(inside, false)
/** Also accepts addresses that are already English. */
export const currentRoute = (inside: string) => toCurrentRoute(inside) ?? (toPreviousRoute(inside) === null ? null : inside)
