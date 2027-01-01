import assert from 'node:assert/strict'
import { test } from 'node:test'

import { applicationCommand, applicationRestriction, applicationSteps, canInvite } from '../src/domain/applications.ts'
import type { Application, MessageDraft } from '../src/domain/applications.ts'
import { answerCommand, eventList, guestOptions, joinTarget, localTime, parseTime, planEvent, relevantEvent } from '../src/domain/events.ts'
import type { EventDraft, Meeting } from '../src/domain/events.ts'
import type { Profile, WorkspaceData } from '../src/domain/types.ts'

const profile: Profile = { id: 1, name: 'Kim Beispiel', mail: 'kim@example.org', staging: true, verwaltung: true, konferenz: 'fehlt' }
const application: Application = {
  id: 3, name: 'Mika Probe', mail: 'mika@example.org', eingang: '2026-02-11', inhalt: 'Bitte aufnehmen.',
  zustand: 'pruefung', eingeladen: false, beigetreten: false, direkt: false, verlauf: []
}
const draft: MessageDraft = { text: '', note: 'Intern', kind: 'frage', revision: 3, reference: 'stable-id' }

test('Only authorized service accounts load applications, and test mode cannot silently send invitations', () => {
  assert.equal(applicationRestriction(profile), undefined)
  assert.match(applicationRestriction({ ...profile, verwaltung: false })!, /Verwaltung/)
  assert.match(applicationRestriction({ ...profile, testbetrieb: true })!, /Testversion/)
  assert.match(applicationRestriction({ ...profile, staging: false })!, /lokalen Version/)
  assert.equal(canInvite({ ...profile, testbetrieb: true }), false)
  assert.equal(canInvite({ ...profile, testbetrieb: true, terminversand: true }), true)
  assert.equal(canInvite({ staging: false }), false)
})

test('Decisions, private notes and separate invitations follow the service transitions', () => {
  assert.deepEqual(applicationSteps({ ...application, zustand: 'eingegangen' }), ['pruefung'])
  assert.deepEqual(applicationCommand(application, 'zusage', draft), { aktion: 'zusage', id: 3, notiz: 'Intern' })
  assert.equal(applicationCommand(application, 'rueckfrage', { ...draft, note: ' ' }), null)
  assert.equal(applicationCommand(application, 'einladung', draft), null)
  const accepted = { ...application, zustand: 'zugesagt' } as const
  assert.deepEqual(applicationCommand(accepted, 'einladung', { ...draft, note: '' }), { aktion: 'einladung', id: 3 })
  assert.equal(applicationCommand({ ...accepted, eingeladen: true }, 'oeffnen', draft), null)
  assert.deepEqual(applicationSteps({ ...accepted, beigetreten: true }), [])
  assert.equal(applicationCommand({ ...application, zustand: 'abgesagt' }, 'einladung', draft), null)
})

test('Mail retries retain their original revision and reference, with no private fields or overwritten MCP proposals', () => {
  const outbound = { ...draft, text: 'Was ist dein Anliegen?' }
  assert.equal(applicationCommand(application, 'senden', outbound), null)
  const mail = { ...outbound, note: '' }
  const command = applicationCommand(application, 'senden', mail)
  assert.deepEqual(command, { aktion: 'senden', id: 3, art: 'frage', nachricht: mail.text, stand: 3, referenz: 'stable-id' })
  assert.deepEqual(applicationCommand(application, 'senden', mail), command)
  const proposal: Application = { ...application, entwurf: { id: 'draft-id', app: 'Test', nachricht: 'Hallo', art: 'frage', bis: '2031-02-01' } }
  assert.equal(applicationCommand(proposal, 'bestaetigen', mail), null)
  assert.deepEqual(applicationCommand(proposal, 'bestaetigen', { ...mail, text: '' }), { aktion: 'bestaetigen', id: 3, entwurf: 'draft-id' })
})

const start = Date.UTC(2031, 5, 6, 12, 0)
const later = start + 86_400_000
const now = start - 60 * 60_000
const meeting: Meeting = {
  id: 'event-1', titel: 'Testrunde', von: 1, kreis: [1, 2], dauer: 45, ort: { art: 'livekit' }, version: 5, folge: 1,
  zeiten: [start, later], antworten: { 2: ['ja', null] }
}
const data: WorkspaceData = {
  teams: [], projekte: [], aufgaben: [], fragen: [], dokumente: [], feedback: [],
  konten: [profile.name, 'Max Beispiel', 'Lea Beispiel'].map((name, index) => ({ name, konto: index + 1, status: 'aktiv' })),
  nachrichten: [{ id: 'chat-id', an: 'Kim Beispiel', von: 'Max Beispiel', inhalt: '', zeit: now, gelesen: [] }]
}
const plan: EventDraft = {
  title: 'Testrunde', duration: '45', place: 'adresse', location: 'Treffpunkt', times: [localTime(start), localTime(later)],
  guests: [2], all: false, fixed: false, operation: 'stable-id'
}
const input = { draft: plan, profile, members: data.konten.slice(1), now }

