import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import { draftStorage } from '../src/data/draft-storage.ts'
import { clearDrafts, forgetDrafts, installDraftStorage, keepUnsent, restoreDrafts, setDraft, submitDraft } from '../src/data/drafts.ts'

afterEach(() => {
  clearDrafts()
  Reflect.deleteProperty(globalThis, 'window')
  Reflect.deleteProperty(globalThis, 'document')
})

function session() {
  const values = new Map<string, string>()
  const sessionStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) }
  }
  const browser = Object.assign(new EventTarget(), { sessionStorage })
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: new EventTarget() })
  installDraftStorage(draftStorage)
  restoreDrafts(1)
  return () => !browser.dispatchEvent(new Event('beforeunload', { cancelable: true }))
}

test('Exit protects a comment in flight but not saved edits or intentional sign-out', async () => {
  const warns = session()
  const key = 'question/1/thread'
  setDraft(key, { text: 'Kommentar' })
  assert.equal(warns(), false)
  await submitDraft(key, async () => {
    assert.equal(warns(), true)
    return { ok: true }
  })
  assert.equal(warns(), false)
  assert.equal(await draftStorage.read(), null)
  keepUnsent([{ id: 'm1', an: 'Kim', von: 'Max', inhalt: 'Noch unterwegs', zeit: 1, gelesen: [] }])
  assert.equal(warns(), false)
  restoreDrafts(1, [], null, () => true)
  assert.equal(warns(), true)
  forgetDrafts()
  assert.equal(warns(), false)
  assert.equal(await draftStorage.read(), null)
})

test('If tab storage fails, ordinary writing also needs protection', () => {
  const warns = session()
  const key = 'messages/1/Max'
  window.sessionStorage.setItem = () => { throw new Error('Quota exceeded') }
  setDraft(key, { text: 'Noch nicht gespeichert' })
  assert.equal(warns(), true)
  setDraft(key, { text: '' })
  assert.equal(warns(), false)
})
