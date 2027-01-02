import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import { createDraftRecovery } from '../src/data/draft-recovery.ts'
import { clearDrafts, getDraft, restoreDrafts, setDraft, submitDraft, suspendDrafts, type Draft } from '../src/data/drafts.ts'
import { startPoll } from '../src/domain/polls.ts'
import { addComment, sameMessage } from '../src/domain/submissions.ts'
import type { Feedback, Message } from '../src/domain/types.ts'

const key = 'task/1/a'
const poll = { ...startPoll(), title: 'Auswahl', options: ['A', 'B'] }
const first = { person: 'Kim', inhalt: 'Bitte prüfen', zeit: 1 }
const ticket: Feedback = { id: 'a', person: 'Kim', inhalt: '', art: 'fehler', zeit: 1, titel: 'Test', erledigt: false, kommentare: [first] }

afterEach(() => {
  clearDrafts()
  Reflect.deleteProperty(globalThis, 'window')
})

test('Only the same member resumes drafts after expiry, never after signing out', async () => {
  setDraft(key, { text: 'Vorher', poll })
  const pending = submitDraft(key, async () => ({ ok: true }))
  suspendDrafts(1)
  assert.equal(getDraft(key).text, '')
  restoreDrafts(1)
  assert.equal(await pending, undefined)
  assert.equal(getDraft(key).text, 'Vorher')
  suspendDrafts(1)
  restoreDrafts(2)
  restoreDrafts(1)
  assert.equal(getDraft(key).text, '')
  setDraft(key, { text: 'Anderer Text' })
  suspendDrafts(1)
  clearDrafts()
  restoreDrafts(1)
  assert.equal(getDraft(key).text, '')
})

function storage() {
  const values = new Map<string, string>()
  return {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => values.set(name, value),
    removeItem: (name: string) => values.delete(name),
    values
  }
}

test('A web redirect preserves only scoped composer text and polls for one login, never files or other forms', () => {
  const sessionStorage = storage()
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { sessionStorage, localStorage: storage() } })
  const draft: Draft = { text: 'Nachfrage', poll, offset: 2, replyTo: '1',
    images: [{ id: 'example', name: 'private', preview: 'private', format: 'image/png', inhalt: 'private' }] }
  const entries = new Map([[key, draft], ['application/1', { text: 'private', images: [] }], ['task/2/b', draft]])
  createDraftRecovery().suspend(1, entries, new Map([['profile/1', 'private']]))
  assert.doesNotMatch([...sessionStorage.values.values()].join(), /private/)
  const drafts = new Map<string, Draft>()
  const forms = new Map()
  createDraftRecovery().restore(1, drafts, forms)
  assert.equal(drafts.size, 1)
  assert.equal(drafts.get(key)?.text, draft.text)
  assert.equal(drafts.get(key)?.offset, 2)
  assert.equal(drafts.get(key)?.poll?.title, poll.title)
  assert.deepEqual(drafts.get(key)?.images, [])
  assert.equal(forms.size, 0)
  assert.equal(sessionStorage.values.size, 0)
})

test('A consent prompt cannot extend or transfer a suspended draft to another member', context => {
  context.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const sessionStorage = storage()
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { sessionStorage, localStorage: storage() } })
  const entries = new Map([[key, { text: 'Nur für mich', images: [] }]])
  const recovery = createDraftRecovery()
  recovery.suspend(1, entries, new Map())
  recovery.retainFor(2)
  assert.equal(sessionStorage.values.size, 0)
  const drafts = new Map()
  recovery.restore(1, drafts, new Map())
  assert.equal(drafts.size, 0)

  recovery.suspend(1, entries, new Map())
  context.mock.timers.tick(29 * 60 * 1000)
  createDraftRecovery().retainFor(1)
  assert.equal(sessionStorage.values.size, 1)
  context.mock.timers.tick(2 * 60 * 1000)
  createDraftRecovery().restore(1, drafts, new Map())
  assert.equal(drafts.size, 0)
})

test('Tab handoffs expire, respect other windows signing out, and tolerate invalid or unavailable storage', context => {
  context.mock.timers.enable({ apis: ['Date'], now: 1000 })
  const sessionStorage = storage()
  const localStorage = storage()
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { sessionStorage, localStorage } })
  const entries = new Map([[key, { text: 'Nur für mich', images: [] }]])
  const empty = new Map()
  for (const change of ['member', 'expiry', 'signout', 'invalid', 'blocked']) {
    createDraftRecovery().suspend(1, entries, new Map())
    if (change === 'expiry') context.mock.timers.tick(31 * 60 * 1000)
    if (change === 'signout') localStorage.setItem('mitte.expo.signedOut', 'new')
    if (change === 'invalid') sessionStorage.setItem('mitte.expo.drafts.v1', '{')
    if (change === 'blocked') sessionStorage.getItem = () => { throw new Error('Storage disabled') }
    createDraftRecovery().restore(change === 'member' ? 2 : 1, empty, new Map())
    assert.equal(empty.size, 0)
    assert.equal(sessionStorage.values.size, 0)
  }
})

