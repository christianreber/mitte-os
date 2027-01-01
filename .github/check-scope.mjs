import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {appendFileSync, readFileSync} from 'node:fs'

const project = 'christianreber/mitte-os'
const workflowPath = '.github/workflows/checks.yml'
// Required check names and proof labels are also read from earlier GitHub runs.
const required = [
  'Programm, Datenbank und Browser',
  ...['macos-15', 'macos-15-intel'].map(system => 'Mac-App mit dem nächsten Web und Dienst (' + system + ')'),
  ...['windows-2025', 'windows-11-arm'].map(system => 'Windows-App und Installation auf ' + system)
]
const testService = 'Testversion veröffentlichen und vergleichen'

// Only known paths shorten the check. No exceptions for new areas.
const small = [
  /^(?:README|AGENTS|CONTRIBUTING|docs\/[a-z-]+)\.md$/,
  /^apps\/[a-z]+\/README\.md$/,
  /^apps\/web\/(?:selection|commands|posts|icons|documentation|shared|base|release-planning|start|events|references)\.css$/,
  /^apps\/web\/media\/(?:favicon\.png|logo\.webp)$/,
  /^tests\/browser\.mjs$/
]
const defaults = [
  /^apps\/web\/(?:work|selection|edit|commands|posts|icons|documentation|inputs|feedback|shared|read-state|navigation|release-planning|events|references)\.js$/,
  /^apps\/mcp\/(?:presentation|read|write)\.mjs$/,
  /^apps\/staging\/(?:inbox|recap|time-labels)\.mjs$/,
  /^tests\/(?:dialog|community|navigation\.test|comments\.test|mcp\.test|mcp\.staging|mcp-browser|roadmap-preview|events-browser)\.mjs$/
]

// The desktop compatibility script and existing promotion proofs use these values.
const proofLevels = {small: 'klein', standard: 'standard', full: 'voll'}

export function scope(files) {
  let level = 'small'
  if (!files.length) return 'full'
  for (const file of files) {
    if (small.some(pattern => pattern.test(file))) continue
    if (!defaults.some(pattern => pattern.test(file))) return 'full'
    level = 'standard'
  }
  return level
}

// Use the full git diff, including both sides of renames. GitHub's paths filter
// considers only the first 300 files. A missing comparison must select both suites.
const docs = [
  /^(?:README|AGENTS|CONTRIBUTING|SECURITY|CODE_OF_CONDUCT)\.md$/,
  /^(?:apps\/[a-z]+|preview|design|packages\/[a-z]+)\/(?:README|AGENTS)\.md$/,
  /^(?:docs\/[a-z-]+|\.github\/pull_request_template)\.md$/
]
const expo = /^(?:apps\/expo\/|tests\/expo-[^/]+\.mjs$)/
const shared = [
  /^(?:preview|apps\/(?:api|staging))\//,
  /^(?:tests\/collaboration-preview\.mjs|package(?:-lock)?\.json)$/,
  /^\.github\/(?:workflows\/(?:expo|checks)\.yml|check-scope\.mjs)$/
]

export function selectChecks(files, baseBranch) {
  const changes = files.filter(path => !docs.some(pattern => pattern.test(path)))
  // The server imports the route map. Keep server checks for routes, build
  // scripts, dependencies, configuration and any new top-level directories.
  const clientOnly = path => path !== 'apps/expo/src/domain/routes.ts' &&
    /^(?:apps\/expo\/(?:src|assets|tests)\/[^\r\n]+|tests\/expo-[a-z.-]+\.mjs)$/.test(path)
  const fast = baseBranch === 'dev' && files.length > 0 && changes.every(clientOnly)
  return {
    level: fast ? 'development' : scope(files),
    expo: !files.length || changes.some(path => expo.test(path) || shared.some(pattern => pattern.test(path)))
  }
}

const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trimEnd()

export function proof(event, ref, data, parent, state) {
  const pr = data.pull_request
  const [base, source] = parent
  if (parent.length !== 2 || !base || !source) return
  if (event === 'pull_request') {
    if (pr?.base.ref !== 'main' || pr.head.ref !== 'staging' || pr.head.repo?.full_name !== project ||
        pr.base.sha !== base || pr.head.sha !== source) return
  } else if (event !== 'push' || data.before !== base || data.forced) return
  if (event === 'push' && ref === 'refs/heads/staging') {
    return {source, kind: 'pull_request', receipt: 'Prüfvorschlag ' + base + ' ' + state}
  }
  if (event === 'pull_request' || ref === 'refs/heads/main') {
    return {source, kind: 'push', receipt: 'Testzweig ' + state}
  }
}

