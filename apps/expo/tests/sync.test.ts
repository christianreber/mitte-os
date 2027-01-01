import assert from 'node:assert/strict'
import { test } from 'node:test'

import { invalidateMeetings, readMeetings } from '../src/data/meeting-list.ts'
import { createReadReceipts } from '../src/data/read-receipts.ts'
import { selectConversations } from '../src/domain/conversations.ts'
import { applyOverlays, mergeSnapshot } from '../src/domain/snapshot.ts'
import type { Overlay } from '../src/domain/snapshot.ts'
import type { Message, Snapshot } from '../src/domain/types.ts'

function snapshot(count: number): Snapshot {
  const messages = Array.from({ length: count }, (_, id): Message => ({
    id: String(id), von: 'Max', an: 'Kim', inhalt: 'Beispiel ' + id, zeit: id, gelesen: []
  }))
  return {
    version: 1, profil: { name: 'Kim', id: 1, mail: 'kim@example.org', verwaltung: false },
    fassungen: Object.fromEntries(messages.map(message => ['nachrichten/' + message.id, 1])),
    daten: {
      nachrichten: messages, projekte: [], aufgaben: [], dokumente: [], feedback: [], fragen: [], teams: [],
      konten: [{ konto: 2, name: 'Max', status: 'aktiv' }]
    }
  }
}

test('Only seen direct messages are acknowledged in batches of at most 100, even on repeated focus', async () => {
  const state = snapshot(210)
  const messages = state.daten.nachrichten
  messages[0]!.an = ['Kim', 'Lou']
  messages[1]!.an = 'Lou'
  messages[2]!.gelesen = ['Kim']
  const requests: number[] = []
  let reads = 0
  const queue = createReadReceipts(() => state, async (id, changes) => {
    assert.equal(id, 1)
    for (const change of changes) {
      assert.equal(change.fassung, 1)
      assert.deepEqual(change.wert.gelesen, ['Kim'])
      assert.ok(Number(change.wert.id) >= 3 && Number(change.wert.id) < 205)
    }
    requests.push(changes.length)
    return new Response()
  }, async () => { reads++ })
  await Promise.all([queue.mark(messages.slice(0, 205)), queue.mark(messages.slice(0, 205))])
  assert.deepEqual(requests, [100, 100, 2])
  assert.equal(reads, 3)
  assert.ok(messages[3]?.gelesen.length === 0)
})

test('A concurrent acknowledgement is dropped and the remaining entry rebased before a retry', async () => {
  const state = snapshot(2)
  const attempts: number[][] = []
  const queue = createReadReceipts(() => state, async (_, changes) => {
    attempts.push(changes.map(item => item.fassung))
    return new Response(null, { status: attempts.length === 1 ? 409 : 200 })
  }, async () => {
    state.daten.nachrichten[0]!.gelesen = ['Kim']
    state.fassungen['nachrichten/1'] = 3
  })
  await queue.mark(state.daten.nachrichten)
  assert.deepEqual(attempts, [[1, 1], [3]])
})

test('Throttled and offline receipts wait, retry a bounded number of times, then stop', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const state = snapshot(1)
  let attempts = 0
  const queue = createReadReceipts(() => state, async () => {
    attempts++
    if (attempts === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '8' } })
    throw new Error('Offline')
  }, async () => {})
  const tick = async (ms: number) => {
    context.mock.timers.tick(ms)
    await new Promise(resolve => setImmediate(resolve))
  }
  await queue.mark(state.daten.nachrichten)
  await queue.mark(state.daten.nachrichten)
  await tick(7999)
  assert.equal(attempts, 1)
  await tick(1)
  assert.equal(attempts, 2)
  await tick(8000)
  await tick(32_000)
  await tick(600_000)
  assert.equal(attempts, 4)
  assert.deepEqual(state.daten.nachrichten[0]!.gelesen, [])
})

