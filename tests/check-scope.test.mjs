import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {confirmed, proof, scope} from '../.github/check-scope.mjs'

const project = {full_name: 'christianreber/mitte-os'}
const pr = {base: {ref: 'main', sha: 'a'}, head: {ref: 'staging', sha: 'b', repo: project}}
const target = {quelle: 'b', art: 'push', beleg: 'Testzweig klein baum marken'}

test('Known paths only reduce the check scope together', () => {
  const font = ['AGENTS.md', 'CONTRIBUTING.md', 'apps/web/base.css', 'apps/web/release-planning.css', 'apps/web/events.css', 'tests/browser.mjs']
  assert.equal(scope(font), 'klein')
  assert.equal(scope(['apps/web/media/favicon.png']), 'klein')
  for (const file of ['apps/web/posts.js', 'apps/mcp/read.mjs', 'apps/web/work.js', 'apps/web/events.js',
    'tests/events-browser.mjs', 'tests/roadmap-preview.mjs']) {
    assert.equal(scope([...font, file]), 'standard')
  }
  assert.equal(scope([]), 'voll')
  for (const file of ['apps/web/passkey.js', 'apps/desktop/menu.cjs', 'apps/staging/schema.sql', 'apps/mcp/sign-in.mjs',
    'apps/staging/migrations/004.sql', 'package-lock.json', '.github/workflows/checks.yml', 'sources/mitte.de',
    'apps/web/release-notes.js', 'apps/web/account.css', 'apps/staging/service.mjs', 'apps/api/service.mjs',
    'tests/protection.test.mjs', 'anders/neu.css', 'thema\nREADME.md']) {
    assert.equal(scope(['apps/web/work.js', file, ...font]), 'voll', file)
  }
})

test('Only the exact promotion between the intended branches may look for proof', () => {
  const suggestion = application => proof('pull_request', '', {pull_request: application}, ['a', 'b'], 'klein baum marken')
  assert.deepEqual(suggestion(pr), target)
  for (const deviation of [{ref: 'anderer'}, {sha: 'c'}, {repo: {full_name: 'fremd/mitte-os'}}]) {
    assert.equal(suggestion({...pr, head: {...pr.head, ...deviation}}), undefined)
  }
  const targetBranch = (ref, parent, before = 'a') => proof('push', 'refs/heads/' + ref, {before}, parent, 'klein baum marken')
  assert.deepEqual(targetBranch('main', ['a', 'b']), target)
  assert.deepEqual(targetBranch('staging', ['a', 'b']), {art: 'pull_request', quelle: 'b', beleg: 'Prüfvorschlag a klein baum marken'})
  assert.equal(targetBranch('staging', ['a', 'b'], 'anderer'), undefined)
  assert.equal(targetBranch('main', ['a']), undefined)
  assert.equal(targetBranch('windows-testversion', ['a', 'b']), undefined)
  for (const kind of ['schedule', 'workflow_dispatch', 'release']) {
    assert.equal(proof(kind, 'refs/heads/main', {before: 'a'}, ['a', 'b'], 'baum'), undefined)
  }
})

const names = ['Programm, Datenbank und Browser', 'Mac-App mit dem nächsten Web und Dienst (macos-15)',
  'Mac-App mit dem nächsten Web und Dienst (macos-15-intel)', 'Windows-App und Installation auf windows-2025',
  'Windows-App und Installation auf windows-11-arm', 'Testversion veröffentlichen und vergleichen']

test('Only a current success of all required checks for the exact state counts', async () => {
  const run = {id: 42, event: 'push', path: '.github/workflows/checks.yml', head_sha: 'b', head_repository: project,
    status: 'completed', conclusion: 'success', created_at: new Date().toISOString(), head_branch: 'staging'}
  const jobs = names.map(name => ({name, conclusion: 'success'}))
  const check = (different = {}, list = jobs, receipt = target.beleg, preset = target) =>
    confirmed(preset, path => path.startsWith('workflows/') ? {workflow_runs: [{...run, ...different}]} :
      {jobs: [...list, {name: 'Prüfumfang bestimmen', conclusion: 'success', steps: [{name: receipt, conclusion: 'success'}]}]})
  assert.equal(await check(), 42)
  for (const different of [{head_repository: null}, {head_branch: 'main'}, {head_sha: 'c'}, {path: 'anderer'},
    {event: 'pull_request'}, {conclusion: 'failure'}, {status: 'in_progress'}, {created_at: '2001-01-01'}]) {
    assert.equal(await check(different), undefined)
  }
  for (const job of jobs) {
    assert.equal(await check({}, jobs.filter(entry => entry !== job)), undefined)
    assert.equal(await check({}, jobs.map(entry => entry === job ? {...job, conclusion: 'skipped'} : entry)), undefined)
  }
  for (const wrong of ['Testzweig voll baum marken', 'Testzweig klein anders marken', 'Testzweig klein baum neu']) {
    assert.equal(await check({}, jobs, wrong), undefined)
  }
  const template = proof('push', 'refs/heads/staging', {before: 'a'}, ['a', 'b'], 'klein baum marken')
  assert.equal(await check({event: 'pull_request', head_branch: 'arbeit'}, jobs.slice(0, 5), template.beleg, template), 42)
  assert.equal(await check({event: 'workflow_dispatch', head_branch: 'main'}, jobs.slice(0, 5),
    'Freigabe baum marken', {quelle: 'b', art: 'workflow_dispatch', beleg: 'Freigabe baum marken'}), 42)
})

test('Nightly run and manual check are set up, both installation steps stay coupled', () => {
  const text = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8')
  assert.match(text, /schedule:\s+- cron: '\d+ \d+ \* \* \*'/)
  assert.match(text, /workflow_dispatch:/)
  assert.equal(text.match(/if: needs\.scope\.outputs\.plan == 'voll'/g)?.length, 2)
  assert.match(text, /needs: \[checks, macos, windows\]/)
})
