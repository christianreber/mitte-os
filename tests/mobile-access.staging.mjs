import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {passkeyDevice} from './passkey-device.mjs'
import {mobileAccess} from '../apps/staging/mobile-access.mjs'
import {mobileRouter} from '../apps/staging/mobile.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {checkSession} from '../apps/staging/data.mjs'
import {iphone,iosTest,approval,checkValue,start,request,client_id,target,proof} from './iphone.mjs'

const authorize='/api/v1/auth/authorize'
const devices='/api/v1/auth/devices'
const config='/api/v1/app-config/ios'
async function launch(t,ios=iosTest()) {
  const u=await testEnvironment(t,0,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,ios)
  const accounts=[]
  for (const name of ['Kim','Noah']) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org'
    u.konten.set(uid,uid)
    u.faktoren.add(uid)
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,$2,$3,$4)',[mail,name,uid,onSignIn({meinungen:revision})])
    accounts.push({mail,passwort:uid})
  }
  const token=(body,build=1)=>request(u.ort,'/api/v1/auth/token',body,'POST',{'X-Mitte-Build':String(build)})
  const renew=(refresh_token,build)=>token({grant_type:'refresh_token',client_id,refresh_token},build)
  const revoke=token=>request(u.ort,'/api/v1/auth/revoke',{token})
  return {...u,ios,kim:accounts[0],noah:accounts[1],token,erneuern: renew,widerrufen: revoke}
}

test('No mobile access without configuration. Web sign-in and existing protection rules stay active',async t=>{
  const u=await launch(t,null)
  for (const route of [config,devices,'/api/v1/home','/api/v1/auth/callback','/os/iphone/'+checkValue()]) {
    assert.equal((await request(u.ort,route)).status,404)
  }
  assert.equal((await u.token({})).status,404)
  assert.equal((await u.widerrufen(checkValue())).status,404)
  assert.equal((await u.browser()(start(checkValue(),checkValue()))).status,404)
  assert.equal((await request(u.ort,'/api/stand',{},'PUT')).status,403)
  assert.equal((await u.browser()('/anmelden')).status,200)
})

test('Check the app build before sign-in and content. Sign-out works even below the minimum version',async t=>{
  const u=await launch(t)
  const read=()=>request(u.ort,config)
  assert.deepEqual(await (await read()).json(),iosTest())
  assert.equal((await read()).headers.get('cache-control'),'private, no-store')
  for (const build of [undefined,'0','-1','1.5','02','7,8','1e3','2147483648']) {
    const headers=build?{'X-Mitte-Build':build}:{}
    assert.equal((await request(u.ort,devices,undefined,'GET',headers)).status,400)
  }
  const a=await iphone(u,u.kim)
  const old=await approval(u,u.noah)
  for (const build of ['1','2','3']) {
    assert.equal((await a.aufruf(devices,undefined,'GET',{'X-Mitte-Build':build})).status,200)
  }
  const before=await a.aufruf(devices)
  const {devices:[device]}=await before.json()
  u.ios.minimumBuild=2
  assert.deepEqual(await (await read()).json(),u.ios)
  const blocked=await a.aufruf(devices)
  assert.equal(blocked.status,403)
  assert.deepEqual(await blocked.json(),{code:'APP_UPDATE_REQUIRED',minimumBuild:2})
  assert.equal((await a.aufruf(devices+'/'+device.id+'/revoke',{})).status,403)
  assert.equal((await a.aufruf('/api/v1/media/abcdefghijklmnop')).status,403)
  assert.equal((await u.token(old.token)).status,403)
  assert.equal((await u.erneuern(a.refresh_token)).status,403)
  assert.equal((await u.browser()(start(checkValue(),checkValue()))).status,403)
  u.ios.minimumBuild=9
  assert.equal((await (await read()).json()).minimumBuild,2)
  u.ios.minimumBuild=1
  assert.equal((await a.aufruf(devices)).status,200)
  u.ios.minimumBuild=2
  assert.equal((await u.widerrufen(a.refresh_token)).status,204)
  assert.equal((await u.widerrufen(a.refresh_token)).status,204)
  assert.equal((await a.aufruf(devices,undefined,'GET',{'X-Mitte-Build':'2'})).status,401)
})

