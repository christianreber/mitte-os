import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'

import { countPeople, isBotName, isRunning, sessionLinks, sessionsOfCircle, sessionsOfDiscussion, transferNotice } from '../src/domain/bots.ts'
import { chatNotice, countNew, deliveryOf, groupMessages, isLong, messageFacts, shorten, toggleReaction, typingText } from '../src/domain/chat.ts'
import { buildConversations, findConversation } from '../src/domain/conversations.ts'
import { addReply, filterDiscussions, newDiscussion, ownVote, voteOn } from '../src/domain/discussions.ts'
import { karmaByName, pullRequestShare } from '../src/domain/karma.ts'
import { resolveLink } from '../src/domain/links.ts'
import { parseMarkdown, plainText, readableText } from '../src/domain/markdown.ts'
import { insertMention, linkMentions, mentionAt, suggestMembers } from '../src/domain/mentions.ts'
import { createNewsTracker, openNotices } from '../src/domain/notifications.ts'
import { applyOverlays, isCovered, mergeSnapshot } from '../src/domain/snapshot.ts'
import { groupByStatus, newTask, withStatus } from '../src/domain/tasks.ts'
import { dayLabel, relativeTime } from '../src/domain/time.ts'
import type { BotSession, DeltaSnapshot, Member, Message, Snapshot } from '../src/domain/types.ts'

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
  assert.deepEqual(toggleReaction([['👍', [1, 2]]], '👍', 1, true), [['👍', [1, 2]]], 'repeating it changes nothing')
  assert.deepEqual(before, [['👍', [2]]])
})

