import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { readFile, readdir } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { Client, StreamableHTTPClientTransport, UnauthorizedError } from '@modelcontextprotocol/client'
import { testEnvironment } from './test-environment.mjs'
import { checkSession, load, save } from '../apps/staging/data.mjs'
import { botReply, createBots } from '../apps/staging/bots.mjs'
import { mcpAccess } from '../apps/staging/mcp-access.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'

const target='https://ki.example.org/mitte'
const proof='a'.repeat(43)
const checkValue=createHash('sha256').update(proof).digest('base64url')
async function launch(t,testMode=false) {
  const network=createServer().listen(0,'127.0.0.1')
  await once(network,'listening')
  const {port}=network.address()
  await new Promise(ok=>network.close(ok))
  const u=await testEnvironment(t,port,false,testMode)
  const {ort: place,pool}=u
  for (const name of ['Kim','Kai']) {
    const uid=randomUUID()
    u.konten.set(uid,uid)
    u.faktoren.add(uid)
    await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)",[name.toLowerCase()+'@example.org',name,uid,onSignIn({meinungen:revision})])
  }
  async function signIn(id) {
    const b=u.browser()
    const {rows:[k]}=await pool.query('SELECT mail,uid FROM mitte.konto WHERE id=$1',[id])
    await b('/anmelden',{mail:k.mail,passwort:k.uid})
    assert.equal((await b('/zweiter-faktor',{code:'123456'})).status,303)
    return b
  }
  const b=await signIn(1)
  const mails=(path,data,type='form',headers={})=>fetch(place+path,{method:'POST',
    headers:type==='form'?headers:{...headers,'Content-Type':'application/json'},
    body:type==='form'?new URLSearchParams(data):JSON.stringify(data)})
  const register=(redirect_uris,more={})=>mails('/oauth/register',{redirect_uris,...more},'json')
  const {client_id}=await (await register([target])).json()
  assert.ok(client_id)
  const launch=(more={})=>b('/oauth/authorize?'+new URLSearchParams({response_type:'code',client_id,redirect_uri:target,
    state:'test',code_challenge_method:'S256',code_challenge:checkValue,resource:place+'/mcp',...more}))
  async function allow(choice={},more={}) {
    const route=(await launch(more)).headers.get('location')
    const html=await (await b(route)).text()
    assert.match(html,/ki\.example\.org/)
    const r=await b('/oauth/freigabe',{nummer:route.split('/').at(-1),aktion:'erlauben',...choice})
    assert.equal(r.status,303)
    const parameter=new URL(r.headers.get('location')).searchParams
    assert.equal(parameter.get('iss'),place)
    assert.equal(parameter.get('state'),'test')
    return parameter.get('code')
  }
  const token=(code,more={})=>mails('/oauth/token',{grant_type:'authorization_code',code,code_verifier:proof,redirect_uri:target,client_id,...more})
  const renew=refresh_token=>mails('/oauth/token',{client_id,grant_type:'refresh_token',refresh_token})
  const valid=async key=>(await fetch(place+'/mcp',{headers:{authorization:'Bearer '+key}})).status===405
  async function connect(choice={},more={}) {
    const data=await (await token(await allow(choice,more))).json()
    const c=new Client({name:'test',version:'1'})
    await c.connect(new StreamableHTTPClientTransport(new URL(place+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+data.access_token}}}))
    t.after(()=>c.close())
    const call=(name,values={})=>c.callTool({name,arguments:values})
    return {c,call,...data}
  }
  return {...u,briefe:u.post,anmelden: signIn,b,post: mails,registrieren: register,client_id,starten: launch,erlauben: allow,token,erneuern: renew,gueltig: valid,verbinden: connect}
}

