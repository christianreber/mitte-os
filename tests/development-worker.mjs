import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { PassThrough } from 'node:stream'
import { setImmediate } from 'node:timers/promises'
import { exchange } from '../apps/development/worker/provider.mjs'
import { frames, requestLimit } from '../apps/development/worker/transport.mjs'
import { runWorker, stopWorker } from '../apps/development/worker/index.mjs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const baseCommit = git('rev-parse', 'HEAD')
const allowTestModel = async ({ signal }) => signal.throwIfAborted()
const prompt = 'Zeige in der Session den Ausgangscommit mit sieben Zeichen an.'

test('the offline OpenCode catalog offers device login without starting an authorization', () => {
  const { PATH, HOME, USER, DOCKER_CONFIG } = process.env
  const dependencies = join(process.cwd(), 'apps/development/worker/node_modules')
  const result = execFileSync('docker', [
    '--host=unix:///var/run/docker.sock', 'run', '--rm', '--interactive', '--pull=never',
    '--network=none', '--read-only', '--cap-drop=ALL', '--user=1000:1000', '--security-opt=no-new-privileges',
    '--log-driver=none', '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=128m,mode=1777',
    '--pids-limit=96', '--memory=768m', '--memory-swap=768m', '--cpus=1',
    '--mount', 'type=bind,src=' + dependencies + ',dst=/worker/node_modules,readonly', '--workdir=/worker',
    '--entrypoint=/usr/bin/timeout', 'mitte-development-node:24.22.3', '--signal=KILL', '45s',
    'node', '--input-type=module'
  ], {
    env: { PATH, HOME, USER, DOCKER_CONFIG }, timeout: 60000, encoding: 'utf8',
    input: readFileSync(new URL('./development-provider-probe.mjs', import.meta.url))
  })
  assert.equal(result.trim(), 'chatgpt-headless')
})

test('reject malformed identifiers and abandoned work before contacting Docker', async () => {
  const sessionId = randomUUID()
  const signal = AbortSignal.abort()
  await assert.rejects(runWorker({ sessionId, baseCommit, variant: 'other', prompt, signal, authorizeModel: allowTestModel }), /Invalid worker input/)
  await assert.rejects(stopWorker(''), /Invalid session ID/)
  await assert.rejects(runWorker({ sessionId, baseCommit: 'HEAD', prompt, signal, authorizeModel: allowTestModel }), /Invalid worker input/)
  await assert.rejects(runWorker({ sessionId, baseCommit, prompt, signal, authorizeModel: allowTestModel }), { name: 'AbortError' })
})

test('require an explicit authorization check before touching Git or Docker', async () => {
  const job = { sessionId: randomUUID(), baseCommit, prompt, signal: AbortSignal.abort() }
  await assert.rejects(runWorker(job), /Model authorization required/)
  await assert.rejects(runWorker({ ...job, authorizeModel: true }), /Model authorization required/)
})