test('Signing out cancels pending acknowledgements and scheduled retries', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const state = snapshot(2)
  let attempts = 0
  const queue = createReadReceipts(() => state, async () => {
    attempts++
    return new Response(null, { status: 500 })
  }, async () => {})
  await queue.mark(state.daten.nachrichten)
  queue.cancel()
  context.mock.timers.tick(60_000)
  await queue.mark(state.daten.nachrichten)
  assert.equal(attempts, 1)
  const other = createReadReceipts(() => state, async () => {
    await Promise.resolve()
    return new Response()
  }, async () => { assert.fail('A late acknowledgement must not refresh another session') })
  const pending = other.mark(state.daten.nachrichten)
  other.cancel()
  await pending
})

test('Unchanged sections and conversation lists keep identity until the relevant account data changes', () => {
  const state = snapshot(2)
  state.profil.persoenlich = { gruppen: { other: 2 } }
  const select = selectConversations()
  const rooms = select(state.profil, state.daten)
  const payload = {
    ...state, version: 2, basis: 1,
    daten: { ...state.daten, konten: structuredClone(state.daten.konten), nachrichten: ['0', '1'] }
  }
  const next = mergeSnapshot(state, payload)!
  assert.equal(next.daten.nachrichten, state.daten.nachrichten)
  assert.equal(next.daten.konten, state.daten.konten)
  assert.equal(select(structuredClone(state.profil), next.daten), rooms)
  assert.notEqual(select({ ...state.profil, persoenlich: { gruppen: { other: 3 } } }, next.daten), rooms)
  assert.notEqual(select({ ...state.profil, id: 2 }, next.daten), rooms)
  const changed = mergeSnapshot(state, { ...payload, daten: { ...payload.daten, nachrichten: ['1', '0'], konten: [] } })!
  assert.equal(changed.daten.nachrichten[0]?.id, '1')
  assert.notEqual(changed.daten.konten, state.daten.konten)
  assert.notEqual(select(state.profil, changed.daten), rooms)
})

test('An overlay is applied once per id. The latest one wins and insertion order is preserved', () => {
  const state = snapshot(2)
  const messages = snapshot(4).daten.nachrichten
  const entries = messages.map((value): Overlay => ({ section: 'nachrichten', value, revision: 1, state: 'sending' }))
  const data = applyOverlays(state.daten, [
    ...entries, { ...entries[2]!, value: { ...messages[2]!, inhalt: 'Korrektur' } }
  ])
  assert.equal(data.fragen, state.daten.fragen)
  assert.deepEqual(data.nachrichten.map(entry => entry.id), ['0', '1', '2', '3'])
  assert.equal(data.nachrichten[2]?.inhalt, 'Korrektur')
  assert.equal(state.daten.nachrichten.length, 2)
})

test('Private meeting lists share short-lived reads, never errors, different accounts or invalidated results', async () => {
  let count = 0
  const load = async () => Response.json([{ id: ++count }])
  const first = readMeetings(1, load)
  assert.equal(first, readMeetings(1, load))
  await first
  assert.equal(first, readMeetings(1, load))
  await readMeetings(1, load, true)
  assert.equal(count, 2)
  await readMeetings(2, load)
  assert.equal(count, 3)
  await readMeetings(2, async () => new Response(null, { status: 403 }), true)
  await readMeetings(2, load)
  assert.equal(count, 4)
  const previous = readMeetings(2, load, true)
  invalidateMeetings()
  assert.equal(await previous, undefined)
  await readMeetings(2, load)
  assert.equal(count, 6)
  invalidateMeetings()
})

test('A pending private meeting response cannot replace the next account or cache invalid JSON', async () => {
  invalidateMeetings()
  let resolve!: (response: Response) => void
  const pending = new Promise<Response>(accept => { resolve = accept })
  const first = readMeetings(1, () => pending)
  const current = readMeetings(2, async () => Response.json([{ id: 'current' }]))
  resolve(Response.json([{ id: 'previous' }]))
  assert.equal(await first, undefined)
  assert.deepEqual(await current, { value: [{ id: 'current' }] })
  assert.equal(readMeetings(2, async () => assert.fail('Unexpected reload')), current)
  await assert.rejects(readMeetings(2, async () => new Response('{'), true), SyntaxError)
  assert.deepEqual(await readMeetings(2, async () => Response.json([])), { value: [] })
  invalidateMeetings()
})
