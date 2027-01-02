import assert from 'node:assert/strict'
import { test } from 'node:test'

import { deliveryOf, groupMessages, isLong, shorten, toggleReaction, typingText } from '../src/domain/chat.ts'
import { buildConversations, findConversation } from '../src/domain/conversations.ts'
import { appendReply } from '../src/domain/discussion-workflow.ts'
import { filterDiscussions, latestActivity, newDiscussion, ownVote, voteOn } from '../src/domain/discussions.ts'
import { resolveLink } from '../src/domain/links.ts'
import { parseMarkdown, plainText } from '../src/domain/markdown.ts'
import { createNewsTracker, openNotices } from '../src/domain/notifications.ts'
import { applyOverlays, isCovered, mergeSnapshot } from '../src/domain/snapshot.ts'
import { groupByStatus, newTask, withStatus } from '../src/domain/tasks.ts'
import { dayLabel, relativeTime } from '../src/domain/time.ts'
import type { DeltaSnapshot, Message, Snapshot } from '../src/domain/types.ts'

const kim = { name: 'Kim Beispiel' }
const start = new Date(2026, 5, 10, 12).getTime()
const message = (id: string, from: string, to: string | string[], time = start, read: string[] = []): Message =>
  ({ id, von: from, an: to, zeit: time, inhalt: id, gelesen: read })

test('A group is the same conversation for everyone, whoever wrote first', () => {
  const messages = [
    message('a', 'Kim Beispiel', ['Lea Beispiel', 'Max Beispiel']),
    message('b', 'Max Beispiel', ['Kim Beispiel', 'Lea Beispiel']),
    message('c', 'Lea Beispiel', 'Max Beispiel')
  ]
  const rooms = buildConversations(kim, messages, ['Kim Beispiel', 'Lea Beispiel', 'Max Beispiel'])
  const group = rooms.find(room => room.groupStart)!
  assert.deepEqual(group.messages.map(entry => entry.id), ['a', 'b'])
  assert.equal(group.name, 'Lea Beispiel und Max Beispiel')
  assert.deepEqual(group.unread.map(entry => entry.id), ['b'])
  assert.equal(rooms.length, 3, 'the message between the other two stays invisible')
  assert.equal(findConversation(rooms, 'group-b'), group)
  const read = buildConversations({ ...kim, persoenlich: { gruppen: { a: 1 } } }, messages, [])
  assert.equal(read[0]!.unread.length, 0)
})

test('Direct messages count as read as soon as the reader is listed', () => {
  const rooms = buildConversations(kim, [
    message('a', 'Max Beispiel', 'Kim Beispiel', start, ['Kim Beispiel']), message('b', 'Max Beispiel', 'Kim Beispiel')
  ], ['Max Beispiel'])
  assert.deepEqual(rooms[0]!.unread.map(entry => entry.id), ['b'])
})

test('Message groups end after a pause, a new day, another sender or a call', () => {
  const minute = 60_000
  const rows = groupMessages([
    message('a', 'Kim', 'Max'), message('b', 'Kim', 'Max', start + minute), message('c', 'Kim', 'Max', start + 12 * minute),
    message('d', 'Max', 'Kim', start + 13 * minute), { ...message('e', 'Max', 'Kim', start + 14 * minute), anruf: 'verpasst' },
    message('f', 'Max', 'Kim', start + 15 * minute), message('g', 'Max', 'Kim', start + 24 * 60 * minute)
  ])
  assert.deepEqual(rows.map(row => row.first), [true, false, true, true, true, true, true])
  assert.deepEqual(rows.map(row => row.last), [false, true, true, true, true, true, true])
  assert.deepEqual(rows.map(row => row.newDay), [true, false, false, false, false, false, true])
})

test('Delivery, typing and long messages', () => {
  const own = message('a', 'Kim', 'Max')
  assert.equal(deliveryOf(own), 'sent')
  assert.equal(deliveryOf(own, 'failed'), 'failed')
  assert.equal(deliveryOf({ ...own, gelesen: ['Max'] }), 'read')
  assert.equal(typingText(['Max', 'Lea']), 'Max und Lea schreiben …')
  assert.equal(isLong('x'.repeat(500)), false)
  assert.equal(isLong('x\n'.repeat(12)), true)
  assert.ok(shorten('x'.repeat(900)).length <= 502)
})