test('The MCP client discovers the service, connects via OAuth and only receives the confirmed tools',async t=>{
  const u=await launch(t)
  const provider={
    redirectUrl:target,clientMetadata:{redirect_uris:[target],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']},
    clientInformation(){return this.info},saveClientInformation(info){this.info=info},
    tokens(){return this.savedTokens},saveTokens(t){this.savedTokens=t},
    saveCodeVerifier(n){this.n=n},codeVerifier(){return this.n},
    redirectToAuthorization(url){this.url=url},
    saveAuthorizationServerUrl(s){this.s=s},authorizationServerUrl(){return this.s},
    saveResourceUrl(r){this.r=r},resourceUrl(){return this.r},
    saveDiscoveryState(d){this.d=d},discoveryState(){return this.d}
  }
  const transport=new StreamableHTTPClientTransport(new URL(u.ort+'/mcp'),{authProvider:provider})
  await assert.rejects(new Client({name:'test',version:'1'}).connect(transport),UnauthorizedError)
  assert.equal(provider.url.origin,u.ort)
  const route=(await u.b(provider.url.pathname+provider.url.search)).headers.get('location')
  assert.match(route,/^\/os\/verbinden\//)
  await u.b(route)
  const r=await u.b('/oauth/freigabe',{nummer:route.split('/').at(-1),aktion:'erlauben'})
  await transport.finishAuth(new URL(r.headers.get('location')).searchParams)
  const c=new Client({name:'test',version:'1'})
  await c.connect(new StreamableHTTPClientTransport(new URL(u.ort+'/mcp'),{authProvider:provider}))
  t.after(()=>c.close())
  assert.ok((await c.listTools()).tools.every(w=>w.annotations.readOnlyHint))
  const {prompts}=await c.listPrompts()
  assert.deepEqual(prompts.map(p=>p.name).sort(),['automationen','diskussionen','fahrplan','mithelfen','morgenueberblick'])
  const onboarding=await c.getPrompt({name:'automationen'})
  assert.match(onboarding.messages[0].content.text,/ohne meine Zustimmung/)
  const reply=await c.callTool({name:'ueberblick',arguments:{}})
  assert.equal(JSON.parse(reply.content[0].text).ich.name,'Kim')
})

test('No approval with a browser cookie alone, a wrong redirect, a foreign session or a missing proof',async t=>{
  const u=await launch(t)
  assert.equal((await u.b('/mcp')).status,401)
  for (const uri of ['http://fremd.example.org','https:pfad',target+'?code=alt',target+'#innen','https://name@beispiel.org']) {
    assert.equal((await u.registrieren([uri])).status,400)
  }
  for (const f of [{redirect_uri:target+'x'},{resource:u.ort+'/falsch'},{code_challenge_method:'plain'},{scope:'mitte.lesen admin'}]) {
    assert.equal((await u.starten(f)).status,400)
  }
  const route=(await u.starten()).headers.get('location'), number=route.split('/').at(-1)
  assert.equal((await u.browser()(route)).headers.get('location'),'/anmelden?weiter='+encodeURIComponent(route))
  await u.b(route)
  const kai=await u.anmelden(2)
  assert.equal((await kai('/oauth/freigabe',{nummer: number,aktion:'erlauben'})).status,403)
  const r=await u.b('/oauth/freigabe',{nummer: number,aktion:'abbrechen',morgen:'ja'})
  assert.equal(new URL(r.headers.get('location')).searchParams.get('error'),'access_denied')
  assert.equal((await u.b('/oauth/freigabe',{nummer: number,aktion:'erlauben'})).status,400)
  const code=await u.erlauben()
  assert.equal((await u.token(code,{code_verifier:'b'.repeat(43)})).status,400)
  assert.equal((await u.token(code,{redirect_uri:target+'x'})).status,400)
  assert.equal((await u.token(code,{resource:'https://example.org/mcp'})).status,400)
  const {access_token}=await (await u.token(code)).json()
  assert.ok(await u.gueltig(access_token))
  assert.equal((await u.token(code)).status,400)
  assert.ok(!await u.gueltig(access_token))
  assert.deepEqual((await u.pool.query('SELECT persoenlich FROM mitte.konto WHERE id=1')).rows[0].persoenlich,{})
})

test('The one-time approval code never counts as a refresh key',async t=>{
  const u=await launch(t)
  const code=await u.erlauben()
  assert.equal((await u.token(code)).status,200)
  assert.equal((await u.erneuern(code)).status,400)
})

test('Revocation after a lost refresh response also ends the successor',async t=>{
  const u=await launch(t)
  const a=await u.verbinden()
  const b=await (await u.erneuern(a.refresh_token)).json()
  await u.post('/oauth/revoke',{client_id:u.client_id,token:a.refresh_token})
  assert.ok(!await u.gueltig(b.access_token))
  assert.equal((await u.erneuern(a.refresh_token)).status,400)
})

test('Tools, private messages and write permission are separate per approval',async t=>{
  const u=await launch(t)
  const withParts=await u.verbinden({schreiben:'ja',nachrichten:'ja',morgen:'ja'})
  const tools=(await withParts.c.listTools()).tools
  const task=tools.find(w=>w.name==='aufgabe_erstellen')
  assert.ok(task)
  assert.ok(!task.inputSchema.properties.dateien)
  assert.ok(!tools.some(w=>w.name==='zugang_aendern' || w.name==='einladungslink_abrufen'))
  assert.ok((await withParts.call('aufgabe_erstellen',{titel:'Foto',dateien:['/tmp/probe.png']})).isError)
  assert.match((await withParts.call('aufgabe_erstellen',{titel:'Testen'})).content[0].text,/MIT-01/)
  assert.ok((await withParts.call('aufgabe_bearbeiten',{id:'MIT-01',status:'arbeit'})).isError)
  assert.match((await withParts.call('aufgabe_bearbeiten',{id:'MIT-01',status:'arbeit',person:'ich'})).content[0].text,/MIT-01/)
  assert.ok((await withParts.call('aufgabe_bearbeiten',{id:'MIT-01',person:''})).isError)
  assert.match((await withParts.call('nachricht_senden',{an:'Kai',inhalt:'NurfürKai'})).content[0].text,/gesendet/)
  assert.match((await withParts.call('suchen',{suche:'NurfürKai'})).content[0].text,/NurfürKai/)
  const isPrivate=await u.verbinden({nachrichten:'ja'})
  assert.ok((await isPrivate.c.listTools()).tools.every(w=>w.annotations.readOnlyHint))
  assert.match((await isPrivate.call('suchen',{suche:'NurfürKai'})).content[0].text,/NurfürKai/)
  const shared=await u.verbinden({schreiben:'ja'})
  assert.ok(!(await shared.c.listTools()).tools.some(w=>w.name==='nachricht_senden'))
  assert.match((await shared.call('aufgabe_erstellen',{titel:'Gemeinsam testen'})).content[0].text,/MIT-02/)
  assert.doesNotMatch((await shared.call('suchen',{suche:'NurfürKai'})).content[0].text,/NurfürKai/)
  const without=await u.verbinden({schreiben:'ja'},{scope:'mitte.lesen'})
  assert.ok((await without.c.listTools()).tools.every(w=>w.annotations.readOnlyHint))
  assert.doesNotMatch((await without.call('suchen',{suche:'NurfürKai'})).content[0].text,/NurfürKai/)
  assert.ok((await without.call('auflisten',{bereich:'gespraeche'})).isError)
  assert.match((await without.call('automationen')).content[0].text,/08:00/)
  assert.match((await without.call('morgenueberblick')).content[0].text,/Berlin/)
  assert.equal((await u.pool.query("SELECT persoenlich#>'{mail,morgen}' AS aktiv FROM mitte.konto WHERE id=1")).rows[0].aktiv,true)
  const list=await (await u.b('/os/verbindungen')).text()
  const id=list.match(/name="id" value="([^"]+)"/)[1]
  await (await u.anmelden(2))('/oauth/trennen',{id})
  assert.ok(await u.gueltig(without.access_token))
  await u.b('/oauth/trennen',{id})
  assert.ok(!await u.gueltig(without.access_token))
  assert.ok(await u.gueltig(withParts.access_token))
  await u.b('/abmelden',{})
  assert.ok(await u.gueltig(withParts.access_token))
  assert.match((await withParts.call('aufgabe_erstellen',{titel:'Nach dem Abmelden'})).content[0].text,/MIT-03/)
  assert.ok((await u.erneuern(withParts.refresh_token)).ok)
})

test('Use extends to 90 days, without use the approval ends',async t=>{
  const u=await launch(t)
  const a=await u.verbinden()
  const days=async()=>(await u.pool.query('SELECT extract(epoch FROM bis-now())/86400 AS n FROM mitte.mcp_verbindung')).rows[0].n
  assert.ok(Math.abs(await days()-90)<0.001)
  await u.pool.query("UPDATE mitte.mcp_verbindung SET bis=now()+interval '1 day'")
  const b=await (await u.erneuern(a.refresh_token)).json()
  assert.ok(Math.abs(await days()-90)<0.001)
  await u.pool.query("UPDATE mitte.mcp_verbindung SET bis=now()-interval '1 second'")
  assert.ok(!await u.gueltig(b.access_token))
  assert.equal((await u.erneuern(b.refresh_token)).status,400)
})

test('An account block and every new generation of the account end all connections',async t=>{
  const u=await launch(t)
  await u.pool.query('UPDATE mitte.konto SET verwaltung=true WHERE id=2')
  const kai=await u.anmelden(2)
  const a=await u.verbinden()
  assert.equal((await kai('/verwaltung',{aktion:'sperren',id:'1'})).status,303)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mcp_verbindung')).rowCount,0)
  await kai('/verwaltung',{aktion:'aktivieren',id:'1'})
  assert.ok(!await u.gueltig(a.access_token))
  assert.equal((await u.erneuern(a.refresh_token)).status,400)
  // Even if the previous application only increments the generation, the access is no longer
  // valid.
  const b=await u.anmelden(1)
  const route=(await b('/oauth/authorize?'+new URLSearchParams({response_type:'code',client_id:u.client_id,redirect_uri:target,
    code_challenge_method:'S256',code_challenge:checkValue}))).headers.get('location')
  await b(route)
  const r=await b('/oauth/freigabe',{nummer:route.split('/').at(-1),aktion:'erlauben'})
  const c=await (await u.token(new URL(r.headers.get('location')).searchParams.get('code'))).json()
  assert.ok(await u.gueltig(c.access_token))
  await u.pool.query('UPDATE mitte.konto SET generation=generation+1 WHERE id=1')
  assert.ok(!await u.gueltig(c.access_token))
  assert.equal((await u.erneuern(c.refresh_token)).status,400)
})

test('Refresh replaces the access, late replay and revocation end it',async t=>{
  const u=await launch(t)
  const a=await u.verbinden()
  const b=await (await u.erneuern(a.refresh_token)).json()
  assert.ok(await u.gueltig(b.access_token))
  assert.ok(!await u.gueltig(a.access_token))
  // A lost response may be fetched again by the app shortly afterwards.
  const again=await (await u.erneuern(a.refresh_token)).json()
  assert.equal(again.refresh_token,b.refresh_token)
  assert.equal(again.access_token,b.access_token)
  assert.ok(again.expires_in>3500 && again.expires_in<=3600)
  await u.pool.query("UPDATE mitte.mcp_verbindung SET gueltig=gueltig-interval '61 seconds'")
  assert.equal((await u.erneuern(a.refresh_token)).status,400)
  assert.ok(!await u.gueltig(b.access_token))
  const d=await u.verbinden(), e=await (await u.erneuern(d.refresh_token)).json()
  assert.ok((await u.erneuern(e.refresh_token)).ok)
  // The successor has already been used. This ends the leniency for the first key.
  assert.equal((await u.erneuern(d.refresh_token)).status,400)
  assert.equal((await u.erneuern(e.refresh_token)).status,400)
  const c=await u.verbinden()
  await u.post('/oauth/revoke',{client_id:u.client_id,token:c.refresh_token})
  assert.ok(!await u.gueltig(c.access_token))
})
test('Programs with their own secret use the registered method and can reduce permissions',async t=>{
  const u=await launch(t)
  for (const kind of ['client_secret_post','client_secret_basic']) {
    const {client_id,client_secret}=await (await u.registrieren([target],{token_endpoint_auth_method:kind})).json()
    const code=await u.erlauben({schreiben:'ja'},{client_id})
    const swap=data=>kind==='client_secret_post'
      ? u.post('/oauth/token',{client_id,client_secret,...data})
      : u.post('/oauth/token',data,'form',{Authorization:'Basic '+Buffer.from(client_id+':'+client_secret).toString('base64')})
    assert.equal((await u.token(code,{client_id})).status,401)
    const start=await (await swap({code,code_verifier:proof,redirect_uri:target,grant_type:'authorization_code'})).json()
    assert.match(start.scope,/mitte.schreiben/)
    const renew=(refresh_token,scope)=>swap({refresh_token,scope,grant_type:'refresh_token'})
    const fresh=await (await renew(start.refresh_token,'mitte.lesen')).json()
    assert.equal(fresh.scope,'mitte.lesen')
    assert.equal((await renew(fresh.refresh_token,'mitte.lesen mitte.schreiben')).status,400)
    assert.ok(await u.gueltig(fresh.access_token))
  }
})

test('Parallel refreshes receive the same access',async t=>{
  const u=await launch(t)
  const {refresh_token}=await u.verbinden()
  const two=await Promise.all([u.erneuern(refresh_token),u.erneuern(refresh_token)])
  assert.deepEqual(two.map(r=>r.status),[200,200])
  const [a,b]=await Promise.all(two.map(r=>r.json()))
  assert.equal(a.access_token,b.access_token)
  assert.equal(a.refresh_token,b.refresh_token)
  assert.ok(await u.gueltig(a.access_token))
  assert.ok((await u.erneuern(a.refresh_token)).ok)
})

test('Earlier approvals stay bound to the session and their original deadline even after refresh',async t=>{
  const u=await launch(t)
  const folder=new URL('../apps/staging/',import.meta.url)
  const {rows:[old]}=await u.pool.query('SELECT (SELECT jsonb_agg(k) FROM mitte.konto k) AS konten')
  await u.pool.query('DROP SCHEMA mitte CASCADE')
  await u.pool.query(await readFile(new URL('schema.sql',folder),'utf8'))
  const files=(await readdir(new URL('migrations/',folder))).sort()
  const apply=async name=>u.pool.query(await readFile(new URL('migrations/'+name,folder),'utf8'))
  for (const name of files.filter(n=>n<'008')) await apply(name)
  for (const k of old.konten) {
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,generation) VALUES($1,$2,$3,3)',[k.mail,k.name,k.uid])
  }
  await u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES('alt',1,now()+interval '1 day')")
  await u.pool.query("INSERT INTO mitte.mcp_programm(id,ursprung,ziele,verfahren,umfang) VALUES('app',$1,$2,'none',$3)",
    [u.ort,[target],['mitte.lesen']])
  const key=n=>n.repeat(43), hash=n=>createHash('sha256').update(key(n)).digest('base64url')
  const register=n=>u.pool.query(`INSERT INTO mitte.mcp_verbindung(programm,sitzung,ziel,rechte,zugriff,erneuerung,gueltig,bis)
    VALUES('app','alt',$1,$2,$3,$4,now()+interval '1 hour',now()+interval '31 days')`,
    [target,['mitte.lesen'],hash(n),hash(n.toUpperCase())])
  await register('v')
  await apply(files.find(n=>n.startsWith('008')))
  await register('n')
  await register('x')
  // Connections from the transition period must also remain manageable in today's schema.
  for (const name of files.filter(n=>n>='009')) await apply(name)
  const renew=n=>u.post('/oauth/token',{client_id:'app',grant_type:'refresh_token',refresh_token:key(n)})
  for (const n of ['v','n','x']) assert.ok(await u.gueltig(key(n)))
  const fresh=[]
  for (const n of ['V','N']) fresh.push(await (await renew(n)).json())
  for (const a of fresh) {
    assert.equal(a.scope,'mitte.lesen')
    assert.ok(await u.gueltig(a.access_token))
  }
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.mcp_verbindung WHERE sitzung='alt' AND bis<=now()+interval '31 days'")).rowCount,3)
  const b=await u.anmelden(1)
  assert.match(await (await b('/os/verbindungen')).text(),/An die Browsersitzung gebunden/)
  await u.pool.query("UPDATE mitte.sitzung SET bis=now()-interval '1 second' WHERE kennung='alt'")
  assert.ok(!await u.gueltig(fresh[0].access_token))
  assert.equal((await renew('X')).status,400)
  assert.doesNotMatch(await (await b('/os/verbindungen')).text(),/ki\.example\.org/)
  await u.pool.query("DELETE FROM mitte.sitzung WHERE kennung='alt'")
  for (const a of fresh) assert.ok(!await u.gueltig(a.access_token))
  assert.ok(!await u.gueltig(key('x')))
})
test('Staging changes neither the email selection nor approvals of another service',async t=>{
  const u=await launch(t,true)
  const a=await u.verbinden({morgen:'ja'})
  assert.equal((await u.pool.query('SELECT persoenlich FROM mitte.konto WHERE id=1')).rows[0].persoenlich?.mail?.morgen,undefined)
  assert.ok(await u.gueltig(a.access_token))
  await u.pool.query("UPDATE mitte.mcp_programm SET ursprung='https://mitte.de'")
  assert.ok(!await u.gueltig(a.access_token))
  assert.equal((await u.erneuern(a.refresh_token)).status,401)
  assert.doesNotMatch(await (await u.b('/os/verbindungen')).text(),/ki\.example\.org/)
  assert.equal(u.briefe.length,0)
})

