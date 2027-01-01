import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commitLabel } from '../src/domain/development-commit.ts'
import {
  approval, currentConnection, deployment, hasCommitPreview, isActive, isSessionId, isUpdating, operation, proposedLabel, release, suggestedVariant, taskCommand,
  type Channel, type Development, type ModelConnection, type Session
} from '../src/domain/development.ts'

test('A shortened label does not replace the original session base', () => {
  const commit = 'a1279f3' + 'd'.repeat(33)
  assert.match(commitLabel(commit), /\ba1279f3$/)
  assert.equal(commit.length, 40)
})

test('Only the exact proposed label of this session enables the interactive preview', () => {
  const baseCommit = 'a1279f3' + 'd'.repeat(33)
  const preview = 'Ausgangscommit a1279f3'
  assert.ok(hasCommitPreview({ baseCommit, preview }))
  assert.ok(!hasCommitPreview({ baseCommit: 'c'.repeat(40), preview }))
  assert.ok(!hasCommitPreview({ baseCommit, preview: preview + ' <b>HTML</b>' }))
  assert.ok(!hasCommitPreview({ baseCommit }))
  const basis = 'Basis a1279f3ddd'
  assert.equal(proposedLabel('basis', baseCommit), basis)
  assert.ok(hasCommitPreview({ baseCommit, preview: basis, variant: 'basis' }))
  assert.ok(!hasCommitPreview({ baseCommit, preview, variant: 'basis' }))
  assert.ok(!hasCommitPreview({ baseCommit, preview: basis, variant: 'original' }))
  assert.ok(!hasCommitPreview({ baseCommit, preview: basis.slice(0, -1), variant: 'basis' }))
})

test('Review and delivery commands refer to the exact ready build and channel revision', () => {
  const candidateCommit = 'a'.repeat(40)
  const checksum = 'b'.repeat(64)
  const channel: Channel = { revision: 3, history: [] }
  const at = '2026-03-11T12:15:00Z'
  const session: Session = {
    id: 'one', title: 'Review', status: 'completed', owned: true, baseCommit: 'c'.repeat(40), candidateCommit,
    updatedAt: at, build: { status: 'ready', checksum }, mayDeploy: true
  }
  const version = { candidateCommit, checksum, channelRevision: 3 }
  assert.deepEqual(release(channel, { ...session, owned: false }), version)
  assert.deepEqual(deployment(channel, session), { action: 'deploy', ...version })
  assert.equal(deployment(channel, { ...session, owned: false }), null)
  assert.equal(deployment(channel, { ...session, mayDeploy: false }), null)
  assert.equal(release(channel, { ...session, build: { status: 'ready' } }), null)
  assert.equal(release(channel, { ...session, candidateCommit: undefined }), null)
  const building = { ...session, build: { status: 'building' as const } }
  assert.equal(release(channel, building), null)
  assert.ok(isUpdating(building))
  assert.ok(!isActive(building))
  const live: Channel = { ...channel, revision: 4, current: { candidateCommit, at, variant: 'basis' } }
  assert.deepEqual(deployment(live, { ...session, active: true, mayDeploy: false }), { action: 'rollback', ...version, channelRevision: 4 })
  assert.equal(deployment(live, { ...session, active: false, mayDeploy: false }), null)
  assert.equal(deployment(live, { ...session, active: true, owned: false }), null)
  assert.equal(deployment(channel, { ...session, active: true }), null)
})

test('Only a single session UUID can be appended to the development API path', () => {
  const id = '98765432-1234-41bc-beef-001122334456'
  assert.equal(isSessionId(id), true)
  for (const invalid of ['', '..', 'access', 'id', id + '/other', id + '?id=one', '%2f' + id]) assert.equal(isSessionId(invalid), false)
})