test('A reaction is set and withdrawn without touching the others', () => {
  const before: [string, number[]][] = [['👍', [2]]]
  assert.deepEqual(toggleReaction(before, '👍', 1, true), [['👍', [2, 1]]])
  assert.deepEqual(toggleReaction(before, '👍', 1, false), [['👍', [2]]])
  assert.deepEqual(toggleReaction([['👍', [1]]], '👍', 1, false), [])
  assert.deepEqual(before, [['👍', [2]]])
})

test('A repeated vote never reverses itself and closed discussions refuse it', () => {
  const author = { id: 2, name: 'Lea', mail: 'lea@example.org', verwaltung: false }
  const question = newDiscussion({ id: 'x', titel: ' Frage ', grund: '', projekt: '', person: 'Max', zeit: 1 })
  const open = appendReply(question, author, 0, 'Ja', undefined, undefined, 2)!
  assert.equal(open.titel, 'Frage')
  assert.equal(open.zeit, 2)
  const once = voteOn(open, 1, 'Kim', 1)!
  assert.deepEqual(voteOn(once, 1, 'Kim', 1), once)
  const against = voteOn(once, 1, 'Kim', -1)!
  assert.equal(ownVote(against.beitraege[0]!, 'Kim'), -1)
  assert.deepEqual(against.beitraege[0]!.zustimmung, [])
  assert.equal(against.zeit, 2, 'a vote is not activity')
  const closed = { ...open, verlauf: [{ person: 'Max', zeit: 3, abgeschlossen: true }] }
  assert.equal(voteOn(closed, 0, 'Kim', 1), null)
  assert.equal(appendReply(closed, author, 1, 'Zu spät', undefined, undefined, 4), null)
  assert.deepEqual(filterDiscussions([open, closed], 'closed', 'Kim'), [closed])
})

test('Activity ignores trailing deletions and retains the original fallback for empty threads', () => {
  const opening = newDiscussion({ id: 'x', titel: 'Frage', grund: '', projekt: '', person: 'Max', zeit: 1 })
  const first = { person: 'Kim', zeit: 2, inhalt: 'Ja', anzahl: 0, zustimmung: [] }
  const deleted = { ...first, zeit: 3, geloescht: true as const }
  assert.equal(latestActivity(opening), 1)
  assert.equal(latestActivity({ ...opening, beitraege: [first, deleted] }), 2)
  assert.equal(latestActivity({ ...opening, beitraege: [deleted] }), 3)
})

test('Task status and completion always match', () => {
  const task = newTask({ id: 'a', nummer: 7, titel: 'Aufgabe', inhalt: '', person: '', erstelltVon: 'Kim', projekt: '' })
  assert.equal(withStatus(task, 'fertig').fertig, true)
  assert.equal(withStatus(withStatus(task, 'fertig'), 'offen').fertig, false)
  assert.deepEqual(groupByStatus([task, withStatus({ ...task, id: 'b' }, 'arbeit')]).map(group => group.status), ['arbeit', 'offen'])
})

const empty = { teams: [], projekte: [], aufgaben: [], fragen: [], dokumente: [], nachrichten: [], feedback: [], konten: [] }
const snapshot = (version: number, messages: Message[], revisions: Record<string, number>): Snapshot => ({
  daten: { ...empty, nachrichten: messages }, fassungen: revisions, version, profil: { id: 1, name: 'Kim', mail: '', verwaltung: false }
})

test('A delta keeps unchanged entries and is refused when it does not fit', () => {
  const before = snapshot(4, [message('a', 'Kim', 'Max')], { 'nachrichten/a': 1 })
  const delta = { ...snapshot(5, [], { 'nachrichten/a': 1, 'nachrichten/b': 1 }), basis: 4 } as unknown as DeltaSnapshot
  delta.daten.nachrichten = ['a', message('b', 'Max', 'Kim')]
  assert.deepEqual(mergeSnapshot(before, delta)!.daten.nachrichten.map(entry => entry.id), ['a', 'b'])
  assert.equal(mergeSnapshot(null, delta), null)
  assert.equal(mergeSnapshot({ ...before, version: 3 }, delta), null)
  assert.equal(mergeSnapshot(before, { ...delta, fassungen: { 'nachrichten/a': 2 } }), null)
  assert.equal(mergeSnapshot(before, { ...delta, profil: { ...delta.profil, id: 2 } }), null)
})

