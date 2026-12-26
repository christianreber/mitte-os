import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bestaetigt, nachweis, umfang} from '../.github/pruefumfang.mjs'

const projekt = {full_name: 'christianreber/mitte-os'}
const pr = {base: {ref: 'main', sha: 'a'}, head: {ref: 'staging', sha: 'b', repo: projekt}}
const ziel = {quelle: 'b', art: 'push', beleg: 'Testzweig klein baum marken'}

test('Bekannte Pfade verkürzen nur gemeinsam den Prüfumfang', () => {
  const schrift = ['AGENTS.md', 'CONTRIBUTING.md', 'apps/web/gestaltung.css', 'apps/web/releaseplanung.css', 'tests/browser.mjs']
  assert.equal(umfang(schrift), 'klein')
  assert.equal(umfang(['apps/web/medien/favicon.png']), 'klein')
  for (const datei of ['apps/web/beitraege.js', 'apps/mcp/lesen.mjs', 'apps/web/arbeit.js']) {
    assert.equal(umfang([...schrift, datei]), 'standard')
  }
  assert.equal(umfang([]), 'voll')
  for (const datei of ['apps/web/passkey.js', 'apps/desktop/menue.cjs', 'apps/staging/schema.sql', 'apps/mcp/anmeldung.mjs',
    'apps/staging/migrationen/004.sql', 'package-lock.json', '.github/workflows/pruefen.yml', 'quellen/mitte.de',
    'apps/web/neuerungen.js', 'apps/web/konto.css', 'tests/schutz.test.mjs', 'anders/neu.css', 'thema\nREADME.md']) {
    assert.equal(umfang(['apps/web/arbeit.js', datei, ...schrift]), 'voll', datei)
  }
})

test('Nur die genaue Übernahme zwischen den vorgesehenen Zweigen darf einen Nachweis suchen', () => {
  const vorschlag = antrag => nachweis('pull_request', '', {pull_request: antrag}, ['a', 'b'], 'klein baum marken')
  assert.deepEqual(vorschlag(pr), ziel)
  for (const abweichung of [{ref: 'anderer'}, {sha: 'c'}, {repo: {full_name: 'fremd/mitte-os'}}]) {
    assert.equal(vorschlag({...pr, head: {...pr.head, ...abweichung}}), undefined)
  }
  const zielzweig = (ref, eltern, before = 'a') => nachweis('push', 'refs/heads/' + ref, {before}, eltern, 'klein baum marken')
  assert.deepEqual(zielzweig('main', ['a', 'b']), ziel)
  assert.deepEqual(zielzweig('staging', ['a', 'b']), {art: 'pull_request', quelle: 'b', beleg: 'Prüfvorschlag a klein baum marken'})
  assert.equal(zielzweig('staging', ['a', 'b'], 'anderer'), undefined)
  assert.equal(zielzweig('main', ['a']), undefined)
  assert.equal(zielzweig('windows-testversion', ['a', 'b']), undefined)
  for (const art of ['schedule', 'workflow_dispatch', 'release']) {
    assert.equal(nachweis(art, 'refs/heads/main', {before: 'a'}, ['a', 'b'], 'baum'), undefined)
  }
})

const namen = ['Programm, Datenbank und Browser', 'Mac-App mit dem nächsten Web und Dienst (macos-15)',
  'Mac-App mit dem nächsten Web und Dienst (macos-15-intel)', 'Windows-App und Installation auf windows-2025',
  'Windows-App und Installation auf windows-11-arm', 'Testversion veröffentlichen und vergleichen']

test('Nur ein aktueller Erfolg aller Pflichtprüfungen für den genauen Stand zählt', async () => {
  const lauf = {id: 42, event: 'push', path: '.github/workflows/pruefen.yml', head_sha: 'b', head_repository: projekt,
    status: 'completed', conclusion: 'success', created_at: new Date().toISOString(), head_branch: 'staging'}
  const jobs = namen.map(name => ({name, conclusion: 'success'}))
  const pruefen = (anders = {}, liste = jobs, beleg = ziel.beleg, vorgabe = ziel) =>
    bestaetigt(vorgabe, pfad => pfad.startsWith('workflows/') ? {workflow_runs: [{...lauf, ...anders}]} :
      {jobs: [...liste, {name: 'Prüfumfang bestimmen', conclusion: 'success', steps: [{name: beleg, conclusion: 'success'}]}]})
  assert.equal(await pruefen(), 42)
  for (const anders of [{head_repository: null}, {head_branch: 'main'}, {head_sha: 'c'}, {path: 'anderer'},
    {event: 'pull_request'}, {conclusion: 'failure'}, {status: 'in_progress'}, {created_at: '2001-01-01'}]) {
    assert.equal(await pruefen(anders), undefined)
  }
  for (const job of jobs) {
    assert.equal(await pruefen({}, jobs.filter(eintrag => eintrag !== job)), undefined)
    assert.equal(await pruefen({}, jobs.map(eintrag => eintrag === job ? {...job, conclusion: 'skipped'} : eintrag)), undefined)
  }
  for (const falsch of ['Testzweig voll baum marken', 'Testzweig klein anders marken', 'Testzweig klein baum neu']) {
    assert.equal(await pruefen({}, jobs, falsch), undefined)
  }
  const vorlage = nachweis('push', 'refs/heads/staging', {before: 'a'}, ['a', 'b'], 'klein baum marken')
  assert.equal(await pruefen({event: 'pull_request', head_branch: 'arbeit'}, jobs.slice(0, 5), vorlage.beleg, vorlage), 42)
  assert.equal(await pruefen({event: 'workflow_dispatch', head_branch: 'main'}, jobs.slice(0, 5),
    'Freigabe baum marken', {quelle: 'b', art: 'workflow_dispatch', beleg: 'Freigabe baum marken'}), 42)
})

test('Nachtlauf und manuelle Prüfung sind eingerichtet, beide Installationsschritte bleiben gekoppelt', () => {
  const text = readFileSync(new URL('../.github/workflows/pruefen.yml', import.meta.url), 'utf8')
  assert.match(text, /schedule:\s+- cron: '\d+ \d+ \* \* \*'/)
  assert.match(text, /workflow_dispatch:/)
  assert.equal(text.match(/if: needs\.umfang\.outputs\.plan == 'voll'/g)?.length, 2)
  assert.match(text, /needs: \[pruefen, macos, windows\]/)
})
