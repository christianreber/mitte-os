import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commitLabel } from '../src/domain/development-commit.ts'
import { hasCommitPreview, isSessionId, operation } from '../src/domain/development.ts'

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