test('OpenCode edits the exact base via its local test provider and returns independently checked output', async () => {
  const sessionId = randomUUID()
  const progress = []
  const permissions = []
  const result = await runWorker({
    sessionId, baseCommit, prompt, signal: new AbortController().signal,
    authorizeModel: async ({ signal }) => {
      assert.ok(!signal.aborted)
      permissions.push(signal)
    },
    onProgress: message => progress.push(message)
  })
  assert.equal(permissions.length, 3)
  assert.equal(new Set(permissions).size, 1)
  assert.equal(progress.length, 4)
  assert.match(progress[0], /OpenCode 2\.7\.0/)
  assert.equal(result.preview, 'Ausgangscommit ' + baseCommit.slice(0, 7))
  assert.equal(git('rev-parse', result.candidateCommit + '^'), baseCommit)
  assert.equal(git('diff', '--name-only', baseCommit, result.candidateCommit), 'apps/expo/src/domain/development-commit.ts')
  assert.equal(git('diff', baseCommit, result.candidateCommit), result.patch.trim())
  assert.ok(result.tests.length)
  assert.match(result.patch, /\+  return `Ausgangscommit/)
  assert.ok(!result.patch.includes(prompt))
  await stopWorker(sessionId)
})

test('a running server can be stopped twice without accepting late output', async () => {
  const sessionId = randomUUID()
  const controller = new AbortController()
  const progress = []
  await assert.rejects(runWorker({
    sessionId, baseCommit, prompt, signal: controller.signal,
    authorizeModel: allowTestModel,
    onProgress: async message => {
      progress.push(message)
      controller.abort()
      await Promise.all([stopWorker(sessionId), stopWorker(sessionId)])
    }
  }), { name: 'AbortError' })
  assert.equal(progress.length, 1)
  await stopWorker(sessionId)
})

test('failed event storage aborts the real job without an unhandled rejection', async () => {
  const sessionId = randomUUID()
  const events = []
  await assert.rejects(runWorker({
    sessionId, baseCommit, prompt, signal: new AbortController().signal,
    authorizeModel: allowTestModel,
    onProgress: async message => {
      events.push(message)
      throw new Error('Synthetic storage interruption')
    }
  }), { name: 'AbortError' })
  assert.equal(events.length, 1)
  await stopWorker(sessionId)
})

function assertRemoved(sessionId) {
  const { PATH, HOME, USER, DOCKER_CONFIG } = process.env
  const rows = execFileSync('docker', [
    '--host=unix:///var/run/docker.sock', 'ps', '-aq', '--filter', 'label=de.mitte.development.session=' + sessionId
  ], { env: { PATH, HOME, USER, DOCKER_CONFIG }, encoding: 'utf8' })
  assert.equal(rows, '')
}

test('denial before the edit stops the real worker and drops sensitive errors', async () => {
  const sessionId = randomUUID()
  const progress = []
  const privateText = 'private-' + randomUUID()
  let calls = 0
  await assert.rejects(runWorker({
    sessionId, baseCommit, prompt: privateText, signal: new AbortController().signal,
    authorizeModel: async () => {
      if (++calls === 2) throw new Error(privateText)
    },
    onProgress: message => progress.push(message)
  }), error => {
    assert.equal(error.name, 'AbortError')
    assert.ok(!error.cause && !error.stdout && !error.stderr)
    assert.ok(!error.stack.includes(privateText))
    return true
  })
  assert.equal(calls, 2)
  assert.equal(progress.length, 2)
  assert.match(progress[1], /liest/)
  assert.ok(!progress.join('').includes(privateText))
  assertRemoved(sessionId)
})

test('an approval arriving after cancellation cannot resume the worker', async () => {
  const sessionId = randomUUID()
  const controller = new AbortController()
  const approval = Promise.withResolvers()
  const progress = []
  const attempts = []
  await assert.rejects(runWorker({
    sessionId, baseCommit, prompt, signal: controller.signal,
    authorizeModel: async ({ signal }) => {
      attempts.push(signal)
      controller.abort()
      await approval.promise
    },
    onProgress: message => progress.push(message)
  }), { name: 'AbortError' })
  assertRemoved(sessionId)
  approval.resolve()
  await setImmediate()
  assert.equal(attempts.length, 1)
  assert.ok(attempts[0].aborted)
  assert.equal(progress.length, 1)
  assertRemoved(sessionId)
})

test('reject oversized, malformed and incomplete frames without echoing their contents', async () => {
  for (const bad of [Buffer.alloc(requestLimit + 1), Buffer.from('not JSON\n'), Buffer.from('{}')]) {
    const input = new PassThrough()
    input.end(bad)
    await assert.rejects(frames(input, requestLimit, 1).next(), { message: 'Invalid worker protocol' })
  }
})

test('a different channel, step or model and a fourth request cannot trigger authorization', async () => {
  for (const kind of ['channel', 'step', 'model', 'extra']) {
    const stdin = new PassThrough()
    const stdout = new PassThrough()
    let count = 0
    const response = exchange({ stdin, stdout }, {}, {
      signal: new AbortController().signal, authorizeModel: async () => { count++ }, progress: () => {}
    })
    const { channel } = JSON.parse(stdin.read())
    const write = data => stdout.write(JSON.stringify({ channel, ...data }) + '\n')
    write({ type: 'ready' })
    const messages = [{ role: 'user', content: 'Test' }]
    for (let id = 1; id <= (kind === 'extra' ? 4 : 1); id++) {
      const tools = ['read', 'edit'].map(name => ({ function: { name } }))
      const payload = { stream: true, model: kind === 'model' ? 'unknown' : 'fixture', messages, tools }
      write({ channel: kind === 'channel' ? randomUUID() : channel, type: 'request', id: kind === 'step' ? 2 : id, payload })
      messages.push({ role: 'tool', tool_call_id: 'call_' + id })
    }
    stdout.end()
    await assert.rejects(response, { message: 'Invalid worker protocol' })
    assert.equal(count, kind === 'extra' ? 3 : 0)
  }
})
