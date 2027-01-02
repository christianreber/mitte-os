import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {confirmed, proof, scope, selectChecks, workflowOutputs} from '../.github/check-scope.mjs'

const project = {full_name: 'christianreber/mitte-os'}
const pr = {base: {ref: 'main', sha: 'a'}, head: {ref: 'staging', sha: 'b', repo: project}}
const target = {source: 'b', kind: 'push', receipt: 'Testzweig klein tree tags'}

test('Known paths only reduce the check scope together', () => {
  const font = ['AGENTS.md', 'CONTRIBUTING.md', 'apps/web/base.css', 'apps/web/release-planning.css', 'apps/web/events.css', 'tests/browser.mjs']
  assert.equal(scope(font), 'small')
  assert.equal(scope(['apps/web/media/favicon.png']), 'small')
  for (const file of ['apps/web/posts.js', 'apps/mcp/read.mjs', 'apps/web/work.js', 'apps/web/events.js',
    'tests/events-browser.mjs', 'tests/roadmap-preview.mjs']) {
    assert.equal(scope([...font, file]), 'standard')
  }
  assert.equal(scope([]), 'full')
  for (const file of ['apps/web/passkey.js', 'apps/desktop/menu.cjs', 'apps/staging/schema.sql', 'apps/mcp/sign-in.mjs',
    'apps/staging/migrations/004.sql', 'package-lock.json', '.github/workflows/checks.yml', 'sources/mitte.de',
    'apps/web/release-notes.js', 'apps/web/account.css', 'apps/staging/service.mjs', 'apps/api/service.mjs',
    'tests/protection.test.mjs', 'other/new.css', 'subject\nREADME.md']) {
    assert.equal(scope(['apps/web/work.js', file, ...font]), 'full', file)
  }
})

test('Only the exact promotion between the intended branches may look for proof', () => {
  const suggestion = application => proof('pull_request', '', {pull_request: application}, ['a', 'b'], 'klein tree tags')
  assert.deepEqual(suggestion(pr), target)
  for (const deviation of [{ref: 'other'}, {sha: 'c'}, {repo: {full_name: 'fork/mitte-os'}}]) {
    assert.equal(suggestion({...pr, head: {...pr.head, ...deviation}}), undefined)
  }
  const targetBranch = (ref, parent, before = 'a') => proof('push', 'refs/heads/' + ref, {before}, parent, 'klein tree tags')
  assert.deepEqual(targetBranch('main', ['a', 'b']), target)
  assert.deepEqual(targetBranch('staging', ['a', 'b']), {kind: 'pull_request', source: 'b', receipt: 'Prüfvorschlag a klein tree tags'})
  assert.equal(targetBranch('staging', ['a', 'b'], 'other'), undefined)
  assert.equal(targetBranch('main', ['a']), undefined)
  assert.equal(targetBranch('windows-testversion', ['a', 'b']), undefined)
  for (const kind of ['schedule', 'workflow_dispatch', 'release']) {
    assert.equal(proof(kind, 'refs/heads/main', {before: 'a'}, ['a', 'b'], 'tree'), undefined)
  }
})

const names = ['Programm, Datenbank und Browser', 'Mac-App mit dem nächsten Web und Dienst (macos-15)',
  'Mac-App mit dem nächsten Web und Dienst (macos-15-intel)', 'Windows-App und Installation auf windows-2025',
  'Windows-App und Installation auf windows-11-arm', 'Testversion veröffentlichen und vergleichen']

test('Only a current success of all required checks for the exact state counts', async () => {
  const run = {id: 42, event: 'push', path: '.github/workflows/checks.yml', head_sha: 'b', head_repository: project,
    status: 'completed', conclusion: 'success', created_at: new Date().toISOString(), head_branch: 'staging'}
  const jobs = names.map(name => ({name, conclusion: 'success'}))
  const check = (different = {}, list = jobs, receipt = target.receipt, preset = target) =>
    confirmed(preset, path => path.startsWith('workflows/') ? {workflow_runs: [{...run, ...different}]} :
      {jobs: [...list, {name: 'Prüfumfang bestimmen', conclusion: 'success', steps: [{name: receipt, conclusion: 'success'}]}]})
  assert.equal(await check(), 42)
  for (const different of [{head_repository: null}, {head_branch: 'main'}, {head_sha: 'c'}, {path: 'other'},
    {event: 'pull_request'}, {conclusion: 'failure'}, {status: 'in_progress'}, {created_at: '2001-01-01'}]) {
    assert.equal(await check(different), undefined)
  }
  for (const job of jobs) {
    assert.equal(await check({}, jobs.filter(entry => entry !== job)), undefined)
    assert.equal(await check({}, jobs.map(entry => entry === job ? {...job, conclusion: 'skipped'} : entry)), undefined)
  }
  for (const wrong of ['Testzweig voll tree tags', 'Testzweig klein other tags', 'Testzweig klein tree new']) {
    assert.equal(await check({}, jobs, wrong), undefined)
  }
  const template = proof('push', 'refs/heads/staging', {before: 'a'}, ['a', 'b'], 'klein tree tags')
  assert.equal(await check({event: 'pull_request', head_branch: 'work'}, jobs.slice(0, 5), template.receipt, template), 42)
  assert.equal(await check({event: 'workflow_dispatch', head_branch: 'main'}, jobs.slice(0, 5),
    'Freigabe tree tags', {source: 'b', kind: 'workflow_dispatch', receipt: 'Freigabe tree tags'}), 42)
})

