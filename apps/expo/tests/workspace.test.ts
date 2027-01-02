import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildConversations } from '../src/domain/conversations.ts'
import { countTopics, inbox, searchWorkspace } from '../src/domain/discovery.ts'
import type { Meeting } from '../src/domain/events.ts'
import { addComment } from '../src/domain/submissions.ts'
import { appendEdition, canCloseTicket, createTicket } from '../src/domain/library.ts'
import { profileChanges } from '../src/domain/profile.ts'
import { openNotices } from '../src/domain/notifications.ts'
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

test('The feed keeps read activity in place without inflating the badge or confirming old mentions again', () => {
  const account = { ...profile, persoenlich: { post: ['2', '1'] }, hinweise: [
    { id: 3, art: 'artikel', ziel: 'wissen/doc/kommentare?kommentar=1' },
    { id: 2, art: 'feedback', ziel: 'feedback/report' },
    { id: 1, art: 'erwaehnung', ziel: 'wissen/doc?kommentar=1' }
  ] }
  assert.deepEqual(inbox(account, data).map(group => group.key), ['wissen/doc'])
  const feed = inbox(account, data, 'feed')
  assert.deepEqual(feed.map(group => [group.key, group.read]), [['wissen/doc', false], ['feedback/report', true]])
  assert.deepEqual(feed[0].notices.map(notice => notice.id), ['3'])
  const read = { ...account, persoenlich: { post: ['3', '2', '1'] } }
  assert.deepEqual(inbox(read, data), [])
  assert.deepEqual(inbox(read, data, 'feed').map(group => [group.key, group.read]), [['wissen/doc', true], ['feedback/report', true]])
  assert.deepEqual(inbox(profile, data, 'feed'), [])
})

test('The browser tab counts the same topics as the bell, including new ones in a hidden tab', () => {
  const account = { ...profile, hinweise: [
    { id: 1, art: 'artikel', ziel: 'wissen/doc/kommentare?kommentar=1' },
    { id: 2, art: 'erwaehnung', ziel: 'wissen/doc?kommentar=1' },
    { id: 3, art: 'feedback', ziel: 'feedback/report' },
    { id: 4, art: 'feedback', ziel: 'feedback/removed' }
  ] }
  const open = openNotices(account)
  assert.equal(open.length, 4)
  assert.equal(countTopics(open, account, data), 2)
  assert.equal(countTopics(open, account, data), inbox(account, data).length)
  // A hidden tab learns about these before it loads the entries themselves.
  const fresh = [{ id: '5', ziel: 'wissen/doc?kommentar=2' }, { id: '6', ziel: 'frage/new' }]
  assert.equal(countTopics([...open, ...fresh], account, data), 3)
  assert.equal(countTopics([], account, data), 0)
})

test('History respects legacy read state, removed targets and current moderation', () => {
  const source: WorkspaceData = {
    ...data,
    fragen: [{ ...first, grund: '', projekt: '', entwurf: '', beitraege: [fields], verlauf: [] }]
  }
  const account = { ...profile, persoenlich: { frueherGelesen: { one: 1 }, post: ['3', '4', '5'] }, hinweise: [
    { id: 5, art: 'artikel', ziel: 'wissen/doc/kommentare?kommentar=1' },
    { id: 4, art: 'direkt', ziel: 'nachrichten/mitglied-Max' },
    { id: 3, art: 'feedback', ziel: 'feedback/removed' },
    { id: 2, art: 'antwort', ziel: 'frage/one?kommentar=1' },
    { id: 1, art: 'diskussion', ziel: 'frage/one' }
  ] }
  assert.deepEqual(inbox(account, source), [])
  const hidden = { ...account, sperren: ['dokumente/doc/-1', 'fragen/one/1'] }
  assert.deepEqual(inbox(hidden, source, 'feed').map(group => group.notices.map(entry => entry.id)), [['1']])
  const deleted: WorkspaceData = { ...source, dokumente: [{ ...article, kommentare: [{ ...fields, geloescht: true }] }] }
  assert.deepEqual(inbox(account, deleted, 'feed').map(group => group.notices.map(entry => entry.id)), [['2', '1']])
})