test('Local changes cover the snapshot until the server includes them', () => {
  const data = snapshot(1, [message('a', 'Kim', 'Max')], { 'nachrichten/a': 1 })
  const overlay = { section: 'nachrichten' as const, value: message('b', 'Kim', 'Max'), revision: 1, state: 'confirmed' as const }
  assert.deepEqual(applyOverlays(data.daten, [overlay]).nachrichten.map(entry => entry.id), ['a', 'b'])
  assert.equal(isCovered(overlay, data), false)
  assert.equal(isCovered(overlay, snapshot(2, [], { 'nachrichten/b': 1 })), true)
})

test('Markdown keeps attachments, mentions and safe links apart', () => {
  const blocks = parseMarkdown('Hallo [@Lea](/os/mitglieder/3)\n![Plan](pdf:0123456789abcdef)\n\n- eins\n- zwei')
  assert.deepEqual(blocks.map(block => block.type), ['paragraph', 'attachment', 'list'])
  const link = blocks[0]!.type === 'paragraph' ? blocks[0]!.children.find(child => child.type === 'link') : undefined
  assert.equal(link?.type === 'link' && link.mention, true)
  assert.equal(plainText('**Hallo** ![Foto](bild:0123456789abcdef) ![Plan](pdf:0123456789abcdef)'), 'Hallo Bild Plan')
  assert.doesNotMatch(JSON.stringify(parseMarkdown('[x](javascript:alert(1))')), /"href"/)
  assert.match(JSON.stringify(parseMarkdown('![Foto](https://example.org/a.png)')), /"type":"link"/, 'external images are never loaded on their own')
  assert.match(JSON.stringify(parseMarkdown('mitte.dev')), /https:\/\/mitte\.dev/)
  assert.deepEqual(parseMarkdown('> a\n\n| x | y |\n|---|---|\n| 1 | 2 |').map(block => block.type), ['quote', 'table'])
})

test('Links open this app, the existing web app or another website', () => {
  assert.deepEqual(resolveLink('/os/frage/1?kommentar=2'), { kind: 'app', path: '/question/1?comment=2' })
  assert.deepEqual(resolveLink('https://mitte.de/os/aufgabe/1'), { kind: 'app', path: '/task/1' })
  assert.deepEqual(resolveLink('/os/termine/1'), { kind: 'app', path: '/events/1' })
  assert.deepEqual(resolveLink('/os/konto/sicherheit'), { kind: 'app', path: '/account/security' })
  assert.deepEqual(resolveLink('/os/konto/sicherheit?classic=1'), { kind: 'web', path: '/os/konto/sicherheit?classic=1' })
  for (const path of ['/teilnahme/', '/datenschutz/', '/registrieren', '/api/bilder/1122334455667788']) {
    assert.deepEqual(resolveLink('https://dev.mitte.de' + path, 'https://dev.mitte.de'), { kind: 'external', url: 'https://dev.mitte.de' + path })
  }
  assert.equal(resolveLink('//example.org/'), null)
  assert.equal(resolveLink('https://mitte.de.example.org/os/start')?.kind, 'external')
  assert.equal(resolveLink('javascript:alert(1)'), null)
})

test('Notices disappear when they were confirmed or read before', () => {
  const notices = [
    { id: 1, art: 'antwort', ziel: 'frage/a?kommentar=2' }, { id: 2, art: 'erwaehnung', ziel: 'frage/a?kommentar=2' },
    { id: 3, art: 'zuweisung', ziel: 'aufgabe/b' }, { id: 4, art: 'unbekannt', ziel: 'x' }
  ]
  const ids = (personal: object) => openNotices({ hinweise: notices, persoenlich: personal }).map(notice => notice.id)
  assert.deepEqual(ids({}), ['1', '2', '3'])
  assert.deepEqual(ids({ post: ['3'], gelesen: { a: 2 } }), ['2'])
  assert.deepEqual(ids({ gelesen: { a: 2 }, frueherGelesen: {} }), ['1', '2', '3'])
})

test('Only news after the first look are announced, also after changing accounts', () => {
  const track = createNewsTracker()
  assert.deepEqual(track(1, ['a']), [])
  assert.deepEqual(track(1, ['a', 'b']), ['b'])
  assert.deepEqual(track(1, ['a', 'b']), [])
  assert.deepEqual(track(2, ['c']), [])
})

test('Dates read naturally', () => {
  assert.equal(dayLabel(start, start), 'Heute')
  assert.equal(dayLabel(start - 86400000, start), 'Gestern')
  assert.match(dayLabel(new Date(2025, 0, 2).getTime(), start), /2025/)
  assert.equal(relativeTime(start - 5 * 60000, start), 'Vor 5 Min.')
})
