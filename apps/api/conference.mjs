import {AccessToken,TrackSource,RoomServiceClient,ParticipantInfo_State} from 'livekit-server-sdk'
import {randomUUID} from 'node:crypto'

export function conferenceAccess(environment=process.env) {
  const {LIVEKIT_URL:url,LIVEKIT_API_KEY:key,LIVEKIT_API_SECRET:secret}=environment
  if (!url || !key || !secret || secret.length<32) return
  const local=/^ws:\/\/127\.0\.0\.1:\d{1,5}$/.test(url)
  if (!local && !/^wss:\/\/[a-z0-9-]+\.livekit\.cloud$/.test(url)) return
  return {url,key,secret,lokal: local}
}

export const roomName=(t,access)=>(access.raumPraefix??'')+'termin-'+t.id+'-'+t.folge
const isOpen=(t,now,followUp=0)=>t?.zeit && !t.abgesagt && t.ort.art==='livekit' &&
  now>=t.zeit-15*60000 && now<t.zeit+(t.dauer+followUp)*60000
// Ongoing conversations may wind down for 15 minutes. Recording is possible for that
// long too.
export const roomOpen=(t,now)=>!!isOpen(t,now,15)

export async function admission(t,profile,access,now=Date.now()) {
  if (!access || !t.kreis.includes(profile.id) || !isOpen(t,now)) {
    throw Object.assign(new Error('Der Raum ist geschlossen.'),{status:403})
  }
  return accessCard(roomName(t,access),profile,access,120)
}

export async function accessCard(room,profile,access,ttl) {
  const card=new AccessToken(access.key,access.secret,{
    identity:'mitglied-'+profile.id,name:profile.name,ttl
  })
  card.addGrant({roomJoin:true,room:room,canPublish:true,
    canSubscribe:true,canPublishData:true,canPublishSources:[TrackSource.CAMERA,TrackSource.MICROPHONE,TrackSource.SCREEN_SHARE,TrackSource.SCREEN_SHARE_AUDIO]})
  return {url:access.url,token:await card.toJwt()}
}

