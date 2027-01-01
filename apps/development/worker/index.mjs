import { execFile, spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { exchange } from './provider.mjs'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'

const image = 'mitte-development-node:24.22.3'
const file = 'apps/expo/src/domain/development-commit.ts'
const original = 'export function commitLabel(commit: string): string {\n  return commit.slice(0, 7)\n}\n'
const candidates = {
  basis: original.replace('commit.slice(0, 7)', '`Basis ${commit.slice(0, 10)}`'),
  original: original.replace('commit.slice(0, 7)', '`Ausgangscommit ${commit.slice(0, 7)}`')
}
const messages = new Map([
  ['ready', 'OpenCode 2.7.0 ist bereit. Das Testmodell läuft ohne Netzzugang.'],
  ['read', 'OpenCode liest development-commit.ts.'],
  ['edit', 'OpenCode bearbeitet die Beschriftung des Ausgangscommits.'],
  ['verify', 'OpenCode ist beendet. Die unabhängige Prüfung startet.']
])

const execute = promisify(execFile)
const { PATH, HOME, USER, DOCKER_CONFIG } = process.env
const toolsEnv = { PATH, HOME, USER }
const dockerEnv = { ...toolsEnv, DOCKER_CONFIG }
const socket = '--host=unix:///var/run/docker.sock'

function docker(args, options = {}) {
  return execute('docker', [socket, ...args], {
    timeout: 10000, maxBuffer: 32768, killSignal: 'SIGKILL', ...options, env: dockerEnv
  })
}

function label(sessionId) {
  if (typeof sessionId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(sessionId)) {
    throw new Error('Invalid session ID')
  }
  return 'de.mitte.development.session=' + sessionId
}

// Never start a container until its identity is known. Cancellation during
// 'create' waits for the daemon to register the stopped container.
const creating = new Map()
const stopping = new Map()

async function removeContainers(sessionId) {
  const filter = 'label=' + label(sessionId)
  await creating.get(sessionId)?.catch(() => {})
  for (let attempt = 0; attempt < 8; attempt++) {
    const { stdout } = await docker(['ps', '-aq', '--no-trunc', '--filter', filter])
    if (!stdout.trim()) return
    if (attempt === 7) throw new Error('Worker termination unconfirmed')
    // Auto-removal may already be in progress. Always verify via the daemon.
    await docker(['rm', '--force', ...stdout.trim().split('\n')]).catch(() => {})
    await sleep(Math.min(100 * 2 ** attempt, 2000))
  }
}

export function stopWorker(sessionId) {
  if (!stopping.has(sessionId)) {
    const cleanup = removeContainers(sessionId).finally(() => stopping.delete(sessionId))
    stopping.set(sessionId, cleanup)
  }
  return stopping.get(sessionId)
}

// Never capture model traffic in execFile buffers, child errors or Docker logs.
// Cancel independently of a provider callback that is slow or never resolves.
async function attach(container, input, { signal, authorizeModel, onProgress }) {
  const cancel = new AbortController()
  const active = AbortSignal.any([signal, cancel.signal])
  active.throwIfAborted()
  const child = spawn('docker', [socket, 'start', '-ai', container], {
    env: dockerEnv, signal: active, killSignal: 'SIGKILL', stdio: ['pipe', 'pipe', 'ignore']
  })
  child.stdin.on('error', () => cancel.abort())
  const closed = once(child, 'close').then(([code]) => {
    if (code !== 0) throw new Error('Worker disconnected')
  })
  const aborted = once(active, 'abort').then(() => { throw new Error('Job cancelled') })
  const work = exchange(child, input, {
    signal: active, authorizeModel, progress: event => onProgress(messages.get(event))
  })
  try {
    const [result] = await Promise.race([Promise.all([work, closed]), aborted])
    active.throwIfAborted()
    return result
  } catch {
    // Drop callback errors, malformed frames and child diagnostics at this boundary.
    throw new DOMException('Worker interrupted', 'AbortError')
  } finally {
    cancel.abort()
    child.stdin.destroy()
  }
}

async function isolatedJob(options, input) {
  const { sessionId, signal } = options
  const mounts = ['node_modules', 'runner.mjs', 'bridge.mjs', 'transport.mjs', 'verify.mjs'].flatMap(name => [
    '--mount', 'type=bind,src=' + join(import.meta.dirname, name) + ',dst=/worker/' + name + ',readonly'
  ])
  signal.throwIfAborted()
  if (creating.has(sessionId) || stopping.has(sessionId)) throw new Error('Session is already active')
  const creation = docker([
    'create', '--pull=never', '--rm', '--interactive', '--name', 'mitte-development-' + sessionId,
    '--label', label(sessionId), '--network=none', '--read-only', '--cap-drop=ALL',
    '--user=1000:1000', '--security-opt=no-new-privileges', '--log-driver=none',
    '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=128m,mode=1777',
    '--pids-limit=96', '--memory=768m', '--memory-swap=768m', '--cpus=1', ...mounts,
    '--entrypoint=/usr/bin/timeout', image, '--signal=KILL', '85s', 'node', '/worker/runner.mjs'
  ], { timeout: 85000 })
  creating.set(sessionId, creation)
  try {
    const { stdout } = await creation
    signal.throwIfAborted()
    const { content, preview } = await attach(stdout.trim(), input, options)
    const expected = input.variant === 'basis' ? 'Basis ' + input.baseCommit.slice(0, 10) : 'Ausgangscommit ' + input.baseCommit.slice(0, 7)
    if (content !== candidates[input.variant] || preview !== expected) {
      throw new Error('Unexpected worker output')
    }
    return { content, preview }
  } finally {
    creating.delete(sessionId)
    await stopWorker(sessionId)
  }
}

async function git(args, signal, env = toolsEnv, input) {
  const result = execute('git', args, { env, signal, timeout: 5000, maxBuffer: 65536 })
  result.child.stdin.on('error', () => {})
  result.child.stdin.end(input)
  return (await result).stdout
}

async function makeCandidate(baseCommit, content, signal) {
  // Use Git plumbing and a private index. Neither the checkout nor any ref
  // moves, even if a different commit is checked out during the job.
  const path = await mkdtemp(join(tmpdir(), 'mitte-development-'))
  const env = {
    ...toolsEnv, GIT_INDEX_FILE: join(path, 'index'),
    GIT_AUTHOR_NAME: 'MITTE OS Test', GIT_COMMITTER_NAME: 'MITTE OS Test',
    GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_EMAIL: 'test@example.invalid'
  }
  const run = async (args, input) => (await git(args, signal, env, input)).trim()
  try {
    await run(['read-tree', baseCommit])
    const blob = await run(['hash-object', '-w', '--stdin'], content)
    await run(['update-index', '--cacheinfo', '100644,' + blob + ',' + file])
    const tree = await run(['write-tree'])
    const candidateCommit = await run(['commit-tree', tree, '-p', baseCommit, '-m', 'Label the original commit in development sessions'])
    const patch = await git(['diff', '--no-ext-diff', '--no-textconv', baseCommit, candidateCommit], signal, env)
    return { candidateCommit, patch }
  } finally {
    await rm(path, { recursive: true, force: true })
  }
}

export async function runWorker({ sessionId, baseCommit, prompt, variant = 'original', signal, onProgress, authorizeModel }) {
  label(sessionId)
  if (typeof authorizeModel !== 'function') throw new Error('Model authorization required')
  if (!['original', 'basis'].includes(variant) || !/^[a-f0-9]{40}$/.test(baseCommit) || typeof prompt !== 'string' || !prompt.trim() || prompt.length > 2000) {
    throw new Error('Invalid worker input')
  }
  signal = AbortSignal.any([signal, AbortSignal.timeout(90000)])
  const source = await git(['cat-file', 'blob', baseCommit + ':' + file], signal)
  if (source !== original) throw new Error('Unexpected source revision')
  const { content, preview } = await isolatedJob({ sessionId, signal, onProgress, authorizeModel }, { baseCommit, source, prompt, variant })
  const result = await makeCandidate(baseCommit, content, signal)
  return {
    ...result, preview,
    tests: [
      variant === 'basis' ? 'Basis mit genau zehn Zeichen angezeigt.' : 'Ausgangscommit mit genau sieben Zeichen angezeigt.',
      'Zwei weitere Commit-IDs unabhängig voneinander geprüft.',
      'Nur die vereinbarte Änderung an development-commit.ts übernommen.'
    ]
  }
}