test('Only with a new approval and project lead may an AI plan releases',async t=>{
  const u=await launch(t)
  const old=await u.verbinden({schreiben:'ja'})
  const read=await u.verbinden({releases:'ja'})
  for (const app of [old,read]) {
    const {tools}=await app.c.listTools()
    assert.ok(tools.some(w=>w.name==='roadmap'))
    assert.ok(!tools.some(w=>w.name.startsWith('release_')))
    assert.ok(!app.scope.includes('mitte.releases'))
  }
  const plan=await u.verbinden({schreiben:'ja',releases:'ja'})
  const call=async(name,w)=>{
    const a=await plan.call(name,w)
    assert.ok(!a.isError,a.content[0].text)
    return JSON.parse(a.content[0].text)
  }
  await call('projekt_erstellen',{titel:'MITTE OS',ziel:'Plattform',person:'ich'})
  await call('projekt_erstellen',{titel:'Forschung',ziel:'Gemeinsam lernen',person:'Kai'})
  const w={projekt:'MITTE OS',version:'v0.4',titel:'Zusammenarbeiten'}
  assert.ok((await plan.call('release_erstellen',{...w,projekt:'Forschung'})).isError)
  const {release}=await call('release_erstellen',w)
  await call('aufgabe_erstellen',{projekt:w.projekt,release:w.version,titel:'Testen'})
  const change={projekt:w.projekt,id:release.id,stand:release.stand,status:'entwicklung',ziel:'Umfragen und Termine'}
  await call('release_bearbeiten',change)
  assert.ok((await plan.call('release_bearbeiten',{...change,status:'pausiert'})).isError)
  const r=JSON.parse((await read.call('roadmap')).content[0].text).releases[0]
  assert.equal(r.status,'entwicklung')
  assert.equal(r.offen,1)
  assert.equal(r.offene_aufgaben[0].titel,'Testen')
  assert.equal(r.ziel,change.ziel)
})

