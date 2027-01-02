import {createHash,randomUUID} from 'node:crypto'
import {z} from 'zod'
import {mediaKind} from '../api/media.mjs'
import {poll} from '../api/polls.mjs'
import readState from '../web/read-state.js'
import {load,savePersonal,save} from './data.mjs'
import {pkg,assertThat} from './rules.mjs'

const revision=z.number().int().positive().max(2147483646)
const content=z.string().max(100000)
const title=z.string().trim().min(1).max(160)
const questionnaire=poll.omit({titel:true,zentral:true}).extend({frist:poll.shape.frist.default(null)})
const attachment=questionnaire.extend({titel: title}).optional()
const reference=z.union([z.uuid(),z.literal('')]).optional()
const images=pkg.shape.bilder.optional()
const status=z.enum(['offen','arbeit','fertig','abgelehnt'])
const fields={titel: title,inhalt:content.optional(),person:z.string().max(48).optional(),projekt:reference,release:reference,
  prioritaet:z.enum(['hoch','normal','niedrig']).optional(),status:status.optional(),bilder: images,umfrage:attachment}
const commands={
  tasks:{
    neu:z.strictObject(fields),
    aendern:z.strictObject({...fields,titel:title.optional(),fassung: revision}),
    status:z.strictObject({fassung: revision,status}),
    comments:z.strictObject({fassung: revision,inhalt: content,bilder: images,umfrage:attachment})
  },
  discussions:{
    neu:z.strictObject({titel: title,inhalt: content,projekt:reference,bilder: images,umfrage:questionnaire.optional()}),
    replies:z.strictObject({fassung: revision,inhalt: content,bilder: images,umfrage:attachment,antwortAuf:z.number().int().positive().optional()}),
    vote:z.strictObject({fassung: revision,nummer:z.number().int().nonnegative(),stimme:z.number().int().min(-1).max(1)}),
    preferences:z.union([
      z.strictObject({art:z.enum(['gemerkt','abos']),aktiv:z.boolean()}),
      z.strictObject({art:z.literal('gelesen'),anzahl:z.number().int().nonnegative()})
    ])
  },
  messages:{
    neu:z.strictObject({an:z.array(z.string().min(1).max(48)).min(1).max(500),inhalt: content,bilder: images,umfrage:attachment}),
    read:z.strictObject({fassung: revision})
  }
}
const areas={tasks:'aufgaben',discussions:'fragen',messages:'nachrichten'}

