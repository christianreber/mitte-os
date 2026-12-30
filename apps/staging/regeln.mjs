import { umfrage, umfragePruefen } from '../api/umfragen.mjs'
import { nachricht, neueNachrichtGueltig } from '../api/nachrichten.mjs'
import { geplant, projektstatusGueltig } from '../api/projektstatus.mjs'
import { releases, releaseplanungPruefen } from '../api/releaseplanung.mjs'
import { aufgabenstatusGueltig } from '../api/aufgabenstatus.mjs'
import { stimmenErgaenzen, stimmenGueltig, mitStimmenVon } from '../api/zustimmung.mjs'
import { antwortbezugGueltig, kommentarGueltig, loeschungGueltig, startbeitragGueltig } from '../api/kommentare.mjs'
import { z } from 'zod'
import { isDeepStrictEqual as gleich } from 'node:util'

export function pruefe(ok,status=400) {
  if (!ok) throw Object.assign(new Error('Anfrage abgelehnt'),{status})
}
const titel=z.string().trim().min(1).max(160)
const id=z.uuid()
const bezug=id.optional()
const person=z.string().max(48)
const inhalt=z.string().max(100000)
const zeit=z.number().int().positive().max(8640000000000000)
const textfassung=z.strictObject({person,inhalt:inhalt.min(1),zeit})
const kommentar=textfassung.extend({bearbeitet:z.literal(true).optional(),geloescht:z.literal(true).optional()})
const kommentarMitUmfrage=kommentar.extend({umfrage:umfrage.optional()})
const beitrag=kommentarMitUmfrage.extend({anzahl:z.literal(0),zustimmung:z.array(person),ablehnung:z.array(person).optional(),antwortAuf:z.number().int().positive().optional()})
const schritt=z.strictObject({person:z.string().min(1).max(100),zeit,abgeschlossen:z.boolean().optional(),
  ergebnis:z.string().trim().min(1).max(500).optional(),grund:inhalt.optional()})
const projektsymbol=z.enum(['projekte','maske','code','produkt','forschung','vergleich','daten','wolke',
  'buch','diskussion','teams','zugang','finanzen','ort','post','einstellungen'])
const optionalerBezug=z.union([z.literal(''),id])
const hilfe=z.strictObject({faehigkeiten:z.string().max(120),aufwand:z.string().max(60),kontakt:person,einstieg:z.boolean(),zeit})
const formate={
  teams:z.strictObject({id,name:titel.max(48),mitglieder:z.array(person).min(1)}),
  projekte:z.strictObject({id,titel:titel.max(60),person:person.default(''),ziel:z.string(),symbol:projektsymbol.optional(),
    team:optionalerBezug.default(''),phase:z.number().int().default(geplant),frage:bezug,releases:releases.optional()}),
  dokumente:z.strictObject({id,fassungen:z.array(textfassung.extend({id,titel})).min(1),
    kommentare:z.array(kommentar).optional()}),
  aufgaben:z.strictObject({id,umfrage:umfrage.optional(),nummer:z.number().int().positive(),titel,inhalt,person,erstelltVon:person,projekt:optionalerBezug,
    prioritaet:z.enum(['hoch','normal','niedrig']),status:z.enum(['offen','arbeit','fertig','abgelehnt']),release:optionalerBezug.optional(),
    fertig:z.boolean(),hilfe:hilfe.optional(),frage:bezug,kommentare:z.array(kommentarMitUmfrage)}),
  fragen:z.strictObject({id,titel,umfrage:umfrage.optional(),grund:inhalt,bearbeitet:z.literal(true).optional(),vorstellung:z.literal(true).optional(),projekt:optionalerBezug,person,zeit,entwurf:z.literal(''),
    verlauf:z.array(schritt),beitraege:z.array(beitrag),zustimmung:z.array(person).optional(),ablehnung:z.array(person).optional()}),
  feedback:z.strictObject({id,titel,person,zeit,art:z.enum(['fehler','wunsch']),inhalt:inhalt.min(1),
    erledigt:z.boolean(),kommentare:z.array(kommentar)}),
  nachrichten:nachricht.extend({id})
}
export const bereiche=Object.keys(formate)
export const paket=z.strictObject({
  aenderungen:z.array(z.strictObject({bereich:z.enum(bereiche),fassung:z.number().int().nonnegative(),wert:z.object({id}).passthrough()})).max(100),
  ort:z.string().trim().min(1).max(60).optional(),
  bilder:z.array(z.strictObject({id:z.string().regex(/^[a-f0-9]{16}$/),format:z.string(),inhalt:z.string()})).max(20)
})