test('English plans retain the exact promotion markers and desktop scope', () => {
  const workflow = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8')
  assert.ok(workflow.includes('MITTE_PRUEFUMFANG: ${{ needs.scope.outputs.proof_level }}'))
  for (const [level, marker] of [['small', 'klein'], ['standard', 'standard'], ['full', 'voll']]) {
    const outputs = workflowOutputs(level, 'tree tags')
    assert.deepEqual(outputs, {plan: level, proof_level: marker, state: 'tree tags', run_id: ''})
    assert.deepEqual(workflowOutputs(level, 'tree tags', 42), {...outputs, plan: 'reuse', run_id: 42})
    const rendered = workflow.replace('${{ github.event.pull_request.base.sha }}', 'a')
      .replaceAll(/\$\{\{ steps\.selection\.outputs\.(\w+) \}\}/g, (_, key) => outputs[key])
    assert.ok(rendered.includes('name: Prüfvorschlag a ' + marker + ' tree tags\n'))
    assert.ok(rendered.includes('name: Testzweig ' + marker + ' tree tags\n'))
    assert.ok(rendered.includes('name: Freigabe tree tags\n'))
  }
})

test('Nightly run and manual check are set up, both installation steps stay coupled', () => {
  const text = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8')
  assert.match(text, /schedule:\s+- cron: '\d+ \d+ \* \* \*'/)
  assert.match(text, /workflow_dispatch:/)
  assert.equal(text.match(/if: needs\.scope\.outputs\.plan == 'full'/g)?.length, 2)
  assert.match(text, /needs: \[checks, macos, windows\]/)
})

test('Only development PRs may use the shorter Expo and documentation path', () => {
  const guide = ['README.md', 'apps/expo/README.md', 'docs/local-test.md', 'SECURITY.md']
  const client = ['apps/expo/src/screens/home.tsx', 'apps/expo/src/theme/global.css', 'apps/expo/assets/icon.png',
    'apps/expo/tests/lists.test.ts', 'tests/expo-performance.mjs']
  assert.deepEqual(selectChecks(guide, 'dev'), {level: 'development', expo: false})
  assert.deepEqual(selectChecks([...client, ...guide], 'dev'), {level: 'development', expo: true})
  for (const branch of ['staging', 'main', 'feature', undefined]) {
    assert.deepEqual(selectChecks(client, branch), {level: 'full', expo: true})
    assert.notEqual(selectChecks(guide, branch).level, 'development')
  }
  assert.equal(workflowOutputs('development', 'tree tags').proof_level, '')
})

test('Mixed changes keep relevant suites even beyond the first 300 paths', () => {
  const client = Array.from({length: 301}, (_, i) => 'apps/expo/src/screens/view-' + i + '.tsx')
  for (const file of ['apps/expo/src/domain/routes.ts', 'apps/expo/app.config.js', 'apps/expo/package-lock.json',
    'apps/api/service.mjs', 'apps/staging/schema.sql', 'preview/worker.mjs', 'tests/expo-menu2.mjs', 'package.json',
    'tests/collaboration-preview.mjs', '.github/workflows/checks.yml', '.github/check-scope.mjs']) {
    assert.deepEqual(selectChecks([file], 'dev'), {level: 'full', expo: true}, file)
  }
  for (const file of ['apps/desktop/main.cjs', 'unknown', 'outside\nREADME.md', 'sources/mitte.de']) {
    assert.deepEqual(selectChecks([...client, file], 'dev'), {level: 'full', expo: true}, file)
  }
  assert.deepEqual(selectChecks([], 'dev'), {level: 'full', expo: true})
  assert.deepEqual(selectChecks(['apps/desktop/main.cjs'], 'dev'), {level: 'full', expo: false})
})

test('The PR workflow selects Expo once and cancels superseded desktop runs', () => {
  const checks = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8')
  const expo = readFileSync(new URL('../.github/workflows/expo.yml', import.meta.url), 'utf8')
  assert.match(checks, /if: needs\.scope\.outputs\.expo == 'true'\s+uses: \.\/\.github\/workflows\/expo\.yml/)
  assert.equal(checks.match(/!cancelled\(\) && needs\.scope\.outputs\.plan != 'development'/g)?.length, 3)
  assert.match(checks, /branches-ignore: \[dev\]/)
  assert.match(expo, /pull_request:\s+branches: \[dev\]\s+paths:/)
  assert.match(expo, /push:\s+branches: \[dev\]/)
  assert.match(expo, /workflow_call:/)
  assert.match(expo, /branches: \[dev\]/)
  assert.match(expo, /npm run test:expo/)
  assert.match(expo, /--platform ios --platform android/)
})
