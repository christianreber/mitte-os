import assert from 'node:assert/strict'
import { test } from 'node:test'

import { attachmentFormat, attachmentText, base64Size, fileProblem, selectionProblem } from '../src/domain/attachments.ts'
import { applyProjectDraft, startProjectDraft } from '../src/domain/project-editor.ts'
import { canEditProject } from '../src/domain/projects.ts'
import { applyRelease, canPlan, moveTask, prepareRelease, releaseProblem, roadmap } from '../src/domain/roadmap.ts'
import { applyTaskDraft, reviewTaskDraft, reviseTaskComment, taskProblem } from '../src/domain/task-editor.ts'
import { addComment } from '../src/domain/submissions.ts'
import { filterTasks, newTask, withStatus } from '../src/domain/tasks.ts'
import { applyTeamDraft, canEditTeam, teamProblem } from '../src/domain/teams.ts'
import type { Project, Release } from '../src/domain/types.ts'

const lead = { name: 'Kim', verwaltung: false }
const member = { name: 'Max', verwaltung: false }
const admin = { name: 'Lea', verwaltung: true }
const team = { id: 'group', name: 'Gestaltung', mitglieder: [member.name] }
const release: Release = { id: 'first', version: 'v1.2', titel: 'Start', ziel: 'Text', datum: '2028-02-29', status: 'geplant' }
const later = { ...release, version: 'v1.10', id: 'next' }
const project: Project = { id: 'one', titel: 'Labor', team: team.id, phase: 0, ziel: '', person: lead.name, releases: [later, release] }
const task = newTask({ id: 'issue', nummer: 101, titel: 'Korrektur', inhalt: '', projekt: project.id, person: '', erstelltVon: 'Max' })
const data = {
  teams: [team], projekte: [project],
  konten: [lead, member, admin].map(({ name }, konto) => ({ konto: konto + 1, name, status: 'aktiv' }))
}

test('Only members and administrators edit teams. Creating a team requires a member and a unique name', () => {
  assert.equal(canEditTeam(team, lead), false)
  assert.equal(canEditTeam(team, member), true)
  assert.equal(canEditTeam(team, admin), true)
  assert.equal(teamProblem(team, undefined, data, member), undefined)
  assert.ok(teamProblem(team, undefined, data, lead))
  assert.ok(teamProblem({ ...team, mitglieder: [] }, undefined, data, admin))
  assert.ok(teamProblem({ ...team, id: 'other', name: '  GESTALTUNG ' }, undefined, data, member))
  assert.ok(teamProblem({ ...team, mitglieder: ['Max', 'Unknown'] }, team, data, member))
})

test('Team retries and renames preserve concurrent membership edits and flag divergent access changes', () => {
  const local = { ...team, name: ' Testgruppe ' }
  const remote = { ...team, mitglieder: ['Max', 'Kim'] }
  assert.deepEqual(applyTeamDraft(team, local, remote), { ...remote, name: 'Testgruppe' })
  assert.equal(applyTeamDraft(team, { ...team, mitglieder: ['Max', 'Lea'] }, remote), null)
  assert.equal(applyTeamDraft(team, local, { ...team, name: 'Andere Gruppe' }), null)
  assert.equal(applyTeamDraft(undefined, team, team), team)
  assert.equal(applyTeamDraft(team, local), null)
})

test('Project leadership alone permits release planning. Editing the project uses separate team rights', () => {
  assert.equal(canPlan(project, lead), true)
  assert.equal(canPlan(project, member), false)
  assert.equal(canPlan(project, admin), true)
  assert.equal(canEditProject(project, [team], member), true)
  assert.equal(canEditProject(project, [team], lead), false)
  const draft = startProjectDraft(project.id, project)
  draft.fields = { ...draft.fields, symbol: 'forschung' }
  const updated = applyProjectDraft(draft, { ...project, frage: 'discussion-id' })!
  assert.equal(updated.frage, 'discussion-id')
  assert.equal(updated.symbol, 'forschung')
  assert.equal(updated.releases, project.releases)
  assert.equal(applyProjectDraft(draft, { ...project, symbol: 'produkt' }), null)
})

test('Release numbers are local to the project, normalized, date-checked and never silently overwritten', () => {
  assert.equal(prepareRelease({ ...release, version: ' V1.2 ' }).version, release.version)
  assert.equal(releaseProblem(release, project), undefined)
  for (const change of [{ version: 'v1' }, { version: later.version }, { datum: '2027-02-29' }, { status: 'unknown' }]) {
    assert.ok(releaseProblem({ ...release, ...change }, project))
  }
  const change = { ...release, version: 'v1.3' }
  const saved = applyRelease(project, release, change)!
  assert.deepEqual(saved.releases, [later, change])
  assert.equal(applyRelease(saved, release, change), saved)
  assert.equal(applyRelease(saved, release, { ...release, titel: 'Zweite Änderung' }), null)
  const added = applyRelease(project, undefined, { ...release, id: 'another', version: 'v1.11' })!
  assert.equal(added.releases?.length, 3)
  assert.equal(project.releases?.length, 2)
})

