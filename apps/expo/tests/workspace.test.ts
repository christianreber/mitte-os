import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildConversations } from '../src/domain/conversations.ts'
import { inbox, searchWorkspace } from '../src/domain/discovery.ts'
import { addComment } from '../src/domain/submissions.ts'
import { appendEdition, canCloseTicket, createTicket } from '../src/domain/library.ts'
import { profileChanges } from '../src/domain/profile.ts'
import type { Feedback, Profile, WorkspaceData } from '../src/domain/types.ts'

const profile: Profile = { id: 2, name: 'Kim Beispiel', mail: 'kim@example.org', verwaltung: false }
const fields = { person: profile.name, zeit: 1, inhalt: 'Text' }
const first = { id: 'one', titel: 'Plan für Köln', ...fields }
const article = { id: 'doc', fassungen: [first], kommentare: [fields] }
const ticket: Feedback = { id: 'report', titel: 'Termin', art: 'fehler', ...fields, erledigt: false, kommentare: [] }
const data: WorkspaceData = {
  konten: [], teams: [], projekte: [], aufgaben: [], fragen: [], nachrichten: [], dokumente: [article], feedback: [ticket]
}

test('Editing a stale article never replaces another revision or loses a concurrent comment', () => {
  const change = { ...first, id: 'two', inhalt: 'Entwurf' }
  const next = appendEdition(article, article.id, first.id, change)!
  assert.deepEqual(next.fassungen, [first, change])
  assert.equal(appendEdition(next, article.id, first.id, change), next)
  assert.equal(appendEdition(next, article.id, first.id, { ...change, id: 'three' }), null)
  const comment = { ...fields, zeit: 2, inhalt: 'Antwort' }
  const commented = addComment(next, comment, 1)!
  assert.equal(addComment(commented, comment, 1), commented)
  assert.deepEqual(commented.kommentare, [fields, comment])
  assert.equal(addComment(undefined, comment, 0), null)
})

test('Only the author and administrators can change a ticket status', () => {
  assert.ok(canCloseTicket(ticket, profile))
  assert.ok(canCloseTicket(ticket, { name: 'Max', verwaltung: true }))
  assert.ok(!canCloseTicket(ticket, { name: 'Max', verwaltung: false }))
})

test('Profile changes carry previous values and omit untouched or unexpected fields', () => {
  assert.deepEqual(profileChanges({ ort: 'Köln', telefon: '123', beitrag: 'A' },
    { ort: 'Köln', telefon: '', beitrag: ' B ', verwaltung: 'true' }),
  { telefon: '', 'bisher-telefon': '123', beitrag: 'B', alterBeitrag: 'A' })
  assert.deepEqual(profileChanges({}, { ort: 'Berlin' }), { ort: 'Berlin', alterOrt: '' })
})

test('Related alerts are grouped and deleted comments and direct messages stay out of the inbox', () => {
  const account = { ...profile, hinweise: [
    { id: 1, art: 'artikel', ziel: 'wissen/doc/kommentare?kommentar=1' },
    { id: 2, art: 'erwaehnung', ziel: 'wissen/doc?kommentar=1', zeit: 1700000000000 },
    { id: 3, art: 'direkt', ziel: 'nachrichten/mitglied-Max' }
  ] }
  assert.deepEqual(inbox(account, data).map(item => item.notices.length), [2])
  assert.deepEqual(inbox(account, data)[0].notices.map(notice => [notice.author, notice.zeit]),
    [[fields.person, undefined], [fields.person, 1700000000000]])
  assert.equal(inbox({ ...account, persoenlich: { post: ['1', '2'] } }, data).length, 0)
  assert.equal(inbox(account, { ...data, dokumente: [{ ...article, kommentare: [{ ...fields, geloescht: true }] }] }).length, 0)
})

test('Search is accent insensitive and uses only conversations the member can read', () => {
  const rooms = buildConversations(profile, [
    { id: 'mine', von: 'Max', an: profile.name, zeit: 1, inhalt: 'Privat', gelesen: [] },
    { id: 'another', von: 'Max', an: 'Kim 2', zeit: 2, inhalt: 'Fremd', gelesen: [] }
  ], ['Max', 'Kim 2'])
  assert.deepEqual(searchWorkspace('KOLN plan', data, rooms).map(item => item.href), ['/library/doc'])
  assert.deepEqual(searchWorkspace('privat', data, rooms).map(item => item.href), ['/messages/member-Max?message=mine'])
  assert.deepEqual(searchWorkspace('Fremd', data, rooms), [])
  assert.deepEqual(searchWorkspace(' ', data, rooms), [])
})

test('A lost acknowledgment does not discard a second edited draft with the same ID', () => {
  const submitted = { ...ticket, zeit: 2, erledigt: true }
  assert.equal(createTicket(submitted, ticket), submitted)
  assert.equal(createTicket(submitted, { ...ticket, inhalt: 'Nächster Versuch' }), null)
  assert.equal(createTicket(submitted, { ...ticket, art: 'wunsch' }), null)
  assert.equal(appendEdition(article, article.id, undefined, { ...first, inhalt: 'Neu' }), null)
})
