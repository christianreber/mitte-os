import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto'
import { testEnvironment } from './test-environment.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'
import { passkeyDevice } from './passkey-device.mjs'
import { passkeyAdministration } from '../apps/staging/passkeys.mjs'

const password=randomUUID()
const code='123456'

async function launch(t) {
  const u=await testEnvironment(t)
  async function account(name,administration=false) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org'
    u.konten.set(uid,password)
    u.faktoren.add(uid)
    const {rows}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,verwaltung,teilnahme) VALUES($1,$2,$3,$4,$5) RETURNING id',
      [mail,name,uid,administration,onSignIn({meinungen:revision})])
    return {id:rows[0].id,mail,uid}
  }
  async function withPassword(k,pw=password) {
    const b=u.browser()
    assert.equal((await b('/anmelden',{mail:k.mail,passwort:pw})).headers.get('location'),'/zweiter-faktor')
    assert.equal((await b('/zweiter-faktor',{code})).headers.get('location'),'/os/')
    return b
  }
  // The sign-in challenge does not need an account yet.
  const query=b=>b('/api/passkeys/anmelden',{},'ohne').then(r=>r.json())
  async function withPasskey(device,value,b=u.browser()) {
    const r=await b('/zweiter-faktor',{passkey:JSON.stringify(device.verwenden(await query(b),value)),weiter:'/os/aufgaben'})
    return {b,r,ok:r.status===303 && r.headers.get('location')==='/os/aufgaben'}
  }
  const confirm=(b,k,pw=password,c=code)=>b('/api/passkeys/bestaetigen',{passwort:pw,code:c},k.id)
  async function setUp(b,k,device=passkeyDevice(),value) {
    const o=await b('/api/passkeys/vorbereiten',{},k.id)
    assert.equal(o.status,200)
    return {geraet: device,r:await b('/api/passkeys/einrichten',device.einrichten(await o.json(),value),k.id)}
  }
  const list=async b=>(await b('/api/passkeys')).json()
  return {...u,konto: account,withPassword,query,withPasskey,bestaetigen: confirm,einrichten: setUp,liste: list}
}

test('A member sets up passkeys, signs in with them, names and removes them',async t=>{
  const u=await launch(t),kim=await u.konto('Kim')
  const b=await u.withPassword(kim)
  assert.deepEqual(await u.liste(b),[])
  assert.equal((await b('/api/passkeys/vorbereiten',{},kim.id)).status,403)
  assert.equal((await u.bestaetigen(b,kim)).status,204)
  const first=await u.einrichten(b,kim),second=await u.einrichten(b,kim)
  assert.equal(first.r.status,200)
  assert.equal(second.r.status,200)
  const [p,q]=await u.liste(b)
  assert.equal(p.benutzt,null)
  assert.equal(p.name,'Unbekanntes Gerät')
  assert.equal(JSON.stringify([p,q]).includes(first.geraet.id),false)
  assert.equal((await b(`/api/passkeys/${p.nummer}/benennen`,{name:'  Laptop  '},kim.id)).status,204)
  assert.equal((await b(`/api/passkeys/${p.nummer}/benennen`,{name:' '},kim.id)).status,400)
  const fresh=await u.withPasskey(first.geraet)
  assert.equal(fresh.ok,true)
  assert.equal((await (await fresh.b('/api/sitzung')).json()).id,kim.id)
  assert.equal((await u.withPasskey(first.geraet)).ok,true)
  const state=(await u.liste(fresh.b)).find(e=>e.nummer===p.nummer)
  assert.equal(state.name,'Laptop')
  assert.ok(state.benutzt)
  // The confirmation is only valid in the session in which it was
  // made.
  assert.equal((await fresh.b(`/api/passkeys/${p.nummer}/entfernen`,{},kim.id)).status,403)
  assert.equal((await b(`/api/passkeys/${p.nummer}/entfernen`,{},kim.id)).status,204)
  assert.equal((await b(`/api/passkeys/${p.nummer}/entfernen`,{},kim.id)).status,404)
  assert.equal((await u.withPasskey(first.geraet)).r.status,401)
  assert.equal((await u.withPasskey(second.geraet)).ok,true)
  // Password and second factor remain valid alongside passkeys.
  await u.withPassword(kim)
  const {rows}=await u.pool.query("SELECT aktion FROM mitte.protokoll WHERE aktion LIKE 'passkey%' ORDER BY id")
  assert.deepEqual(rows.map(r=>r.aktion),['passkey-eingerichtet','passkey-eingerichtet','passkey-entfernt'])
})

