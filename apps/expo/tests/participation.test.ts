import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  appendReply, canEdit, changeClosed, correctReply, decisions, discussionProblem, recordDecision,
  savedDiscussions, subscribed, writeDiscussion
} from '../src/domain/discussion-workflow.ts'
import type { DiscussionDraft } from '../src/domain/discussion-workflow.ts'
import { decisionOf, isClosed, voteOn } from '../src/domain/discussions.ts'
import { ballots, buildPoll, endsAt, localDeadline, pollProblem, startPoll } from '../src/domain/polls.ts'
import type { Discussion, Profile } from '../src/domain/types.ts'

// Exercise the actual server validation and tallying without a running service or any network traffic.
const server = (path: string) => import(new URL('../../' + path, import.meta.url).href)
const { validate } = await server('staging/rules.mjs')
const { evaluate } = await server('api/polls.mjs')
const { adjust } = await server('api/personal.mjs')

const author: Profile = { id: 1, name: 'Lou Beispiel', mail: 'lou@example.org', verwaltung: false }
const reader: Profile = { id: 2, name: 'Jona Beispiel', mail: 'jona@example.org', verwaltung: false }
const admin: Profile = { id: 3, name: 'Lio Beispiel', mail: 'lio@example.org', verwaltung: true }
const draft: DiscussionDraft = { id: '00abcde0-1234-41bc-beef-001122334411', title: ' Testfrage ', body: 'Warum?', project: '', introduction: false }
const now = Date.now()
const confirmed = (entry: Discussion | null, old?: Discussion, actor = author): Discussion => {
  assert.ok(entry)
  return validate('fragen', entry, old, { teams: [], projekte: [] }, actor)
}
const base = confirmed(writeDiscussion(undefined, draft, author, now))
const resolution = { result: 'Mittwoch', reason: 'Alle haben Zeit.', by: 'Testgruppe' }

test('Opening corrections preserve simultaneous replies, votes and protected fields', () => {
  const withReply = confirmed(appendReply(base, reader, 0, 'Nachfrage', undefined, undefined, now), base, reader)
  const updated = confirmed(voteOn(withReply, 1, author.name, 1), withReply)
  const correction = { ...draft, title: 'Neue Frage', original: base }
  const changed = confirmed(writeDiscussion(updated, correction, author, now), updated)
  assert.deepEqual(changed.beitraege, updated.beitraege)
  assert.equal(changed.bearbeitet, true)
  assert.equal(writeDiscussion(changed, correction, author, now), changed)
  assert.equal(writeDiscussion(changed, { ...correction, title: 'Andere Frage' }, author, now), null)
  assert.equal(writeDiscussion(base, correction, admin, now), null)
  assert.equal(writeDiscussion(base, { ...correction, project: 'another' }, author, now), null)
  assert.equal(canEdit(base, { ...author, sperren: ['fragen/' + draft.id + '/0'] }), false)
  assert.equal(writeDiscussion(updated, draft, author, now), updated)
})

test('Introductions require text and cannot be closed, decided or combined with a poll', () => {
  const intro = { ...draft, introduction: true }
  assert.ok(discussionProblem({ ...intro, body: ' ' }))
  assert.ok(discussionProblem({ ...intro, project: 'other' }))
  assert.ok(discussionProblem({ ...intro, poll: startPoll(true) }))
  const entry = confirmed(writeDiscussion(undefined, intro, author, now))
  assert.equal(entry.vorstellung, true)
  assert.equal(recordDecision(entry, admin, 0, resolution, now), null)
  assert.equal(changeClosed(entry, admin, 0, true, now), null)
  const poll = { ...startPoll(), title: 'Test', options: ['A', 'B'] }
  assert.equal(appendReply(entry, author, 0, 'Test', undefined, poll, now), null)
})

test('Saving and subscribing use private commands, with explicit opt-out after participation', () => {
  assert.equal(subscribed(base, author), true)
  assert.equal(subscribed(base, reader), false)
  const muted = adjust({}, { art: 'abos', id: base.id, aktiv: false }, base)
  assert.equal(subscribed(base, { ...author, persoenlich: muted }), false)
  const active = adjust(muted, { art: 'abos', id: base.id, aktiv: true }, base)
  assert.equal(subscribed(base, { ...reader, persoenlich: active }), true)
  const saved = adjust(active, { art: 'gemerkt', id: base.id, aktiv: true }, base)
  assert.deepEqual(savedDiscussions([base], saved.gemerkt, 'general'), [base])
  assert.deepEqual(savedDiscussions([base], saved.gemerkt, 'other'), [])
  assert.deepEqual(savedDiscussions([base], [], ''), [])
})

test('Close, decide and reopen append separate steps and require up-to-date authority', () => {
  assert.equal(changeClosed(base, reader, 0, true, now), null)
  const closed = confirmed(changeClosed(base, author, 0, true, now), base)
  assert.equal(isClosed(closed), true)
  assert.equal(changeClosed(closed, author, 0, true, now), closed)
  assert.equal(changeClosed(closed, author, 0, false, now), null)
  assert.equal(recordDecision(closed, author, 1, resolution, now), null)
  assert.equal(recordDecision(closed, admin, 1, { ...resolution, reason: ' ' }, now), null)
  assert.equal(recordDecision(closed, admin, 1, { ...resolution, result: 'Z'.repeat(501) }, now), null)
  const decided = confirmed(recordDecision(closed, admin, 1, resolution, now), closed, admin)
  assert.throws(() => confirmed(decided, closed, reader), { status: 403 })
  assert.equal(decisionOf(decided)?.ergebnis, resolution.result)
  assert.deepEqual(decisions([closed, decided], ''), [decided])
  assert.equal(recordDecision(decided, admin, 2, resolution, now), null)
  assert.equal(changeClosed(decided, admin, 2, false, now), null)
  assert.equal(recordDecision(decided, author, 2, null, now), null)
  const reopened = confirmed(recordDecision(decided, admin, 2, null, now), decided, admin)
  assert.equal(isClosed(reopened), false)
  assert.deepEqual(reopened.verlauf.slice(0, -1), decided.verlauf)
  assert.equal(recordDecision(reopened, admin, 2, null, now), null)
})

