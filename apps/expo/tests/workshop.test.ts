import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canPush, isCurrent, parseAssignment } from '../src/domain/workshop.ts'
import type { Proposal, Work } from '../src/domain/workshop.ts'

test('Only an explicit leading assignment becomes a draft', () => {
  assert.deepEqual(parseAssignment(' @mitte codex Test'), { agent: 'Codex', prompt: 'Test' })
  assert.deepEqual(parseAssignment('@ Mitte Claude Code\nText'), { agent: 'Claude Code', prompt: 'Text' })
  assert.equal(parseAssignment('Danke @mitte'), undefined)
  assert.equal(parseAssignment('@mitteilen'), undefined)
  assert.equal(parseAssignment('@Mitte pi')?.agent, 'Pi')
})

test('Selection is tied to a tested shared version and its original input', () => {
  const item: Proposal = { id: 'a', branch: 'a', title: 'A', version: 1, source: 'base', agent: 'Codex', author: 1,
    output: { example: 'profile', layout: 'compact', summary: 'Test' }, shared: true, notes: [] }
  const work: Work = { source: 'base', proposals: [item] }
  assert.ok(!canPush(work, item))
  item.notes.push({ author: 2, verdict: 'pass', testCase: 'long', text: 'ok' })
  assert.ok(canPush(work, item))
  assert.ok(!canPush(work, { ...item, shared: false }))
  assert.ok(!canPush({ ...work, source: 'changed' }, item))
  const next = { ...item, id: 'b', version: 2, shared: false }
  work.proposals.push(next)
  assert.ok(isCurrent(work, item))
  next.shared = true
  assert.ok(!isCurrent(work, item))
  next.branch = 'b'
  assert.ok(isCurrent(work, item))
  item.notes.push({ author: 1, verdict: 'revise', testCase: 'missing', text: 'More work' })
  assert.ok(!canPush(work, item))
})