test('Inbox excludes restricted topics, revisions and comments without hiding other replies', () => {
  const source: WorkspaceData = {
    ...data,
    fragen: [{
      ...first, grund: '', projekt: '', entwurf: '', beitraege: [fields, { ...fields, person: 'Alex' }],
      verlauf: [{ ...fields, ergebnis: 'Beschlossen' }]
    }]
  }
  const account = { ...profile, hinweise: [
    { id: 1, art: 'artikel', ziel: 'wissen/doc/kommentare?kommentar=1' },
    { id: 2, art: 'antwort', ziel: 'frage/one?kommentar=1' },
    { id: 3, art: 'erwaehnung', ziel: 'frage/one?kommentar=2' },
    { id: 4, art: 'entscheidung', ziel: 'entscheidung/one' },
    { id: 5, art: 'feedback', ziel: 'feedback/report' }
  ] }
  const sperren = ['dokumente/doc/-1', 'fragen/one/1', 'fragen/one/-1', 'feedback/report/0']
  assert.deepEqual(inbox({ ...account, sperren }, source).map(group => group.notices.map(entry => entry.author)), [['Alex']])
  assert.deepEqual(inbox({ ...account, sperren: ['fragen/one/0', 'dokumente/doc/1'] }, source).map(group => group.title), [ticket.titel])
})

test('Search is accent insensitive and uses only conversations the member can read', () => {
  const rooms = buildConversations(profile, [
    { id: 'mine', von: 'Max', an: profile.name, zeit: 1, inhalt: 'Privat', gelesen: [] },
    { id: 'another', von: 'Max', an: 'Kim 2', zeit: 2, inhalt: 'Fremd', gelesen: [] }
  ], ['Max', 'Kim 2'])
  assert.deepEqual(searchWorkspace('KOLN plan', data, rooms, profile).map(item => item.href), ['/library/doc'])
  assert.deepEqual(searchWorkspace('privat', data, rooms, profile).map(item => item.href), ['/messages/member-Max?message=mine'])
  assert.deepEqual(searchWorkspace('privat', data, rooms, { ...profile, sperren: ['nachrichten/mine/0'] }), [])
  assert.deepEqual(searchWorkspace('Fremd', data, rooms, profile), [])
  assert.deepEqual(searchWorkspace(' ', data, rooms, profile), [])
})

test('Search hides restricted content and counts only visible replies', () => {
  const source: WorkspaceData = {
    ...data,
    fragen: [{
      ...first, grund: '', projekt: '', entwurf: '', beitraege: [fields, fields, { ...fields, geloescht: true }],
      verlauf: [{ ...fields, ergebnis: 'Plan beschlossen' }]
    }],
    konten: [{ konto: 3, name: 'Plan', status: 'inaktiv' }],
    aufgaben: [{
      id: 'todo', titel: 'Plan', inhalt: '', nummer: 8, person: '', erstelltVon: 'Max', projekt: '', prioritaet: 'normal',
      status: 'offen', fertig: false, kommentare: []
    }]
  }
  const account = { ...profile, sperren: ['fragen/one/-1', 'fragen/one/1', 'dokumente/doc/-1', 'aufgaben/todo/0', 'feedback/report/0'] }
  assert.deepEqual(searchWorkspace('Plan', source, [], account).map(hit => hit.subtitle), ['Diskussion · 1 Antwort'])
  assert.deepEqual(searchWorkspace('Plan', source, [], { ...account, sperren: [...account.sperren, 'fragen/one/0'] }), [])
  assert.deepEqual(searchWorkspace('Termin', source, [], account), [])
  assert.deepEqual(searchWorkspace('MIT-08', source, [], profile).map(hit => hit.href), ['/task/todo'])
  assert.deepEqual(searchWorkspace('Bibliothek', source, [], profile).map(hit => hit.subtitle), ['Dokumentation'])
})

test('Meeting search is title-only and limited to the active account’s invitations', () => {
  const meeting: Meeting = {
    id: 'meeting', titel: 'Auftakt', ort: { art: 'adresse', wert: 'Hotel' }, von: 3, kreis: [3, profile.id],
    zeiten: [1000], dauer: 60, folge: 1, version: 1, antworten: {}
  }
  const account = { ...profile, konferenz: 'bereit' }
  const meetings = [meeting, { ...meeting, id: 'other', kreis: [3] }]
  assert.deepEqual(searchWorkspace('Auftakt', data, [], account, meetings).map(hit => hit.href), ['/events/meeting'])
  assert.deepEqual(searchWorkspace('Auftakt', data, [], profile, meetings), [])
  assert.deepEqual(searchWorkspace('Hotel', data, [], account, meetings), [])
})

test('A lost acknowledgment does not discard a second edited draft with the same ID', () => {
  const submitted = { ...ticket, zeit: 2, erledigt: true }
  assert.equal(createTicket(submitted, ticket), submitted)
  assert.equal(createTicket(submitted, { ...ticket, inhalt: 'Nächster Versuch' }), null)
  assert.equal(createTicket(submitted, { ...ticket, art: 'wunsch' }), null)
  assert.equal(appendEdition(article, article.id, undefined, { ...first, inhalt: 'Neu' }), null)
})