test('A confirmation survives a service switch and the setup is valid only once',async t=>{
  const u=await launch(t),kim=await u.konto('Kim')
  const b=await u.withPassword(kim)
  assert.equal((await u.bestaetigen(b,kim)).status,204)
  const {rows:[profile]}=await u.pool.query(`SELECT k.id,k.generation,k.verwaltung,k.name,k.mail,s.kennung
    FROM mitte.sitzung s JOIN mitte.konto k ON k.id=s.konto WHERE k.id=$1`,[kim.id])
  const service=()=>passkeyAdministration(u.pool,u.anbieter,{ursprung:'https://mitte.de',domain:'mitte.de'},()=>{})
  const now=Date.now()
  t.mock.method(Date,'now',()=>now+60000)
  const offer=await service().vorbereiten(profile)
  assert.ok(offer.timeout>0 && offer.timeout<=240000)
  const reply=passkeyDevice().einrichten(offer)
  const attempts=await Promise.allSettled([service().einrichten(profile,reply),service().einrichten(profile,reply)])
  assert.equal(attempts.filter(v=>v.status==='fulfilled').length,1)
  assert.equal(attempts.find(v=>v.status==='rejected').reason.status,400)
  assert.equal((await u.liste(b)).length,1)
})

test('Every forged or repeated sign-in is rejected',async t=>{
  const u=await launch(t),kim=await u.konto('Kim'),lea=await u.konto('Lea')
  const b=await u.withPassword(kim)
  await u.bestaetigen(b,kim)
  const {geraet: device}=await u.einrichten(b,kim)
  const foreign=generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey
  const otherAccount=randomBytes(32).toString('base64url')
  for (const [reason,value] of Object.entries({
    challenge:{challenge:randomBytes(32).toString('base64url')},ursprung:{ursprung:'https://mitte.de.example.org'},
    testseite:{ursprung:'https://staging.mitte.de'},domain:{domain:'example.org'},signatur:{schluessel:foreign},
    nutzerpruefung:{ohnePruefung:true},konto:{konto:otherAccount},ohneKonto:{konto:null},art:{art:'webauthn.create'}
  })) {
    const {r,b:guest}=await u.withPasskey(device,value)
    assert.equal(r.status,401,reason)
    assert.match(await r.text(),/role="alert">Die Anmeldung mit Passkey hat nicht geklappt/)
    assert.equal((await guest('/api/stand')).status,401)
  }
  assert.equal((await u.withPasskey(passkeyDevice(),{konto:otherAccount})).r.status,401)

  // The same response is valid exactly once and only in the browser that requested
  // it.
  const c=u.browser(),d=u.browser()
  const reply=JSON.stringify(device.verwenden(await u.query(c)))
  await u.query(d)
  assert.equal((await d('/zweiter-faktor',{passkey:reply})).status,401)
  assert.equal((await c('/zweiter-faktor',{passkey:reply})).headers.get('location'),'/os/')
  assert.equal((await c('/zweiter-faktor',{passkey:reply})).status,401)
  assert.equal((await u.withPasskey(device,{zaehler:1})).r.status,401)

  // A failed attempt consumes the challenge.
  const e=u.browser(),o=await u.query(e)
  assert.equal((await e('/zweiter-faktor',{passkey:JSON.stringify(device.verwenden(o,{ohnePruefung:true}))})).status,401)
  assert.equal((await e('/zweiter-faktor',{passkey:JSON.stringify(device.verwenden(o))})).status,401)
  for (const passkey of ['','{','null','{}']) {
    await u.query(e)
    assert.equal((await e('/zweiter-faktor',{passkey})).status,401)
  }

  // Password and passkey sign-in cannot be mixed.
  await u.query(e)
  assert.equal((await e('/zweiter-faktor',{code})).headers.get('location'),'/anmelden')
  assert.equal((await e('/zweiter-faktor')).headers.get('location'),'/anmelden')
  await e('/anmelden',{mail:lea.mail,passwort: password})
  assert.equal((await e('/zweiter-faktor',{passkey:JSON.stringify(device.verwenden(o))})).status,401)
  assert.equal((await e('/api/stand')).status,401)

  // Foreign destinations after sign-in remain excluded.
  const f=u.browser(),g=JSON.stringify(device.verwenden(await u.query(f)))
  assert.equal((await f('/zweiter-faktor',{passkey:g,weiter:'https://example.org'})).headers.get('location'),'/os/')
})