// Short-lived requests on the single web instance. They become part of neither the
// event nor the guest list. A restart discards all open requests and approvals.
export function waitingArea(access,read,service) {
  if (!access) return
  const live=service??new RoomServiceClient(access.url.replace(/^ws/,'http'),access.key,access.secret,{requestTimeout:4})
  const requests=new Map()
  // Only for guests who are already connected. The browser checks every 15 seconds,
  // waits up to 10 seconds for a response, and then tolerates a 60 second outage.
  const connectionDeadline=120000
  let clock
  function assertThat(ok,status=404) {
    if (!ok) throw Object.assign(new Error('Einlass nicht verfügbar.'),{status})
  }
  function cleanUp() {
    for (const [id,a] of requests) if (a.bis<=Date.now()) requests.delete(id)
    if (!requests.size) {
      clearInterval(clock)
      clock=undefined
    }
  }
  const active=async(t,account)=>{
    const p=await live.getParticipant(roomName(t,access),'mitglied-'+account).catch(()=>null)
    return p?.state===ParticipantInfo_State.ACTIVE
  }
  async function edit(id,profile,command) {
    assertThat(!profile.freigabe,403)
    cleanUp()
    const action=command?.aktion
    const openInRoom=()=>[...requests.values()].filter(a=>a.id===id && a.status==='wartet')
    if (action==='liste' && !openInRoom().length) return {anfragen:[]}
    const t=await read(id)
    const account=profile.id
    const a=requests.get(command?.anfrage)
    const connected=action==='status' && a?.status==='verbunden'
    assertThat(isOpen(t,Date.now(),connected?15:0))
    if (action==='anfragen') {
      assertThat(!t.kreis.includes(account),409)
      const previous=[...requests.values()].find(e=>e.konto===account && e.id===id && e.folge===t.folge)
      if (previous?.status==='wartet') return {anfrage:previous.anfrage,status:previous.status}
      assertThat(!previous,429)
      assertThat(requests.size<500 && openInRoom().length<25 &&
        [...requests.values()].filter(e=>e.konto===account).length<4,429)
      const request=randomUUID()
      requests.set(request,{anfrage: request,id,konto: account,name:profile.name,folge:t.folge,bis:Date.now()+90000,status:'wartet'})
      clock??=setInterval(cleanUp,15000).unref()
      return {anfrage: request,status:'wartet'}
    }
    if (action==='liste' || action==='zulassen' || action==='ablehnen') {
      assertThat(t.kreis.includes(account) && await active(t,account),403)
      const current=await read(id)
      assertThat(isOpen(current,Date.now()) && current.kreis.includes(account) && current.folge===t.folge,403)
      cleanUp()
      if (action==='liste') return {anfragen:openInRoom().filter(e=>e.folge===t.folge).map(({anfrage: request,name})=>({anfrage: request,name}))}
      assertThat(a && a.id===id && a.folge===t.folge && a.status==='wartet' && requests.has(a.anfrage) &&
        !current.kreis.includes(a.konto),409)
      a.status=action==='zulassen'?'erlaubt':'abgelehnt'
      a.durch=account
      a.bis=Date.now()+60000
      return {status:a.status}
    }
    assertThat(a && a.id===id && a.folge===t.folge && a.konto===account)
    if (action==='zurueckziehen') {
      requests.delete(a.anfrage)
      return {status:'beendet'}
    }
    if (action==='beitreten') {
      assertThat(a.status==='erlaubt' && t.kreis.includes(a.durch) && await active(t,a.durch),403)
      // Another tab may have used up the approval during the confirmation prompt.
      assertThat(a.status==='erlaubt' && a.bis>Date.now() && requests.has(a.anfrage),403)
      a.status='verbunden'
      a.bis=Date.now()+connectionDeadline
      return accessCard(roomName(t,access),profile,access,30)
    }
    assertThat(action==='status',400)
    if (a.status==='verbunden') a.bis=Date.now()+connectionDeadline
    if (a.status==='erlaubt' || a.status==='verbunden') {
      return {status:a.status,raum:{schluss:t.zeit+(t.dauer+15)*60000,folge:t.folge}}
    }
    return {status:a.status}
  }
  async function sync(old,fresh) {
    for (const [nr,a] of requests) if (a.id===fresh.id &&
      (fresh.abgesagt || a.folge!==fresh.folge || fresh.kreis.includes(a.konto) ||
       (a.status==='erlaubt' && !fresh.kreis.includes(a.durch)))) requests.delete(nr)
    if (!isOpen(old,Date.now())) return
    // A cancellation or a new time ends the previous room for everyone,
    // including admitted guests and pages with stale state.
    if (fresh.abgesagt || fresh.folge!==old.folge) {
      await live.deleteRoom(roomName(old,access)).catch(error=>{
        if (error.code!=='not_found') console.warn('Das sofortige Schließen des Videoraums konnte nicht bestätigt werden.')
      })
      return
    }
    const removed=old.kreis.filter(k=>!fresh.kreis.includes(k))
    await Promise.all(removed.map(k=>live.removeParticipant(roomName(old,access),'mitglied-'+k,
      access.lokal?{}:{revokeTokenTs:BigInt(Math.floor(Date.now()/1000))}).catch(error=>{
        if (error.code!=='not_found') console.warn('Der sofortige Ausschluss aus dem Videoraum konnte nicht bestätigt werden.')
      })))
  }
  const admitted=(t,account)=>[...requests.values()].some(a=>a.id===t.id && a.konto===account && a.folge===t.folge &&
    ['erlaubt','verbunden'].includes(a.status) && a.bis>Date.now())
  return {bearbeiten: edit,sync,admitted}
}

// The room needs neither the email addresses nor the other profile data.
export function roomPage(template,account,people,mode='termin') {
  const profiles=people.map(({konto: account,name,foto: photo})=>({konto: account,name,foto: photo}))
  return template.toString().replace('data-konto=""',()=>
    'data-konto="'+account+'" data-profile="'+encodeURIComponent(JSON.stringify(profiles))+'"'+
    (mode==='anruf'?' data-anruf':mode==='aufnahme'?' data-aufnahmen="aktiv"':''))
}

export function conferenceHeader(reply,access) {
  const target=access?.url
  const sources=target?[target,target.replace(/^ws/,'http')]:[]
  if (target && !access.lokal) sources.push('wss://*.livekit.cloud','https://*.livekit.cloud')
  reply.setHeader('Permissions-Policy','camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()')
  reply.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; media-src 'self' blob:; connect-src 'self' "+sources.join(' '))
}
