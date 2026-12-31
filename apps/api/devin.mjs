import {existsSync,readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'

// Adapter for Devin. v3 with a service user is the normal case. v1 remains for old keys (apk_).
// Response texts and credentials never end up in error messages or logs.
export class BotError extends Error {
  constructor(kind,status,wait) {
    super('Devin '+kind)
    Object.assign(this,{name:'BotError',kind,status,wait})
  }
}
export const unreachable='nicht erreichbar',accessDenied='Zugang abgelehnt',requestDenied='Anfrage abgelehnt'

// Only v1 names a limit. The same cautious value applies to v3.
export const textLimit=30000

const quota=new Set(['usage_limit_exceeded','out_of_credits','out_of_quota','no_quota_allocation','payment_declined',
  'org_usage_limit_exceeded','user_usage_limit_exceeded','total_session_limit_exceeded','contract_expired'])

// The status values are stored in the database. "idle" pauses polling until the next message,
// "ended" requires a new session afterwards.
export function stateV3({status,status_detail:detail}) {
  if (status==='exit') return {status:'beendet',ended:true}
  if (status==='error') return {status:'fehler',ended:true}
  if (status==='suspended') {
    if (quota.has(detail)) return {status:'fehler',ended:true,reason:'quota'}
    return detail==='error'?{status:'fehler',ended:true}:{status:'pausiert',idle:true}
  }
  if (detail==='waiting_for_user' || detail==='waiting_for_approval') return {status:'rueckfrage',idle:true}
  if (detail==='finished') return {status:'fertig',idle:true}
  return {status:'arbeitet'}
}
export function stateV1(value) {
  if (value==='blocked') return {status:'rueckfrage',idle:true}
  if (value==='finished') return {status:'fertig',idle:true}
  if (value==='expired') return {status:'beendet',ended:true}
  if (value==='suspend_requested' || value==='suspend_requested_frontend') return {status:'pausiert',idle:true}
  return {status:'arbeitet'}
}

export const webAddress=value=>typeof value==='string' && value.length<2000 && URL.canParse(value) &&
  new URL(value).protocol==='https:'?new URL(value).href:null
const webAddresses=list=>[...new Set(list.map(webAddress).filter(Boolean))].slice(0,20)

function waitTime(value) {
  const seconds=Number(value)
  return Number.isFinite(seconds) && seconds>0?Math.min(seconds,3600):undefined
}

// Locally, the credentials may be in the ignored file .env.local. The environment takes precedence.
const credentialFields=['DEVIN_API_KEY','DEVIN_ORG_ID','DEVIN_API_BASE_URL']
export function devinEnvironment(env,file=new URL('../../.env.local',import.meta.url)) {
  const local=existsSync(file)?parseEnv(readFileSync(file,'utf8')):{}
  return Object.fromEntries(credentialFields.map(name=>[name,env[name] || local[name]]))
}

export function devinAccess(env) {
  const key=env.DEVIN_API_KEY?.trim()
  const org=env.DEVIN_ORG_ID?.trim()
  const address=(env.DEVIN_API_BASE_URL?.trim() || 'https://api.devin.ai').replace(/\/+$/,'')
  const v3=!!org || !!key?.startsWith('cog_')
  let reason
  if (!key) reason='DEVIN_API_KEY fehlt.'
  else if (!URL.canParse(address)) reason='DEVIN_API_BASE_URL ist ungültig.'
  else {
    const {protocol,hostname}=new URL(address)
    // The key only leaves the computer encrypted. Without TLS, only the local test service is allowed.
    if (protocol!=='https:' && !(protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(hostname))) {
      reason='DEVIN_API_BASE_URL braucht https.'
    }
  }
  return {key,org,address,v3,reason}
}

export function devinAdapter(env,{retrieval=fetch,timeout=20000}={}) {
  const {key,org,address,v3,reason}=devinAccess(env)

  async function call(target,data,method=data?'POST':'GET') {
    let r
    try {
      r=await retrieval(address+target,{method,redirect:'error',signal:AbortSignal.timeout(timeout),
        headers:{Authorization:'Bearer '+key,Accept:'application/json',...data && {'Content-Type':'application/json'}},
        ...data && {body:JSON.stringify(data)}})
    } catch { throw new BotError(unreachable,0) }
    if (!r.ok) {
      await r.body?.cancel().catch(()=>{})
      if (r.status===429 || r.status===408 || r.status>=500) throw new BotError(unreachable,r.status,waitTime(r.headers.get('retry-after')))
      if (r.status===401 || r.status===403) throw new BotError(accessDenied,r.status)
      throw new BotError(requestDenied,r.status)
    }
    if (r.status===204) return {}
    try { return await r.json() } catch { throw new BotError(unreachable,r.status) }
  }
  // Without DEVIN_ORG_ID, Devin names the organization of the key. Ask again after an error.
  let organization
  function findOrg() {
    if (org) return org
    organization??=call('/v3/self').then(self=>{
      const id=self.devin_sessions_org_id ?? self.org_id
      if (typeof id!=='string' || !id) throw new BotError(accessDenied,200)
      return id
    }).catch(e=>{
      organization=undefined
      throw e
    })
    return organization
  }
  const request=async(path,...rest)=>call((v3?'/v3/organizations/'+encodeURIComponent(await findOrg())+'/sessions':'/v1/sessions')+path,...rest)
  const sessionPath=id=>'/'+encodeURIComponent(v3 && !id.startsWith('devin-')?'devin-'+id:id)
  function created(s) {
    if (typeof s?.session_id!=='string' || !s.session_id) throw new BotError(unreachable,200)
    return {id:s.session_id,url:webAddress(s.url)}
  }

  const tag=identifier=>'mitte-'+identifier
  // After a lost response, look first. v1 instead recognizes the same text again.
  async function findAgain(identifier) {
    if (!v3) return null
    const {items}=await request('?first=1&tags='+encodeURIComponent(tag(identifier)))
    return items?.[0]?created(items[0]):null
  }
  async function onMention({identifier,title,text}) {
    const tags=[tag(identifier)]
    return created(await request('',{prompt:text,title,tags,...!v3 && {idempotent:true}}))
  }
  const onThreadMessage=({session,text})=>request(sessionPath(session)+(v3?'/messages':'/message'),{message:text})

  async function poll({session,bookmark}) {
    const s=await request(sessionPath(session))
    const url=webAddress(s.url)
    const valid=m=>typeof m?.event_id==='string' && m.event_id && typeof m.message==='string' && m.message.trim()
    const reply=m=>({id:m.event_id,text:m.message.trim()})
    if (!v3) {
      return {...stateV1(s.status_enum),url,links:webAddresses([s.pull_request?.url]),bookmark:null,
        replies:(s.messages??[]).filter(m=>valid(m) && m.type==='devin_message').map(reply)}
    }
    // Read the status first, then the messages. This way no last reply is missing after the end.
    const replies=[]
    let position=bookmark
    for (let page=0;page<20;page++) {
      const {items=[],end_cursor:end,has_next_page:more}=await request(sessionPath(session)+'/messages?first=200'+
        (position?'&after='+encodeURIComponent(position):''))
      replies.push(...items.filter(m=>valid(m) && m.source==='devin').map(reply))
      if (!end || end===position) break
      position=end
      if (!more) break
    }
    return {...stateV3(s),url,links:webAddresses((s.pull_requests??[]).map(p=>p?.pr_url)),replies,bookmark:position??null}
  }

  // Archiving puts a running session to sleep. Ending it cannot be undone. v1 supports neither.
  const archive=async session=>{ if (v3) await request(sessionPath(session)+'/archive',{}) }
  const end=async session=>{ if (v3) await request(sessionPath(session)+'?archive=true',undefined,'DELETE') }
  return {id:'devin',title:'Devin',reason,isConfigured:()=>!reason,findAgain,onMention,onThreadMessage,poll,archive,end}
}