function nurAnhaengen(alt,neu,ich) {
  pruefe(gleich(alt,neu.slice(0,alt.length)) && neu.slice(alt.length).every(e=>e.person===ich),403)
}
function kommentarePruefen(alt,neu,profil) {
  pruefe(alt.length<=neu.length,403)
  for (const [i,k] of neu.entries()) {
    if (i<alt.length) pruefe(kommentarGueltig(alt[i],k,profil.name) || loeschungGueltig(alt[i],k,profil),403)
    else {
      pruefe(k.person===profil.name && !k.geloescht,403)
      pruefe(k.inhalt.trim())
    }
  }
}
function fragePruefen(f,alt,profil) {
  const ich=profil.name
  if (f.vorstellung) pruefe(!f.projekt && f.grund.trim())
  // Ältere Clients dürfen beim Antworten das Kennzeichen nicht entfernen.
  if (alt?.bearbeitet) f.bearbeitet=true
  pruefe(startbeitragGueltig(alt,f,ich),403)
  if (!alt) {
    pruefe(f.person===ich && !f.verlauf.length && !f.beitraege.length && !f.zustimmung?.length && !f.ablehnung?.length,403)
    return
  }
  // Ältere Diskussionen und Oberflächen kennen die Stimmen dagegen und die Zustimmung zum Ausgangsbeitrag noch nicht.
  stimmenErgaenzen(f,alt,ich)
  f.beitraege.forEach((b,i)=>{ if (!b.geloescht) stimmenErgaenzen(b,alt.beitraege[i],ich) })
  const stimmen=e=>[e.zustimmung??[],e.ablehnung??[]]
  const historie=alt.verlauf
  const vorher=historie.at(-1)
  const fertig=!!(vorher?.ergebnis || vorher?.abgeschlossen)
  if (f.verlauf.length!==historie.length) {
    pruefe(!f.vorstellung,403)
    const b=f.verlauf.at(-1)
    pruefe(f.verlauf.length===historie.length+1 && gleich(f.verlauf.slice(0,-1),historie) &&
      gleich(alt.beitraege,f.beitraege) && gleich(stimmen(alt),stimmen(f)),403)
    if (b.ergebnis) pruefe(!vorher?.ergebnis && profil.verwaltung && b.grund?.trim() && b.abgeschlossen===undefined,403)
    else {
      pruefe(!b.grund && b.person===ich,403)
      if (vorher?.ergebnis) pruefe(profil.verwaltung && b.abgeschlossen===undefined,403)
      else pruefe((profil.verwaltung || ich===f.person) && b.abgeschlossen===!fertig,403)
    }
    return
  }
  // Nach dem Abschluss bleibt der Austausch unverändert. Nur die Verwaltung kann noch Beiträge löschen.
  if (fertig) {
    pruefe(gleich(f.verlauf,historie) && f.zeit===alt.zeit && gleich(stimmen(alt),stimmen(f)) &&
      f.beitraege.length===alt.beitraege.length && profil.verwaltung &&
      f.beitraege.every((b,i)=>gleich(b,alt.beitraege[i]) || loeschungGueltig(alt.beitraege[i],b,profil)),403)
    return
  }
  pruefe(gleich(f.verlauf,historie) && f.beitraege.length>=alt.beitraege.length &&
    stimmenGueltig(f,alt,ich),403)
  // Eine Stimme allein verändert nicht den Zeitpunkt des letzten Beitrags.
  if (f.beitraege.length===alt.beitraege.length) pruefe(f.zeit===alt.zeit,403)
  for (const [i,b] of f.beitraege.entries()) {
    const v=alt.beitraege[i]
    pruefe(antwortbezugGueltig(b,i))
    if (b.geloescht) pruefe(v && (gleich(b,v) || loeschungGueltig(v,b,profil)),403)
    else if (!v) pruefe(b.person===ich && !b.zustimmung.length && !b.ablehnung?.length && b.inhalt.trim(),403)
    else pruefe(kommentarGueltig(v,mitStimmenVon(b,v),ich) && stimmenGueltig(b,v,ich),403)
  }
}

