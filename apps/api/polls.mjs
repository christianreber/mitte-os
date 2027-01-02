import {z} from 'zod'
import {isDeepStrictEqual as equal} from 'node:util'

const once=values=>new Set(values).size===values.length
const key=s=>s.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('de')
export const poll=z.strictObject({
  titel:z.string().trim().min(1).max(160).optional(),
  optionen:z.array(z.string().trim().min(1).max(100)).min(2).max(10)
    .refine(values=>once(values.map(key))),
  zentral:z.literal(true).optional(),
  mehrfach:z.boolean(),
  ohneNamen:z.boolean(),
  frist:z.number().int().positive().max(8640000000000000).nullable()
})
const selection=z.array(z.number().int().min(0).max(9)).max(10).refine(once)
  .transform(values=>values.sort((a,b)=>a-b))
const ballotPaper=z.strictObject({auswahl: selection,vorher:selection})
// The first revision uses only the discussion ID. A positive number denotes a
// permanently appended reply or a comment.
export function pollPlace(path) {
  const match=/^\/api\/umfragen\/(?:(fragen|aufgaben|nachrichten)\/)?([a-z0-9-]{1,80})(?:\/([1-9]\d{0,7}))?$/.exec(path)
  if (!match) return
  const [,type,id,number]=match
  if (type==='fragen' && !number || !type && number || type==='nachrichten' && number) return
  return {bereich:type??'fragen',id,nr:Number(number||0),schluessel:path.slice('/api/umfragen/'.length)}
}

function check(ok,status=400) {
  if (!ok) throw Object.assign(new Error('Umfrage konnte nicht verarbeitet werden.'),{status})
}

// An earlier interface may keep replying, but must never change the meaning of existing votes.
function checkAttachment(e,old,profile,kind) {
  check(e && typeof e==='object')
  if (old?.umfrage && e.umfrage===undefined) e.umfrage=old.umfrage
  const supplement=kind==='aufgaben' && !old?.umfrage
  if (old && !supplement) check(equal(e.umfrage,old.umfrage),403)
  if (e.umfrage===undefined) return
  const preset=poll.safeParse(e.umfrage)
  check(preset.success && (kind==='fragen'?!preset.data.titel:!!preset.data.titel))
  e.umfrage=preset.data
  if (e.umfrage.zentral) {
    check(kind==='fragen' && e.umfrage.frist)
    if (!old) check(!profile.freigabe,403)
  }
  if (!old?.umfrage) {
    const author=kind==='nachrichten'?e.von:kind==='aufgaben'?e.erstelltVon:e.person
    if (profile.freigabe) {
      check(profile.rechte?.includes('mitte.umfragen') && profile.rechte.includes('mitte.schreiben'),403)
      if (kind==='nachrichten') check(profile.rechte.includes('mitte.nachrichten'),403)
    }
    check(author===profile.name || (old && supplement),403)
    check(!e.umfrage.frist || e.umfrage.frist>Date.now())
  }
}

export function checkPoll(e,old,profile,area='fragen') {
  checkAttachment(e,old,profile,area)
  if (area==='nachrichten') return
  const field=area==='fragen'?'beitraege':'kommentare'
  // Deleting a comment also removes its poll.
  for (const [i,k] of (e[field]??[]).entries()) if (!k?.geloescht) checkAttachment(k,old?.[field]?.[i],profile,'antwort')
  if (e.vorstellung) check(!e.umfrage && !e.beitraege?.some(b=>b.umfrage))
}

export function localPolls(data,before,profile) {
  for (const area of ['fragen','aufgaben','nachrichten']) {
    const old=new Map(before?.[area]?.map(e=>[e.id,e]))
    for (const e of data[area]) {
      const previous=old.get(e.id)
      check(e && typeof e==='object')
      if (area==='nachrichten' && !e.id) {
        check(!e.umfrage)
        continue
      }
      checkPoll(e,previous,profile,area)
      if (area==='fragen' && (previous?.umfrage || previous?.beitraege.some(b=>b.umfrage))) {
        check(e.titel===previous.titel && e.grund===previous.grund && e.person===previous.person,403)
        if (!equal(e.verlauf,previous.verlauf)) check(profile.verwaltung || profile.name===e.person,403)
      }
      old.delete(e.id)
    }
    if (area!=='nachrichten') check(![...old.values()].some(e=>e.umfrage),403)
  }
}

// The key always comes from the session. Only one's own selection leaves the service.
export function evaluate(preset,history,votes,account,command,names,now=Date.now()) {
  const end=history.at(-1)
  const ended=!!(end?.ergebnis || end?.abgeschlossen || (preset.frist && preset.frist<=now))
  if (command!==undefined) {
    check(!ended,409)
    const input=ballotPaper.safeParse(command)
    check(input.success)
    const {auswahl: selection,vorher: before}=input.data
    check((preset.mehrfach || selection.length<=1) && selection.every(i=>i<preset.optionen.length))
    const previous=votes[account]??[]
    check(equal(previous,before) || equal(previous,selection),409)
    if (selection.length) votes[account]=selection
    else delete votes[account]
  }
  const result=preset.optionen.map(()=>preset.ohneNamen?{anzahl:0}:{anzahl:0,personen:[]})
  for (const [id,choice] of Object.entries(votes)) {
    for (const i of choice) {
      result[i].anzahl++
      if (!preset.ohneNamen) result[i].personen.push(names.has(Number(id))?{konto:Number(id),name:names.get(Number(id))}:null)
    }
  }
  return {beendet: ended,teilnahmen:Object.keys(votes).length,eigene:votes[account]??[],ergebnis: result}
}
