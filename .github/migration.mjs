import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {appendFileSync, existsSync, readFileSync, writeFileSync} from 'node:fs'

const ordner = 'apps/staging/migrationen/'
const pruefung = 'Programm, Datenbank und Browser'
// Unsichtbare Zeichen könnten in der Vorschau etwas anderes zeigen, als die Datenbank ausführt.
const unsichtbar = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/

const git = (...args) => execFileSync('git', args, {encoding: 'utf8', maxBuffer: 8 * 1024 * 1024})

export function angaben(stand, migrationen) {
  if (!/^[0-9a-f]{40}$/.test(stand ?? '')) throw new Error('Den Commit mit allen 40 Zeichen angeben.')
  const namen = (migrationen ?? '').split(',')
  if (!namen.every(name => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)) || namen.some((name, i) => i && namen[i - 1] >= name)) {
    throw new Error('Die Dateinamen in Reihenfolge und nur mit Komma getrennt angeben.')
  }
  return namen
}

export function geprueft(laeufe) {
  return laeufe.some(lauf => lauf.name === pruefung && lauf.app?.slug === 'github-actions' &&
    lauf.status === 'completed' && lauf.conclusion === 'success')
}

// Aus dem angegebenen Commit stammt ausschließlich das SQL der genannten Dateien.
// Das Werkzeug mit dem Datenbankzugang kommt immer von main.
export function lesen(stand, name, aufruf = git) {
  const pfad = ordner + name
  if (!/^100644 blob /.test(aufruf('ls-tree', stand, '--', pfad))) throw new Error(name + ' fehlt im angegebenen Commit.')
  const sql = aufruf('show', stand + ':' + pfad)
  if (unsichtbar.test(sql)) throw new Error(name + ' enthält unsichtbare Zeichen.')
  return sql
}

export function vorschau(stand, dateien) {
  const text = wert => wert.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return ['## Migrationen für die gemeinsame Datenbank', '',
    'Stand `' + stand + '`. Erst nach der Freigabe erhält der nächste Schritt den Datenbankzugang.', '',
    ...dateien.flatMap(({name, sql}) => ['### ' + name, '',
      'SHA-256 `' + createHash('sha256').update(sql).digest('hex') + '`', '', '<pre>' + text(sql) + '</pre>', ''])].join('\n')
}

function start() {
  const {STAND: stand, MIGRATIONEN: liste, GITHUB_REPOSITORY: projekt} = process.env
  const namen = angaben(stand, liste)
  // Zweige aus fremden Kopien des Repositorys sind hier nicht enthalten.
  if (!git('branch', '--remotes', '--contains', stand).trim()) throw new Error('Der Commit gehört zu keinem Zweig dieses Repositorys.')
  const dateien = namen.map(name => ({name, sql: lesen(stand, name)}))
  for (const {name, sql} of dateien) {
    if (existsSync(ordner + name) && readFileSync(ordner + name, 'utf8') !== sql) throw new Error(name + ' weicht von main ab.')
  }
  if (process.argv[2] === '--vorschau') {
    const {check_runs: laeufe} = JSON.parse(execFileSync('gh', ['api',
      'repos/' + projekt + '/commits/' + stand + '/check-runs?per_page=100'], {encoding: 'utf8', timeout: 20000}))
    if (!geprueft(laeufe)) throw new Error('Für diesen Commit fehlt die erfolgreiche Datenbankprüfung.')
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, vorschau(stand, dateien))
  } else if (process.argv[2] === '--uebernehmen') {
    for (const {name, sql} of dateien) writeFileSync(ordner + name, sql)
  } else throw new Error('Bitte --vorschau oder --uebernehmen angeben.')
  console.log('Geprüft', namen.join(', '))
}

if (import.meta.main) start()
