import { z } from 'zod'

// Each command changes only one setting. Parallel tabs never send back the whole profile.
const id=z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/)
const active=z.boolean()
const toggle=z.enum(['direkt','erwaehnung','zuweisung','termin','diskussion','antwort','aufgabe','feedback','entscheidung','tag','woche','morgen'])
export const personalCommand=z.discriminatedUnion('art',[
  z.strictObject({art:z.literal('gruppe'),start:z.uuid(),anzahl:z.number().int().positive()}),
  z.strictObject({art:z.literal('gelesen'),id,anzahl:z.number().int().nonnegative()}),
  z.strictObject({art:z.literal('abos'),id,aktiv: active}),
  z.strictObject({art:z.literal('gemerkt'),id,aktiv: active}),
  z.strictObject({art:z.literal('post'),nummern:z.array(z.string().regex(/^\d{1,20}$/)).min(1).max(100)}),
  z.strictObject({art:z.literal('mail'),schalter: toggle,aktiv: active}),
  z.strictObject({art:z.literal('neuigkeiten'),version:z.string().regex(/^\d{1,4}\.\d{1,4}$/)}),
  z.strictObject({art:z.literal('apphinweis'),app:z.literal('desktop')}),
  z.strictObject({art:z.literal('einstieg'),aktiv: active})
])

export function adjust(previous,command,question) {
  const {art: kind,id,aktiv: active}=command
  const p={...previous}
  if (id && (!question || question.id!==id)) throw Object.assign(new Error('Diskussion fehlt'),{status:404})
  if (kind==='gruppe') {
    // The first message identifies the group. Each person only counts incoming messages.
    if (command.anzahl<=(p.gruppen?.[command.start]||0)) return previous
    p.gruppen={...p.gruppen,[command.start]:command.anzahl}
  } else if (kind==='gelesen') {
    // The order of replies is preserved even with corrections and likes.
    const n=Math.min(command.anzahl,question.beitraege.length)
    if (n<=(p.gelesen?.[id]||0)) return previous
    // Earlier revisions hid mail based on reading progress. Preserve this previous
    // state once so that old notices stay hidden.
    p.frueherGelesen??=p.gelesen||{}
    p.gelesen={...p.gelesen,[id]:n}
  } else if (kind==='abos' || kind==='gemerkt') {
    const ids=new Set(p[kind])
    if (active) ids.add(id)
    else ids.delete(id)
    p[kind]=[...ids]
    // The discussion can be unsubscribed even after participating in it.
    if (kind==='abos') {
      const muted=new Set(p.stumm)
      if (active) muted.delete(id)
      else muted.add(id)
      p.stumm=[...muted]
    }
  } else if (kind==='post') {
    // Only the last 100 notifications are shown.
    p.post=[...new Set([...(p.post||[]),...command.nummern])]
      .sort((a,b)=>b.length-a.length || b.localeCompare(a)).slice(0,100)
  } else if (kind==='mail') {
    p.mail={...p.mail,[command.schalter]:active}
    if (command.schalter==='morgen' && active) p.mail.tag=true
    if (command.schalter==='tag' && !active) p.mail.morgen=false
  } else if (kind==='neuigkeiten') p.neuigkeiten=command.version
  else if (kind==='einstieg') p.einstieg=active
  else if (kind==='apphinweis') {
    if (p.apphinweise?.includes(command.app)) return previous
    p.apphinweise=[...(p.apphinweise||[]),command.app]
  }
  p.stand=(p.stand||0)+1
  return p
}

export function instantMail(kind,p) {
  if (kind==='projekt') return false
  if (kind==='diskussion') {
    const mail=p?.mail
    return mail===undefined || !!mail && typeof mail==='object' && !Array.isArray(mail) &&
      (!Object.hasOwn(mail,kind) || mail[kind]===true)
  }
  return p?.mail?.[kind==='artikel'?'antwort':kind]!==false
}