test('Lost acknowledgements reuse the operation ID until the intent or revision changes', () => {
  let index = 0
  const next = () => String(++index)
  const command = { action: 'comment' as const, candidateCommit: 'a'.repeat(40), text: 'Passt.' }
  const original = operation(command, null, next)
  assert.equal(operation({ ...command }, original, next), original)
  assert.notEqual(operation({ ...command, text: 'Neu' }, original, next).id, original.id)
  assert.notEqual(operation({ ...command, candidateCommit: 'b'.repeat(40) }, original, next).id, original.id)
  assert.notEqual(operation(command, null, next).id, original.id)
  const review = {
    action: 'approveReview' as const, candidateCommit: command.candidateCommit, checksum: 'a'.repeat(64), channelRevision: 1, reviewGrant: 'first'
  }
  const attempt = operation(review, null, next)
  assert.notEqual(operation({ ...review, channelRevision: 2 }, attempt, next).id, attempt.id)
  assert.notEqual(operation({ ...review, checksum: 'b'.repeat(64) }, attempt, next).id, attempt.id)
  assert.notEqual(operation({ ...review, reviewGrant: 'second' }, attempt, next).id, attempt.id)
  const task = { baseCommit: command.candidateCommit, prompt: 'ID', variant: 'basis' as const }
  const planned = operation(task, null, next)
  assert.notEqual(operation({ ...task, variant: 'original' }, planned, next).id, planned.id)
})

test('A plan can be approved only with the current connection before its deadline', () => {
  const until = Date.parse('2026-02-11T12:15:00Z')
  const granted: ModelConnection = { status: 'connected', revision: 3, expiresAt: new Date(until).toISOString(), maxRequests: 3 }
  assert.deepEqual(approval(currentConnection(granted, until - 1)), { action: 'approve', connectionRevision: 3 })
  assert.equal(approval(currentConnection(granted, until)), null)
  assert.equal(approval(currentConnection({ ...granted, expiresAt: undefined }, until)), null)
  assert.equal(approval(currentConnection({ ...granted, expiresAt: 'invalid' }, until)), null)
  for (const status of ['disconnected', 'expired'] as const) {
    assert.equal(approval(currentConnection({ ...granted, status }, until - 1)), null)
  }
  assert.deepEqual(approval(undefined), { action: 'approve' })
})

test('Reconnecting changes the intent even if the same plan is approved again', () => {
  let index = 0
  const next = () => String(++index)
  const first = operation({ action: 'approve', connectionRevision: 1 }, null, next)
  const retry = operation({ action: 'approve', connectionRevision: 1 }, first, next)
  const reconnected = operation({ action: 'approve', connectionRevision: 3 }, retry, next)
  assert.equal(first.id, retry.id)
  assert.notEqual(first.id, reconnected.id)
})

test('A faster phone clock uses the relative duration once and caps the displayed grant at 15 minutes', () => {
  const phone = Date.parse('2026-03-11T12:15:00Z')
  const grant: ModelConnection = {
    status: 'connected', revision: 1, maxRequests: 3, expiresAt: '2026-02-11T12:10:00Z', remainingMs: 42_000
  }
  const local = currentConnection(grant, phone)!
  assert.equal(local.expiresAt, '2026-03-11T12:15:42.000Z')
  assert.equal(currentConnection(local, phone + 42_000)?.status, 'expired')
  assert.equal(currentConnection({ ...grant, remainingMs: 0 }, phone)?.status, 'expired')
  assert.equal(currentConnection({ ...grant, remainingMs: 16 * 60_000 }, phone)?.expiresAt, '2026-03-11T12:30:00.000Z')
})

test('One send includes the exact free grant and base, while planning and legacy profiles never start work', () => {
  const task = { baseCommit: 'a'.repeat(40), prompt: 'Basis mit 10 Zeichen', variant: 'basis' as const }
  const project: Development = {
    viewer: { id: 'me', name: 'Kim' }, reviewers: [], sessions: [], baseCommit: task.baseCommit, provider: 'Testmodell',
    timeoutSeconds: 90, connection: { status: 'disconnected', revision: 3, maxRequests: 3 }, quickStart: true
  }
  assert.deepEqual(taskCommand(project, task, true), task)
  assert.deepEqual(taskCommand({ ...project, quickStart: false }, task, false), task)
  assert.deepEqual(taskCommand(project, task, false), { ...task, action: 'start', connectionRevision: 3, connectTestModel: true })
  const follow = { ...task, parentId: 'parent' }
  project.connection = { status: 'connected', revision: 4, maxRequests: 3 }
  assert.deepEqual(taskCommand(project, follow, false), { ...follow, action: 'start', connectionRevision: 4, connectTestModel: false })
  assert.equal(suggestedVariant('Basis mit zehn Zeichen', 'original'), 'basis')
  assert.equal(suggestedVariant('7 Zeichen', 'basis'), 'original')
  assert.equal(suggestedVariant('10 statt 7', 'basis'), 'basis')
})
