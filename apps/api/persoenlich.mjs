import { z } from 'zod'

// Jeder Befehl ändert nur eine Einstellung. Parallele Tabs schicken nie das ganze Profil zurück.
const id=z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
const aktiv=z.boolean()
const schalter=z.enum(['direkt','erwaehnung','zuweisung','termin','antwort','aufgabe','feedback','entscheidung','pruefung','tag','woche','morgen'])
export const persoenlicherBefehl=z.discriminatedUnion('art',[
  z.strictObject({art:z.literal('gruppe'),start:z.uuid(),anzahl:z.number().int().positive()}),
  z.strictObject({art:z.literal('gelesen'),id,anzahl:z.number().int().nonnegative()}),
  z.strictObject({art:z.literal('abos'),id,aktiv}),
  z.strictObject({art:z.literal('gemerkt'),id,aktiv}),
  z.strictObject({art:z.literal('post'),nummern:z.array(z.string().regex(/^\d{1,20}$/)).min(1).max(100)}),
  z.strictObject({art:z.literal('mail'),schalter,aktiv}),
  z.strictObject({art:z.literal('neuigkeiten'),version:z.string().regex(/^\d{1,4}\.\d{1,4}$/)}),
  z.strictObject({art:z.literal('apphinweis'),app:z.literal('desktop')}),
  z.strictObject({art:z.literal('einstieg'),aktiv})
])

export function anpassen(bisher,befehl,frage) {
  const {art,id,aktiv}=befehl
  const p={...bisher}
  if (id && (!frage || frage.id!==id)) throw Object.assign(new Error('Diskussion fehlt'),{status:404})
  if (art==='gruppe') {
    // Die erste Nachricht kennzeichnet die Runde. Jede Person zählt nur eingegangene Nachrichten.
    if (befehl.anzahl<=(p.gruppen?.[befehl.start]||0)) return bisher
    p.gruppen={...p.gruppen,[befehl.start]:befehl.anzahl}
  } else if (art==='gelesen') {
    // Die Reihenfolge der Antworten bleibt auch bei Korrekturen und Likes erhalten.
    const n=Math.min(befehl.anzahl,frage.beitraege.length)
    if (n<=(p.gelesen?.[id]||0)) return bisher
    // Frühere Fassungen blendeten Post anhand des Lesefortschritts aus.
    // Diesen bisherigen Stand einmalig bewahren, damit alte Hinweise verborgen bleiben.
    p.frueherGelesen??=p.gelesen||{}
    p.gelesen={...p.gelesen,[id]:n}
  } else if (art==='abos' || art==='gemerkt') {
    const ids=new Set(p[art])
    if (aktiv) ids.add(id)
    else ids.delete(id)
    p[art]=[...ids]
    // Auch nach eigener Beteiligung lässt sich die Diskussion abbestellen.
    if (art==='abos') {
      const stumm=new Set(p.stumm)
      if (aktiv) stumm.delete(id)
      else stumm.add(id)
      p.stumm=[...stumm]
    }
  } else if (art==='post') {
    // Nur die letzten 100 Meldungen werden angezeigt.
    p.post=[...new Set([...(p.post||[]),...befehl.nummern])]
      .sort((a,b)=>b.length-a.length || b.localeCompare(a)).slice(0,100)
  } else if (art==='mail') {
    p.mail={...p.mail,[befehl.schalter]:aktiv}
    if (befehl.schalter==='morgen' && aktiv) p.mail.tag=true
    if (befehl.schalter==='tag' && !aktiv) p.mail.morgen=false
  } else if (art==='neuigkeiten') p.neuigkeiten=befehl.version
  else if (art==='einstieg') p.einstieg=aktiv
  else if (art==='apphinweis') {
    if (p.apphinweise?.includes(befehl.app)) return bisher
    p.apphinweise=[...(p.apphinweise||[]),befehl.app]
  }
  p.stand=(p.stand||0)+1
  return p
}

export function sofortmail(art,p) {
  // Allgemeine Aktivitäten gehören in den Rückblick.
  if (art==='projekt' || art==='diskussion') return false
  return p?.mail?.[art==='artikel'?'antwort':art]!==false
}