test('Approval requires the exact client ID, redirect address, PKCE, current build and a one-time code',async t=>{
  const u=await launch(t),b=u.browser()
  for (const fields of [{client_id:'mcp'},{redirect_uri:target+'?fremd=1'},{redirect_uri:'https://example.org/'},
    {state:'kurz'},{code_challenge:'fehlt'},{code_challenge_method:'plain'},{response_type:'token'},{scope:'mitte.lesen'}]) {
    assert.equal((await b(start(checkValue(),checkValue(),1,fields))).status,400)
  }
  assert.equal((await b(start(checkValue(),checkValue())+'&build=1')).status,400)
  const f=await approval(u,u.kim)
  const legacyForm={formular:checkValue(),aktion:'erlauben'}
  assert.equal((await f.b(authorize,legacyForm)).status,405)
  assert.equal((await f.b(authorize,legacyForm,undefined,'https://fremd.example.org')).status,403)
  assert.equal((await request(u.ort,authorize,legacyForm)).status,403)
  assert.equal((await u.token({...f.token,code_verifier:checkValue()})).status,401)
  assert.equal((await u.token({...f.token,redirect_uri:target+'/falsch'})).status,400)
  assert.equal((await u.token(f.token,2)).status,401)
  const once=await Promise.all([u.token(f.token),u.token(f.token)])
  assert.deepEqual(once.map(r=>r.status).sort(),[200,401])
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe')).rowCount,0)
  const old=await approval(u,u.kim)
  await u.pool.query("UPDATE mitte.mobil_freigabe SET bis=now()-interval '1 second'")
  assert.equal((await u.token(old.token)).status,401)
})

async function beginning(u,b=u.browser()) {
  const code_verifier=checkValue(),state=checkValue()
  const r=await b(start(code_verifier,state))
  const login=r.headers.get('location')
  assert.equal(new URL(login,target).pathname,'/anmelden')
  const next=new URL(login,target).searchParams.get('weiter')
  assert.match(next,/^\/os\/iphone\/[\w-]{43}$/)
  return {b,weiter: next,login,state,code_verifier}
}

async function lastStep(u) {
  const a=await beginning(u)
  const page=await (await a.b(a.login)).text()
  assert.match(page,/Mit Passkey anmelden<\/button>/)
  assert.doesNotMatch(page,/iPhone verbinden/)
  assert.match(page,/private Nachrichten/)
  assert.doesNotMatch(page,/username webauthn/)
  assert.equal((await a.b('/anmelden',{...u.kim,weiter:a.weiter})).headers.get('location'),'/zweiter-faktor')
  const factor=await (await a.b('/zweiter-faktor')).text()
  assert.match(factor,/>Anmelden<\/button>/)
  assert.doesNotMatch(factor,/iPhone verbinden/)
  assert.match(factor,/kim@example.org/)
  assert.match(factor,/die App selbst geöffnet/)
  const iphone=factor.match(/name="iphone" value="([a-f0-9]{64})"/)?.[1]
  assert.ok(iphone)
  return {...a,iphone,anmelden:(value=iphone)=>a.b('/zweiter-faktor',{code:'123456',iphone:value})}
}

async function returnTo(u,a,r) {
  assert.equal(r.status,303)
  const place=new URL(r.headers.get('location'),target)
  assert.equal(place.origin+place.pathname,target)
  assert.equal(place.searchParams.get('state'),a.state)
  assert.equal(place.searchParams.get('iss'),place.origin)
  const token={grant_type:'authorization_code',client_id,redirect_uri:target,
    code_verifier:a.code_verifier,code:place.searchParams.get('code')}
  assert.equal((await u.token({...token,code_verifier:checkValue()})).status,401)
  assert.equal((await u.token(token)).status,200)
  assert.equal((await u.token(token)).status,401)
}

