// System sign-in in the browser and app protocol over HTTP. Only a local service and a throwaway
// database.
import test from 'node:test'
import assert from 'node:assert/strict'
import {onSignIn,revision as participationRevision} from '../apps/staging/participation.mjs'
import {randomUUID} from 'node:crypto'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {chromium} from 'playwright-core'
import {testEnvironment} from './test-environment.mjs'
import {passkeyDevice} from './passkey-device.mjs'
import {request,client_id,iosTest,checkValue,start,target} from './iphone.mjs'

async function prepare(t) {
  const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  t.after(()=>browser.close())
  const network=createServer().listen(0,'127.0.0.1')
  await once(network,'listening')
  const {port}=network.address()
  await new Promise(ok=>network.close(ok))
  const ios=iosTest()
  const u=await testEnvironment(t,port,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,ios)
  const uid=randomUUID(),mail='kim@example.org',password=randomUUID()
  u.konten.set(uid,password)
  u.faktoren.add(uid)
  await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',[mail,'Kim',uid,onSignIn({meinungen:participationRevision})])

  const p=await browser.newPage({viewport:{width:390,height:844}})
  p.setDefaultTimeout(10000)
  await p.route('**/*',r=>new URL(r.request().url()).origin===u.ort?r.continue():r.abort())
  const error=[]
  p.on('pageerror',e=>error.push(e.message))
  const code_verifier=checkValue(),state=checkValue()
  const button=p.getByRole('button',{name:'Mit Passkey anmelden',exact:true})
  const openEntry=()=>p.goto(u.ort+start(code_verifier,state))
  async function complete(action) {
    const confirmation=p.waitForResponse(r=>r.request().method()==='POST' && r.url()===u.ort+'/zweiter-faktor')
    await action()
    const reply=await confirmation
    // The response to the login must already lead directly to the
    // app.
    assert.equal(reply.status(),303)
    assert.match(reply.headers().location,/^\/api\/v1\/auth\/callback\?/)
    await p.waitForURL(url=>url.pathname==='/api/v1/auth/callback')
    const values=new URL(p.url()).searchParams
    assert.equal(values.get('state'),state)
    assert.equal(values.get('iss'),new URL(target).origin)
    assert.ok(values.get('code'))
    const header={'X-Mitte-Build':'1'}
    const r=await request(u.ort,'/api/v1/auth/token',{
      client_id,grant_type:'authorization_code',code_verifier,code:values.get('code'),redirect_uri:target
    },'POST',header)
    assert.equal(r.status,200)
    header.Authorization='Bearer '+(await r.json()).access_token
    return header
  }
  return {u,p,mail,passwort: password,ios,fehler: error,knopf: button,oeffnen: openEntry,abschliessen: complete}
}

test('Return directly to the iPhone app with a passkey and load your own profile',async t=>{
  const {u,p,mail,passwort: password,fehler: error,knopf: button,oeffnen: openEntry,abschliessen: complete}=await prepare(t)
  const b=u.browser(),device=passkeyDevice()
  await b('/anmelden',{mail,passwort: password})
  await b('/zweiter-faktor',{code:'123456'})
  assert.equal((await b('/api/passkeys/bestaetigen',{passwort: password,code:'123456'},1)).status,204)
  const offer=await (await b('/api/passkeys/vorbereiten',{},1)).json()
  assert.equal((await b('/api/passkeys/einrichten',device.einrichten(offer),1)).status,200)

  // The local test device signs the service's real challenge. The browser
  // runs on 127.0.0.1 and may not use a passkey for mitte.de itself.
  await openEntry()
  await p.exposeFunction('testPasskey',(rpId,challenge)=>device.verwenden({
    rpId,challenge:Buffer.from(challenge).toString('base64url')
  }))
  await p.evaluate(()=>{
    const bytes=value=>Uint8Array.fromBase64(value,{alphabet:'base64url'}).buffer
    navigator.credentials.get=async({publicKey})=>{
      const a=await window.testPasskey(publicKey.rpId,Array.from(publicKey.challenge))
      return {...a,rawId:bytes(a.rawId),response:Object.fromEntries(
        Object.entries(a.response).map(([name,value])=>[name,bytes(value)]))}
    }
  })
  const header=await complete(()=>button.click())
  const profile=await request(u.ort,'/api/v1/me',undefined,'GET',header)
  assert.equal(profile.status,200)
  assert.equal((await profile.json()).name,'Kim')
  assert.deepEqual(error,[])
})

test('Approve the iPhone, edit a task on the web, detect the conflict and withdraw the minimum version',async t=>{
  const {u,p,mail,passwort: password,ios,fehler: error,knopf: button,oeffnen: openEntry,abschliessen: complete}=await prepare(t)
  const passkey=[]
  p.on('request',r=>{if (r.url()===u.ort+'/api/passkeys/anmelden') passkey.push(r)})
  await openEntry()
  await button.waitFor()
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth))
  await p.fill('[name=mail]',mail)
  await p.fill('[name=passwort]',password)
  assert.equal(passkey.length,0,'Keine automatische Passkey-Abfrage mit Gerätefreigabe')
  // A canceled passkey must not disrupt the subsequent second factor.
  await p.evaluate(()=>{navigator.credentials.get=async()=>{throw new DOMException('Abbruch','NotAllowedError')}})
  await button.click()
  await p.getByText('Es wurde kein Passkey verwendet.',{exact:false}).waitFor()
  assert.equal(passkey.length,1)
  assert.deepEqual(passkey[0].postDataJSON(),{iphone:new URL(p.url()).searchParams.get('weiter')})
  await p.click('form button.weiter[type=submit]')
  await p.fill('input[name=code]','123456')
  const allow=p.getByRole('button',{name:'Anmelden',exact:true})
  await allow.waitFor()
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth))
  const header=await complete(()=>allow.press('Enter'))
  const task=(path='',body,method,key=randomUUID())=>request(u.ort,'/api/v1/tasks'+path,body,method,
    {...header,'Idempotency-Key':key})
  const title='Die erste Aufgabe am iPhone'
  const created=await task('',{titel: title,person:'Kim'})
  assert.equal(created.status,200)
  const {id,fassung: revision}=await created.json()
  const status='/'+id+'/status',key=randomUUID()
  const begin=()=>task(status,{fassung: revision,status:'arbeit'},'PUT',key)
  const begun=await (await begin()).json()
  assert.deepEqual(begun,{id,fassung:2})

  await p.setViewportSize({width:1280,height:840})
  await p.goto(u.ort+'/os/aufgaben/alle')
  await p.getByText(title,{exact:true}).first().click()
  const choice=p.locator('.eigenschaften select[name=status]')
  assert.equal(await choice.inputValue(),'arbeit')
  const saved=p.waitForResponse(r=>r.request().method()==='PUT' && r.url()===u.ort+'/api/stand')
  await choice.selectOption('fertig')
  assert.equal((await saved).status(),200)
  assert.equal((await task(status,{fassung:2,status:'offen'},'PUT')).status,409)
  assert.deepEqual(await (await begin()).json(),begun)
  const read=()=>task('/'+id)
  const state=await (await read()).json()
  assert.equal(state.status,'fertig')
  assert.equal(state.fassung,3)

  ios.minimumBuild=2
  assert.equal((await read()).status,403)
  assert.equal((await begin()).status,403)
  await p.reload()
  assert.equal(await choice.inputValue(),'fertig')
  ios.minimumBuild=1
  assert.equal((await (await read()).json()).status,'fertig')
  assert.deepEqual(error,[])
})
