import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commitLabel } from '../src/domain/development-commit.ts'
import { approval, currentConnection, hasCommitPreview, isSessionId, operation, type ModelConnection } from '../src/domain/development.ts'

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