test('A repeated vote never reverses itself and closed discussions refuse it', () => {
  const open = addReply(newDiscussion({ id: 'x', titel: ' Frage ', grund: '', projekt: '', person: 'Max', zeit: 1 }), { person: 'Lea', inhalt: 'Ja', zeit: 2 })!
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
  assert.equal(addReply(closed, { person: 'Kim', inhalt: 'Zu spät', zeit: 4 }), null)
  assert.deepEqual(filterDiscussions([open, closed], 'closed', 'Kim'), [closed])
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
  assert.deepEqual(resolveLink('/os/termine/1'), { kind: 'web', path: '/os/termine/1' })
  assert.deepEqual(resolveLink('/os/konto/sicherheit'), { kind: 'web', path: '/os/konto/sicherheit' })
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

test('A mention is found in front of the cursor, but not in addresses or finished names', () => {
  assert.deepEqual(mentionAt('Danke @Ma', 9), { start: 6, query: 'Ma' })
  assert.deepEqual(mentionAt('@', 1), { start: 0, query: '' })
  assert.deepEqual(mentionAt('Danke @Ma und mehr', 9), { start: 6, query: 'Ma' })
  for (const text of ['kim@example', 'Danke', '@ Max', '[@Max']) assert.equal(mentionAt(text, text.length), null, text)
  assert.equal(mentionAt('@Max Muster für', 15, [{ account: 2, name: 'Max Muster' }]), null)
})

test('Mentions suggest people of the conversation first and find every part of the name', () => {
  const members = ['Anna Zöllner', 'Max Muster', 'Lea Probe'].map((name, index) => ({ account: index + 1, name }))
  const names = (query: string) => suggestMembers(query, members, ['Max Muster']).map(member => member.name)
  assert.deepEqual(names(''), ['Max Muster', 'Anna Zöllner', 'Lea Probe'])
  assert.deepEqual(names('zoll'), ['Anna Zöllner'])
  assert.deepEqual(names('mus ma'), ['Max Muster'])
  assert.deepEqual(names('Max Muster kommt'), [])
})

test('A picked mention is shown as a name and saved as a link', () => {
  const max = { account: 2, name: 'Max' }
  const muster = { account: 3, name: 'Max Muster' }
  assert.deepEqual(insertMention('Danke @Mu!', 9, 6, 'Max Muster'), { text: 'Danke @Max Muster !', cursor: 18 })
  assert.deepEqual(insertMention('Hallo @M und', 8, 6, 'Max'), { text: 'Hallo @Max und', cursor: 11 })
  assert.equal(linkMentions('@Max Muster, @Max und @Maxi', [max, muster]),
    '[@Max Muster](/os/mitglieder/3), [@Max](/os/mitglieder/2) und @Maxi')
  assert.equal(linkMentions('@Max', []), '@Max')
  const text = linkMentions('Hallo @A_b [c]\n\nBis morgen', [{ account: 4, name: 'A_b [c]' }])
  assert.equal(readableText(text), 'Hallo @A_b [c]\n\nBis morgen', 'the copied text looks like the message')
})

test('The notice names the most important problem of a conversation', () => {
  const state = { online: true, connection: 'connected' as const, inactive: [] }
  assert.equal(chatNotice(state), null)
  assert.match(chatNotice({ ...state, online: false, connection: 'denied' })!.text, /offline/)
  assert.deepEqual([chatNotice({ ...state, connection: 'denied' })!.locked, chatNotice({ ...state, connection: 'interrupted' })!.locked], [true, undefined])
  assert.match(chatNotice({ ...state, inactive: ['Max', 'Lea'] })!.text, /^Max und Lea sind nicht mehr aktiv/)
})

test('New messages below the reading position are counted without the own ones', () => {
  const rows = [['a', false], ['b', true], ['c', false], ['d', false]].map(([id, own]) => ({ message: message(id as string, 'Max', 'Kim'), own: own as boolean }))
  assert.equal(countNew(rows, 'a'), 2)
  assert.equal(countNew(rows, 'd'), 0)
  assert.equal(countNew(rows, null), 0)
})

test('Details show the read state only in direct conversations', () => {
  const nameOf = (account: number) => (account === 1 ? 'Du' : 'Max')
  const facts = (to: string | string[]) => Object.fromEntries(messageFacts({
    message: message('a', 'Kim', to), me: 'Kim', delivery: 'sent', reactions: [['👍', [1, 2]]], nameOf
  }))
  assert.equal(facts('Max').Status, 'Gesendet, noch nicht gelesen')
  assert.equal(facts(['Max', 'Lea']).Status, 'Gesendet')
  assert.equal(facts(['Max', 'Lea']).An, 'Max und Lea')
  assert.equal(facts('Max').Reaktionen, '👍 Du und Max')
})

const bot: Member = { konto: 9, name: 'mitgebaut', status: 'aktiv', bot: 'devin' }
const session = (change: Partial<BotSession>): BotSession =>
  ({ bot: 9, kreis: null, diskussion: null, aktiv: true, status: 'arbeitet', adresse: null, links: [], ...change })

test('The reply of a guest bot stays in the group and never opens another conversation', () => {
  const people = ['Kim Beispiel', 'Lea Beispiel', 'Max Beispiel']
  const messages = [
    message('a', 'Kim Beispiel', ['Lea Beispiel', 'Max Beispiel']),
    { ...message('b', 'mitgebaut', people), bot: 'gast' as const },
    { ...message('c', 'mitgebaut', ['Kim Beispiel', 'Lea Beispiel']), bot: 'mitglied' as const }
  ]
  const groups = buildConversations(kim, messages, people).filter(room => room.groupStart)
  assert.equal(groups.length, 2)
  const idsOf = (member: string) => groups.find(room => room.members.includes(member))!.messages.map(entry => entry.id)
  assert.deepEqual([idsOf('Max Beispiel'), idsOf('mitgebaut')], [['a', 'b'], ['c']])
  assert.ok(groups.every(room => room.unread.length === 1), 'the bot counts as another person')
})

test('Bots are recognized by account or, after blocking, by name', () => {
  assert.ok(isBotName('mitgebaut', [bot], {}))
  assert.ok(isBotName('mitgebaut', [], { botnamen: ['mitgebaut'] }))
  assert.ok(!isBotName('Kim Beispiel', [bot], { botnamen: ['mitgebaut'] }))
  const isBot = (name: string) => isBotName(name, [bot], {})
  assert.equal(countPeople(['Lea', 'Max'], isBot), '3 Personen')
  assert.equal(countPeople(['Lea', 'mitgebaut'], isBot), '2 Personen und ein Bot')
})

test('A bot session belongs to exactly one circle or discussion and shows only secure links', () => {
  const chat = session({ kreis: [1, 2, 10], adresse: 'https://app.devin.ai/sessions/1', links: ['https://github.com/a/b/pull/1', 'javascript:alert(1)'] })
  const discussion = session({ diskussion: 'f1', links: ['https://github.com/a/b/pull/2'] })
  assert.deepEqual(sessionsOfCircle([chat, discussion], [10, 2, 1]), [chat], 'accounts are sorted as numbers')
  assert.deepEqual(sessionsOfCircle([chat, discussion], [1, 2]), [])
  assert.deepEqual(sessionsOfDiscussion([chat, discussion], 'f1'), [discussion])
  assert.deepEqual(sessionLinks(chat).map(link => link.label), ['Devin-Sitzung', 'Pull Request 1'])
  assert.deepEqual(sessionLinks(discussion).map(link => link.label), ['Pull Request'])
  assert.ok(isRunning(chat))
  assert.ok(!isRunning(session({ status: 'fertig' })) && !isRunning(session({ aktiv: false })))
})

test('Before sending, the notice names Devin, the place and a missing setup', () => {
  const group = { kind: 'chat' as const, members: ['Lea', 'Max'] }
  const notice = (text: string, place: Parameters<typeof transferNotice>[0]['place'] = group, ready?: number[]) =>
    transferNotice({ text, bots: [bot], ready, place })
  assert.equal(notice('Hallo zusammen'), '')
  assert.match(notice('@Mitgebaut hilf bitte'), /gesamte bisherige Verlauf.*Devin/)
  assert.match(notice('@mitgebaut hilf', { kind: 'discussion' }), /ganze Diskussion.*alle Mitglieder/)
  assert.match(notice('@mitgebaut hilf', { kind: 'chat', members: ['Lea'] }), /nur in Gruppengesprächen/)
  assert.match(notice('@mitgebaut hilf', group, []), /noch nicht eingerichtet/)
  assert.equal(notice(' @mitgebaut  Stopp! '), '', 'ending a session transfers nothing new')
  assert.notEqual(notice('@mitgebaut stopp den Fehler'), '')
})

test('Karma adds the votes of others and merged pull requests', () => {
  const discussion = {
    ...newDiscussion({ id: 'a', titel: 'A', grund: '', projekt: '', person: 'Kai', zeit: start }), zustimmung: ['Kai', 'Lea'], ablehnung: ['Mira'],
    beitraege: [
      { person: 'Lea', inhalt: '', zeit: start, anzahl: 3, zustimmung: ['Kai'] },
      { person: 'Kai', inhalt: '', zeit: start, ablehnung: ['Lea', 'Mira'] },
      { person: 'Mira', inhalt: '', zeit: start, zustimmung: ['Mira'] }
    ]
  }
  const member = (name: string, punkte?: number, anzahl = 1): Member =>
    ({ konto: 1, name, status: 'aktiv', ...(punkte && { prKarma: { punkte, anzahl } }) })
  const pointsOf = (members: Member[]) => ['Kai', 'Lea', 'Mira', 'Noa'].map(name => karmaByName([discussion], members).get(name) ?? 0)
  assert.deepEqual(pointsOf([]), [-2, 4, 0, 0], 'older servers deliver no karma from pull requests')
  assert.deepEqual(pointsOf([member('Kai', 14), member('Noa', 10), member('Lea')]), [12, 4, 0, 10])
  assert.deepEqual([member('Lea'), member('Kai', 14), member('Kai', 40, 3)].map(pullRequestShare),
    ['', 'davon 14 aus einem gemergten Pull Request', 'davon 40 aus 3 gemergten Pull Requests'])
})

test('An award reads well as a message and as a preview', () => {
  const award = 'PR gemergt: [beispiel/kalender#7](https://github.com/beispiel/kalender/pull/7)\n\n**+14 Karma** für [@Max](/os/mitglieder/2): 10 für den Merge und 4 für 2 Stimmen zur Diskussion.'
  assert.equal(plainText(award), 'PR gemergt: beispiel/kalender#7 +14 Karma für @Max: 10 für den Merge und 4 für 2 Stimmen zur Diskussion.')
  assert.equal(parseMarkdown(award).length, 2)
})

test('The app avoids toSorted, which Hermes on phones does not know', async () => {
  const source = new URL('../src/', import.meta.url)
  const files = (await readdir(source, { recursive: true })).filter(name => /\.tsx?$/.test(name))
  assert.ok(files.length > 50)
  for (const name of files) assert.doesNotMatch(await readFile(new URL(name, source), 'utf8'), /\.toSorted\(/, name)
})
