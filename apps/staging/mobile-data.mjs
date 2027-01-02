import {z} from 'zod'
import {admission} from '../api/conference.mjs'
import {sendMedium} from '../api/media.mjs'
import {calendar} from '../api/events.mjs'
import {readImage,savePersonal,checkSession,pollResult} from './data.mjs'
import {readStateValue as readState,page,event} from './mobile-read.mjs'
import {change} from './mobile-write.mjs'
import {assertThat} from './rules.mjs'

async function input({req,headers,lesen: read,pool,profil: profile},limit=16384) {
  assertThat(headers['content-type']?.split(';')[0]==='application/json',415)
  const content=await read(req,limit)
  // Also safeguard call joins and repeated commands without a write transaction.
  await checkSession(pool,profile)
  const value=JSON.parse(content)
  assertThat(value && typeof value==='object' && !Array.isArray(value))
  return value
}

async function processEvents(environment,id,part) {
  const {profil: profile,method,termine: events,url,konferenz: conference,aufzeichnung: recording,empfang: receiver,json,res,antwort: reply,ursprung: origin}=environment
  assertThat(events,404)
  if (method==='GET') {
    if (!id) {
      const list=await events.liste(profile.id)
      const time=t=>t.zeit??t.zeiten[0]
      return json(page(url.searchParams,list.sort((a,b)=>time(a)-time(b) || a.id.localeCompare(b.id)),event))
    }
    const t=await events.holen(id,profile.id)
    if (!part) return json(event(t))
    assertThat(part==='calendar',404)
    assertThat(t.zeit,409)
    res.setHeader('Content-Disposition','attachment; filename="mitte.ics"')
    return reply(200,calendar(t,origin,profile.mail,profile.id,undefined,true),'text/calendar; charset=utf-8')
  }
  if (method==='POST' && part==='join') {
    const {aufnahme: capture}=z.strictObject({aufnahme:z.boolean().optional()}).parse(await input(environment))
    const t=await events.holen(id,profile.id)
    await recording?.checkAdmission(id,capture===true)
    return json(await admission(t,profile,conference))
  }
  assertThat(!part && method===(id?'PUT':'POST'),405)
  const command=await input(environment)
  // Approve only the actions offered in the app contract. The exact field values,
  // predecessor states, events, and roles are checked by the same business logic
  // as in the browser.
  if (!id) {
    z.uuid().parse(command.vorgang)
    assertThat(typeof command.fest==='boolean' && !('quelle' in command) && !('alle' in command))
  } else {
    assertThat(['antwort','teilnahme','festlegen','absagen'].includes(command.aktion))
    assertThat(!('werte' in command) && !('gaeste' in command))
    if (command.aktion==='teilnahme') command.vorher??=null
  }
  assertThat(conference || command.ort?.art!=='livekit',409)
  const before=id && receiver && ['festlegen','absagen'].includes(command.aktion)?await events.holen(id,profile.id):null
  const saved=await events.schreiben(id,command,profile,false)
  if (before) await receiver.sync(before,saved)
  return json(event(saved))
}

async function calls(environment,id,part) {
  const {direkt: direct,profil: profile,method,konto: account}=environment
  assertThat(direct,404)
  if (method==='GET' && !part) {
    // "aktuell" is not a call ID. Always answer immediately.
    return id?direct.stand(id,profile.id):direct.incoming(profile.id,'aktuell')
  }
  assertThat(method==='POST',405)
  const command=await input(environment,128)
  if (!id) {
    const {an: to}=z.strictObject({an:z.number().int().positive().max(2147483647)}).parse(command)
    account.limit('anruf:'+profile.id,30)
    return direct.starten(profile,to)
  }
  z.strictObject({}).parse(command)
  if (part==='join') return direct.einlass(id,profile)
  assertThat(part==='end',404)
  return direct.beenden(id,profile.id)
}

export async function mobileData(environment) {
  const {req,res,pfad: path,method,profil: profile,pool,json,online,speicher: storage,termine: events,direkt: direct,konferenz: conference}=environment
  if (path==='/api/v1/home/read') {
    assertThat(method==='PUT',405)
    const {id}=z.strictObject({id:z.string().regex(/^[1-9]\d{0,18}$/)}).parse(await input(environment,128))
    assertThat(BigInt(id)<=9223372036854775807n)
    await savePersonal(pool,profile,{art:'post',nummern:[id]},async db=>{
      const notice=await db.query('SELECT 1 FROM mitte.hinweis WHERE konto=$1 AND id=$2',[profile.id,id])
      assertThat(notice.rowCount,404)
    })
    return environment.antwort(204)
  }
  const pathway=/^\/api\/v1\/([a-z]+)(?:\/([a-f0-9-]+)(?:\/([a-z]+))?)?$/.exec(path)
  assertThat(pathway,404)
  const [,route,id,part]=pathway
  online.melden(profile.id)
  if (route==='me' && !id && method==='GET') {
    const actions=['tasks','discussions','messages','polls']
    if (events) actions.push('events')
    if (direct) actions.push('calls')
    if (conference) actions.push('video')
    return json({id:profile.id,name:profile.name,verwaltung:profile.verwaltung,aktionen: actions})
  }
  if (route==='media') {
    assertThat(method==='GET' && !part && /^[a-f0-9]{16}$/.test(id),404)
    const image=await readImage(pool,profile,id,storage)
    return sendMedium(req,res,image.format,image.inhalt)
  }
  if (id) assertThat(z.uuid().safeParse(id).success,404)
  if (route==='events') return processEvents(environment,id,part)
  if (route==='calls') return json(await calls(environment,id,part))
  if (route==='polls' && id && !part) {
    assertThat(method==='GET' || method==='PUT',405)
    const parameter=environment.url.searchParams
    for (const key of parameter.keys()) assertThat(['bereich','nr'].includes(key) && parameter.getAll(key).length===1)
    const area=parameter.get('bereich')??'fragen'
    const nr=parameter.get('nr')??'0'
    assertThat(['fragen','aufgaben','nachrichten'].includes(area) && /^(0|[1-9]\d{0,7})$/.test(nr))
    assertThat(area!=='nachrichten' || nr==='0')
    const command=method==='PUT'?await input(environment):undefined
    const {beendet: ended,teilnahmen: participations,eigene: own,ergebnis: result}=await pollResult(pool,profile,id,command,area,Number(nr))
    return json({beendet: ended,teilnahmen: participations,eigene: own,ergebnis:result.map(({anzahl: count,personen: people})=>({
      anzahl: count,personen:people?.filter(Boolean).map(p=>p.name)
    }))})
  }
  const write=['tasks','discussions','messages'].includes(route)
  assertThat(write || ['home','members','teams','projects','documents','decisions','search','polls'].includes(route),404)
  if (method==='GET') {
    assertThat(!part,405)
    return json(await readState(environment,route,id))
  }
  assertThat(write && ['POST','PUT'].includes(method),405)
  return json(await change(environment,route,id,part,await input(environment,40*1024*1024)))
}
