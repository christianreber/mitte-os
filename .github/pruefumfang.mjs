import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {appendFileSync, readFileSync} from 'node:fs'

const projekt = 'christianreber/mitte-os'
const ablauf = '.github/workflows/pruefen.yml'
const pflicht = [
  'Programm, Datenbank und Browser',
  ...['macos-15', 'macos-15-intel'].map(system => 'Mac-App mit dem nächsten Web und Dienst (' + system + ')'),
  ...['windows-2025', 'windows-11-arm'].map(system => 'Windows-App und Installation auf ' + system)
]
const testdienst = 'Testversion veröffentlichen und vergleichen'

// Nur bekannte Pfade verkürzen die Prüfung. Keine Ausnahmen für neue Bereiche.
const klein = [
  /^(?:README|AGENTS|CONTRIBUTING|dokumentation\/[a-z-]+)\.md$/,
  /^apps\/[a-z]+\/README\.md$/,
  /^apps\/web\/(?:auswahl|befehle|beitraege|bildzeichen|dokumentation|gemeinsam|gestaltung|releaseplanung|start|verweise)\.css$/,
  /^apps\/web\/medien\/(?:favicon\.png|zeichen\.webp)$/,
  /^tests\/browser\.mjs$/
]
const standard = [
  /^apps\/web\/(?:arbeit|auswahl|bearbeiten|befehle|beitraege|bildzeichen|dokumentation|eingaben|feedback|gemeinsam|lesestand|navigation|releaseplanung|verweise)\.js$/,
  /^apps\/mcp\/(?:darstellung|lesen|schreiben)\.mjs$/,
  /^apps\/staging\/(?:posteingang|rueckblick|zeitangaben)\.mjs$/,
  /^tests\/(?:dialog|gemeinschaft|navigation\.test|kommentare\.test|mcp\.test|mcp\.staging|mcp-browser)\.mjs$/
]

export function umfang(dateien) {
  let stufe = 'klein'
  if (!dateien.length) return 'voll'
  for (const datei of dateien) {
    if (klein.some(muster => muster.test(datei))) continue
    if (!standard.some(muster => muster.test(datei))) return 'voll'
    stufe = 'standard'
  }
  return stufe
}

const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trimEnd()

export function nachweis(ereignis, ref, daten, eltern, stand) {
  const pr = daten.pull_request
  const [basis, quelle] = eltern
  if (eltern.length !== 2 || !basis || !quelle) return
  if (ereignis === 'pull_request') {
    if (pr?.base.ref !== 'main' || pr.head.ref !== 'staging' || pr.head.repo?.full_name !== projekt ||
        pr.base.sha !== basis || pr.head.sha !== quelle) return
  } else if (ereignis !== 'push' || daten.before !== basis || daten.forced) return
  if (ereignis === 'push' && ref === 'refs/heads/staging') {
    return {quelle, art: 'pull_request', beleg: 'Prüfvorschlag ' + basis + ' ' + stand}
  }
  if (ereignis === 'pull_request' || ref === 'refs/heads/main') {
    return {quelle, art: 'push', beleg: 'Testzweig ' + stand}
  }
}

function github(pfad) {
  return JSON.parse(execFileSync('gh', ['api', 'repos/' + projekt + '/actions/' + pfad],
    {encoding: 'utf8', timeout: 12000, stdio: ['ignore', 'pipe', 'ignore']}))
}