test('Expired challenges and confirmations are no longer valid',async t=>{
  const u=await launch(t),kim=await u.konto('Kim')
  const b=await u.withPassword(kim)
  await u.bestaetigen(b,kim)
  const {geraet: device}=await u.einrichten(b,kim)
  const c=u.browser(),reply=JSON.stringify(device.verwenden(await u.query(c)))
  const isOpen=await (await b('/api/passkeys/vorbereiten',{},kim.id)).json()
  const now=Date.now()
  t.mock.method(Date,'now',()=>now+301000)
  assert.equal((await c('/zweiter-faktor',{passkey:reply})).status,401)
  assert.equal((await b('/api/passkeys/einrichten',passkeyDevice().einrichten(isOpen),kim.id)).status,403)
  const [p]=await u.liste(b)
  assert.equal((await b(`/api/passkeys/${p.nummer}/entfernen`,{},kim.id)).status,403)
  // Even with a new confirmation, the old challenge remains
  // invalid.
  await u.bestaetigen(b,kim)
  assert.equal((await b('/api/passkeys/einrichten',passkeyDevice().einrichten(isOpen),kim.id)).status,400)
})

test('Setup and removal require a fresh confirmation of your own account',async t=>{
  const u=await launch(t),kim=await u.konto('Kim'),lea=await u.konto('Lea')
  const b=await u.withPassword(kim),l=await u.withPassword(lea)
  assert.equal((await u.bestaetigen(b,kim,randomUUID())).status,403)
  assert.equal((await u.bestaetigen(b,kim,password,'000000')).status,403)
  assert.equal((await b('/api/passkeys/bestaetigen',{passwort: password},kim.id)).status,403)
  assert.equal((await b('/api/passkeys/bestaetigen',null,kim.id)).status,403)
  assert.equal((await b('/api/passkeys/pruefung',{},kim.id)).status,404)
  // Without a second factor set up, the password is not enough.
  u.faktoren.delete(kim.uid)
  assert.equal((await u.bestaetigen(b,kim)).status,403)
  u.faktoren.add(kim.uid)
  assert.equal((await b('/api/passkeys/vorbereiten',{},kim.id)).status,403)
  await u.bestaetigen(b,kim)
  await u.bestaetigen(l,lea)

  // Forged setups
  for (const value of [{challenge:randomBytes(32).toString('base64url')},{ursprung:'https://example.org'},
    {domain:'example.org'},{ohnePruefung:true},{art:'webauthn.get'},{format:'fido-u2f'}]) {
    assert.equal((await u.einrichten(b,kim,passkeyDevice(),value)).r.status,400,JSON.stringify(value))
  }
  const {geraet: device}=await u.einrichten(b,kim)
  // The same key cannot be assigned to a second account.
  assert.equal((await u.einrichten(l,lea,device)).r.status,409)
  const leas=await u.einrichten(l,lea)
  const [p]=await u.liste(b)

  // Other people's passkeys are neither visible nor changeable and do not confirm any
  // other account.
  assert.equal((await u.liste(l)).some(e=>e.nummer===p.nummer),false)
  assert.equal((await l(`/api/passkeys/${p.nummer}/entfernen`,{},lea.id)).status,404)
  assert.equal((await l(`/api/passkeys/${p.nummer}/benennen`,{name:'Fremd'},lea.id)).status,404)
  const fresh=await u.withPassword(kim)
  const query=async()=>(await fresh('/api/passkeys/pruefung',{},kim.id)).json()
  const proof=async(g,value)=>(await fresh('/api/passkeys/bestaetigen',{passkey:g.verwenden(await query(),value)},kim.id)).status
  assert.equal(await proof(leas.geraet),403)
  assert.equal(await proof(passkeyDevice()),403)
  // The failed attempt above stored Lea's account on the device.
  const identifier=(await (await b('/api/passkeys/vorbereiten',{},kim.id)).json()).user.id
  assert.equal(await proof(device,{ohnePruefung:true,konto:identifier}),403)
  assert.equal((await fresh(`/api/passkeys/${p.nummer}/entfernen`,{},kim.id)).status,403)
  assert.equal(await proof(device,{konto:identifier}),204)
  assert.equal((await fresh(`/api/passkeys/${p.nummer}/entfernen`,{},kim.id)).status,204)

  // Without a session, with someone else's profile or a foreign origin,
  // nothing happens.
  assert.equal((await u.browser()('/api/passkeys')).status,401)
  assert.equal((await b('/api/passkeys/vorbereiten',{},lea.id)).status,401)
  assert.equal((await b('/api/passkeys/vorbereiten',{},kim.id,'https://example.org')).status,403)
  const offer=await (await b('/api/passkeys/vorbereiten',{},kim.id)).json()
  assert.deepEqual(offer.pubKeyCredParams.map(p=>p.alg),[-7,-8,-257])
  assert.equal(offer.authenticatorSelection.userVerification,'required')
  assert.equal((await u.browser()('/api/passkeys/anmelden',{},'ohne','https://example.org')).status,403)
})

