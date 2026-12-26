import {z} from 'zod'
import {isDeepStrictEqual as gleich} from 'node:util'

const einmalig=werte=>new Set(werte).size===werte.length
const schluessel=s=>s.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('de')
export const umfrage=z.strictObject({
  optionen:z.array(z.string().trim().min(1).max(100)).min(2).max(10)
    .refine(werte=>einmalig(werte.map(schluessel))),
  mehrfach:z.boolean(),
  ohneNamen:z.boolean(),
  frist:z.number().int().positive().max(8640000000000000).nullable()
})
const auswahl=z.array(z.number().int().min(0).max(9)).max(10).refine(einmalig)
  .transform(werte=>werte.sort((a,b)=>a-b))
const stimmzettel=z.strictObject({auswahl,vorher:auswahl})
export const umfragePfad=/^\/api\/umfragen\/([a-z0-9-]{1,80})$/

function pruefen(ok,status=400) {
  if (!ok) throw Object.assign(new Error('Umfrage konnte nicht verarbeitet werden.'),{status})
}

// Eine frühere Oberfläche darf weiter antworten, aber die Bedeutung bestehender Stimmen nie ändern.
export function umfragePruefen(frage,alt,profil) {
  if (alt?.umfrage && frage.umfrage===undefined) frage.umfrage=alt.umfrage
  if (alt) pruefen(gleich(frage.umfrage,alt.umfrage),403)
  if (frage.umfrage===undefined) return
  const vorgabe=umfrage.safeParse(frage.umfrage)
  pruefen(vorgabe.success && !frage.vorstellung)
  frage.umfrage=vorgabe.data
  if (!alt) {
    pruefen(frage.person===profil.name && !profil.freigabe,403)
    pruefen(!frage.umfrage.frist || frage.umfrage.frist>Date.now())
  }
}

export function lokaleUmfragen(fragen,vorher,profil) {
  const alt=new Map(vorher?.map(f=>[f.id,f]))
  for (const f of fragen) {
    const bisher=alt.get(f.id)
    umfragePruefen(f,bisher,profil)
    if (bisher?.umfrage) {
      pruefen(f.titel===bisher.titel && f.grund===bisher.grund && f.person===bisher.person,403)
      if (!gleich(f.verlauf,bisher.verlauf)) pruefen(profil.verwaltung || profil.name===f.person,403)
    }
    alt.delete(f.id)
  }
  pruefen(![...alt.values()].some(f=>f.umfrage),403)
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
  const ergebnis=vorgabe.optionen.map(()=>vorgabe.ohneNamen?{anzahl:0}:{anzahl:0,namen:[]})
  for (const [id,wahl] of Object.entries(stimmen)) {
    for (const i of wahl) {
      ergebnis[i].anzahl++
      if (!vorgabe.ohneNamen) ergebnis[i].namen.push(namen.get(Number(id))??'Ehemaliges Mitglied')
    }
  }
  return {beendet,teilnahmen:Object.keys(stimmen).length,eigene:stimmen[konto]??[],ergebnis}
}
