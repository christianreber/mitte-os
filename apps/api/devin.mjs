import {existsSync,readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'

// Adapter für Devin. v3 mit einem Service User ist der Regelfall. v1 bleibt für alte Schlüssel (apk_).
// Antworttexte und Zugangsdaten gelangen nie in Fehlermeldungen oder Protokolle.
export class BotFehler extends Error {
  constructor(art,status,warten) {
    super('Devin '+art)
    Object.assign(this,{name:'BotFehler',art,status,warten})
  }
}

// Eine Grenze nennt nur v1. Für v3 gilt derselbe vorsichtige Wert.
export const textgrenze=30000

const kontingent=new Set(['usage_limit_exceeded','out_of_credits','out_of_quota','no_quota_allocation','payment_declined',
  'org_usage_limit_exceeded','user_usage_limit_exceeded','total_session_limit_exceeded','contract_expired'])

// „ruht“ beendet die Abfragen bis zur nächsten Nachricht, „ende“ verlangt danach eine neue Sitzung.
export function standV3({status,status_detail:detail}) {
  if (status==='exit') return {status:'beendet',ende:true}
  if (status==='error') return {status:'fehler',ende:true}
  if (status==='suspended') {
    if (kontingent.has(detail)) return {status:'fehler',ende:true,grund:'kontingent'}
    return detail==='error'?{status:'fehler',ende:true}:{status:'pausiert',ruht:true}
  }
  if (detail==='waiting_for_user' || detail==='waiting_for_approval') return {status:'rueckfrage',ruht:true}
  if (detail==='finished') return {status:'fertig',ruht:true}
  return {status:'arbeitet'}
}
export function standV1(wert) {
  if (wert==='blocked') return {status:'rueckfrage',ruht:true}
  if (wert==='finished') return {status:'fertig',ruht:true}
  if (wert==='expired') return {status:'beendet',ende:true}
  if (wert==='suspend_requested' || wert==='suspend_requested_frontend') return {status:'pausiert',ruht:true}
  return {status:'arbeitet'}
}

export const webadresse=wert=>typeof wert==='string' && wert.length<2000 && URL.canParse(wert) &&
  new URL(wert).protocol==='https:'?new URL(wert).href:null
const webadressen=liste=>[...new Set(liste.map(webadresse).filter(Boolean))].slice(0,20)

function wartezeit(wert) {
  const sekunden=Number(wert)
  return Number.isFinite(sekunden) && sekunden>0?Math.min(sekunden,3600):undefined
}

// Lokal dürfen die Zugänge in der ignorierten Datei .env.local stehen. Die Umgebung hat Vorrang.
const zugangsfelder=['DEVIN_API_KEY','DEVIN_ORG_ID','DEVIN_API_BASE_URL']
export function devinUmgebung(env,datei=new URL('../../.env.local',import.meta.url)) {
  const lokal=existsSync(datei)?parseEnv(readFileSync(datei,'utf8')):{}
  return Object.fromEntries(zugangsfelder.map(name=>[name,env[name] || lokal[name]]))
}

export function devinZugang(env) {
  const schluessel=env.DEVIN_API_KEY?.trim()
  const org=env.DEVIN_ORG_ID?.trim()
  const adresse=(env.DEVIN_API_BASE_URL?.trim() || 'https://api.devin.ai').replace(/\/+$/,'')
  const v3=!!org || !!schluessel?.startsWith('cog_')
  let grund
  if (!schluessel) grund='DEVIN_API_KEY fehlt.'
  else if (!URL.canParse(adresse)) grund='DEVIN_API_BASE_URL ist ungültig.'
  else {
    const {protocol,hostname}=new URL(adresse)
    // Der Schlüssel verlässt den Rechner nur verschlüsselt. Ohne TLS geht es nur zum lokalen Testdienst.
    if (protocol!=='https:' && !(protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(hostname))) {
      grund='DEVIN_API_BASE_URL braucht https.'
    }
  }
  return {schluessel,org,adresse,v3,grund}
}

export function devinAdapter(env,{abruf=fetch,frist=20000}={}) {
  const {schluessel,org,adresse,v3,grund}=devinZugang(env)

  async function abrufen(ziel,daten,method=daten?'POST':'GET') {
    let r
    try {
      r=await abruf(adresse+ziel,{method,redirect:'error',signal:AbortSignal.timeout(frist),
        headers:{Authorization:'Bearer '+schluessel,Accept:'application/json',...daten && {'Content-Type':'application/json'}},
        ...daten && {body:JSON.stringify(daten)}})
    } catch { throw new BotFehler('nicht erreichbar',0) }
    if (!r.ok) {
      await r.body?.cancel().catch(()=>{})
      if (r.status===429 || r.status===408 || r.status>=500) throw new BotFehler('nicht erreichbar',r.status,wartezeit(r.headers.get('retry-after')))
      if (r.status===401 || r.status===403) throw new BotFehler('Zugang abgelehnt',r.status)
      throw new BotFehler('Anfrage abgelehnt',r.status)
    }
    if (r.status===204) return {}
    try { return await r.json() } catch { throw new BotFehler('nicht erreichbar',r.status) }
  }
  // Ohne DEVIN_ORG_ID nennt Devin die Organisation des Schlüssels. Nach einem Fehler erneut fragen.
  let organisation
  function orgFinden() {
    if (org) return org
    organisation??=abrufen('/v3/self').then(ich=>{
      const id=ich.devin_sessions_org_id ?? ich.org_id
      if (typeof id!=='string' || !id) throw new BotFehler('Zugang abgelehnt',200)
      return id
    }).catch(e=>{
      organisation=undefined
      throw e
    })
    return organisation
  }
  const anfrage=async(weg,...rest)=>abrufen((v3?'/v3/organizations/'+encodeURIComponent(await orgFinden())+'/sessions':'/v1/sessions')+weg,...rest)
  const sitzungsweg=id=>'/'+encodeURIComponent(v3 && !id.startsWith('devin-')?'devin-'+id:id)
  function angelegt(s) {
    if (typeof s?.session_id!=='string' || !s.session_id) throw new BotFehler('nicht erreichbar',200)
    return {id:s.session_id,url:webadresse(s.url)}
  }

  const marke=kennung=>'mitte-'+kennung
  // Nach einer verlorenen Antwort zuerst nachsehen. v1 erkennt stattdessen denselben Text wieder.
  async function wiederfinden(kennung) {
    if (!v3) return null
    const {items}=await anfrage('?first=1&tags='+encodeURIComponent(marke(kennung)))
    return items?.[0]?angelegt(items[0]):null
  }
  async function onMention({kennung,titel,text}) {
    const tags=[marke(kennung)]
    return angelegt(await anfrage('',{prompt:text,title:titel,tags,...!v3 && {idempotent:true}}))
  }
  const onThreadMessage=({sitzung,text})=>anfrage(sitzungsweg(sitzung)+(v3?'/messages':'/message'),{message:text})

  async function abfragen({sitzung,lesezeichen}) {
    const s=await anfrage(sitzungsweg(sitzung))
    const url=webadresse(s.url)
    const gueltig=m=>typeof m?.event_id==='string' && m.event_id && typeof m.message==='string' && m.message.trim()
    const antwort=m=>({id:m.event_id,text:m.message.trim()})
    if (!v3) {
      return {...standV1(s.status_enum),url,links:webadressen([s.pull_request?.url]),lesezeichen:null,
        antworten:(s.messages??[]).filter(m=>gueltig(m) && m.type==='devin_message').map(antwort)}
    }
    // Erst den Status, dann die Nachrichten lesen. So fehlt nach dem Ende keine letzte Antwort.
    const antworten=[]
    let stelle=lesezeichen
    for (let seite=0;seite<20;seite++) {
      const {items=[],end_cursor:ende,has_next_page:mehr}=await anfrage(sitzungsweg(sitzung)+'/messages?first=200'+
        (stelle?'&after='+encodeURIComponent(stelle):''))
      antworten.push(...items.filter(m=>gueltig(m) && m.source==='devin').map(antwort))
      if (!ende || ende===stelle) break
      stelle=ende
      if (!mehr) break
    }
    return {...standV3(s),url,links:webadressen((s.pull_requests??[]).map(p=>p?.pr_url)),antworten,lesezeichen:stelle??null}
  }

  // Archivieren legt eine laufende Sitzung schlafen. Beenden lässt sich nicht rückgängig machen. v1 kennt beides nicht.
  const archivieren=async sitzung=>{ if (v3) await anfrage(sitzungsweg(sitzung)+'/archive',{}) }
  const beenden=async sitzung=>{ if (v3) await anfrage(sitzungsweg(sitzung)+'?archive=true',undefined,'DELETE') }
  return {kennung:'devin',titel:'Devin',grund,isConfigured:()=>!grund,wiederfinden,onMention,onThreadMessage,abfragen,archivieren,beenden}
}