test('Local time fields round-trip with the current offset and reject invalid wall times and duplicate slots', () => {
  assert.equal(parseTime(localTime(start)), start)
  assert.ok(Number.isNaN(parseTime('2031-02-31T12:00')))
  assert.ok(planEvent({ ...input, draft: { ...plan, times: [localTime(start), localTime(start)] } }).error)
  assert.ok(planEvent({ ...input, draft: { ...plan, times: [localTime(now)] } }).error)
})

test('Private chat scheduling limits the guest list and new requests use a stable operation ID', () => {
  const source = { art: 'chat', id: 'chat-id' } as const
  const audience = guestOptions(data, profile, source)
  assert.deepEqual(audience.suggested, [2])
  assert.deepEqual(audience.members.map(member => member.konto), [2])
  assert.equal(guestOptions(data, profile, { ...source, id: 'missing' }).available, false)
  assert.ok(planEvent({ ...input, source, members: audience.members, draft: { ...plan, guests: [3] } }).error)
  const { command } = planEvent({ ...input, source, members: audience.members })
  assert.deepEqual(command, { vorgang: 'stable-id', titel: 'Testrunde', dauer: 45, ort: { art: 'adresse', wert: 'Treffpunkt' },
    zeiten: [start, later], gaeste: [2], quelle: source })
  assert.ok(planEvent({ ...input, profile: { ...profile, verwaltung: false }, draft: { ...plan, guests: [2, 3] } }).error)
  assert.equal(planEvent({ ...input, profile: { ...profile, terminversand: true } }).command?.perMail, true)
})

test('Organizer updates respect revision conflicts, past times, and unchanged proposals', () => {
  const draft = { ...plan, revision: 5, guests: [3] }
  assert.deepEqual(planEvent({ ...input, draft, meeting }).command, { aktion: 'gaeste', version: 5, gaeste: [3] })
  assert.ok(planEvent({ ...input, draft, meeting: { ...meeting, version: 6 } }).error)
  assert.ok(planEvent({ ...input, draft, meeting, profile: { ...profile, id: 2 } }).error)
  assert.deepEqual(planEvent({ ...input, draft: { ...draft, fixed: true }, meeting }).command,
    { aktion: 'festlegen', version: 5, gaeste: [3], zeit: start, ort: { art: 'adresse', wert: 'Treffpunkt' } })
  assert.ok(planEvent({ ...input, draft: { ...draft, times: [localTime(later)] }, meeting, now: start }).error)
})

test('Scheduling replies and attendance use different concurrency checks and skip duplicate input', () => {
  assert.deepEqual(answerCommand(meeting, 2, 'nein', now, start), { aktion: 'antwort', zeit: start, wahl: 'nein', vorher: 'ja', version: 5 })
  assert.equal(answerCommand(meeting, 2, 'ja', now, start), null)
  assert.equal(answerCommand(meeting, 2, 'nein', start, start), null)
  const fixed: Meeting = { ...meeting, zeit: start, teilnahmen: { 2: { wahl: 'nein', stand: now } } }
  assert.deepEqual(answerCommand(fixed, 2, 'ja', now), { aktion: 'teilnahme', wahl: 'ja', vorher: now, version: 5, folge: 1 })
  assert.equal(answerCommand(fixed, 1, 'ja', now), null)
  assert.equal(answerCommand(fixed, 3, 'ja', now), null)
  assert.equal(relevantEvent(fixed, 2, now), false)
  assert.equal(relevantEvent(meeting, 2, now), true)
})

test('Archive, 15-minute admission, cancellation and safe conference URLs match existing service boundaries', () => {
  const fixed = { ...meeting, zeit: start }
  const cancelled = { ...fixed, abgesagt: true }
  assert.deepEqual(eventList([fixed, cancelled], start, true), [cancelled])
  assert.equal(joinTarget(fixed, 'fehlt', start), null)
  assert.equal(joinTarget(fixed, 'cloud', start - 900_001), null)
  assert.equal(joinTarget(fixed, 'cloud', start - 900_000), '/os/konferenz/event-1')
  assert.equal(joinTarget(fixed, 'cloud', start + 45 * 60_000), null)
  assert.equal(joinTarget(cancelled, 'cloud', start), null)
  assert.equal(joinTarget({ ...fixed, ort: { art: 'link', wert: 'https://guest@example.org' } }, 'cloud', start), null)
  assert.equal(joinTarget({ ...fixed, ort: { art: 'link', wert: 'https://example.org' } }, 'fehlt', start), 'https://example.org')
})
