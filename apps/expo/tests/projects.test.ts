import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mayOrganize, position, projectPlan, unfiled, updatePlan } from '../src/domain/projects.ts'
import type { Discussion, Project, WorkspaceData } from '../src/domain/types.ts'

const project = { id: 'p', team: 't' } as Project
const data = { teams: [{ id: 't', name: 'Team', mitglieder: ['Kim'] }] } as WorkspaceData
const questions = ['a', 'b'].map(id => ({ id, projekt: 'p' })) as Discussion[]

test('Only team members, project owners without a team and admins may organize projects', () => {
  const guest = { name: 'Jo', verwaltung: false, eigeneProjekte: ['p'] }
  assert.equal(mayOrganize(project, data, guest), false)
  assert.ok(mayOrganize(project, data, { ...guest, name: 'Kim' }))
  assert.ok(mayOrganize(project, data, { ...guest, verwaltung: true }))
  assert.ok(mayOrganize({ ...project, team: '' }, data, guest))
})

test('Empty sections, moving threads and reparenting a chat preserve identity, links and origin', () => {
  const initial = projectPlan('p', questions)
  let plan = updatePlan(initial, { kind: 'section', name: 'Entwicklung', id: 'dev' })!
  assert.equal(updatePlan(plan, { kind: 'section', name: ' entwicklung ', id: 'bad' }), null)
  plan = updatePlan(plan, { kind: 'section', name: 'Produkt', id: 'dev' })!
  plan = updatePlan(plan, { kind: 'thread', id: 'b', target: 'dev' })!
  plan = updatePlan(plan, { kind: 'add', id: 'sub', parent: 'a' })!
  plan = updatePlan(plan, { kind: 'invite', id: 'sub', accounts: [1, 2, 1] })!
  plan = updatePlan(plan, { kind: 'chat', id: 'sub', target: 'b' })!
  assert.equal(position(plan, 'sub')?.group.name, 'Produkt')
  assert.equal(position(plan, 'sub')?.thread.id, 'b')
  assert.equal(plan.origins.sub, 'a')
  assert.deepEqual(plan.participants.sub, [1, 2])
  assert.equal(updatePlan(plan, { kind: 'thread', id: 'sub', target: unfiled }), null)
  assert.equal(updatePlan(plan, { kind: 'chat', id: 'sub', target: 'foreign' }), null)
  assert.equal(updatePlan(plan, { kind: 'add', id: 'cycle', parent: 'sub' }), null)
  assert.equal(initial.groups.length, 1)
  assert.equal(position(initial, 'sub'), undefined)
})