test('Roadmaps sort versions numerically, retain completed work and exclude rejected and unrelated tasks', () => {
  const planned = { ...task, release: release.id }
  const done = withStatus({ ...planned, id: 'done' }, 'fertig')
  const { groups, options } = roadmap(project, [planned, done, task, withStatus(task, 'fertig'), withStatus(planned, 'abgelehnt'), { ...planned, projekt: 'other' }])
  assert.deepEqual(options.map(option => option.value), ['', 'first', 'next'])
  assert.deepEqual(roadmap({ ...project, releases: [] }, [task]).options, [])
  assert.deepEqual(groups.map(group => [group.release?.id, group.tasks.length, group.done]), [['first', 2, 1], ['next', 0, 0], [undefined, 1, 0]])
  assert.deepEqual(moveTask(planned, project, 'first', 'next'), { ...planned, release: 'next' })
  assert.equal(moveTask(planned, project, '', 'next'), null)
  assert.equal(moveTask(task, project, '', 'missing'), null)
  assert.equal(moveTask(planned, project, '', 'first'), planned)
  assert.equal(moveTask(planned, project, 'first', '')?.release, '')
})

test('Task filters distinguish open, active, mine, authored, completed and rejected entries', () => {
  const active = withStatus({ ...task, id: 'started', person: 'Kim' }, 'arbeit')
  const rejected = withStatus({ ...task, id: 'rejected' }, 'abgelehnt')
  const done = withStatus({ ...task, id: 'done' }, 'fertig')
  const rows = [task, active, rejected, done]
  assert.deepEqual(filterTasks(rows, 'all', 'Kim'), [task, active, done])
  assert.deepEqual(filterTasks(rows, 'created', 'Max'), rows)
  assert.deepEqual(filterTasks(rows, 'mine', 'Kim'), [active])
  assert.deepEqual(filterTasks(rows, 'open', 'Kim'), [task])
  assert.deepEqual(filterTasks(rows, 'in-progress', 'Kim'), [active])
  assert.deepEqual(filterTasks(rows, 'done', 'Kim'), [done])
  assert.deepEqual(filterTasks(rows, 'rejected', 'Kim'), [rejected])
})

test('Task edits require active assignees and valid releases while preserving legacy assignments and new comments', () => {
  const started = withStatus(task, 'arbeit')
  assert.ok(taskProblem(started, task, data))
  assert.ok(taskProblem({ ...started, person: 'Inaktiv' }, task, data))
  assert.equal(taskProblem({ ...started, person: 'Kim' }, task, data), undefined)
  assert.ok(taskProblem({ ...task, release: 'missing' }, task, data))
  assert.equal(taskProblem({ ...task, release: release.id }, task, data), undefined)
  const old = { ...started, person: 'Inaktiv' }
  assert.equal(taskProblem({ ...old, inhalt: 'Text' }, old, data), undefined)
  const local = { ...task, titel: 'Neu', status: 'fertig' as const }
  const updated = addComment({ ...task, person: 'Kim' }, { person: 'Max', zeit: 1, inhalt: 'Zeile' }, 0)!
  assert.deepEqual(applyTaskDraft(task, local, updated), { ...updated, titel: 'Neu', status: 'fertig', fertig: true })
  const concurrent = { ...updated, titel: 'Abweichung' }
  assert.equal(applyTaskDraft(task, local, concurrent), null)
  assert.equal(reviewTaskDraft(task, local, concurrent).person, 'Kim')
  assert.equal(applyTaskDraft(task, { ...task, projekt: 'different' }, { ...task, release: 'first' }), null)
  assert.equal(applyTaskDraft(undefined, task, { ...task, titel: 'Andere Aufgabe' }), null)
})

test('Task comment corrections require authorship and a matching base. Deletion strips content and keeps the slot', () => {
  const first = { person: 'Max', zeit: 1, inhalt: 'Privater Entwurf', umfrage: { optionen: ['A', 'B'], mehrfach: false, ohneNamen: true, frist: null } }
  const second = { person: 'Kim', zeit: 2, inhalt: 'Antwort' }
  const before = { ...task, kommentare: [first, second] }
  assert.equal(reviseTaskComment(before, 0, first, lead, null), null)
  assert.equal(reviseTaskComment(before, 0, first, admin, 'Änderung'), null)
  const edited = reviseTaskComment(before, 0, first, member, 'Korrektur')!
  assert.deepEqual(edited.kommentare[0], { ...first, inhalt: 'Korrektur', bearbeitet: true })
  assert.equal(reviseTaskComment(edited, 0, first, member, 'Stale'), null)
  const removed = reviseTaskComment(before, 0, first, admin, null)!
  assert.deepEqual(removed.kommentare, [{ person: 'Max', zeit: 1, inhalt: 'Dieser Kommentar wurde gelöscht.', geloescht: true }, second])
})

test('Editor attachments use the existing Markdown contract, reject unsupported files and enforce byte and count limits', () => {
  const id = 'fd20f5ba381c597b'
  const mb = 1024 * 1024
  assert.equal(base64Size('QQ=='), 1)
  assert.equal(attachmentFormat('notes.MD', 'application/octet-stream'), 'text/markdown')
  assert.equal(fileProblem('text/markdown', mb), undefined)
  assert.ok(fileProblem('text/markdown', mb + 1))
  assert.ok(fileProblem('video/mp4', 10 * mb + 1))
  assert.ok(fileProblem('text/html', 10))
  assert.equal(selectionProblem([{ size: 25 * mb }]), undefined)
  assert.ok(selectionProblem([{ size: 25 * mb + 1 }]))
  assert.ok(selectionProblem(Array.from({ length: 21 }, () => ({ size: 1 }))))
  for (const [format, kind] of [['image/jpeg', 'bild'], ['video/quicktime', 'video'], ['application/pdf', 'pdf'], ['text/markdown', 'md']] as const) {
    assert.equal(attachmentText({ id, name: '[Beispiel]\\', format }), '![Beispiel](' + kind + ':' + id + ')')
  }
})
