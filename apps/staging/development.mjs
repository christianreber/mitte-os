import { effective } from './consent.mjs'
import { assertThat } from './rules.mjs'

const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
const api=new RegExp('^/api/entwicklung(?:/'+uuid+')?$')
const page=new RegExp('^/os/entwicklung(?:/'+uuid+')?/?$')
const access='/api/entwicklung/access'
const json='application/json'

// Only the isolated preview can enable this loopback rehearsal. The manager
// owns the invitation list and checks the actor and action on every request.
export function developmentGateway(pool,env=process.env) {
  const {DEVELOPMENT_MANAGER_URL:origin,DEVELOPMENT_MANAGER_TOKEN:token}=env
  if (!origin && !token) return null
  const port=/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/.exec(origin)?.[1]
  if (!port || Number(port)>65535 || !/^[\w-]{32,128}$/.test(token??'')) {
    throw new Error('Invalid development manager configuration')
  }

  async function send(profile,path,body) {
    // Look up the synthetic UID after reading the body. A slow upload must
    // not outlive sign-out, account deactivation or withdrawal of consent.
    const {rows:[account]}=await pool.query(`SELECT k.uid,k.mail,k.teilnahme->'meinungen'->-1 AS decision
      FROM mitte.konto k JOIN mitte.sitzung s ON k.id=s.konto
      WHERE k.id=$1 AND k.aktiv AND k.generation=$2 AND s.kennung=$3
        AND s.bis>clock_timestamp() AND s.testbetrieb IS NOT TRUE`,
    [profile.id,profile.generation,profile.kennung])
    assertThat(account,401)
    assertThat(effective(account.decision),412)
    assertThat(account.uid && account.mail.endsWith('@example.org'),403)

    // Construct fresh headers in both directions. Neither the browser's
    // cookies nor the manager's private bearer can cross this boundary.
    const result=await fetch(origin+path,{
      method:body===undefined?'GET':'POST',body,redirect:'error',
      headers:{authorization:'Bearer '+token,'x-development-actor':account.uid,'content-type':json},
      signal:AbortSignal.timeout(path===access?1000:8000)
    })
    // An invalid service credential must not sign a member out of MITTE.
    if (result.status===401 || result.status>=500 || result.headers.get('content-type')?.split(';')[0]!==json) {
      await result.body?.cancel()
      throw new Error('Development manager unavailable')
    }
    return {status:result.status,data:await result.json()}
  }

  return {
    api,page,
    async allowed(profile) {
      if (!profile.eingewilligt) return false
      try {
        const {status,data}=await send(profile,access)
        return status===200 && data?.allowed===true
      } catch {
        // Keep the rest of the preview available if the pilot is offline.
        return false
      }
    },
    async forward({profile,req,url,read,reply}) {
      const {method,headers}=req
      assertThat(headers['x-mitte-profil']===String(profile.id),401)
      assertThat(method==='GET' || method==='POST',405)
      const image=url.pathname!=='/api/entwicklung' && /^\?image=(mobile|desktop)$/.test(url.search)
      assertThat(!url.search || (method==='GET' && (image || /^\?after=\d{1,15}$/.test(url.search))))
      let body
      if (method==='POST') {
        assertThat(headers['content-type']?.split(';')[0]===json,415)
        body=await read(req,64*1024)
        assertThat(body.length>0)
      }
      const {status,data}=await send(profile,url.pathname+url.search,body)
      return reply(status,JSON.stringify(data),json+'; charset=utf-8')
    }
  }
}
