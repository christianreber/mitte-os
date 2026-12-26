import { z } from 'zod'
import { umfrage, umfrageOrt } from '../api/umfragen.mjs'
import { abgeschlossen, eigeneNachrichten, link, runde, umfrageVerweis } from './darstellung.mjs'
import { Hinweis } from './sitzung.mjs'

const frist=u=>u.frist?Date.parse(u.frist):Number.MAX_SAFE_INTEGER
const zeit=z.iso.datetime({offset:true}).refine(w=>Number.isFinite(Date.parse(w)))
const wahl={
  optionen:umfrage.shape.optionen.describe('Zwei bis zehn verschiedene Antworten'),
  mehrfach:z.boolean().default(false),
  ohne_namen:z.boolean().default(false).describe('Standardmäßig sind die Namen im Ergebnis sichtbar'),
  frist:zeit.optional().describe('Zeitpunkt mit Zeitzone, z. B. 2027-01-15T17:00:00+01:00')
}

export function umfrageFeld(aktiv,ausgang=false) {
  if (!aktiv) return {}
  return {umfrage:z.strictObject(ausgang?wahl:{titel:umfrage.shape.titel.unwrap(),...wahl}).optional()
    .describe('Unverbindliche Umfrage. Vorab Frage, Optionen, Frist und Sichtbarkeit der Namen bestätigen lassen. Danach unveränderlich.')}
}

export function anhang(w) {
  if (!w.umfrage) return {}
  const {frist,ohne_namen,...rest}=w.umfrage
  if (frist && Date.parse(frist)<=Date.now()) throw new Hinweis('Das Ende der Umfrage muss in der Zukunft liegen.')
  return {umfrage:{...rest,ohneNamen:ohne_namen,frist:frist?Date.parse(frist):null}}
}

// Dieselben Kennungen wie in der Oberfläche. Die laufende Nummer beginnt bei eins.
// Der Link ist nur für die Person bestimmt, die den Eintrag lesen darf.
function* umfragen(alles,ursprung,bereich,jetzt) {
  for (const art of bereich?[bereich]:['diskussionen','aufgaben']) {
    const chat=art==='gespraeche', frage=art==='diskussionen'
    const liste=chat?eigeneNachrichten(alles):frage?alles.daten.fragen:alles.daten.aufgaben
    for (const e of liste) {
      const kinder=frage?e.beitraege:e.kommentare??[]
      for (let nr=0;nr<=kinder.length;nr++) {
        const eintrag=nr?kinder[nr-1]:e
        const u=eintrag.umfrage
        if (!u) continue
        const verweis=umfrageVerweis(art,e.id,eintrag,nr).umfrage
        const beendet=!!((frage && abgeschlossen(e)) || (u.frist && u.frist<=jetzt))
        const mit=chat && runde(e,alles.ich)
        yield {...verweis,bereich:art,beendet,
          ...nr && {beitrag:nr},...chat?{mit}:{eintrag:e.id},
          link:chat?ursprung+'/os/nachrichten/'+(Array.isArray(mit)?'gruppe-'+e.id:'mitglied-'+encodeURIComponent(mit)):link(ursprung,art,e),
          mehrfach:u.mehrfach,ohne_namen:u.ohneNamen,optionen:u.optionen}
      }
    }
  }
}

export function umfrageWerkzeuge(werkzeug,{v,privat}) {
  const bereiche=privat?['diskussionen','aufgaben','gespraeche']:['diskussionen','aufgaben']
  werkzeug('umfragen_auflisten',{title:'Umfragen finden',description:'Offene Meinungsbilder einschließlich Antworten und Kommentaren, nächste Frist zuerst. Zentral angezeigte Abstimmungen tragen zentral=true. Ohne Bereich nur gemeinsame Inhalte.'+(privat?' Für eigene Chats ausdrücklich gespraeche wählen.':''),
    inputSchema:z.strictObject({bereich:z.enum(bereiche).optional(),status:z.enum(['offen','beendet','alle']).default('offen'),
      frist_bis:zeit.optional().describe('Nur Fristen bis einschließlich dieses Zeitpunkts mit Zeitzone'),
      ab:z.number().int().nonnegative().default(0),anzahl:z.number().int().min(1).max(50).default(20)})},async w=>{
    const alle=umfragen(await v.lesen(true),v.ursprung,w.bereich,Date.now())
    const liste=[...alle].filter(u=>(w.status==='alle' || u.beendet===(w.status==='beendet')) &&
      (!w.frist_bis || u.frist && Date.parse(u.frist)<=Date.parse(w.frist_bis)))
      .sort((a,b)=>frist(a)-frist(b))
    const ende=w.ab+w.anzahl
    return {gesamt:liste.length,eintraege:liste.slice(w.ab,ende).map(({optionen,...u})=>u),...ende<liste.length && {weiter_ab:ende}}
  })

  werkzeug('umfrage_lesen',{title:'Umfrage und Ergebnis lesen',description:'Zeigt Optionen, Beteiligung und Stimmenzahl. Namen erscheinen nur bei sichtbarer Teilnahme. Zum Abstimmen den Link öffnen. Ein Meinungsbild ist kein Beschluss.',
    inputSchema:z.strictObject({id:z.string().min(1).max(120).describe('Kennung aus umfragen_auflisten oder umfrage.id aus lesen')})},async({id})=>{
    const pfad='/api/umfragen/'+id, ort=umfrageOrt(pfad)
    if (!ort || (ort.bereich==='nachrichten' && !privat)) throw new Hinweis('Umfrage nicht gefunden.')
    const bereich={aufgaben:'aufgaben',fragen:'diskussionen',nachrichten:'gespraeche'}[ort.bereich]
    const alles=await v.lesen(true)
    const u=umfragen(alles,v.ursprung,bereich,Date.now()).find(u=>u.id===id)
    if (!u) throw new Hinweis('Umfrage nicht gefunden.')
    const {beendet,teilnahmen,ergebnis}=await (await v.holen(pfad,{profil:alles.profil})).json()
    return {...u,beendet,teilnahmen,optionen:u.optionen.map((text,i)=>({
      text,anzahl:ergebnis[i].anzahl,...!u.ohne_namen && {personen:ergebnis[i].personen.filter(Boolean).map(p=>p.name)}
    }))}
  })
}
