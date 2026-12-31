import { poll, checkPoll } from '../api/polls.mjs'
import { message, newMessageValid } from '../api/messages.mjs'
import { planned, projectStatusValid } from '../api/project-status.mjs'
import { releases, checkReleasePlanning } from '../api/release-planning.mjs'
import { taskStatusValid } from '../api/task-status.mjs'
import { supplementVotes, votesValid, withVotesOf } from '../api/agreement.mjs'
import { replyReferenceValid, commentValid, deletionValid, openingPostValid } from '../api/comments.mjs'
import { z } from 'zod'
import { isDeepStrictEqual as equal } from 'node:util'

export function assertThat(ok,status=400) {
  if (!ok) throw Object.assign(new Error('Anfrage abgelehnt'),{status})
}
const title=z.string().trim().min(1).max(160)
const id=z.uuid()
const reference=id.optional()
const person=z.string().max(48)
const content=z.string().max(100000)
const time=z.number().int().positive().max(8640000000000000)
const textVersion=z.strictObject({person,inhalt:content.min(1),zeit: time})
const comment=textVersion.extend({bearbeitet:z.literal(true).optional(),geloescht:z.literal(true).optional()})
const commentWithPoll=comment.extend({umfrage:poll.optional()})
const post=commentWithPoll.extend({anzahl:z.literal(0),zustimmung:z.array(person),ablehnung:z.array(person).optional(),antwortAuf:z.number().int().positive().optional()})
const step=z.strictObject({person:z.string().min(1).max(100),zeit: time,abgeschlossen:z.boolean().optional(),
  ergebnis:z.string().trim().min(1).max(500).optional(),grund:content.optional()})
const projectIcon=z.enum(['projekte','maske','code','produkt','forschung','vergleich','daten','wolke',
  'buch','diskussion','teams','zugang','finanzen','ort','post','einstellungen'])
const optionalReference=z.union([z.literal(''),id])
const help=z.strictObject({faehigkeiten:z.string().max(120),aufwand:z.string().max(60),kontakt:person,einstieg:z.boolean(),zeit: time})
const formats={
  teams:z.strictObject({id,name:title.max(48),mitglieder:z.array(person).min(1)}),
  projekte:z.strictObject({id,titel:title.max(60),person:person.default(''),ziel:z.string(),symbol:projectIcon.optional(),
    team:optionalReference.default(''),phase:z.number().int().default(planned),frage:reference,releases:releases.optional()}),
  dokumente:z.strictObject({id,fassungen:z.array(textVersion.extend({id,titel: title})).min(1),
    kommentare:z.array(comment).optional()}),
  aufgaben:z.strictObject({id,umfrage:poll.optional(),nummer:z.number().int().positive(),titel: title,inhalt: content,person,erstelltVon:person,projekt:optionalReference,
    prioritaet:z.enum(['hoch','normal','niedrig']),status:z.enum(['offen','arbeit','fertig','abgelehnt']),release:optionalReference.optional(),
    fertig:z.boolean(),hilfe:help.optional(),frage:reference,kommentare:z.array(commentWithPoll)}),
  fragen:z.strictObject({id,titel: title,umfrage:poll.optional(),grund:content,bearbeitet:z.literal(true).optional(),vorstellung:z.literal(true).optional(),projekt:optionalReference,person,zeit: time,entwurf:z.literal(''),
    verlauf:z.array(step),beitraege:z.array(post),zustimmung:z.array(person).optional(),ablehnung:z.array(person).optional()}),
  feedback:z.strictObject({id,titel: title,person,zeit: time,art:z.enum(['fehler','wunsch']),inhalt:content.min(1),
    erledigt:z.boolean(),kommentare:z.array(comment)}),
  nachrichten:message.extend({id})
}
export const areas=Object.keys(formats)
export const pkg=z.strictObject({
  aenderungen:z.array(z.strictObject({bereich:z.enum(areas),fassung:z.number().int().nonnegative(),wert:z.object({id}).passthrough()})).max(100),
  ort:z.string().trim().min(1).max(60).optional(),
  bilder:z.array(z.strictObject({id:z.string().regex(/^[a-f0-9]{16}$/),format:z.string(),inhalt:z.string()})).max(20)
})

