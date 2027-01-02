import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import { clearDrafts, getDraft, setDraft, submitDraft, subscribeDraft } from '../src/data/drafts.ts'
import { startPoll } from '../src/domain/polls.ts'

const key = 'question/1/test'
const poll = { ...startPoll(), title: 'Wann?', options: ['Mo', 'Di'] }
const success = { ok: true } as const
const failOnDuplicate = async () => assert.fail('A second submission started')

afterEach(clearDrafts)

test('Repeated sends share a lock, and sending leaves a newer body and poll untouched', async () => {
  setDraft(key, { text: 'Erste Antwort', replyTo: '1', poll })
  const { promise, resolve } = Promise.withResolvers<typeof success>()
  const pending = submitDraft(key, async draft => {
    assert.equal(draft.text, 'Erste Antwort')
    return promise
  })
  const next = { ...poll, title: 'An welchem Tag?' }
  setDraft(key, { text: 'Fortsetzung', replyTo: '2', poll: next })
  await submitDraft(key, failOnDuplicate)
  resolve(success)
  assert.equal(await pending, success)
  assert.deepEqual(getDraft(key), { text: 'Fortsetzung', replyTo: '2', images: [], poll: next })
  await submitDraft(key, async () => success)
  assert.deepEqual(getDraft(key), { text: '', images: [] })
})

test('A pending save separates follow-up typing and restores both texts after failure', async () => {
  setDraft(key, { text: 'Erste Nachricht', poll })
  const result = submitDraft(key, async () => ({ ok: false, message: 'Offline' }))
  assert.equal(getDraft(key).text, 'Erste Nachricht')
  setDraft(key, { text: 'Fortsetzung' })
  assert.deepEqual(getDraft(key), { text: 'Fortsetzung', images: [] })
  await result
  assert.deepEqual(getDraft(key), { text: 'Erste Nachricht\n\nFortsetzung', poll, images: [] })
})

test('A pending save keeps the follow-up text without attaching the previous poll again', async () => {
  setDraft(key, { text: 'Abstimmung', poll })
  const pending = submitDraft(key, async () => success)
  setDraft(key, { text: 'Weiter' })
  await pending
  assert.equal(getDraft(key).text, 'Weiter')
  assert.equal(getDraft(key).poll, undefined)
})

test('A delayed save removes only the delivered quote and file even when the file moved', async () => {
  const file = { id: 'one', name: 'one.png', format: 'image/png', preview: '', inhalt: '', position: 1 }
  const next = { ...file, id: 'two' }
  setDraft(key, { text: 'Erste Antwort', images: [file], replyTo: '3' })
  const pending = submitDraft(key, async () => success)
  setDraft(key, { text: 'Nächste Antwort', images: [{ ...file, position: 4 }, next] })
  await pending
  assert.deepEqual(getDraft(key).images, [next])
  assert.equal(getDraft(key).replyTo, undefined)
  assert.equal(getDraft(key).text, 'Nächste Antwort')
})

test('Failed and interrupted sends retain the draft and release the lock for retries', async () => {
  setDraft(key, { text: 'Mein Beitrag', poll })
  const draft = getDraft(key)
  const failure = { ok: false, message: 'Conflict' } as const
  assert.equal(await submitDraft(key, async () => failure), failure)
  assert.equal(getDraft(key), draft)
  await assert.rejects(submitDraft(key, async () => { throw new Error('Interrupted') }), /Interrupted/)
  assert.equal(getDraft(key), draft)
  assert.equal(await submitDraft(key, async () => success), success)
})

test('A response from before sign-out cannot unlock or clear a new session', async () => {
  setDraft(key, { text: 'Vorher' })
  const previous = submitDraft(key, async () => success)
  clearDrafts()
  setDraft(key, { text: 'Nachher' })
  const failure = { ok: false, message: 'Interrupted' } as const
  const { promise, resolve } = Promise.withResolvers<typeof failure>()
  const current = submitDraft(key, () => promise)
  assert.equal(await previous, undefined)
  assert.equal(getDraft(key).text, 'Nachher')
  await submitDraft(key, failOnDuplicate)
  resolve(failure)
  assert.equal(await current, failure)
  assert.equal(getDraft(key).text, 'Nachher')
})

test('Typing notifies only subscribers for the current draft. Sign-out invalidates all mounted forms', () => {
  const seen: string[] = []
  const stop = subscribeDraft(key, () => seen.push('reply'))
  const other = subscribeDraft('task/1/test', () => seen.push('task'))
  try {
    setDraft(key, { text: 'Ein' })
    setDraft(key, { text: 'Ein Beitrag' })
    assert.deepEqual(seen, ['reply', 'reply'])
    clearDrafts()
    stop()
    setDraft(key, { text: 'Neu' })
    assert.deepEqual(seen, ['reply', 'reply', 'reply', 'task'])
  } finally { stop(); other() }
})
