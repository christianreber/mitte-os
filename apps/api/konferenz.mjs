import {AccessToken,TrackSource,RoomServiceClient,ParticipantInfo_State} from 'livekit-server-sdk'
import {randomUUID} from 'node:crypto'

export function konferenzZugang(umgebung=process.env) {
  const {LIVEKIT_URL:url,LIVEKIT_API_KEY:key,LIVEKIT_API_SECRET:secret}=umgebung
  if (!url || !key || !secret || secret.length<32) return
  const lokal=/^ws:\/\/127\.0\.0\.1:\d{1,5}$/.test(url)
  if (!lokal && !/^wss:\/\/[a-z0-9-]+\.livekit\.cloud$/.test(url)) return
  return {url,key,secret,lokal}
}

export const raumname=(t,zugang)=>(zugang.raumPraefix??'')+'termin-'+t.id+'-'+t.folge
const offen=(t,jetzt,nachlauf=0)=>t?.zeit && !t.abgesagt && t.ort.art==='livekit' &&
  jetzt>=t.zeit-15*60000 && jetzt<t.zeit+(t.dauer+nachlauf)*60000
// Laufende Gespräche dürfen 15 Minuten auslaufen. So lange lässt sich auch aufzeichnen.
export const raumOffen=(t,jetzt)=>!!offen(t,jetzt,15)

export async function einlass(t,profil,zugang,jetzt=Date.now()) {
  if (!zugang || !t.kreis.includes(profil.id) || !offen(t,jetzt)) {
    throw Object.assign(new Error('Der Raum ist geschlossen.'),{status:403})
  }
  return zugangskarte(raumname(t,zugang),profil,zugang,120)
}

export async function zugangskarte(raum,profil,zugang,ttl) {
  const karte=new AccessToken(zugang.key,zugang.secret,{
    identity:'mitglied-'+profil.id,name:profil.name,ttl
  })
  karte.addGrant({roomJoin:true,room:raum,canPublish:true,
    canSubscribe:true,canPublishData:true,canPublishSources:[TrackSource.CAMERA,TrackSource.MICROPHONE,TrackSource.SCREEN_SHARE,TrackSource.SCREEN_SHARE_AUDIO]})
  return {url:zugang.url,token:await karte.toJwt()}
}