test('Only the current button at the second factor connects the iPhone directly and once',async t=>{
  const u=await launch(t),a=await lastStep(u),b=await lastStep(u)
  assert.equal((await a.b('/zweiter-faktor',{code:'123456',iphone:a.iphone},undefined,'https://fremd.example.org')).status,403)
  assert.equal((await a.b('/zweiter-faktor',{code:'123456',iphone:a.iphone,weiter:b.weiter})).status,400)
  assert.equal((await b.anmelden(a.iphone)).status,403)
  assert.equal((await b.b(b.weiter)).status,404)
  const wrong=await a.b('/zweiter-faktor',{code:'000000',iphone:a.iphone})
  assert.equal(wrong.status,401)
  const current=(await wrong.text()).match(/name="iphone" value="([a-f0-9]{64})"/)?.[1]
  assert.ok(current && current!==a.iphone)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
  await returnTo(u,a,await a.anmelden(current))
  assert.equal((await a.anmelden(current)).status,401)
  // Even an already signed-in session never receives a code via GET.
  const fresh=await beginning(u,a.b)
  assert.equal((await a.b(fresh.weiter)).status,404)
  assert.match(await (await a.b(fresh.login)).text(),/Mit Passkey anmelden/)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
})

test('A new iPhone start replaces only its own open sign-in attempt',async t=>{
  const u=await launch(t),web=u.browser()
  await web('/anmelden',u.noah)
  assert.equal((await web(start(checkValue(),checkValue()))).status,409)
  assert.equal((await web('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
  const a=await beginning(u,web),b=await beginning(u,web)
  assert.equal((await web(a.login)).status,401)
  assert.equal((await web(b.login)).status,200)
  assert.equal((await web('/anmelden',{...u.kim,weiter:b.weiter})).headers.get('location'),'/zweiter-faktor')
  const factor=await (await web('/zweiter-faktor')).text()
  const iphone=factor.match(/name="iphone" value="([a-f0-9]{64})"/)?.[1]
  assert.ok(iphone)
  assert.equal((await web('/zweiter-faktor',{code:'123456'})).status,403)
  await returnTo(u,b,await web('/zweiter-faktor',{code:'123456',iphone}))
  assert.deepEqual(await (await web('/api/sitzung')).json(),{id:2})
})

test('Foreign, altered, blocked and expired tickets do not produce a code at login',async t=>{
  const u=await launch(t)
  const foreign=await beginning(u),b=u.browser()
  assert.equal((await b(foreign.login)).status,401)
  assert.equal((await b('/anmelden',{...u.noah,weiter:foreign.weiter})).status,401)
  assert.equal((await b('/zweiter-faktor',{code:'123456',iphone:'verbinden'})).status,401)
  for (const change of ['nachweis','zustand','ursprung','abgelaufen','gesperrt']) {
    const a=await lastStep(u)
    if (change==='gesperrt') u.ios.minimumBuild=2
    else if (change==='abgelaufen') await u.pool.query("UPDATE mitte.mobil_freigabe SET bis=now()-interval '1 second'")
    else await u.pool.query('UPDATE mitte.mobil_freigabe SET '+change+'=$1',[checkValue()])
    assert.equal((await a.anmelden()).status,change==='gesperrt'?403:401)
    assert.equal((await u.pool.query('SELECT 1 FROM mitte.sitzung')).rowCount,0)
    assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
  }
})

test('Only the passkey selection explicitly started for this ticket connects the iPhone',async t=>{
  const u=await launch(t),b=u.browser(),device=passkeyDevice()
  await b('/anmelden',u.kim)
  await b('/zweiter-faktor',{code:'123456'})
  assert.equal((await b('/api/passkeys/bestaetigen',{passwort:u.kim.passwort,code:'123456'},1)).status,204)
  const create=await (await b('/api/passkeys/vorbereiten',{},1)).json()
  assert.equal((await b('/api/passkeys/einrichten',device.einrichten(create),1)).status,200)
  async function signIn(a,data,next=a.weiter) {
    const options=await (await a.b('/api/passkeys/anmelden',data,'ohne')).json()
    return a.b('/zweiter-faktor',{passkey:JSON.stringify(device.verwenden(options)),weiter: next,iphone:'verbinden'})
  }
  const suggestion=await beginning(u)
  assert.equal((await signIn(suggestion,{})).status,401)
  const foreign=await beginning(u),swap=await beginning(u)
  assert.equal((await signIn(swap,{iphone:swap.weiter},foreign.weiter)).status,401)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
  const a=await beginning(u)
  await returnTo(u,a,await signIn(a,{iphone:a.weiter}))

  // An existing web account must neither serve as proof nor be
  // swapped when signing in with the other person's passkey.
  const web=u.browser()
  await web('/anmelden',u.noah)
  await web('/zweiter-faktor',{code:'123456'})
  const existing=await beginning(u,web)
  const page=await web(existing.login)
  assert.equal(page.status,200)
  assert.doesNotMatch(await page.text(),/iPhone verbinden/)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_freigabe WHERE code IS NOT NULL')).rowCount,0)
  const success=await signIn(existing,{iphone:existing.weiter})
  assert.ok(!success.headers.getSetCookie().some(c=>c.startsWith('mitte-sitzung=')))
  await returnTo(u,existing,success)
  assert.deepEqual(await (await web('/api/sitzung')).json(),{id:2})
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.mobil_geraet g JOIN mitte.sitzung s ON g.sitzung=s.kennung WHERE konto=1')).rowCount,2)
})

test('Rotating device credentials are separate from the browser and MCP. Reuse ends the affected device',async t=>{
  const u=await launch(t),a=await iphone(u,u.kim),b=await iphone(u,u.kim)
  assert.equal(a.token_type,'Bearer')
  assert.equal(a.expires_in,900)
  assert.equal((await a.aufruf('/api/stand')).status,401)
  assert.equal((await a.aufruf('/mcp')).status,401)
  assert.equal((await a.aufruf(devices,undefined,'GET',{cookie:'fremd=1'})).status,403)
  assert.equal((await a.aufruf(devices,undefined,'GET',{Origin:'https://example.org'})).status,403)
  assert.equal((await a.aufruf(devices,undefined,'GET',{Authorization:'Bearer '+a.refresh_token})).status,401)
  assert.equal((await request(u.ort,'/api/v1/auth/token',{},'POST',{'X-Mitte-Build':'1'})).status,400)
  const {rows:[checksum]}=await u.pool.query('SELECT * FROM mitte.mobil_geraet WHERE zugriff=$1',[proof(a.access_token)])
  assert.equal(checksum.erneuerung,proof(a.refresh_token))
  assert.ok(!JSON.stringify(checksum).includes(a.refresh_token))
  const renewed=await (await u.erneuern(a.refresh_token)).json()
  assert.ok(renewed.refresh_token && renewed.refresh_token!==a.refresh_token)
  const fresh=()=>a.aufruf(devices,undefined,'GET',{Authorization:'Bearer '+renewed.access_token})
  assert.equal((await a.aufruf(devices)).status,401)
  assert.equal((await fresh()).status,200)
  assert.equal((await u.erneuern(a.refresh_token)).status,401)
  assert.equal((await fresh()).status,401)
  assert.equal((await b.aufruf(devices)).status,200)
  assert.equal((await a.b('/api/stand')).status,200)
})

test('A revocation during a mobile join request prevents approval of the video room',async t=>{
  const u=await launch(t),a=await iphone(u,u.kim)
  const {rows:[{teilnahme: participation}]}=await u.pool.query('SELECT teilnahme FROM mitte.konto WHERE id=1')
  const route=mobileRouter({pool:u.pool,ursprung:'https://mitte.de',testbetrieb:false,ios:u.ios,online:{melden(){}},
    termine:{holen:()=>assert.fail('Termindaten nach Widerruf gelesen')}})
  const headers={'x-mitte-build':'1','content-type':'application/json',authorization:'Bearer '+a.access_token}
  const path='/api/v1/events/'+randomUUID()+'/join'
  await assert.rejects(route({req:{headersDistinct:{}},res:{setHeader(){}},headers,pfad: path,method:'POST',lesen:async()=>{
    const r=await a.b('/api/teilnahme',{fassung: revision,aktiv:false,bisher:participation.meinungen.at(-1).zeit},1)
    assert.equal(r.status,200)
    return '{}'
  }}),{status:412})
})

test('Device revocation in app and web applies immediately, even to write requests already in progress',async t=>{
  const u=await launch(t)
  const a=await iphone(u,u.kim),b=await iphone(u,u.kim),c=await iphone(u,u.noah)
  const data=await (await a.aufruf(devices)).json()
  assert.equal(data.devices.length,2)
  assert.equal(data.devices.filter(g=>g.current).length,1)
  const revocation=devices+'/'+data.devices.find(g=>!g.current).id+'/revoke'
  assert.equal((await c.aufruf(revocation,{})).status,404)
  assert.equal((await b.aufruf(devices)).status,200)
  const profile=await mobileAccess({pool:u.pool,ursprung:'https://mitte.de',testbetrieb:false}).anmelden('Bearer '+b.access_token)
  assert.ok(!JSON.stringify(profile).includes(proof(b.access_token)))
  await checkSession(u.pool,profile)
  const {rows:[{teilnahme: participation}]}=await u.pool.query('SELECT teilnahme FROM mitte.konto WHERE id=$1',[profile.id])
  assert.equal((await a.b('/api/teilnahme',{fassung: revision,aktiv:false,bisher:participation.meinungen.at(-1).zeit},profile.id)).status,200)
  await assert.rejects(checkSession(u.pool,profile),{status:412})
  assert.equal((await a.aufruf(revocation,{})).status,204)
  await assert.rejects(checkSession(u.pool,profile),{status:401})
  assert.equal((await b.aufruf(devices)).status,401)
  assert.equal((await u.erneuern(b.refresh_token)).status,401)
  const list=await (await a.b('/api/sitzungen')).json()
  const entry=list.find(g=>g.geraet==='MITTE für iPhone')
  assert.equal(entry.nummer,data.devices.find(g=>g.current).id)
  assert.equal((await a.b('/api/sitzungen/'+entry.nummer+'/beenden',{},1)).status,204)
  assert.equal((await a.aufruf(devices)).status,401)
  assert.equal((await c.aufruf(devices)).status,200)
})

test('An expired access token can be renewed, a blocked account or foreign origin cannot',async t=>{
  const u=await launch(t),a=await iphone(u,u.kim)
  const foreign=mobileAccess({pool:u.pool,ursprung:'https://test.example.org',testbetrieb:false})
  await assert.rejects(foreign.anmelden('Bearer '+a.access_token),{status:401})
  await u.pool.query("UPDATE mitte.mobil_geraet SET gueltig=now()-interval '1 second'")
  assert.equal((await a.aufruf(devices)).status,401)
  const fresh=await (await u.erneuern(a.refresh_token)).json()
  assert.ok(fresh.access_token)
  await u.pool.query('UPDATE mitte.konto SET aktiv=false,generation=generation+1 WHERE id=1')
  assert.equal((await a.aufruf(devices,undefined,'GET',{Authorization:'Bearer '+fresh.access_token})).status,401)
  assert.equal((await u.erneuern(fresh.refresh_token)).status,401)
})