// Die Kennung bezieht sich auf den tatsächlich geprüften Merge, einschließlich
// Website, Prüfanleitung und der dabei verfügbaren Desktop-Versionen.
export async function bestaetigt({quelle, art, beleg}, abrufen = github) {
  const antwort = await abrufen('workflows/pruefen.yml/runs?event=' + art + '&head_sha=' + quelle + '&per_page=1')
  const lauf = antwort.workflow_runs[0]
  const alter = Date.now() - Date.parse(lauf?.created_at)
  if (lauf?.event !== art || lauf.path !== ablauf || lauf.head_sha !== quelle ||
      lauf.head_repository?.full_name !== projekt || lauf.status !== 'completed' || lauf.conclusion !== 'success' ||
      !(alter >= 0 && alter < 24 * 3600000) || (art === 'push' && lauf.head_branch !== 'staging') ||
      (art === 'workflow_dispatch' && lauf.head_branch !== 'main')) return
  const {jobs} = await abrufen('runs/' + lauf.id + '/jobs?filter=latest')
  const erfolgreich = name => jobs.some(job => job.name === name && job.conclusion === 'success')
  const zeugnis = jobs.find(job => job.name === 'Prüfumfang bestimmen' && job.conclusion === 'success')
  if (pflicht.every(erfolgreich) && (art !== 'push' || erfolgreich(testdienst)) &&
      zeugnis?.steps.some(schritt => schritt.name === beleg && schritt.conclusion === 'success')) return lauf.id
}

async function freigabe(stand) {
  const quelle = git('rev-parse', 'HEAD')
  const lauf = await bestaetigt({quelle, art: 'workflow_dispatch', beleg: 'Freigabe ' + stand})
  const main = execFileSync('gh', ['api', 'repos/' + projekt + '/git/ref/heads/main', '--jq', '.object.sha'],
    {encoding: 'utf8', timeout: 12000}).trim()
  if (!lauf || main !== quelle || git('status', '--porcelain', '--untracked-files=no')) {
    throw new Error('Der saubere Stand von main braucht eine aktuelle vollständige Freigabeprüfung.')
  }
  console.log('Vollständig geprüft auf https://github.com/' + projekt + '/actions/runs/' + lauf)
}

async function planen() {
  const {GITHUB_EVENT_NAME: ereignis, GITHUB_REF: ref, GITHUB_EVENT_PATH: pfad} = process.env
  const baum = git('rev-parse', 'HEAD^{tree}')
  const marken = git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/tags/mac-v*', 'refs/tags/windows-v*')
  const stand = baum + ' ' + createHash('sha256').update(marken).digest('hex')
  if (process.argv[2] === '--freigabe') return freigabe(stand)
  const daten = JSON.parse(readFileSync(pfad))
  const basis = daten.pull_request?.base.sha ?? daten.before
  let stufe = 'voll'
  let lauf
  const normal = ereignis === 'pull_request' || (ereignis === 'push' && ['refs/heads/staging', 'refs/heads/main'].includes(ref))
  if (normal && /^[0-9a-f]{40}$/.test(basis) && !daten.forced && !daten.created) {
    try {
      git('merge-base', '--is-ancestor', basis, 'HEAD')
      const pfade = git('diff', '--name-only', '--no-renames', '-z', basis, 'HEAD', '--')
      stufe = umfang(pfade.split('\0').filter(Boolean))
      const eltern = git('show', '-s', '--format=%P', 'HEAD').split(' ')
      const ziel = nachweis(ereignis, ref, daten, eltern, stufe + ' ' + stand)
      if (ziel && process.env.GITHUB_REPOSITORY === projekt &&
          (ziel.art !== 'push' || (git('rev-parse', 'origin/staging') === ziel.quelle &&
            git('rev-parse', ziel.quelle + '^{tree}') === baum))) {
        lauf = await bestaetigt(ziel)
      }
    } catch {
      console.log('Kein verlässlicher Vergleich möglich. Alle Tests laufen erneut.')
      stufe = 'voll'
    }
  }
  const plan = lauf ? 'uebernahme' : stufe
  const hinweis = lauf ? 'Identischer Stand aus https://github.com/' + projekt + '/actions/runs/' + lauf : 'Prüfumfang ' + plan
  console.log(hinweis)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, hinweis + '\n')
  appendFileSync(process.env.GITHUB_OUTPUT, 'plan=' + plan + '\nstufe=' + stufe + '\nstand=' + stand + '\nlauf=' + (lauf ?? '') + '\n')
}

if (import.meta.main) await planen()
