import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { runWorker, stopWorker } from '../apps/development/worker/index.mjs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const baseCommit = git('rev-parse', 'HEAD')
const prompt = 'Zeige in der Session den Ausgangscommit mit sieben Zeichen an.'

test('reject malformed identifiers and abandoned work before contacting Docker', async () => {
  const sessionId = randomUUID()
  const signal = AbortSignal.abort()
  await assert.rejects(stopWorker(''), /Invalid session ID/)
  await assert.rejects(runWorker({ sessionId, baseCommit: 'HEAD', prompt, signal }), /Invalid worker input/)
  await assert.rejects(runWorker({ sessionId, baseCommit, prompt, signal }), { name: 'AbortError' })
})

test('OpenCode edits the exact base via its local test provider and returns independently checked output', async () => {
  const sessionId = randomUUID()
  const progress = []
  const result = await runWorker({
    sessionId, baseCommit, prompt, signal: new AbortController().signal,
    onProgress: message => progress.push(message)
  })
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
    onProgress: async message => {
      events.push(message)
      throw new Error('Synthetic storage interruption')
    }
  }), { name: 'AbortError' })
  assert.equal(events.length, 1)
  await stopWorker(sessionId)
})
