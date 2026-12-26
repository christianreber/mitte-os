import {z} from 'zod'
import {isDeepStrictEqual as gleich} from 'node:util'

const einmalig=werte=>new Set(werte).size===werte.length
const schluessel=s=>s.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('de')
export const umfrage=z.strictObject({
  titel:z.string().trim().min(1).max(160).optional(),
  optionen:z.array(z.string().trim().min(1).max(100)).min(2).max(10)
    .refine(werte=>einmalig(werte.map(schluessel))),
  zentral:z.literal(true).optional(),
  mehrfach:z.boolean(),
  ohneNamen:z.boolean(),
  frist:z.number().int().positive().max(8640000000000000).nullable()
})
const auswahl=z.array(z.number().int().min(0).max(9)).max(10).refine(einmalig)
  .transform(werte=>werte.sort((a,b)=>a-b))
const stimmzettel=z.strictObject({auswahl,vorher:auswahl})
// Die erste Fassung verwendet nur die Kennung der Diskussion.
// Eine positive Nummer bezeichnet eine fest angehängte Antwort oder einen Kommentar.
export function umfrageOrt(pfad) {
  const treffer=/^\/api\/umfragen\/(?:(fragen|aufgaben|nachrichten)\/)?([a-z0-9-]{1,80})(?:\/([1-9]\d{0,7}))?$/.exec(pfad)
  if (!treffer) return
  const [,typ,id,nummer]=treffer
  if (typ==='fragen' && !nummer || !typ && nummer || typ==='nachrichten' && nummer) return
  return {bereich:typ??'fragen',id,nr:Number(nummer||0),schluessel:pfad.slice('/api/umfragen/'.length)}
}

function pruefen(ok,status=400) {
  if (!ok) throw Object.assign(new Error('Umfrage konnte nicht verarbeitet werden.'),{status})
}

// Eine frühere Oberfläche darf weiter antworten, aber die Bedeutung bestehender Stimmen nie ändern.
function anhangPruefen(e,alt,profil,art) {
  pruefen(e && typeof e==='object')
  if (alt?.umfrage && e.umfrage===undefined) e.umfrage=alt.umfrage
  const ergaenzen=art==='aufgaben' && !alt?.umfrage
  if (alt && !ergaenzen) pruefen(gleich(e.umfrage,alt.umfrage),403)
  if (e.umfrage===undefined) return
  const vorgabe=umfrage.safeParse(e.umfrage)
  pruefen(vorgabe.success && (art==='fragen'?!vorgabe.data.titel:!!vorgabe.data.titel))
  e.umfrage=vorgabe.data
  if (e.umfrage.zentral) {
    pruefen(art==='fragen' && e.umfrage.frist)
    if (!alt) pruefen(!profil.freigabe,403)
  }
  if (!alt?.umfrage) {
    const autor=art==='nachrichten'?e.von:art==='aufgaben'?e.erstelltVon:e.person
    if (profil.freigabe) {
      pruefen(profil.rechte?.includes('mitte.umfragen') && profil.rechte.includes('mitte.schreiben'),403)
      if (art==='nachrichten') pruefen(profil.rechte.includes('mitte.nachrichten'),403)
    }
    pruefen(autor===profil.name || (alt && ergaenzen),403)
    pruefen(!e.umfrage.frist || e.umfrage.frist>Date.now())
  }
}

export function umfragePruefen(e,alt,profil,bereich='fragen') {
  anhangPruefen(e,alt,profil,bereich)
  if (bereich==='nachrichten') return
  const feld=bereich==='fragen'?'beitraege':'kommentare'
  for (const [i,k] of (e[feld]??[]).entries()) anhangPruefen(k,alt?.[feld]?.[i],profil,'antwort')
  if (e.vorstellung) pruefen(!e.umfrage && !e.beitraege?.some(b=>b.umfrage))
}

export function lokaleUmfragen(daten,vorher,profil) {
  for (const bereich of ['fragen','aufgaben','nachrichten']) {
    const alt=new Map(vorher?.[bereich]?.map(e=>[e.id,e]))
    for (const e of daten[bereich]) {
      const bisher=alt.get(e.id)
      pruefen(e && typeof e==='object')
      if (bereich==='nachrichten' && !e.id) {
        pruefen(!e.umfrage)
        continue
      }
      umfragePruefen(e,bisher,profil,bereich)
      if (bereich==='fragen' && (bisher?.umfrage || bisher?.beitraege.some(b=>b.umfrage))) {
        pruefen(e.titel===bisher.titel && e.grund===bisher.grund && e.person===bisher.person,403)
        if (!gleich(e.verlauf,bisher.verlauf)) pruefen(profil.verwaltung || profil.name===e.person,403)
      }
      alt.delete(e.id)
    }
    if (bereich!=='nachrichten') pruefen(![...alt.values()].some(e=>e.umfrage),403)
  }
}

// Der Schlüssel stammt immer aus der Sitzung. Nur die eigene Auswahl verlässt den Dienst.
export function auswerten(vorgabe,verlauf,stimmen,konto,befehl,namen,jetzt=Date.now()) {
  const ende=verlauf.at(-1)
  const beendet=!!(ende?.ergebnis || ende?.abgeschlossen || (vorgabe.frist && vorgabe.frist<=jetzt))
  if (befehl!==undefined) {
    pruefen(!beendet,409)
    const eingabe=stimmzettel.safeParse(befehl)
    pruefen(eingabe.success)
    const {auswahl,vorher}=eingabe.data
    pruefen((vorgabe.mehrfach || auswahl.length<=1) && auswahl.every(i=>i<vorgabe.optionen.length))
    const bisher=stimmen[konto]??[]
    pruefen(gleich(bisher,vorher) || gleich(bisher,auswahl),409)
    if (auswahl.length) stimmen[konto]=auswahl
    else delete stimmen[konto]
  }
  const ergebnis=vorgabe.optionen.map(()=>vorgabe.ohneNamen?{anzahl:0}:{anzahl:0,personen:[]})
  for (const [id,wahl] of Object.entries(stimmen)) {
    for (const i of wahl) {
      ergebnis[i].anzahl++
      if (!vorgabe.ohneNamen) ergebnis[i].personen.push(namen.has(Number(id))?{konto:Number(id),name:namen.get(Number(id))}:null)
    }
  }
  return {beendet,teilnahmen:Object.keys(stimmen).length,eigene:stimmen[konto]??[],ergebnis}
}