// Compare only strictly validated commands. The order of JSON keys is irrelevant.
function operation(pool,account,key,path,method,command) {
  z.uuid().parse(key)
  const request=createHash('sha256').update(JSON.stringify([method,path,command])).digest('hex')
  async function search(db) {
    const {rows:[old]}=await db.query('SELECT id,fassung,anfrage FROM mitte.mobil_vorgang WHERE konto=$1 AND schluessel=$2',
      [account,key])
    if (old) {
      assertThat(old.anfrage===request,409)
      return {id:old.id,fassung:old.fassung}
    }
  }
  async function confirm(db,{id,fassung: revision}) {
    await db.query("DELETE FROM mitte.mobil_vorgang WHERE angelegt < now() - interval '7 days'")
    const r=await db.query(`INSERT INTO mitte.mobil_vorgang(konto,schluessel,anfrage,id,fassung)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[account,key,request,id,revision])
    // The other connection committed only after the first query.
    // Rolling back also removes any attachments uploaded twice.
    if (!r.rowCount) throw new Repetition(await search(db))
  }
  return {suchen:()=>search(pool),bestaetigen: confirm}
}

class Repetition extends Error {
  constructor(reply) {
    super('Bereits gespeichert')
    this.antwort=reply
  }
}

function entry(area,id,old,action,data,me) {
  const time=Date.now()
  if (area==='aufgaben') {
    if (action==='comments') return {...old,kommentare:[...old.kommentare,{...data,zeit: time,person:me}]}
    const fresh={...(old??{id,nummer:1,inhalt:'',erstelltVon:me,person:'',projekt:'',prioritaet:'normal',status:'offen',kommentare:[]}),...data}
    if (old?.release && fresh.projekt!==old.projekt && data.release===undefined) fresh.release=''
    return {...fresh,fertig:fresh.status==='fertig'}
  }
  if (area==='nachrichten') {
    if (old) return {...old,gelesen:[me]}
    const {an: to,...content}=data
    return {id,zeit: time,von:me,an:to.length===1?to[0]:to,...content,gelesen:[]}
  }
  if (!old) {
    const {inhalt: content,...remainder}=data
    return {id,grund:content,zeit: time,entwurf:'',projekt:'',person:me,verlauf:[],beitraege:[],...remainder}
  }
  if (action==='replies') {
    const reply={...data,person:me,zeit: time,anzahl:0,zustimmung:[]}
    return {...old,zeit: time,beitraege:[...old.beitraege,reply]}
  }
  const target=data.nummer===0?old:old.beitraege[data.nummer-1]
  assertThat(target && !target.geloescht,404)
  for (const [field,vote] of [['zustimmung',1],['ablehnung',-1]]) {
    target[field]=(target[field]??[]).filter(n=>n!==me)
    if (data.stimme===vote) target[field].push(me)
  }
  return old
}

function groupState({profil: profile,daten: data},message) {
  assertThat(message.von!==profile.name,403)
  const rooms=readState.gespraeche(profile,data.nachrichten,[])
  const group=rooms.find(g=>g.verlauf.includes(message))
  assertThat(group,404)
  const until=group.verlauf.indexOf(message)+1
  const count=group.verlauf.slice(0,until).filter(m=>m.von!==profile.name).length
  return {art:'gruppe',start:group.start,anzahl: count}
}

export async function change({pool,live,profil: profile,versand: delivery,speicher: storage,senden: send,messagesChanged,konto: account,headers,pfad: path,method},route,id,part,content) {
  const action=part??(id?'aendern':'neu')
  assertThat(Object.hasOwn(commands[route],action) && (!part || !['aendern','neu'].includes(part)),404)
  const schema=commands[route][action]
  assertThat(method===(['neu','comments','replies'].includes(action)?'POST':'PUT'),405)
  const command=schema.parse(content)
  const receiver=operation(pool,profile.id,headers['idempotency-key'],path,method,command)
  const existing=await receiver.suchen()
  if (existing) return existing

  const area=areas[route]
  const {fassung: revision=0,bilder: images=[],...data}=command
  // For groups, the inbox counts up to the read message. Otherwise the single entry is enough.
  const selection={bereiche:[area],id:action==='read'?undefined:id}
  const state=id?await load(pool,profile,null,delivery,false,live,selection):null
  const old=state?.daten[area].find(e=>e.id===id)
  assertThat(!id || old,404)
  const personal=action==='preferences' || (action==='read' && Array.isArray(old.an))
  const before=state?.fassungen[area+'/'+id]??0
  const reply={id:id??randomUUID(),fassung:personal?before:revision+1}
  async function beforeChange(db) {
    await receiver.bestaetigen(db,reply)
    // Even a revision guessed in advance must not write back an older state.
    if (action!=='preferences') assertThat(revision===before,409)
  }
  try {
    if (personal) {
      const wish=action==='preferences'?{...data,id}:groupState(state,old)
      await savePersonal(pool,profile,wish,beforeChange)
    } else {
      if (images.some(b=>['pdf','video','md'].includes(mediaKind(b.format)))) account.limit('dateipruefung:'+profile.id,60)
      const value=entry(area,reply.id,old,action,data,profile.name)
      await save(pool,profile,{aenderungen:[{bereich: area,wert: value,fassung: revision}],bilder: images},storage,delivery,beforeChange)
      void send?.()
      messagesChanged?.([{bereich: area,wert: value}],profile.id)
    }
    return reply
  } catch (error) {
    if (error instanceof Repetition && error.antwort) return error.antwort
    throw error
  }
}
