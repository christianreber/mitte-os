// Explicit Linux integration test. Builds only from private, local objects.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildPreview } from '../apps/development/build/index.mjs'
import { runWorker } from '../apps/development/worker/index.mjs'

const baseCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const helper = 'apps/expo/src/domain/development-commit.ts'
const expected = 'export function commitLabel(commit: string): string {\n  return `Basis ${commit.slice(0, 10)}`\n}\n'
const synthetic = 'test@example.invalid'

async function localCandidate(files) {
  const temp = await mkdtemp(join(tmpdir(), 'mitte-preview-index-'))
  const env = {
    PATH: process.env.PATH, GIT_INDEX_FILE: join(temp, 'index'),
    GIT_AUTHOR_NAME: 'MITTE OS Test', GIT_AUTHOR_EMAIL: synthetic,
    GIT_COMMITTER_NAME: 'MITTE OS Test', GIT_COMMITTER_EMAIL: synthetic
  }
  const git = (args, input) => execFileSync('git', args, { env, input, encoding: 'utf8' }).trim()
  try {
    git(['read-tree', baseCommit])
    for (const [file, content, mode = '100644'] of files) {
      const blob = git(['hash-object', '-w', '--stdin'], content)
      git(['update-index', '--add', '--cacheinfo', mode + ',' + blob + ',' + file])
    }
    return git(['commit-tree', git(['write-tree']), '-p', baseCommit, '-m', 'Private build test'])
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

test('reject refs, extra changes and unapproved source before Expo starts', async () => {
  for (const candidateCommit of [
    'HEAD', baseCommit,
    await localCandidate([[helper, 'other.ts', '120000']]),
    await localCandidate([[helper, expected], ['apps/expo/app.config.js', 'throw new Error()']]),
    await localCandidate([[helper, expected + '// extra line\n']])
  ]) {
    await assert.rejects(buildPreview({ baseCommit, candidateCommit, signal: new AbortController().signal }), /Unapproved/)
  }
})

test('serialize builds and discard a cancelled request', async () => {
  const candidateCommit = await localCandidate([[helper, expected]])
  const controller = new AbortController()
  const options = { baseCommit, candidateCommit, signal: controller.signal }
  const pending = buildPreview(options)
  await assert.rejects(buildPreview(options), /already running/)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
})

test('render the worker candidate and test its copy action on phone and desktop', async () => {
  const signal = AbortSignal.timeout(340000)
  const { candidateCommit } = await runWorker({
    sessionId: randomUUID(), baseCommit, prompt: 'Zeige die Basis der Session an.', variant: 'basis', signal,
    authorizeModel: async ({ signal }) => signal.throwIfAborted(), onProgress: () => {}
  })
  const { mobile, desktop, checksum } = await buildPreview({ baseCommit, candidateCommit, signal })
  assert.match(checksum, /^[a-f0-9]{64}$/)
  for (const [image, width, height] of [[mobile, 390, 844], [desktop, 1440, 940]]) {
    const data = Buffer.from(image, 'base64')
    assert.ok(data.length > 5000 && data.length < 500 * 1024)
    assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(data.readUInt32BE(16), width)
    assert.equal(data.readUInt32BE(20), height)
  }
})