function github(path) {
  return JSON.parse(execFileSync('gh', ['api', 'repos/' + project + '/actions/' + path],
    {encoding: 'utf8', timeout: 12000, stdio: ['ignore', 'pipe', 'ignore']}))
}

// The ID refers to the merge that was actually checked, including the website,
// the check instructions, and the desktop versions available at that time.
export async function confirmed({source, kind, receipt}, retrieve = github) {
  const reply = await retrieve('workflows/checks.yml/runs?event=' + kind + '&head_sha=' + source + '&per_page=1')
  const run = reply.workflow_runs[0]
  const age = Date.now() - Date.parse(run?.created_at)
  if (run?.event !== kind || run.path !== workflowPath || run.head_sha !== source ||
      run.head_repository?.full_name !== project || run.status !== 'completed' || run.conclusion !== 'success' ||
      !(age >= 0 && age < 24 * 3600000) || (kind === 'push' && run.head_branch !== 'staging') ||
      (kind === 'workflow_dispatch' && run.head_branch !== 'main')) return
  const {jobs} = await retrieve('runs/' + run.id + '/jobs?filter=latest')
  const successful = name => jobs.some(job => job.name === name && job.conclusion === 'success')
  const certificate = jobs.find(job => job.name === 'Prüfumfang bestimmen' && job.conclusion === 'success')
  if (required.every(successful) && (kind !== 'push' || successful(testService)) &&
      certificate?.steps.some(step => step.name === receipt && step.conclusion === 'success')) return run.id
}

async function approval(state) {
  const source = git('rev-parse', 'HEAD')
  const run = await confirmed({source, kind: 'workflow_dispatch', receipt: 'Freigabe ' + state})
  const main = execFileSync('gh', ['api', 'repos/' + project + '/git/ref/heads/main', '--jq', '.object.sha'],
    {encoding: 'utf8', timeout: 12000}).trim()
  if (!run || main !== source || git('status', '--porcelain', '--untracked-files=no')) {
    throw new Error('Release approval requires a clean checkout of main and a recent successful full check.')
  }
  console.log('Full check passed at https://github.com/' + project + '/actions/runs/' + run)
}

export function workflowOutputs(level, state, run) {
  return {plan: run ? 'reuse' : level, proof_level: proofLevels[level] ?? '', state, run_id: run ?? ''}
}

async function plan() {
  const {GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_EVENT_PATH: path} = process.env
  const tree = git('rev-parse', 'HEAD^{tree}')
  const markers = git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/tags/mac-v*', 'refs/tags/windows-v*')
  const state = tree + ' ' + createHash('sha256').update(markers).digest('hex')
  if (['--approval', '--freigabe'].includes(process.argv[2])) return approval(state)
  const data = JSON.parse(readFileSync(path))
  const base = data.pull_request?.base.sha ?? data.before
  let level = 'full'
  let run
  const pull = event === 'pull_request'
  let expo = pull
  let toolGuide = false
  const normal = event === 'pull_request' || (event === 'push' && ['refs/heads/staging', 'refs/heads/main'].includes(ref))
  if (normal && /^[0-9a-f]{40}$/.test(base) && !data.forced && !data.created) {
    try {
      git('merge-base', '--is-ancestor', base, 'HEAD')
      const paths = git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--')
      const files = paths.split('\0').filter(Boolean)
      toolGuide = files.includes('apps/mcp/README.md')
      const checks = selectChecks(files, pull ? data.pull_request?.base.ref : undefined)
      level = checks.level
      expo = pull && checks.expo
      const parent = git('show', '-s', '--format=%P', 'HEAD').split(' ')
      const target = proof(event, ref, data, parent, proofLevels[level] + ' ' + state)
      if (target && process.env.GITHUB_REPOSITORY === project &&
          (target.kind !== 'push' || (git('rev-parse', 'origin/staging') === target.source &&
            git('rev-parse', target.source + '^{tree}') === tree))) {
        run = await confirmed(target)
      }
    } catch {
      console.log('No reliable comparison available. Running all tests again.')
      level = 'full'
      expo = pull
    }
  }
  const outputs = { ...workflowOutputs(level, state, run), expo, tool_guide: toolGuide }
  const notice = run ? 'Reusing identical revision from https://github.com/' + project + '/actions/runs/' + run : 'Check scope ' + outputs.plan + (expo ? ' + Expo' : '')
  console.log(notice)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, notice + '\n')
  appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(outputs).map(([key, value]) => key + '=' + value + '\n').join(''))
}

if (import.meta.main) await plan()
