import assert from 'node:assert/strict'
import { test } from 'node:test'

import { applyProjectDraft, projectProblem, reviewProjectDraft, startProjectDraft } from '../src/domain/project-editor.ts'
import { canEditProject, projectDirectory, projectTasks } from '../src/domain/projects.ts'
import { newTask, withStatus } from '../src/domain/tasks.ts'
import type { Project } from '../src/domain/types.ts'

const project: Project = { id: 'one', titel: 'Mitte', phase: 0, ziel: '', team: 'design', person: 'Kim' }
const teams = [{ id: 'design', name: 'Gestaltung', mitglieder: ['Max'] }]
const task = newTask({ id: 'a', nummer: 1, titel: 'Aufgabe', inhalt: '', projekt: project.id, person: '', erstelltVon: 'Kim' })

test('Projects keep the previous phase order, including planned and completed projects', () => {
  const projects = [3, 0, 4, 2, 1].map(phase => ({ ...project, phase, id: String(phase) }))
  const rows = projectDirectory({ projekte: projects, teams, aufgaben: [] }, '')
  assert.deepEqual(rows.map(row => row.project.phase), [0, 1, 2, 4, 3])
  assert.deepEqual(projects.map(item => item.phase), [3, 0, 4, 2, 1])
  assert.equal(rows[0]?.progress, undefined)
})

test('Search includes the team and lead. Rejected and unrelated tasks never affect progress', () => {
  const tasks = [task, withStatus({ ...task, id: 'b' }, 'fertig'), withStatus({ ...task, id: 'c' }, 'abgelehnt'),
    withStatus({ ...task, id: 'd' }, 'arbeit'), { ...task, id: 'e', projekt: 'other' }]
  const data = { projekte: [project], aufgaben: tasks, teams }
  for (const search of ['mitte', ' GESTALTUNG ', 'kim']) {
    assert.deepEqual(projectDirectory(data, search)[0]?.progress, { done: 1, total: 3 })
  }
  assert.equal(projectDirectory(data, 'other').length, 0)
  assert.deepEqual(projectTasks(tasks, project.id).map(item => item.id), ['d', 'a', 'b'])
})

test('Only administrators, team members or the creator of a teamless project see the edit action', () => {
  const lead = { name: 'Kim', verwaltung: false, eigeneProjekte: ['one'] }
  assert.equal(canEditProject(project, teams, lead), false)
  assert.equal(canEditProject(project, teams, { ...lead, name: 'Max' }), true)
  assert.equal(canEditProject(project, [], { ...lead, verwaltung: true }), true)
  assert.equal(canEditProject({ ...project, team: '' }, [], lead), true)
  assert.equal(canEditProject({ ...project, team: '' }, [], { ...lead, eigeneProjekte: [] }), false)
})

test('New projects keep one ID across retries and never overwrite a different entry', () => {
  const draft = startProjectDraft('new-id')
  draft.fields.titel = '  Offenes Treffen  '
  const saved = applyProjectDraft(draft)!
  assert.equal(saved.id, 'new-id')
  assert.equal(saved.phase, 4)
  assert.equal(saved.titel, 'Offenes Treffen')
  assert.equal(applyProjectDraft(draft, saved), saved)
  assert.equal(applyProjectDraft(draft, { ...saved, titel: 'Anderes Projekt' }), null)
  assert.equal(applyProjectDraft(startProjectDraft(project.id, project)), null)
})

test('Edits preserve new releases, unknown fields and a decision reference across concurrent changes', () => {
  const draft = startProjectDraft(project.id, project)
  draft.fields = { ...draft.fields, ziel: 'Unser Ziel' }
  const latest = {
    ...project, titel: 'Umbenannt', frage: 'decision', symbol: 'code', futureField: { keep: true },
    releases: [{ id: 'release', version: 'v0.1', titel: 'Start', ziel: '', status: 'geplant', datum: '' }]
  }
  assert.deepEqual(applyProjectDraft(draft, latest), { ...latest, ziel: 'Unser Ziel' })
  const conflict = { ...latest, ziel: 'Anderes Ziel' }
  assert.equal(applyProjectDraft(draft, conflict), null)
  assert.equal(draft.fields.ziel, 'Unser Ziel')
  const reviewed = reviewProjectDraft(draft, conflict)
  assert.equal(reviewed.fields.titel, 'Umbenannt')
  assert.deepEqual(applyProjectDraft(reviewed, conflict), { ...latest, ziel: 'Unser Ziel' })
  assert.equal(applyProjectDraft(reviewed, { ...conflict, ziel: 'Wieder geändert' }), null)
})

test('Assigned phases require a team and active lead unless the existing assignment stays unchanged', () => {
  const profile = { name: 'Max', verwaltung: false }
  const data = { teams, konten: [{ konto: 1, name: 'Kim', status: 'aktiv' }] }
  assert.equal(projectProblem(project, undefined, data, profile), undefined)
  assert.ok(projectProblem(project, undefined, { ...data, konten: [] }, profile))
  assert.ok(projectProblem(project, undefined, data, { ...profile, name: 'Lea' }))
  assert.ok(projectProblem({ ...project, person: '' }, undefined, data, profile))
  assert.ok(projectProblem({ ...project, team: '', phase: 4 }, project, data, profile))
  const old = { ...project, team: '', person: '' }
  assert.equal(projectProblem({ ...old, ziel: 'Neues Ziel' }, old, data, profile), undefined)
  assert.ok(projectProblem({ ...old, phase: 1 }, old, data, profile))
  assert.equal(projectProblem({ ...old, phase: 4 }, undefined, data, profile), undefined)
})