function appendOnly(old,fresh,me) {
  assertThat(equal(old,fresh.slice(0,old.length)) && fresh.slice(old.length).every(e=>e.person===me),403)
}
function checkComments(old,fresh,profile) {
  assertThat(old.length<=fresh.length,403)
  for (const [i,k] of fresh.entries()) {
    if (i<old.length) assertThat(commentValid(old[i],k,profile.name) || deletionValid(old[i],k,profile),403)
    else {
      assertThat(k.person===profile.name && !k.geloescht,403)
      assertThat(k.inhalt.trim())
    }
  }
}
function checkQuestion(f,old,profile) {
  const me=profile.name
  if (f.vorstellung) assertThat(!f.projekt && f.grund.trim())
  // Older clients must not remove the flag when replying.
  if (old?.bearbeitet) f.bearbeitet=true
  assertThat(openingPostValid(old,f,me),403)
  if (!old) {
    assertThat(f.person===me && !f.verlauf.length && !f.beitraege.length && !f.zustimmung?.length && !f.ablehnung?.length,403)
    return
  }
  // Older discussions and interfaces, however, do not know about the votes against and the approval of the opening
  // post yet.
  supplementVotes(f,old,me)
  f.beitraege.forEach((b,i)=>{ if (!b.geloescht) supplementVotes(b,old.beitraege[i],me) })
  const votes=e=>[e.zustimmung??[],e.ablehnung??[]]
  const history=old.verlauf
  const before=history.at(-1)
  const done=!!(before?.ergebnis || before?.abgeschlossen)
  if (f.verlauf.length!==history.length) {
    assertThat(!f.vorstellung,403)
    const b=f.verlauf.at(-1)
    assertThat(f.verlauf.length===history.length+1 && equal(f.verlauf.slice(0,-1),history) &&
      equal(old.beitraege,f.beitraege) && equal(votes(old),votes(f)),403)
    if (b.ergebnis) assertThat(!before?.ergebnis && profile.verwaltung && b.grund?.trim() && b.abgeschlossen===undefined,403)
    else {
      assertThat(!b.grund && b.person===me,403)
      if (before?.ergebnis) assertThat(profile.verwaltung && b.abgeschlossen===undefined,403)
      else assertThat((profile.verwaltung || me===f.person) && b.abgeschlossen===!done,403)
    }
    return
  }
  // After closing, the exchange remains unchanged. Only the admins can still delete posts.
  if (done) {
    assertThat(equal(f.verlauf,history) && f.zeit===old.zeit && equal(votes(old),votes(f)) &&
      f.beitraege.length===old.beitraege.length && profile.verwaltung &&
      f.beitraege.every((b,i)=>equal(b,old.beitraege[i]) || deletionValid(old.beitraege[i],b,profile)),403)
    return
  }
  assertThat(equal(f.verlauf,history) && f.beitraege.length>=old.beitraege.length &&
    votesValid(f,old,me),403)
  // A vote alone does not change the time of the last post.
  if (f.beitraege.length===old.beitraege.length) assertThat(f.zeit===old.zeit,403)
  for (const [i,b] of f.beitraege.entries()) {
    const v=old.beitraege[i]
    assertThat(replyReferenceValid(b,i))
    if (b.geloescht) assertThat(v && (equal(b,v) || deletionValid(v,b,profile)),403)
    else if (!v) assertThat(b.person===me && !b.zustimmung.length && !b.ablehnung?.length && b.inhalt.trim(),403)
    else assertThat(commentValid(v,withVotesOf(b,v),me) && votesValid(b,v,me),403)
  }
}

export function validate(area,value,old,data,profile) {
  const e=formats[area].parse(value)
  if (['fragen','aufgaben','nachrichten'].includes(area)) checkPoll(e,old,profile,area)
  const me=profile.name
  const admin=profile.verwaltung
  // Bots take on no tasks, teams or projects. They only work in conversations.
  const known=n=>data.konten.some(k=>k.name===n && !k.bot)
  const team=data.teams.find(t=>t.id===e.team)
  if (e.projekt) assertThat(data.projekte.some(p=>p.id===e.projekt))
  if (e.frage) assertThat(data.fragen.some(f=>f.id===e.frage))
  if (area==='teams') {
    assertThat(admin || (old||e).mitglieder.includes(me),403)
    assertThat(e.mitglieder.every(known) && new Set(e.mitglieder).size===e.mitglieder.length)
    assertThat(!data.teams.some(t=>t.id!==e.id && t.name.toLowerCase()===e.name.toLowerCase()),409)
  } else if (area==='projekte') {
    if (old) assertThat(e.frage===old.frage,403)
    const status=checkReleasePlanning(e,old,profile)
    assertThat(status===200,status)
    // The project lead may change only the release planning, even without team permission.
    if (old && me===old.person && equal({...old,releases:e.releases},e)) return e
    if (old && !admin) {
      // Without a team, the project stays with the person who created it.
      assertThat(old.team ? old.team===e.team : profile.eigeneProjekte.includes(old.id),403)
    }
    if (e.team) assertThat(team && (admin || team.mitglieder.includes(me)),403)
    assertThat(!e.person || old?.person===e.person || known(e.person))
    assertThat(projectStatusValid(e,old,data))
  } else if (area==='nachrichten') {
    if (!old) assertThat(newMessageValid(e,me,data.konten,data.nachrichten),403)
    else assertThat(old.an===me && equal(e,{...old,gelesen:[me]}),403)
  } else if (area==='feedback') {
    if (!old) assertThat(e.person===me && !e.erledigt && !e.kommentare.length && e.inhalt.trim(),403)
    else {
      assertThat(equal({...e,kommentare:old.kommentare,erledigt:old.erledigt},old),403)
      if (e.erledigt!==old.erledigt) assertThat(admin || me===old.person,403)
      checkComments(old.kommentare,e.kommentare,profile)
    }
  } else if (area==='aufgaben') {
    assertThat(!e.person || old?.person===e.person || known(e.person))
    assertThat(taskStatusValid(e,old,data))
    if (e.hilfe) {
      assertThat(!e.hilfe.kontakt || e.hilfe.kontakt===old?.hilfe?.kontakt || known(e.hilfe.kontakt))
      if (old?.hilfe) assertThat(old.hilfe.zeit===e.hilfe.zeit)
    }
    assertThat(e.erstelltVon===(old?.erstelltVon??me) && e.fertig===(e.status==='fertig'),403)
    if (old) assertThat(e.nummer===old.nummer && e.frage===old.frage,403)
    checkComments(old?.kommentare||[],e.kommentare,profile)
  } else if (area==='fragen') checkQuestion(e,old,profile)
  else if (area==='dokumente') {
    assertThat(new Set(e.fassungen.map(f=>f.id)).size===e.fassungen.length)
    appendOnly(old?.fassungen||[],e.fassungen,me)
    // Older articles do not contain a comment list yet.
    const previous=old?.kommentare||[], comments=e.kommentare||[]
    checkComments(previous,comments,profile)
  }
  return e
}
