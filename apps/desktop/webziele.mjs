// Nur veröffentlichte Inhaltsseiten. Anmeldung, Download, MCP und persönliche
// Bestätigungslinks bleiben im Browser. Dieselbe Auswahl gilt für beide Systeme.
const listen = ['termine', 'fragen', 'aufgaben', 'aufgaben/roadmap', 'wissen', 'nachrichten',
  'abstimmungen', 'projekte', 'teams', 'mitglieder', 'posteingang', 'entscheidungen', 'feedback']
const inhalte = ['termine', 'konferenz', 'frage', 'aufgabe', 'wissen', 'projekt', 'teams',
  'mitglieder', 'entscheidung', 'feedback', 'aufgaben/roadmap']
export const pfade = [...listen, ...inhalte.map(art => art + '/*')].map(teil => '/os/' + teil)
// Bewerbungsentwürfe aus beiden MCP-Zugängen werden persönlich im Browser bestätigt.
const bewerbungen = '/os/mitglieder/bewerbungen'
export const browserpfade = [bewerbungen, bewerbungen + '/*']

const id = '[a-zA-Z0-9_-]+'
const einzelnerInhalt = new RegExp('^/os/(?:' + inhalte.join('|') + ')/' + id + '$')
const raum = /^\/os\/konferenz\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

// Bei ausdrücklicher Browserwahl darf das System den Raum nicht erneut an
// die App übergeben. Lokale Testdienste haben keine Domainzuordnung.
export function browserziel(adresse) {
  const url = URL.parse(adresse)
  if (url?.origin !== 'https://mitte.de' || !raum.test(url.pathname)) return adresse
  return url.origin + '/os/im-browser' + url.pathname.slice(3)
}

export function webziel(adresse, ort) {
  if (typeof adresse !== 'string' || adresse.length > 4096 ||
      !adresse.startsWith('https://mitte.de/os/') || /[\\\s\x00-\x1f]/.test(adresse)) return
  const url = URL.parse(adresse)
  if (!url || url.href !== adresse) return
  const pfad = url.pathname
  if (pfad === bewerbungen || pfad.startsWith(bewerbungen + '/')) return
  if (pfad.startsWith('/os/konferenz/')) return raum.test(pfad) ? ort + pfad : undefined
  if (!listen.includes(pfad.slice(4)) && !einzelnerInhalt.test(pfad) &&
      !/^\/os\/wissen\/[\w-]+\/(?:kommentare|historie|v[1-9]\d*)$/.test(pfad)) return
  // Nur bekannte Sprungziele mitnehmen. Keine fremden Parameter oder Anmeldedaten.
  const ziel = new URL(pfad, ort)
  for (const [name, wert] of url.searchParams) {
    if ((name === 'kommentar' && /^[1-9]\d{0,8}$/.test(wert)) ||
        (name === 'nachricht' && pfad === '/os/nachrichten' && /^[\w-]{1,80}$/.test(wert))) {
      ziel.searchParams.set(name, wert)
    }
  }
  return ziel.href
}
