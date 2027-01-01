import assert from 'node:assert/strict'
import { test } from 'node:test'

import { projectById } from '../src/domain/project-index.ts'
import { mergeSnapshot } from '../src/domain/snapshot.ts'
import type { DeltaSnapshot, Project, Snapshot } from '../src/domain/types.ts'
import { newTask } from '../src/domain/tasks.ts'

test('Long lists reuse one project index per snapshot and never carry titles between accounts', () => {
  let visits = 0
  const projects: Project[] = Array.from({ length: 1000 }, (_, i) => ({
    get id() { visits++; return String(i) }, titel: 'Projekt ' + i, ziel: '', person: '', team: '', phase: 1
  }))
  for (let i = 0; i < 1000; i++) assert.equal(projectById(projects, String(i))?.titel, 'Projekt ' + i)
  assert.equal(visits, 1000)
  assert.equal(projectById([], '999'), undefined)
  assert.equal(projectById([{ ...projects[999]!, titel: 'Neu' }], '999')?.titel, 'Neu')
})

test('One changed task in a thousand keeps the other row objects and the discussion section', () => {
  const tasks = Array.from({ length: 1000 }, (_, i) => newTask({
    id: String(i), nummer: i, titel: 'Aufgabe ' + i, inhalt: '', person: '', erstelltVon: 'Kim', projekt: ''
  }))
  const state: Snapshot = {
    profil: { id: 1, name: 'Kim', mail: 'kim@example.org', verwaltung: false }, version: 1,
    daten: { konten: [], aufgaben: tasks, fragen: [], nachrichten: [], projekte: [], teams: [], dokumente: [], feedback: [] },
    fassungen: Object.fromEntries(tasks.map(task => ['aufgaben/' + task.id, 1]))
  }
  const delta: DeltaSnapshot = {
    ...state, version: 2, basis: 1, fassungen: { ...state.fassungen, 'aufgaben/7': 2 },
    daten: { ...state.daten, aufgaben: tasks.map(task => task.id === '7' ? { ...task, titel: 'Neu' } : task.id) }
  }
  const updated = mergeSnapshot(state, delta)!
  assert.equal(updated.daten.fragen, state.daten.fragen)
  assert.equal(updated.daten.aufgaben[7]?.titel, 'Neu')
  assert.equal(updated.daten.aufgaben.filter((task, i) => task !== tasks[i]).length, 1)
})