// Kurzlebige Anfragen auf der einzelnen Webinstanz. Sie werden weder Teil des Termins
// noch der Gästeliste. Ein Neustart verwirft alle offenen Anfragen und Freigaben.
export function wartebereich(zugang,lesen,dienst) {
  if (!zugang) return
  const live=dienst??new RoomServiceClient(zugang.url.replace(/^ws/,'http'),zugang.key,zugang.secret,{requestTimeout:4})
  const anfragen=new Map()
  // Nur für bereits verbundene Gäste. Der Browser prüft alle 15 Sekunden,
  // wartet bis zu 10 Sekunden auf eine Antwort und toleriert dann 60 Sekunden Ausfall.
  const verbindungsfrist=120000
  let uhr
  function pruefe(ok,status=404) {
    if (!ok) throw Object.assign(new Error('Einlass nicht verfügbar.'),{status})
  }
  function aufraeumen() {
    for (const [id,a] of anfragen) if (a.bis<=Date.now()) anfragen.delete(id)
    if (!anfragen.size) {
      clearInterval(uhr)
      uhr=undefined
    }
  }
  const aktiv=async(t,konto)=>{
    const p=await live.getParticipant(raumname(t,zugang),'mitglied-'+konto).catch(()=>null)
    return p?.state===ParticipantInfo_State.ACTIVE
  }
  async function bearbeiten(id,profil,befehl) {
    pruefe(!profil.freigabe,403)
    aufraeumen()
    const aktion=befehl?.aktion
    const offenImRaum=()=>[...anfragen.values()].filter(a=>a.id===id && a.status==='wartet')
    if (aktion==='liste' && !offenImRaum().length) return {anfragen:[]}
    const t=await lesen(id)
    const konto=profil.id
    const a=anfragen.get(befehl?.anfrage)
    const verbunden=aktion==='status' && a?.status==='verbunden'
    pruefe(offen(t,Date.now(),verbunden?15:0))
    if (aktion==='anfragen') {
      pruefe(!t.kreis.includes(konto),409)
      const bisher=[...anfragen.values()].find(e=>e.konto===konto && e.id===id && e.folge===t.folge)
      if (bisher?.status==='wartet') return {anfrage:bisher.anfrage,status:bisher.status}
      pruefe(!bisher,429)
      pruefe(anfragen.size<500 && offenImRaum().length<25 &&
        [...anfragen.values()].filter(e=>e.konto===konto).length<4,429)
      const anfrage=randomUUID()
      anfragen.set(anfrage,{anfrage,id,konto,name:profil.name,folge:t.folge,bis:Date.now()+90000,status:'wartet'})
      uhr??=setInterval(aufraeumen,15000).unref()
      return {anfrage,status:'wartet'}
    }
    if (aktion==='liste' || aktion==='zulassen' || aktion==='ablehnen') {
      pruefe(t.kreis.includes(konto) && await aktiv(t,konto),403)
      const aktuell=await lesen(id)
      pruefe(offen(aktuell,Date.now()) && aktuell.kreis.includes(konto) && aktuell.folge===t.folge,403)
      aufraeumen()
      if (aktion==='liste') return {anfragen:offenImRaum().filter(e=>e.folge===t.folge).map(({anfrage,name})=>({anfrage,name}))}
      pruefe(a && a.id===id && a.folge===t.folge && a.status==='wartet' && anfragen.has(a.anfrage) &&
        !aktuell.kreis.includes(a.konto),409)
      a.status=aktion==='zulassen'?'erlaubt':'abgelehnt'
      a.durch=konto
      a.bis=Date.now()+60000
      return {status:a.status}
    }
    pruefe(a && a.id===id && a.folge===t.folge && a.konto===konto)
    if (aktion==='zurueckziehen') {
      anfragen.delete(a.anfrage)
      return {status:'beendet'}
    }
    if (aktion==='beitreten') {
      pruefe(a.status==='erlaubt' && t.kreis.includes(a.durch) && await aktiv(t,a.durch),403)
      // Während der Rückfrage kann ein anderer Tab die Freigabe verbraucht haben.
      pruefe(a.status==='erlaubt' && a.bis>Date.now() && anfragen.has(a.anfrage),403)
      a.status='verbunden'
      a.bis=Date.now()+verbindungsfrist
      return zugangskarte(raumname(t,zugang),profil,zugang,30)
    }
    pruefe(aktion==='status',400)
    if (a.status==='verbunden') a.bis=Date.now()+verbindungsfrist
    if (a.status==='erlaubt' || a.status==='verbunden') {
      return {status:a.status,raum:{schluss:t.zeit+(t.dauer+15)*60000,folge:t.folge}}
    }
    return {status:a.status}
  }
  async function abgleichen(alt,neu) {
    for (const [nr,a] of anfragen) if (a.id===neu.id &&
      (neu.abgesagt || a.folge!==neu.folge || neu.kreis.includes(a.konto) ||
       (a.status==='erlaubt' && !neu.kreis.includes(a.durch)))) anfragen.delete(nr)
    if (!offen(alt,Date.now())) return
    // Eine Absage oder ein neuer Zeitpunkt beendet den bisherigen Raum für alle,
    // auch für eingelassene Gäste und Seiten mit veraltetem Stand.
    if (neu.abgesagt || neu.folge!==alt.folge) {
      await live.deleteRoom(raumname(alt,zugang)).catch(fehler=>{
        if (fehler.code!=='not_found') console.warn('Das sofortige Schließen des Videoraums konnte nicht bestätigt werden.')
      })
      return
    }
    const entfernt=alt.kreis.filter(k=>!neu.kreis.includes(k))
    await Promise.all(entfernt.map(k=>live.removeParticipant(raumname(alt,zugang),'mitglied-'+k,
      zugang.lokal?{}:{revokeTokenTs:BigInt(Math.floor(Date.now()/1000))}).catch(fehler=>{
        if (fehler.code!=='not_found') console.warn('Der sofortige Ausschluss aus dem Videoraum konnte nicht bestätigt werden.')
      })))
  }
  const zugelassen=(t,konto)=>[...anfragen.values()].some(a=>a.id===t.id && a.konto===konto && a.folge===t.folge &&
    ['erlaubt','verbunden'].includes(a.status) && a.bis>Date.now())
  return {bearbeiten,abgleichen,zugelassen}
}

// Der Raum braucht weder die E-Mail-Adressen noch die übrigen Profildaten.
export function raumseite(vorlage,konto,personen,modus='termin') {
  const profile=personen.map(({konto,name,foto})=>({konto,name,foto}))
  return vorlage.toString().replace('data-konto=""',()=>
    'data-konto="'+konto+'" data-profile="'+encodeURIComponent(JSON.stringify(profile))+'"'+
    (modus==='anruf'?' data-anruf':modus==='aufnahme'?' data-aufnahmen="aktiv"':''))
}

export function konferenzKopf(antwort,zugang) {
  const ziel=zugang?.url
  const quellen=ziel?[ziel,ziel.replace(/^ws/,'http')]:[]
  if (ziel && !zugang.lokal) quellen.push('wss://*.livekit.cloud','https://*.livekit.cloud')
  antwort.setHeader('Permissions-Policy','camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()')
  antwort.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; media-src 'self' blob:; connect-src 'self' "+quellen.join(' '))
}
