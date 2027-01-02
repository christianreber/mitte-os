import { randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { transaction, checkSession } from './data.mjs'
import { adjust } from '../api/personal.mjs'
import { assertThat } from './rules.mjs'
import { checkAccess } from './consent.mjs'
import { approval, manage } from './mcp-approval.mjs'
import { page } from './access.mjs'

const fresh=()=>randomBytes(32).toString('base64url')
const hash=value=>createHash('sha256').update(value).digest('base64url')
// The same key yields the same successor. This additionally requires the secret of the
// connection, an intercepted old key alone is not enough.
const derive=(v,kind,old)=>createHmac('sha256',v.geheimnis).update(kind+':'+old).digest('base64url')
const permissions=['mitte.lesen','mitte.schreiben','mitte.nachrichten','mitte.umfragen','mitte.releases','mitte.bewerbungen','offline_access']
const procedure=['none','client_secret_post','client_secret_basic']
const uniq=(p)=>{
  assertThat(new Set(p.keys()).size===p.size)
  return Object.fromEntries(p)
}
function scope(value,allowed) {
  const list=value?value.trim().split(/\s+/):allowed
  assertThat(list.includes('mitte.lesen') && list.every(r=>allowed.includes(r)))
  return [...new Set(list)]
}

// Dynamically registered programs are not verified. The approval therefore
// shows the actual redirect address, never a self-chosen name.
function targetValid(value) {
  if (typeof value!=='string' || value.length>1024 || /[\s\\#]/.test(value) || !URL.canParse(value)) return false
  if (!/^https?:\/\/[^/]/.test(value) || /\p{Cc}/u.test(value)) return false
  const u=new URL(value)
  if (['code','state','iss','error'].some(name=>u.searchParams.has(name))) return false
  return !u.username && !u.password && (u.protocol==='https:' ||
    (u.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)))
}

export const machineRoutes=new Set(['/mcp','/oauth/register','/oauth/token','/oauth/revoke',
  '/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-authorization-server'])

export function mcpAccess({pool,ursprung: origin,konto: account,testbetrieb: testMode}) {
  const resource=origin+'/mcp'
  const requests=new Map()
  let purged=0
  async function purge() {
    if (Date.now()-purged<3600000) return
    await pool.query(`DELETE FROM mitte.mcp_verbindung v USING mitte.mcp_programm p
      WHERE p.id=v.programm AND p.ursprung=$1 AND v.bis<=now()`,[origin])
    await pool.query("DELETE FROM mitte.mcp_verbraucht WHERE zeit<now()-interval '90 days'")
    await pool.query(`DELETE FROM mitte.mcp_programm p WHERE ursprung=$1 AND zuletzt<now()-interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM mitte.mcp_verbindung v WHERE v.programm=p.id)`,[origin])
    purged=Date.now()
  }
  const metadata={
    issuer:origin,authorization_endpoint:origin+'/oauth/authorize',token_endpoint:origin+'/oauth/token',
    registration_endpoint:origin+'/oauth/register',revocation_endpoint:origin+'/oauth/revoke',
    token_endpoint_auth_methods_supported:procedure,revocation_endpoint_auth_methods_supported:procedure,
    scopes_supported:permissions,grant_types_supported:['authorization_code','refresh_token'],response_types_supported:['code'],
    code_challenge_methods_supported:['S256'],authorization_response_iss_parameter_supported:true
  }
  const guard={resource:resource,authorization_servers:[origin],bearer_methods_supported:['header'],
    resource_name:'MITTE OS',scopes_supported:permissions}

  async function program(f,auth) {
    let id=f.client_id,secret=f.client_secret,kind=secret===undefined?'none':'client_secret_post'
    if (auth) {
      assertThat(/^Basic /i.test(auth) && !secret)
      const data=Buffer.from(auth.slice(6),'base64').toString().split(':')
      assertThat(data.length===2 && (!id || id===data[0]))
      id=data[0]
      secret=data[1]
      kind='client_secret_basic'
    }
    const {rows:[p]}=await pool.query('SELECT * FROM mitte.mcp_programm WHERE id=$1 AND ursprung=$2',[id,origin])
    assertThat(p && p.verfahren===kind && (kind==='none' || timingSafeEqual(Buffer.from(p.geheimnis),Buffer.from(hash(secret)))),401)
    return p
  }

  async function register(d) {
    const {redirect_uris:targets,token_endpoint_auth_method:kind='none'}=d
    assertThat(Array.isArray(targets) && targets.length>0 && targets.length<=12 && targets.every(targetValid))
    assertThat(procedure.includes(kind))
    const allowed=scope(d.scope,permissions), id=fresh(), secret=kind==='none'?null:fresh()
    await purge()
    await pool.query('INSERT INTO mitte.mcp_programm(id,ursprung,ziele,verfahren,geheimnis,umfang) VALUES ($1,$2,$3,$4,$5,$6)',
      [id,origin,targets,kind,secret && hash(secret),allowed])
    return {client_id:id,client_id_issued_at:Math.floor(Date.now()/1000),...secret && {client_secret:secret,client_secret_expires_at:0},
      redirect_uris:targets,token_endpoint_auth_method:kind,grant_types:metadata.grant_types_supported,
      response_types:['code'],scope:allowed.join(' ')}
  }

  async function begin(f) {
    const {rows:[p]}=await pool.query('SELECT * FROM mitte.mcp_programm WHERE id=$1 AND ursprung=$2',[f.client_id,origin])
    assertThat(p && p.ziele.includes(f.redirect_uri) && f.response_type==='code')
    assertThat(f.code_challenge_method==='S256' && /^[a-zA-Z0-9_-]{43}$/.test(f.code_challenge||''))
    assertThat((f.resource===undefined || f.resource===resource) && (f.state?.length||0)<=2048)
    await pool.query('UPDATE mitte.mcp_programm SET zuletzt=now() WHERE id=$1',[p.id])
    const number=fresh()
    for (const [id,a] of requests) if (a.bis<=Date.now()) requests.delete(id)
    assertThat(requests.size<2000,429)
    requests.set(number,{nummer: number,programm:p.id,ziel:f.redirect_uri,umfang:scope(f.scope,p.umfang),
      state:f.state,nachweis:f.code_challenge,bis:Date.now()+600000})
    return '/os/verbinden/'+number
  }

  async function confirm(a,profile,f) {
    assertThat(a.kennung===profile.kennung && ['erlauben','abbrechen'].includes(f.aktion),403)
    requests.delete(a.nummer)
    const target=new URL(a.ziel)
    target.searchParams.set('iss',origin)
    if (a.state!==undefined) target.searchParams.set('state',a.state)
    if (f.aktion==='abbrechen') target.searchParams.set('error','access_denied')
    else {
      const choice=a.umfang.filter(r=>r==='mitte.lesen' || r==='offline_access' || f[r.slice(6)]==='ja')
        .filter(r=>r!=='mitte.bewerbungen' || (!testMode && profile.verwaltung))
        .filter(r=>r!=='mitte.releases' || (a.umfang.includes('mitte.schreiben') && f.schreiben==='ja'))
      const code=fresh()
      await transaction(pool,async db=>{
        const {rows:[k]}=await db.query('SELECT persoenlich FROM mitte.konto WHERE id=$1 FOR UPDATE',[profile.id])
        await checkSession(db,profile)
        await db.query(`INSERT INTO mitte.mcp_verbindung(programm,konto,generation,ziel,rechte,nachweis,code,bis)
          VALUES ($1,$2,$3,$4,$5,$6,$7,now()+interval '90 seconds')`,[a.programm,profile.id,profile.generation,a.ziel,choice,a.nachweis,hash(code)])
        if (!testMode && f.morgen==='ja') {
          const p=adjust(k.persoenlich,{art:'mail',schalter:'morgen',aktiv:true})
          await db.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[p,profile.id])
        }
      })
      target.searchParams.set('code',code)
    }
    return target.href
  }

  // Old approvals keep the promise that signing out ends access.
  const sessionBinding=`LEFT JOIN mitte.sitzung s ON s.kennung=v.sitzung AND s.konto=v.konto`
  const sessionActive=`(v.sitzung IS NULL OR (s.bis>now() AND COALESCE(s.testbetrieb,false)=$3))`

  async function swap(p,f) {
    assertThat(f.resource===undefined || f.resource===resource)
    const start=f.grant_type==='authorization_code'
    assertThat(start || f.grant_type==='refresh_token')
    const value=start?f.code:f.refresh_token
    assertThat(typeof value==='string' && value.length===43)
    const old=hash(value)
    return transaction(pool,async db=>{
      const search=async condition=>(await db.query(`SELECT v.*,v.gueltig>now()+interval '59 minutes' AS gerade,
          floor(extract(epoch FROM v.gueltig-now()))::int AS rest
        FROM mitte.mcp_verbindung v JOIN mitte.konto k ON k.id=v.konto ${sessionBinding}
        WHERE v.programm=$1 AND ${condition} AND v.bis>now() AND ${sessionActive}
        AND k.aktiv AND k.generation=v.generation FOR UPDATE OF v`,[p.id,old,testMode])).rows[0]
      // The first issue is random and cannot be repeated with the approval code.
      const reply=(v,scope,duration)=>({access_token:start?fresh():derive(v,'zugriff',value),token_type:'Bearer',
        expires_in:duration,refresh_token:start?fresh():derive(v,'erneuerung',value),scope:scope.join(' ')})
      const v=await search(`v.${start?'code':'erneuerung'}=$2`)
      if (!v) {
        // If the response is lost or two windows renew at the same time, the same successor
        // applies for one minute. As soon as it has itself been renewed, the leniency ends.
        const w=start?null:await search('v.id=(SELECT verbindung FROM mitte.mcp_verbraucht WHERE wert=$2)')
        if (w?.gerade && w.erneuerung===hash(derive(w,'erneuerung',value))) {
          assertThat(scope(f.scope,w.rechte).length===w.rechte.length)
          return reply(w,w.rechte,w.rest)
        }
        // An already redeemed key was used again.
        await db.query(`DELETE FROM mitte.mcp_verbindung WHERE programm=$1 AND id IN
          (SELECT verbindung FROM mitte.mcp_verbraucht WHERE wert=$2)`,[p.id,old])
        return null
      }
      if (start) {
        assertThat(f.redirect_uri===v.ziel && /^[A-Za-z0-9._~-]{43,128}$/.test(f.code_verifier||'') &&
          hash(f.code_verifier)===v.nachweis)
      }
      const active=start?v.rechte:scope(f.scope,v.rechte)
      const result=reply(v,active,3600)
      await db.query('INSERT INTO mitte.mcp_verbraucht(wert,verbindung) VALUES ($1,$2)',[old,v.id])
      // Only newly confirmed account approvals get 90 × 24 hours again on every renewal.
      await db.query(`UPDATE mitte.mcp_verbindung SET code=NULL,nachweis=NULL,zugriff=$2,erneuerung=$3,
        rechte=$4,gueltig=now()+interval '1 hour',bis=CASE
          WHEN sitzung IS NULL THEN now()+interval '2160 hours'
          WHEN code IS NOT NULL THEN now()+interval '31 days' ELSE bis END
        WHERE id=$1`,[v.id,hash(result.access_token),hash(result.refresh_token),active])
      await db.query('UPDATE mitte.mcp_programm SET zuletzt=now() WHERE id=$1',[p.id])
      return result
    })
  }

  async function enter(auth) {
    const token=/^Bearer ([\w-]{43})$/i.exec(auth||'')?.[1]
    if (!token) return
    const {rows:[v]}=await pool.query(`SELECT v.rechte,v.ziel,v.id AS freigabe,k.id,k.name,k.mail,k.verwaltung,k.generation,v.sitzung AS kennung
      FROM mitte.mcp_verbindung v JOIN mitte.mcp_programm p ON p.id=v.programm
      JOIN mitte.konto k ON k.id=v.konto ${sessionBinding}
      WHERE v.zugriff=$1 AND p.ursprung=$2 AND ${sessionActive}
      AND k.aktiv AND k.generation=v.generation AND v.gueltig>now() AND v.bis>now()`,[hash(token),origin,testMode])
    return v
  }

  async function edit({req,res,url,profil: profile,lesen: read,weiter: next,html,mcp}) {
    const path=url.pathname, get=req.method==='GET'
    if (path.startsWith('/oauth/') && !machineRoutes.has(path)) {
      assertThat(get?path==='/oauth/authorize':['/oauth/freigabe','/oauth/trennen'].includes(path),405)
    }
    const json=(data,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(data))
    }
    // The forms need their own Origin header on confirmation.
    res.setHeader('Referrer-Policy',path.startsWith('/os/')?'same-origin':'no-referrer')
    if (path.startsWith('/.well-known/')) return get?json(path.endsWith('authorization-server')?metadata:guard):json({},405)
    if (path==='/mcp') {
      const v=await enter(req.headers.authorization)
      if (!v) {
        res.setHeader('WWW-Authenticate',`Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`)
        return json({error:'invalid_token'},401)
      }
      if (req.method!=='POST') {
        res.setHeader('Allow','POST')
        return json({},405)
      }
      account.limit('mcp:'+v.id,600)
      // Authenticate first. The member can revoke while the input is being read.
      const content=await read(req,1024*1024)
      try {
        await checkAccess(pool,v)
      } catch (e) {
        if (e.status!==412) throw e
        return json({error:'consent_required',error_description:'Bitte entscheide über die Einwilligung direkt in MITTE OS.'},412)
      }
      return mcp(v,origin,content)
    }
    if (path==='/oauth/authorize' && get) {
      account.limit('mcp-beginn',600)
      return next(await begin(uniq(url.searchParams)))
    }
    if (machineRoutes.has(path)) {
      if (req.method!=='POST') return json({},405)
      const kind=req.headers['content-type']?.split(';')[0]
      const fresh=path==='/oauth/register'
      account.limit(fresh?'mcp-registrieren':'mcp-token',fresh?180:1800)
      let error='invalid_request'
      try {
        assertThat(kind===(fresh?'application/json':'application/x-www-form-urlencoded'))
        const data=await read(req,16384)
        if (fresh) return json(await register(JSON.parse(data)),201)
        const f=uniq(new URLSearchParams(data))
        error='invalid_client'
        const p=await program(f,req.headers.authorization)
        if (path==='/oauth/revoke') {
          // Even after a lost response, the app can still disconnect.
          if (f.token) await pool.query(`DELETE FROM mitte.mcp_verbindung WHERE programm=$1 AND
            (zugriff=$2 OR erneuerung=$2 OR id IN (SELECT verbindung FROM mitte.mcp_verbraucht WHERE wert=$2))`,
            [p.id,hash(f.token)])
          return json({})
        }
        error='invalid_grant'
        const token=await swap(p,f)
        return token?json(token):json({error:error},400)
      } catch(e) {
        if (e.code || e.status===413) throw e
        return json({error:error},e.status===401?401:400)
      }
    }
    const administration=path==='/os/verbindungen'
    if (get && !profile) return next('/anmelden?weiter='+encodeURIComponent(path))
    assertThat(profile,401)
    if (administration && get) {
      const {rows}=await pool.query(`SELECT v.id,v.ziel,v.rechte,least(v.bis,s.bis) AS bis,
        v.sitzung IS NOT NULL AS gebunden FROM mitte.mcp_verbindung v
        JOIN mitte.mcp_programm p ON p.id=v.programm ${sessionBinding}
        WHERE v.konto=$1 AND v.generation=$4 AND p.ursprung=$2 AND v.bis>now() AND v.code IS NULL
        AND ${sessionActive} ORDER BY v.erstellt DESC`,[profile.id,origin,testMode,profile.generation])
      return html(manage(rows,origin,profile.id))
    }
    if (!get) assertThat(req.method==='POST' && req.headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded')
    const f=get?{}:uniq(new URLSearchParams(await read(req,4096)))
    if (path==='/oauth/trennen' && !get) {
      assertThat(/^[0-9a-f-]{36}$/.test(f.id))
      await pool.query(`DELETE FROM mitte.mcp_verbindung v USING mitte.mcp_programm p
        WHERE v.konto=$1 AND p.id=v.programm AND p.ursprung=$2 AND v.id::text=$3`,[profile.id,origin,f.id])
      return next('/os/verbindungen')
    }
    const a=requests.get(get?path.split('/').at(-1):f.nummer)
    if (!a || a.bis<=Date.now()) return html(page('Freigabe abgelaufen','<p>Starte die Verbindung in deiner KI-App erneut.</p>'),400)
    if (!get) {
      assertThat(path==='/oauth/freigabe')
      return next(await confirm(a,profile,f))
    }
    assertThat(!a.kennung || a.kennung===profile.kennung,403)
    a.kennung=profile.kennung
    const {rows:[k]}=await pool.query("SELECT persoenlich->'mail' AS mail FROM mitte.konto WHERE id=$1",[profile.id])
    // After the POST, only the displayed app may receive the
    // response.
    const csp=res.getHeader('Content-Security-Policy')
    res.setHeader('Content-Security-Policy',csp.replace("form-action 'self'","form-action 'self' "+new URL(a.ziel).origin))
    return html(approval(a,profile,k.mail,testMode))
  }
  return edit
}
