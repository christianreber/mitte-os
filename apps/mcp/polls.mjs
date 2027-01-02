import { z } from 'zod'
import { poll, pollPlace } from '../api/polls.mjs'
import { completed, ownMessages, link, round, pollReference } from './presentation.mjs'
import { Notice } from './session.mjs'

const deadline=u=>u.frist?Date.parse(u.frist):Number.MAX_SAFE_INTEGER
const time=z.iso.datetime({offset:true}).refine(w=>Number.isFinite(Date.parse(w)))
const choice={
  optionen:poll.shape.optionen.describe('Zwei bis zehn verschiedene Antworten'),
  mehrfach:z.boolean().default(false),
  ohne_namen:z.boolean().default(false).describe('Standardmäßig sind die Namen im Ergebnis sichtbar'),
  frist:time.optional().describe('Zeitpunkt mit Zeitzone, z. B. 2027-01-15T17:00:00+01:00')
}

export function pollField(active,exit=false) {
  if (!active) return {}
  return {umfrage:z.strictObject(exit?choice:{titel:poll.shape.titel.unwrap(),...choice}).optional()
    .describe('Unverbindliche Umfrage. Vorab Frage, Optionen, Frist und Sichtbarkeit der Namen bestätigen lassen. Danach unveränderlich.')}
}

export function attachment(w) {
  if (!w.umfrage) return {}
  const {frist: deadline,ohne_namen: without_names,...remainder}=w.umfrage
  if (deadline && Date.parse(deadline)<=Date.now()) throw new Notice('Das Ende der Umfrage muss in der Zukunft liegen.')
  return {umfrage:{...remainder,ohneNamen:without_names,frist:deadline?Date.parse(deadline):null}}
}

// The same IDs as in the interface. The sequence number starts at one. The link is
// only intended for the person who may read the entry.
function* polls(everything,origin,area,now) {
  for (const kind of area?[area]:['diskussionen','aufgaben']) {
    const chat=kind==='gespraeche', question=kind==='diskussionen'
    const list=chat?ownMessages(everything):question?everything.daten.fragen:everything.daten.aufgaben
    for (const e of list) {
      const children=question?e.beitraege:e.kommentare??[]
      for (let nr=0;nr<=children.length;nr++) {
        const entry=nr?children[nr-1]:e
        const u=entry.umfrage
        if (!u) continue
        const reference=pollReference(kind,e.id,entry,nr).umfrage
        const ended=!!((question && completed(e)) || (u.frist && u.frist<=now))
        const withParts=chat && round(e,everything.ich)
        yield {...reference,bereich:kind,beendet: ended,
          ...nr && {beitrag:nr},...chat?{mit: withParts}:{eintrag:e.id},
          link:chat?origin+'/os/nachrichten/'+(Array.isArray(withParts)?'gruppe-'+e.id:'mitglied-'+encodeURIComponent(withParts)):link(origin,kind,e),
          mehrfach:u.mehrfach,ohne_namen:u.ohneNamen,optionen:u.optionen}
      }
    }
  }
}

export function pollTools(tool,{v,privat: isPrivate}) {
  const areas=isPrivate?['diskussionen','aufgaben','gespraeche']:['diskussionen','aufgaben']
  tool('umfragen_auflisten',{title:'Umfragen finden',description:'Offene Meinungsbilder einschließlich Antworten und Kommentaren, nächste Frist zuerst. Zentral angezeigte Abstimmungen tragen zentral=true. Ohne Bereich nur gemeinsame Inhalte.'+(isPrivate?' Für eigene Chats ausdrücklich gespraeche wählen.':''),
    inputSchema:z.strictObject({bereich:z.enum(areas).optional(),status:z.enum(['offen','beendet','alle']).default('offen'),
      frist_bis:time.optional().describe('Nur Fristen bis einschließlich dieses Zeitpunkts mit Zeitzone'),
      ab:z.number().int().nonnegative().default(0),anzahl:z.number().int().min(1).max(50).default(20)})},async w=>{
    const all=polls(await v.lesen(true),v.ursprung,w.bereich,Date.now())
    const list=[...all].filter(u=>(w.status==='alle' || u.beendet===(w.status==='beendet')) &&
      (!w.frist_bis || u.frist && Date.parse(u.frist)<=Date.parse(w.frist_bis)))
      .sort((a,b)=>deadline(a)-deadline(b))
    const end=w.ab+w.anzahl
    return {gesamt:list.length,eintraege:list.slice(w.ab,end).map(({optionen: options,...u})=>u),...end<list.length && {weiter_ab:end}}
  })

  tool('umfrage_lesen',{title:'Umfrage und Ergebnis lesen',description:'Zeigt Optionen, Beteiligung und Stimmenzahl. Namen erscheinen nur bei sichtbarer Teilnahme. Zum Abstimmen den Link öffnen. Ein Meinungsbild ist kein Beschluss.',
    inputSchema:z.strictObject({id:z.string().min(1).max(120).describe('Kennung aus umfragen_auflisten oder umfrage.id aus lesen')})},async({id})=>{
    const path='/api/umfragen/'+id, place=pollPlace(path)
    if (!place || (place.bereich==='nachrichten' && !isPrivate)) throw new Notice('Umfrage nicht gefunden.')
    const area={aufgaben:'aufgaben',fragen:'diskussionen',nachrichten:'gespraeche'}[place.bereich]
    const everything=await v.lesen(true)
    const u=polls(everything,v.ursprung,area,Date.now()).find(u=>u.id===id)
    if (!u) throw new Notice('Umfrage nicht gefunden.')
    const {beendet: ended,teilnahmen: participations,ergebnis: result}=await (await v.holen(path,{profil:everything.profil})).json()
    return {...u,beendet: ended,teilnahmen: participations,optionen:u.optionen.map((text,i)=>({
      text,anzahl:result[i].anzahl,...!u.ohne_namen && {personen:result[i].personen.filter(Boolean).map(p=>p.name)}
    }))}
  })
}