test('An account has at most ten passkeys',async t=>{
  const u=await launch(t),kim=await u.konto('Kim'),b=await u.withPassword(kim)
  await u.bestaetigen(b,kim)
  for (let i=0;i<10;i++) assert.equal((await u.einrichten(b,kim)).r.status,200)
  assert.equal((await b('/api/passkeys/vorbereiten',{},kim.id)).status,409)
})

test('On a device switch, the new device takes over and the old one loses access',async t=>{
  const u=await launch(t),kim=await u.konto('Kim')
  const old=await u.withPassword(kim)
  await u.bestaetigen(old,kim)
  const {geraet:oldDevice}=await u.einrichten(old,kim)
  const [oldPasskey]=await u.liste(old)
  // On the new device: password and code, then its own passkey.
  const fresh=await u.withPassword(kim)
  await u.bestaetigen(fresh,kim)
  const {geraet:newDevice}=await u.einrichten(fresh,kim)
  assert.equal((await fresh(`/api/passkeys/${oldPasskey.nummer}/entfernen`,{},kim.id)).status,204)
  assert.equal((await u.withPasskey(oldDevice)).r.status,401)
  assert.equal((await u.withPasskey(newDevice)).ok,true)
  // Removal does not end any session. That is done via "Angemeldete Geräte".
  assert.equal((await old('/api/stand')).status,200)
  const [,other]=await (await fresh('/api/sitzungen')).json()
  assert.ok(other)
  for (const s of (await (await fresh('/api/sitzungen')).json()).filter(s=>!s.aktuell)) {
    await fresh(`/api/sitzungen/${s.nummer}/beenden`,{},kim.id)
  }
  assert.equal((await old('/api/stand')).status,401)
})