test('Web MCP needs the current consent and keeps only the approved permissions on renewed consent',async t=>{
  const u=await launch(t)
  const app=await u.verbinden({schreiben:'ja'})
  const before=(await app.c.listTools()).tools.map(w=>w.name)
  const headers={Authorization:'Bearer '+app.access_token,Accept:'application/json, text/event-stream'}
  async function locked(name,values={}) {
    const r=await u.post('/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:values}},'json',headers)
    assert.equal(r.status,412)
    assert.equal((await r.json()).error,'consent_required')
  }
  async function decide(active,previous) {
    const r=await u.b('/api/teilnahme',{fassung: revision,aktiv: active,bisher: previous},1)
    assert.equal(r.status,200)
    return (await r.json()).zeit
  }
  await u.pool.query('UPDATE mitte.konto SET teilnahme=NULL WHERE id=1')
  await locked('suchen',{suche:'Test'})
  await locked('diskussion_starten',{titel:'Nicht senden'})
  await locked('aufgabe_erstellen',{titel:'Nicht speichern'})
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.eintrag WHERE bereich IN ('fragen','aufgaben')")).rowCount,0)
  const attempt=await fetch(u.ort+'/api/teilnahme',{method:'PUT',body:JSON.stringify({fassung: revision,aktiv:true,bisher:null}),
    headers:{...headers,Origin:u.ursprung,'Content-Type':'application/json','X-Mitte-Profil':'1'}})
  assert.equal(attempt.status,401)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.konto WHERE id=1 AND teilnahme IS NOT NULL')).rowCount,0)
  const old=onSignIn({meinungen:revision})
  old.meinungen[0].fassung='2020-01-01'
  await u.pool.query('UPDATE mitte.konto SET teilnahme=$1 WHERE id=1',[old])
  await locked('suchen',{suche:'Test'})
  const time=await decide(true,old.meinungen[0].zeit)
  assert.ok(!(await app.call('suchen',{suche:'Test'})).isError)
  // An already authenticated request may only get to writing after the revocation.
  const {rows:[profile]}=await u.pool.query(`SELECT k.id,k.generation,k.verwaltung,v.id AS freigabe,v.rechte
    FROM mitte.mcp_verbindung v JOIN mitte.konto k ON k.id=v.konto WHERE k.id=1`)
  await checkSession(u.pool,profile)
  const revocation=await decide(false,time)
  await assert.rejects(checkSession(u.pool,profile),{status:412})
  await locked('suchen',{suche:'Test'})
  const again=await decide(true,revocation)
  await checkSession(u.pool,profile)
  assert.deepEqual((await app.c.listTools()).tools.map(w=>w.name),before)
  assert.ok(!(await app.call('aufgabe_erstellen',{titel:'Technik prüfen'})).isError)
  await decide(false,again)
  const list=await (await u.b('/os/verbindungen')).text()
  await u.b('/oauth/trennen',{id:list.match(/name="id" value="([^"]+)"/)[1]})
  assert.ok(!await u.gueltig(app.access_token))
})

test('Web MCP only reads in authenticated requests and honors a revocation during reception',async t=>{
  const u=await launch(t)
  const app=await u.verbinden()
  const route=mcpAccess({pool:u.pool,ursprung:u.ort,testbetrieb:false,konto:{limit(){}}})
  const url=new URL('/mcp',u.ort)
  let status
  const res={setHeader(){},writeHead(value){status=value},end(){}}
  const req={method:'POST',headers:{}}
  await route({req,res,url,lesen:()=>assert.fail('Unangemeldete Anfrage eingelesen')})
  assert.equal(status,401)
  req.headers.authorization='Bearer '+app.access_token
  const {rows:[{teilnahme: participation}]}=await u.pool.query('SELECT teilnahme FROM mitte.konto WHERE id=1')
  await route({req,res,url,mcp:()=>assert.fail('Werkzeug nach Widerruf gestartet'),lesen:async()=>{
    const r=await u.b('/api/teilnahme',{fassung: revision,aktiv:false,bisher:participation.meinungen.at(-1).zeit},1)
    assert.equal(r.status,200)
    return '{}'
  }})
  assert.equal(status,412)
})

test('Polls via Web MCP only with approval and without voting, also in chats',async t=>{
  const u=await launch(t)
  const uid=randomUUID()
  u.konten.set(uid,uid)
  u.faktoren.add(uid)
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ('pia@example.org','Pia',$1,$2)",[uid,onSignIn({meinungen:revision})])
  const old=await u.verbinden({schreiben:'ja',nachrichten:'ja'})
  const withParts=await u.verbinden({schreiben:'ja',nachrichten:'ja',umfragen:'ja'})
  const read=await u.verbinden({umfragen:'ja'})
  const call=async(app,name,w)=>{
    const a=await app.call(name,w)
    assert.ok(!a.isError,name+' '+a.content[0].text)
    return JSON.parse(a.content[0].text)
  }
  const oldList=(await old.c.listTools()).tools
  assert.ok(!oldList.some(w=>w.name.startsWith('umfrage')))
  assert.ok(!oldList.find(w=>w.name==='diskussion_starten').inputSchema.properties.umfrage)
  const options=['Samstag','Sonntag'],title='Wann treffen wir uns?'
  const poll={titel: title,optionen: options,mehrfach:true}
  assert.ok((await old.call('diskussion_starten',{titel: title,umfrage:{optionen: options}})).isError)
  assert.ok((await read.c.listTools()).tools.every(w=>w.annotations.readOnlyHint))
  const {id}=await call(withParts,'diskussion_starten',{titel: title,umfrage:{optionen: options}})
  await call(withParts,'beitrag_schreiben',{id,umfrage:{...poll,ohne_namen:true}})
  const a=await call(withParts,'aufgabe_erstellen',{titel:'Termin organisieren'})
  const task=await call(withParts,'lesen',{bereich:'aufgaben',id:a.id})
  await call(withParts,'aufgabe_bearbeiten',{id:a.id,stand:task.stand,umfrage: poll})
  await call(withParts,'kommentieren',{bereich:'aufgaben',id:a.id,umfrage: poll})
  for (const to of ['Kai','Kai, Pia']) await call(withParts,'nachricht_senden',{an: to,umfrage: poll})
  const discussion=await call(read,'lesen',{bereich:'diskussionen',id})
  assert.equal(discussion.umfrage.id,id)
  assert.equal(discussion.beitraege.eintraege[0].umfrage.id,'fragen/'+id+'/1')
  assert.equal((await call(old,'lesen',{bereich:'diskussionen',id})).umfrage,undefined)
  const shared=await call(read,'umfragen_auflisten')
  assert.equal(shared.gesamt,4)
  assert.ok((await read.call('umfragen_auflisten',{bereich:'gespraeche'})).isError)
  const isPrivate=await call(withParts,'umfragen_auflisten',{bereich:'gespraeche'})
  assert.equal(isPrivate.gesamt,2)
  for (const e of isPrivate.eintraege) {
    assert.ok((await read.call('umfrage_lesen',{id:e.id})).isError)
    assert.equal((await call(withParts,'umfrage_lesen',{id:e.id})).teilnahmen,0)
  }
  const kai=await u.anmelden(2)
  for (const e of shared.eintraege) {
    assert.equal((await kai('/api/umfragen/'+e.id,{vorher:[],auswahl:[0]},2)).status,200)
    const result=await call(read,'umfrage_lesen',{id:e.id})
    assert.equal(result.teilnahmen,1)
    assert.equal(result.optionen[0].anzahl,1)
    assert.deepEqual(result.optionen[0].personen,e.ohne_namen?undefined:['Kai'])
    assert.ok(!('eigene' in result))
    if (e.ohne_namen) assert.doesNotMatch(JSON.stringify(result),/Kai/)
  }
  await call(withParts,'stimme_setzen',{id,beitrag:0,stimme:'dafuer'})
  assert.ok((await withParts.call('umfrage_lesen',{id,auswahl:[1]})).isError)
  assert.equal((await call(withParts,'umfrage_lesen',{id})).teilnahmen,1)
  assert.ok(!(await withParts.c.listTools()).tools.some(w=>w.name==='umfrage_abstimmen'))
  const separate=await u.post('/oauth/revoke',{client_id:u.client_id,token:withParts.access_token})
  assert.equal(separate.status,200)
  assert.equal(await u.gueltig(withParts.access_token),false)
  assert.ok(await u.gueltig(read.access_token))
})

test('Applications need their own approval and a personal confirmation of the exact draft',async t=>{
  const u=await launch(t)
  const choice={schreiben:'ja',bewerbungen:'ja'}
  const tools=async a=>(await a.c.listTools()).tools.map(w=>w.name).filter(n=>n.startsWith('bewerbung'))
  const call=async(a,name,values)=>{
    const r=await a.call(name,values)
    assert.ok(!r.isError,r.content[0].text)
    return JSON.parse(r.content[0].text)
  }
  assert.deepEqual(await tools(await u.verbinden(choice)),[])
  await u.pool.query('UPDATE mitte.konto SET verwaltung=true')
  const routeToApproval=(await u.starten()).headers.get('location')
  const selection=await (await u.b(routeToApproval)).text()
  assert.match(selection,/<input name="bewerbungen" type="checkbox" value="ja">/)
  const old=await u.verbinden({schreiben:'ja'})
  assert.deepEqual(await tools(old),[])
  const read=await u.verbinden({bewerbungen:'ja'})
  assert.deepEqual(await tools(read),['bewerbungen_auflisten','bewerbung_lesen'])
  const app=await u.verbinden(choice)
  assert.deepEqual(await tools(app),['bewerbungen_auflisten','bewerbung_lesen','bewerbung_vorbereiten'])
  const route='/api/bewerbungen'
  const send=f=>u.b(route,f,1)
  const {id}=await (await send({aktion:'eingang',name:'Nora',mail:'nora@example.org',inhalt:'Mein Beitrag',eingang:'2026-01-15'})).json()
  await send({aktion:'pruefung',id})
  const readInBrowser=async()=>(await u.b(route+'?id='+id)).json()
  const list=await call(read,'bewerbungen_auflisten')
  assert.equal(list[0].id,id)
  assert.equal(list[0].mail,undefined)
  const b=await call(read,'bewerbung_lesen',{id})
  assert.equal(b.inhalt,'Mein Beitrag')
  assert.equal(b.verlauf.length,2)
  const draft={id,art:'zusage',nachricht:'Wir freuen uns!',stand:b.stand}
  const prepare=async(f=draft)=>{
    await call(app,'bewerbung_vorbereiten',f)
    return {aktion:'bestaetigen',id,entwurf:(await readInBrowser()).entwurf.id}
  }
  const legacyJob=await prepare()
  const fresh=await prepare({...draft,art:'frage',nachricht:'Wann kannst du?'})
  assert.equal((await call(app,'bewerbung_lesen',{id})).entwurf,undefined)
  assert.equal((await send(legacyJob)).status,409)
  assert.equal((await send({...fresh,nachricht:'Etwas anderes'})).status,400)
  const kai=await u.anmelden(2)
  assert.equal((await kai(route,fresh,2)).status,409)
  assert.equal((await readInBrowser()).zustand,'pruefung')
  assert.equal(u.briefe.length,0)
  const duplicate=await Promise.all([send(fresh),send(fresh)])
  assert.deepEqual(duplicate.map(a=>a.status).sort(),[200,409])
  assert.equal(u.briefe.length,1)
  assert.match(u.briefe[0].text,/Wann kannst du/)
  const afterwards=await readInBrowser()
  assert.equal(afterwards.zustand,'rueckfrage')
  assert.equal(afterwards.verlauf.at(-1).person,'Kim')
  assert.match(afterwards.verlauf.at(-1).notiz,/ki\.example\.org/)
  assert.ok((await app.call('bewerbung_vorbereiten',draft)).isError)
  const expired=await prepare({...draft,stand:afterwards.verlauf.length})
  await send({aktion:'antwort',id,notiz:'Freitag'})
  assert.equal((await send(expired)).status,409)
  const revoke=await prepare({...draft,stand:(await readInBrowser()).verlauf.length})
  await u.post('/oauth/revoke',{client_id:u.client_id,token:app.access_token})
  assert.equal((await send(revoke)).status,409)
  assert.equal(u.briefe.length,1)
  assert.equal((await readInBrowser()).entwurf,undefined)
  await u.pool.query('UPDATE mitte.konto SET verwaltung=false')
  assert.deepEqual(await tools(read),[])
})

test('In test mode, no applications are released even with admin rights',async t=>{
  const u=await launch(t,true)
  await u.pool.query('UPDATE mitte.konto SET verwaltung=true')
  const app=await u.verbinden({bewerbungen:'ja'})
  assert.ok(!app.scope.includes('mitte.bewerbungen'))
  assert.ok(!(await app.c.listTools()).tools.some(w=>w.name.startsWith('bewerbung')))
})

test('A connected AI app recognizes bots but cannot commission them',async t=>{
  const u=await launch(t)
  await createBots(u.pool)
  const app=await u.verbinden({schreiben:'ja',nachrichten:'ja'})
  const list=JSON.parse((await app.call('auflisten',{bereich:'mitglieder'})).content[0].text)
  assert.match(JSON.stringify(list),/"name":"mitgebaut"[^}]*"bot":true/)
  for (const data of [{an:'mitgebaut',inhalt:'Los'},{an:'Kai',inhalt:'@mitgebaut los'}]) {
    const r=await app.call('nachricht_senden',data)
    assert.equal(r.isError,true)
    assert.match(r.content[0].text,/Bots beauftragt die Person selbst/)
  }
  assert.ok(!(await app.call('nachricht_senden',{an:'Kai',inhalt:'Hallo Kai'})).isError)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bot_sitzung')).rowCount,0)
  // The direct route past the tool stays closed as well.
  const {rows:[v]}=await u.pool.query('SELECT id,rechte FROM mitte.mcp_verbindung')
  const profile={id:1,name:'Kim',mail:'kim@example.org',generation:0,verwaltung:false,freigabe:v.id,rechte:v.rechte}
  const send=(to,content)=>save(u.pool,profile,{aenderungen:[{bereich:'nachrichten',fassung:0,wert:{id:randomUUID(),von:'Kim',an:to,inhalt:content,zeit:Date.now(),gelesen:[]}}],bilder:[]},u.speicher,u.versand)
  await assert.rejects(send('mitgebaut','Los'),{status:403})
  await send('Kai','@mitgebaut los')
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bot_sitzung')).rowCount,0)
  assert.equal((await load(u.pool,profile,null,u.versand)).profil.botsitzungen,undefined)

  // The karma contains merged pull requests. The app does not receive their addresses.
  await u.pool.query(`INSERT INTO mitte.bot_pr(adresse,konto,stand,punkte,gemergt_am,naechste)
    VALUES('https://github.com/beispiel/kalender/pull/7',1,'gemergt',14,now(),NULL)`)
  await u.pool.query('UPDATE mitte.stand SET version=version+1')
  const withKarma=(await app.call('lesen',{bereich:'mitglieder',id:'Kim'})).content[0].text
  assert.equal(JSON.parse(withKarma).karma,14)
  assert.doesNotMatch(withKarma,/github|prKarma/)

  // The same rules apply in discussions.
  const discuss=(title,background='')=>app.call('diskussion_starten',{titel:title,hintergrund:background})
  assert.match((await discuss('Kalender','@mitgebaut los')).content[0].text,/Bots beauftragt die Person selbst/)
  assert.match((await discuss('@mitgebaut los')).content[0].text,/Bots beauftragt die Person selbst/)
  const {id}=JSON.parse((await discuss('Kalender')).content[0].text)
  const post=content=>app.call('beitrag_schreiben',{id,inhalt:content})
  assert.match((await post('@mitgebaut los')).content[0].text,/Bots beauftragt die Person selbst/)
  const s=await load(u.pool,profile,null,u.versand)
  const f=s.daten.fragen.find(f=>f.id===id)
  assert.equal(f.beitraege.length,0)
  f.beitraege.push({person:'Kim',inhalt:'@mitgebaut los',zeit:Date.now(),anzahl:0,zustimmung:[]})
  await save(u.pool,profile,{aenderungen:[{bereich:'fragen',fassung:s.fassungen['fragen/'+id],wert:f}],bilder:[]},u.speicher,u.versand)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bot_sitzung')).rowCount,0)
  const {rows:[bot]}=await u.pool.query("SELECT id FROM mitte.konto WHERE bot='devin'")
  await botReply(u.pool,bot.id,{diskussion:id},'Vom Bot')
  await u.pool.query('UPDATE mitte.stand SET version=version+1')
  const read=(await app.call('lesen',{bereich:'diskussionen',id})).content[0].text
  assert.equal(read.match(/"bot":true/g)?.length,1)
})