test('A retry keeps its cursor across server timestamps and navigation, while a new identical comment is intentional', async () => {
  setDraft(key, { text: first.inhalt })
  const stored = addComment(ticket, { ...first, zeit: 100 }, 1)!
  await submitDraft(key, async draft => {
    assert.equal(draft.offset, 1)
    return { ok: false, message: 'Lost acknowledgement' }
  }, 1)
  await submitDraft(key, async draft => {
    assert.equal(addComment(stored, { ...first, zeit: 200 }, draft.offset!), stored)
    return { ok: true }
  }, 2)
  setDraft(key, { text: first.inhalt })
  await submitDraft(key, async draft => {
    assert.equal(addComment(stored, { ...first, zeit: 300 }, draft.offset!)?.kommentare.length, 3)
    return { ok: true }
  }, 2)
  assert.equal(addComment(stored, first, 3), null)
})

test('Comments and messages match immutable content even if the server updates timestamps and read receipts', () => {
  const poll = { titel: 'Wann?', mehrfach: false, ohneNamen: true, optionen: ['Mo', 'Di'], frist: null }
  const message: Message = { id: 'm', an: 'Kim', von: 'Max', inhalt: 'Text', gelesen: [], zeit: 1, umfrage: poll }
  const stored = { ...message, zeit: 99, gelesen: ['Kim'], umfrage: { frist: null, mehrfach: false, ohneNamen: true, titel: 'Wann?', optionen: ['Mo', 'Di'] } }
  assert.ok(sameMessage(message, stored))
  for (const change of [{ id: 'other' }, { an: 'Lea' }, { von: 'Lea' }, { inhalt: 'Neu' }, { antwortAuf: 'x' }, { umfrage: undefined }]) {
    assert.equal(sameMessage(message, { ...stored, ...change }), false)
  }
  const comment = { ...first, umfrage: poll }
  const posted = addComment(ticket, comment, 1)!
  assert.equal(addComment(posted, { ...first, umfrage: stored.umfrage }, 1), posted)
  assert.equal(addComment(posted, first, 1)?.kommentare.length, 3)
})

test('Messages crossing expiry return as drafts only when the new snapshot lacks their ID', () => {
  const name = 'messages/1/Max'
  const first: Message = { id: 'm1', an: 'Max', von: 'Kim', inhalt: 'Schon da', zeit: 1, gelesen: [] }
  const last = { ...first, id: 'm2', inhalt: 'Vorher\n\n![Bild](bild:1234)' }
  setDraft(name, { text: 'Nachher' })
  suspendDrafts(1, [first, last])
  restoreDrafts(1, [first])
  assert.equal(getDraft(name).text, 'Vorher\n\nNachher')
})

test('An unconfirmed message survives a reload without its files and only for the same member', () => {
  const message: Message = { id: 'm1', an: ['Max', 'Lea'], von: 'Kim', inhalt: 'Bis gleich', zeit: 1, gelesen: [], antwortAuf: 'm0',
    umfrage: { titel: 'Wann?', optionen: ['Mo', 'Di'], mehrfach: false, ohneNamen: false, frist: null } }
  const recovery = createDraftRecovery()
  const raw = recovery.checkpoint(1, new Map(), new Map(), undefined, [{ ...message, private: 'private' } as Message])!
  assert.doesNotMatch(raw, /private/)
  assert.deepEqual(restoreDrafts(1, [], raw), [message])
  assert.deepEqual(restoreDrafts(1, [message], raw), [])
  assert.deepEqual(restoreDrafts(2, [], raw), [])
  const broken = JSON.stringify({ ...JSON.parse(raw), unsent: [null, { ...message, an: 1 }, { ...message, inhalt: undefined }] })
  assert.deepEqual(restoreDrafts(1, [], broken), [])
})

test('After expiry an unconfirmed message returns once, as composer text', () => {
  const message: Message = { id: 'm1', an: 'Max', von: 'Kim', inhalt: 'Bis gleich', zeit: 1, gelesen: [] }
  const raw = createDraftRecovery().checkpoint(1, new Map(), new Map(), undefined, [message])
  suspendDrafts(1, [message])
  assert.deepEqual(restoreDrafts(1, [], raw), [])
  assert.equal(getDraft('messages/1/Max').text, 'Bis gleich')
})
