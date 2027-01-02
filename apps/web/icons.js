// The Hugeicons glyphs are bundled in one local SVG file.
function icon(id, measure = 22, project=false) {
  return `<svg ${project?`data-projektsymbol="${id}" `:''}class="motiv-${id}" aria-hidden="true" width="${measure}" height="${measure}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><use href="/os/icons/hugeicons.svg#${id}"/></svg>`
}

const projectMotifs = new Map([
  ['agenten', 'vergleich'], ['werkstatt', 'maske'],
  ['zugang', 'zugang'], ['finanzen', 'finanzen']
])
const teamMotifs = new Map([
  ['produkt', 'produkt'], ['technik', 'code'], ['forschung', 'forschung']
])

const projectIcons = new Map([
  ['projekte','Ordner'], ['maske','Oberfläche'], ['code','Entwicklung'], ['produkt','Idee'],
  ['forschung','Forschung'], ['vergleich','Diagramm'], ['daten','Datenbank'], ['wolke','Cloud'],
  ['buch','Wissen'], ['diskussion','Diskussion'], ['teams','Gemeinschaft'], ['zugang','Sicherheit'],
  ['finanzen','Finanzen'], ['ort','Ort'], ['post','Post'], ['einstellungen','Einstellungen']
])
function projectMotif(p) {
  return projectIcons.has(p?.symbol)?p.symbol:projectMotifs.get(p?.id)||'projekte'
}
const sign = (project, measure = 20) => icon(projectMotif(project), measure, true)
const teamImage = (team, measure = 20) => icon(teamMotifs.get(team?.id) || 'teams', measure)