test('Correct or delete an answer without changing direct links or another member’s vote', () => {
  const poll = { ...startPoll(), title: 'Wann?', options: ['Mittwoch', 'Donnerstag'] }
  const first = confirmed(appendReply(base, reader, 0, 'Bitte wählen', undefined, poll, now), base, reader)
  const again = appendReply(first, reader, 0, 'Bitte wählen', undefined, poll, now)
  assert.equal(again, first)
  const both = confirmed(appendReply(first, author, 1, 'Danke', 1, undefined, now), first)
  const voted = confirmed(voteOn(both, 1, author.name, 1), both)
  const original = first.beitraege[0]!
  assert.equal(canEdit(first, author), false)
  assert.equal(correctReply(voted, admin, 0, original, 'Fremder Text'), null)
  assert.equal(correctReply(voted, author, 0, original, null), null)
  const edited = confirmed(correctReply(voted, reader, 0, original, 'Bitte abstimmen'), voted, reader)
  assert.deepEqual(edited.beitraege[0]!.zustimmung, [author.name])
  assert.equal(correctReply(edited, reader, 0, original, null), null)
  const closed = confirmed(changeClosed(edited, author, 0, true, now), edited)
  assert.equal(correctReply(closed, reader, 0, edited.beitraege[0]!, null), null)
  const removed = confirmed(correctReply(closed, admin, 0, edited.beitraege[0]!, null), closed, admin)
  assert.equal(removed.beitraege[1]!.antwortAuf, 1)
  assert.equal(removed.beitraege[0]!.geloescht, true)
  assert.equal(removed.beitraege[0]!.umfrage, undefined)
  assert.deepEqual(removed.beitraege[0]!.zustimmung, [])
})

test('Poll inputs handle duplicate answers, local time, expired deadlines and missing titles', () => {
  const poll = { ...startPoll(true, true, now), options: ['A', ' B '] }
  assert.equal(pollProblem(poll), null)
  assert.deepEqual(buildPoll(poll).optionen, ['A', 'B'])
  for (const options of [[], ['A'], ['A', ' '], ['Öl     K', ' o\u0308L k '], ['X'.repeat(101), 'B'], Array.from({ length: 11 }, (_, i) => String(i))]) {
    assert.ok(pollProblem({ ...poll, options }))
  }
  assert.ok(pollProblem({ ...poll, title: ' ' }))
  for (const deadline of ['', '2033-02-31T02:11', 'bad', localDeadline(new Date(now - 60000))]) {
    assert.ok(pollProblem({ ...poll, deadline }))
  }
  assert.equal(pollProblem({ ...poll, central: false, deadline: '' }), null)
})

test('Ballots respect close time, anonymous results, concurrent changes and withdrawal', () => {
  const poll = { ...startPoll(true, true, now), hideNames: true, options: ['Mo', 'Di'] }
  const entry = confirmed(writeDiscussion(undefined, { ...draft, poll }, author, now))
  const deadline = entry.umfrage!.frist!
  const closed = confirmed(changeClosed(entry, author, 0, true, now), entry)
  assert.deepEqual(ballots([entry, closed, base], false, now), [entry])
  assert.equal(endsAt(closed), now)
  assert.deepEqual(ballots([entry, base], true, deadline), [entry])
  const votes = {}
  const names = new Map([[reader.id, reader.name]])
  const submit = (selection: number[], previous: number[], time = now) =>
    evaluate(entry.umfrage, entry.verlauf, votes, reader.id, { auswahl: selection, vorher: previous }, names, time)
  assert.deepEqual(submit([1], []).ergebnis, [{ anzahl: 0 }, { anzahl: 1 }])
  assert.equal(submit([1], []).teilnahmen, 1)
  assert.throws(() => submit([0], []), { status: 409 })
  assert.throws(() => submit([0, 1], [1]), { status: 400 })
  assert.equal(submit([], [1]).teilnahmen, 0)
  assert.throws(() => submit([0], [], deadline), { status: 409 })
})

test('Chat polls work in direct and group messages but cannot be made public', () => {
  const attachment = { ...startPoll(), title: 'Wann treffen wir uns?', options: ['Mo', 'Mi'] }
  const message = {
    id: draft.id, von: author.name, an: reader.name, zeit: now, gelesen: [],
    inhalt: attachment.title, umfrage: buildPoll(attachment)
  }
  const data = { teams: [], konten: [reader, admin].map(profile => ({ name: profile.name, status: 'aktiv' })) }
  const check = (entry: object) => validate('nachrichten', entry, undefined, data, author)
  assert.deepEqual(check(message), message)
  assert.deepEqual(check({ ...message, an: [reader.name, admin.name] }).umfrage, message.umfrage)
  assert.throws(() => check({ ...message, an: 'Unbekannt' }), { status: 403 })
  assert.throws(() => check({ ...message, umfrage: { ...message.umfrage, zentral: true, frist: now + 600000 } }), { status: 400 })
  assert.throws(() => check({ ...message, umfrage: { ...message.umfrage, titel: undefined } }), { status: 400 })
})