test('After losing the last device, the previous path leads back and old passkeys end',async t=>{
  const u=await launch(t),kim=await u.konto('Kim')
  const lost=await u.withPassword(kim)
  await u.bestaetigen(lost,kim)
  const {geraet: device}=await u.einrichten(lost,kim)
  const b=u.browser()
  assert.equal((await b('/passwort',{mail:kim.mail})).status,200)
  const mailCode=u.post.at(-1).text.match(/\d{6}/)[0]
  assert.equal((await b('/passwort',{mail:kim.mail,code:mailCode})).headers.get('location'),'/passwort/abschliessen')
  // The email code alone allows neither access nor a new passkey.
  assert.equal((await b('/api/passkeys/vorbereiten',{},kim.id)).status,401)
  const fresh=randomUUID()
  assert.equal((await b('/passwort/abschliessen',{mail:kim.mail,passwort:fresh})).status,303)
  assert.equal((await b('/api/stand')).status,401)
  assert.equal((await lost('/api/stand')).status,401)
  assert.equal((await u.withPasskey(device)).r.status,401)
  assert.equal((await u.pool.query('SELECT * FROM mitte.passkey')).rowCount,0)
  // Even afterwards, sign-in requires the code from the app.
  await b('/anmelden',{mail:kim.mail,passwort:fresh})
  assert.equal((await b('/zweiter-faktor',{code:'000000'})).status,401)
  assert.equal((await b('/api/stand')).status,401)
  const back=await u.withPassword(kim,fresh)
  assert.deepEqual(await u.liste(back),[])
  assert.equal((await u.bestaetigen(back,kim,fresh)).status,204)
  const replacement=await u.einrichten(back,kim)
  assert.equal((await u.withPasskey(replacement.geraet)).ok,true)
})

test('Blocked accounts cannot get in even with a passkey',async t=>{
  const u=await launch(t),kim=await u.konto('Kim',true),lea=await u.konto('Lea')
  const administration=await u.withPassword(kim),b=await u.withPassword(lea)
  await u.bestaetigen(b,lea)
  const {geraet: device}=await u.einrichten(b,lea)
  // The account status counts even without cleanup by the admins.
  await u.pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[lea.id])
  assert.equal((await u.withPasskey(device)).r.status,401)
  await u.pool.query('UPDATE mitte.konto SET aktiv=true WHERE id=$1',[lea.id])
  assert.equal((await u.withPasskey(device)).ok,true)
  const c=u.browser(),reply=JSON.stringify(device.verwenden(await u.query(c)))
  assert.equal((await administration('/verwaltung',{aktion:'sperren',id:lea.id})).status,303)
  assert.equal((await c('/zweiter-faktor',{passkey:reply})).status,401)
  assert.equal((await administration('/verwaltung',{aktion:'aktivieren',id:lea.id})).status,303)
  assert.equal((await u.withPasskey(device)).r.status,401)
  await u.withPassword(lea)
})

test('The test version signs in with passkeys but does not manage them',async t=>{
  const u=await testEnvironment(t,0,false,true)
  const uid=randomUUID()
  u.konten.set(uid,password)
  u.faktoren.add(uid)
  const {rows:[k]}=await u.pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES('kim@example.org','Kim',$1,$2) RETURNING id",[uid,onSignIn({meinungen:revision})])
  const b=u.browser()
  await b('/anmelden',{mail:'kim@example.org',passwort: password})
  await b('/zweiter-faktor',{code})
  assert.equal((await b('/api/passkeys')).status,200)
  for (const route of ['bestaetigen','vorbereiten','einrichten']) {
    assert.equal((await b('/api/passkeys/'+route,{passwort: password,code},k.id)).status,403)
  }
  const o=await (await u.browser()('/api/passkeys/anmelden',{},'ohne')).json()
  assert.equal(o.rpId,'mitte.de')
  assert.equal(o.userVerification,'required')
  assert.deepEqual(o.allowCredentials??[],[])
})

test('A late passkey suggestion displaces neither password nor app code',async t=>{
  const u=await launch(t),kim=await u.konto('Kim')
  const b=u.browser()
  assert.equal((await b('/anmelden',{mail:kim.mail,passwort: password,weiter:'/os/fragen'})).status,303)
  await u.query(b)
  assert.equal((await b('/zweiter-faktor')).status,200)
  assert.equal((await b('/zweiter-faktor',{passkey:'{}'})).status,401)
  assert.equal((await b('/zweiter-faktor',{code})).headers.get('location'),'/os/fragen')
  assert.equal((await b('/api/stand')).status,200)
})
