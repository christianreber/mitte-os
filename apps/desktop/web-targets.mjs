// Only published content pages. Login, download, MCP, and personal confirmation
// links stay in the browser. The same selection applies to both systems.
const lists = ['termine', 'fragen', 'aufgaben', 'aufgaben/roadmap', 'wissen', 'nachrichten',
  'abstimmungen', 'projekte', 'teams', 'mitglieder', 'posteingang', 'entscheidungen', 'feedback']
const contents = ['termine', 'konferenz', 'frage', 'aufgabe', 'wissen', 'projekt', 'teams',
  'mitglieder', 'entscheidung', 'feedback', 'aufgaben/roadmap']
export const paths = [...lists, ...contents.map(kind => kind + '/*')].map(part => '/os/' + part)
// Application drafts from both MCP connections are confirmed personally in the
// browser.
const applications = '/os/mitglieder/bewerbungen'
export const browserPaths = [applications, applications + '/*']

const id = '[a-zA-Z0-9_-]+'
const singleContent = new RegExp('^/os/(?:' + contents.join('|') + ')/' + id + '$')
const room = /^\/os\/konferenz\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

// When the browser is explicitly chosen, the system must not hand the
// room back to the app. Local test services have no domain association.
export function browserTarget(address) {
  const url = URL.parse(address)
  if (url?.origin !== 'https://mitte.de' || !room.test(url.pathname)) return address
  return url.origin + '/os/im-browser' + url.pathname.slice(3)
}

export function webTarget(address, place) {
  if (typeof address !== 'string' || address.length > 4096 ||
      !address.startsWith('https://mitte.de/os/') || /[\\\s\x00-\x1f]/.test(address)) return
  const url = URL.parse(address)
  if (!url || url.href !== address) return
  const path = url.pathname
  if (path === applications || path.startsWith(applications + '/')) return
  if (path.startsWith('/os/konferenz/')) return room.test(path) ? place + path : undefined
  if (!lists.includes(path.slice(4)) && !singleContent.test(path) &&
      !/^\/os\/wissen\/[\w-]+\/(?:kommentare|historie|v[1-9]\d*)$/.test(path)) return
  // Only carry over known jump targets. No foreign parameters or login data.
  const target = new URL(path, place)
  for (const [name, value] of url.searchParams) {
    if ((name === 'kommentar' && /^[1-9]\d{0,8}$/.test(value)) ||
        (name === 'nachricht' && path === '/os/nachrichten' && /^[\w-]{1,80}$/.test(value))) {
      target.searchParams.set(name, value)
    }
  }
  return target.href
}
