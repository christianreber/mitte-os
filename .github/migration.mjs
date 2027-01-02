import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {appendFileSync, existsSync, readFileSync, writeFileSync} from 'node:fs'

const folder = 'apps/staging/migrations/'
const check = 'Programm, Datenbank und Browser'
// Invisible characters could make the preview show something different from what the database
// runs.
const invisible = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/

const git = (...args) => execFileSync('git', args, {encoding: 'utf8', maxBuffer: 8 * 1024 * 1024})

export function details(state, migrations) {
  if (!/^[0-9a-f]{40}$/.test(state ?? '')) throw new Error('Enter the full 40-character commit SHA.')
  const names = (migrations ?? '').split(',')
  if (!names.every(name => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)) || names.some((name, i) => i && names[i - 1] >= name)) {
    throw new Error('List filenames in order, separated by commas only.')
  }
  return names
}

export function checked(runs) {
  return runs.some(run => run.name === check && run.app?.slug === 'github-actions' &&
    run.status === 'completed' && run.conclusion === 'success')
}

// Only the SQL of the named files comes from the given commit. The tool with
// database access always comes from main.
export function read(state, name, call = git) {
  const path = folder + name
  if (!/^100644 blob /.test(call('ls-tree', state, '--', path))) throw new Error(name + ' is missing from this commit.')
  const sql = call('show', state + ':' + path)
  if (invisible.test(sql)) throw new Error(name + ' contains invisible characters.')
  return sql
}

export function preview(state, files) {
  const text = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return ['## Shared database migrations', '',
    'Commit `' + state + '`. Only the approved job receives database access.', '',
    ...files.flatMap(({name, sql}) => ['### ' + name, '',
      'SHA-256 `' + createHash('sha256').update(sql).digest('hex') + '`', '', '<pre>' + text(sql) + '</pre>', ''])].join('\n')
}

function start() {
  const {STAND: state, MIGRATIONEN: list, GITHUB_REPOSITORY: project} = process.env
  const names = details(state, list)
  // Branches from other people's copies of the repository are not
  // included here.
  if (!git('branch', '--remotes', '--contains', state).trim()) throw new Error('No remote branch in this repository contains the commit.')
  const files = names.map(name => ({name, sql: read(state, name)}))
  for (const {name, sql} of files) {
    if (existsSync(folder + name) && readFileSync(folder + name, 'utf8') !== sql) throw new Error(name + ' differs from main.')
  }
  if (process.argv[2] === '--vorschau') {
    const {check_runs: runs} = JSON.parse(execFileSync('gh', ['api',
      'repos/' + project + '/commits/' + state + '/check-runs?per_page=100'], {encoding: 'utf8', timeout: 20000}))
    if (!checked(runs)) throw new Error('The database check has not passed for this commit.')
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, preview(state, files))
  } else if (process.argv[2] === '--uebernehmen') {
    for (const {name, sql} of files) writeFileSync(folder + name, sql)
  } else throw new Error('Use --vorschau or --uebernehmen.')
  console.log('Verified', names.join(', '))
}

if (import.meta.main) start()
