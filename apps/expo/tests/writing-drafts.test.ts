import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import { createDraftRecovery } from '../src/data/draft-recovery.ts'
import { clearDrafts, forgetDrafts, installDraftStorage, keepDraftsForConsent, restoreDrafts, setDraft, submitDraft, type Draft } from '../src/data/drafts.ts'
import { startPoll } from '../src/domain/polls.ts'
import { newTask } from '../src/domain/tasks.ts'

afterEach(() => {
  clearDrafts()
  Reflect.deleteProperty(globalThis, 'window')
})

test('A checkpoint contains only this account’s writing, never uploads, whole records or private forms', () => {
  const recovery = createDraftRecovery()
  const draft: Draft = { text: 'Überarbeiten', images: [{ id: 'secret', name: 'secret', preview: 'secret', format: 'image/png', inhalt: 'secret' }] }
  const task = newTask({ id: 'c', nummer: 1, titel: 'Aufgabe', inhalt: 'Text', person: '', erstelltVon: 'Kim', projekt: '' })
  const raw = recovery.checkpoint(2, new Map([
    ['question/2/first', draft], ['messages/3/user', { ...draft, text: 'secret' }]
  ]), new Map<string, unknown>([
    ['question-editor/2/new/poll/', { id: 'a', title: 'Thema', body: 'Mein **Text**', project: '', introduction: false, poll: startPoll(true, true) }],
    ['2/article/b', { id: 'b', version: 'rev', title: 'Titel', body: 'Text', base: 'previous', extra: 'secret' }],
    ['task-editor/2/new/////', { fields: { ...task, kommentare: ['secret'] } }],
    ['task-editor/2/c', { base: { ...task, inhalt: 'secret' }, fields: task }],
    ['2/screen-report/new', { title: 'secret' }], ['3/article/c', { title: 'secret' }],
    ['invitation/2', 'secret'], ['profile/2', 'secret'], ['application/2', 'secret']
  ]))
  assert.ok(raw)
  assert.doesNotMatch(raw, /secret/)
  const drafts = new Map(), forms = new Map()
  assert.equal(createDraftRecovery().resume(2, raw, drafts, forms), true)
  assert.equal(forms.size, 3)
  assert.equal(forms.get('question-editor/2/new/poll/').body, 'Mein **Text**')
  assert.equal(forms.get('2/article/b').base, 'previous')
  assert.deepEqual(forms.get('task-editor/2/new/////').fields, { ...task, frage: undefined, release: undefined, hilfe: undefined })
  assert.equal(drafts.size, 1)
  assert.deepEqual(drafts.get('question/2/first').images, [])
})

test('Foreign, expired, corrupt and logged-out snapshots cannot populate a new session', context => {
  context.mock.timers.enable({ apis: ['Date'], now: 1000 })
  let marker: string | null = null
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage: { getItem: () => marker } } })
  const recovery = createDraftRecovery()
  const raw = recovery.checkpoint(1, new Map([['messages/1/kim', { text: 'Private Nachricht', images: [] }]]), new Map())
  assert.ok(raw)
  const drafts = new Map(), forms = new Map()
  for (const invalid of ['{', 'null', raw.replace('"forms":[]', '"forms":[null]')]) {
    assert.equal(recovery.resume(1, invalid, drafts, forms), false)
  }
  assert.equal(recovery.resume(2, raw, drafts, forms), false)
  marker = 'signed-out'
  assert.equal(recovery.resume(1, raw, drafts, forms), false)
  marker = null
  context.mock.timers.tick(8 * 60 * 60 * 1000)
  assert.equal(recovery.resume(1, raw, drafts, forms), false)
  assert.equal(drafts.size, 0)
})

test('Typing is batched, hiding flushes immediately, and a delayed write cannot revive a sent or discarded draft', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const writes: (string | null)[] = []
  let hide = () => {}
  const adapter = {
    read: async () => null,
    write: (raw: string | null) => { writes.push(raw) },
    onHide: (flush: () => void) => { hide = flush; return () => { hide = () => {} } }
  }
  installDraftStorage(adapter)
  keepDraftsForConsent(1)
  clearDrafts()
  assert.deepEqual(writes.splice(0), [null])
  restoreDrafts(1, [], null)
  const key = 'question/1/thread'
  setDraft(key, { text: 'Erst' })
  setDraft(key, { text: 'Erster Text' })
  assert.equal(writes.length, 0)
  context.mock.timers.tick(250)
  assert.match(writes[0]!, /Erster Text/)
  setDraft(key, { text: 'Korrektur' })
  hide()
  assert.match(writes[1]!, /Korrektur/)
  await submitDraft(key, async () => ({ ok: true }))
  hide()
  assert.equal(writes.at(-1), null)
  setDraft(key, { text: 'Nicht wiederherstellen' })
  forgetDrafts()
  context.mock.timers.tick(500)
  assert.equal(writes.at(-1), null)
})