export function validieren(bereich,wert,alt,daten,profil) {
  const e=formate[bereich].parse(wert)
  if (['fragen','aufgaben','nachrichten'].includes(bereich)) umfragePruefen(e,alt,profil,bereich)
  const ich=profil.name
  const admin=profil.verwaltung
  // Bots übernehmen keine Aufgaben, Teams oder Projekte. Sie arbeiten nur in Gesprächen.
  const bekannt=n=>daten.konten.some(k=>k.name===n && !k.bot)
  const team=daten.teams.find(t=>t.id===e.team)
  if (e.projekt) pruefe(daten.projekte.some(p=>p.id===e.projekt))
  if (e.frage) pruefe(daten.fragen.some(f=>f.id===e.frage))
  if (bereich==='teams') {
    pruefe(admin || (alt||e).mitglieder.includes(ich),403)
    pruefe(e.mitglieder.every(bekannt) && new Set(e.mitglieder).size===e.mitglieder.length)
    pruefe(!daten.teams.some(t=>t.id!==e.id && t.name.toLowerCase()===e.name.toLowerCase()),409)
  } else if (bereich==='projekte') {
    if (alt) pruefe(e.frage===alt.frage,403)
    const status=releaseplanungPruefen(e,alt,profil)
    pruefe(status===200,status)
    // Die Projektleitung darf auch ohne Teamrecht ausschließlich die Releaseplanung ändern.
    if (alt && ich===alt.person && gleich({...alt,releases:e.releases},e)) return e
    if (alt && !admin) {
      // Ohne Team bleibt das Projekt bei der Person, die es angelegt hat.
      pruefe(alt.team ? alt.team===e.team : profil.eigeneProjekte.includes(alt.id),403)
    }
    if (e.team) pruefe(team && (admin || team.mitglieder.includes(ich)),403)
    pruefe(!e.person || alt?.person===e.person || bekannt(e.person))
    pruefe(projektstatusGueltig(e,alt,daten))
  } else if (bereich==='nachrichten') {
    if (!alt) pruefe(neueNachrichtGueltig(e,ich,daten.konten),403)
    else pruefe(alt.an===ich && gleich(e,{...alt,gelesen:[ich]}),403)
  } else if (bereich==='feedback') {
    if (!alt) pruefe(e.person===ich && !e.erledigt && !e.kommentare.length && e.inhalt.trim(),403)
    else {
      pruefe(gleich({...e,kommentare:alt.kommentare,erledigt:alt.erledigt},alt),403)
      if (e.erledigt!==alt.erledigt) pruefe(admin || ich===alt.person,403)
      kommentarePruefen(alt.kommentare,e.kommentare,profil)
    }
  } else if (bereich==='aufgaben') {
    pruefe(!e.person || alt?.person===e.person || bekannt(e.person))
    pruefe(aufgabenstatusGueltig(e,alt,daten))
    if (e.hilfe) {
      pruefe(!e.hilfe.kontakt || e.hilfe.kontakt===alt?.hilfe?.kontakt || bekannt(e.hilfe.kontakt))
      if (alt?.hilfe) pruefe(alt.hilfe.zeit===e.hilfe.zeit)
    }
    pruefe(e.erstelltVon===(alt?.erstelltVon??ich) && e.fertig===(e.status==='fertig'),403)
    if (alt) pruefe(e.nummer===alt.nummer && e.frage===alt.frage,403)
    kommentarePruefen(alt?.kommentare||[],e.kommentare,profil)
  } else if (bereich==='fragen') fragePruefen(e,alt,profil)
  else if (bereich==='dokumente') {
    pruefe(new Set(e.fassungen.map(f=>f.id)).size===e.fassungen.length)
    nurAnhaengen(alt?.fassungen||[],e.fassungen,ich)
    // Ältere Artikel enthalten noch keine Kommentarliste.
    const bisher=alt?.kommentare||[], kommentare=e.kommentare||[]
    kommentarePruefen(bisher,kommentare,profil)
  }
  return e
}
