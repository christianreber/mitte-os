import {umfrage} from './umfragen.mjs'
import { isDeepStrictEqual as gleich } from 'node:util'
import { z } from 'zod'

const person=z.string().min(1).max(48)
// Alte lokale Direktnachrichten haben noch keine Kennung.
export const nachricht=z.strictObject({
  id:z.uuid().optional(),umfrage:umfrage.optional(),an:z.union([person,z.array(person).min(2)]),von:person,
  zeit:z.number().int().positive().max(8640000000000000),
  inhalt:z.string().min(1).max(100000),antwortAuf:z.uuid().optional(),anruf:z.literal('verpasst').optional(),gelesen:z.array(person).max(1)
})

// Nur der Dienst legt diese Nachricht an. Ältere Fassungen und KI-Apps zeigen den Text.
export const verpassterAnruf=(id,von,an,zeit)=>({id,an,von,zeit,inhalt:'Verpasster Anruf',anruf:'verpasst',gelesen:[]})

export const empfaenger=m=>Array.isArray(m.an)?m.an:[m.an]
export const beteiligt=(m,ich)=>m.von===ich || empfaenger(m).includes(ich)

const runde=m=>[...new Set([m.von,...empfaenger(m)])].sort()

// Eine Antwort bezieht sich immer auf eine Nachricht aus demselben Gespräch.
function antwortGueltig(m,nachrichten) {
  if (!m.antwortAuf) return true
  const ziel=nachrichten.find(n=>n.id===m.antwortAuf)
  return !!ziel && ziel.id!==m.id && !ziel.anruf && gleich(runde(ziel),runde(m))
}

export function neueNachrichtGueltig(m,ich,konten,nachrichten=[]) {
  const an=empfaenger(m)
  const aktiv=new Set(konten.filter(k=>k.status==='aktiv').map(k=>k.name))
  return m.von===ich && !m.anruf && !m.gelesen.length && !!m.inhalt.trim() && (!!m.id || an.length===1) &&
    new Set(an).size===an.length && an.every(n=>n!==ich && aktiv.has(n)) && antwortGueltig(m,nachrichten)
}

// Die lokale Vorschau speichert ein gemeinsames Dokument. Beim Zurückschreiben
// bleiben ausgeblendete Gespräche unverändert an ihrer ursprünglichen Stelle.
export function lokaleNachrichten(bisher,eintraege,ich,konten) {
  const ergebnis=[]
  const ids=new Set(bisher.map(m=>m.id))
  let index=0
  for (const alt of bisher) {
    if (!beteiligt(alt,ich)) {
      ergebnis.push(alt)
      continue
    }
    const m=eintraege[index++]
    if (!gleich(m,alt) && !(alt.an===ich && gleich(m,{...alt,gelesen:[ich]}))) return null
    ergebnis.push(m)
  }
  for (const m of eintraege.slice(index)) {
    if (!nachricht.safeParse(m).success || !neueNachrichtGueltig(m,ich,konten,ergebnis) || (m.id && ids.has(m.id))) return null
    ids.add(m.id)
    ergebnis.push(m)
  }
  return ergebnis
}
