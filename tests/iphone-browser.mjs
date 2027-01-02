// Systemanmeldung im Browser und App-Protokoll über HTTP. Nur lokaler Dienst und Wegwerfdatenbank.
import test from 'node:test'
import assert from 'node:assert/strict'
import {beiAnmeldung,fassung as teilnahmefassung} from '../apps/staging/teilnahme.mjs'
import {randomUUID} from 'node:crypto'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {chromium} from 'playwright-core'
import {pruefumgebung} from './pruefumgebung.mjs'
import {passkeygeraet} from './passkeygeraet.mjs'
import {anfrage,client_id,iosTest,pruefwert,start,ziel} from './iphone.mjs'
import {dunkelLesbar} from './kontrast.mjs'

async function vorbereiten(t) {
  const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
  t.after(()=>browser.close())
  const netz=createServer().listen(0,'127.0.0.1')
  await once(netz,'listening')
  const {port}=netz.address()
  await new Promise(ok=>netz.close(ok))
  const ios=iosTest()
  const u=await pruefumgebung(t,port,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,ios)
  const uid=randomUUID(),mail='kim@example.org',passwort=randomUUID()
  u.konten.set(uid,passwort)
  u.faktoren.add(uid)
  await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',[mail,'Kim',uid,beiAnmeldung({meinungen:teilnahmefassung})])

  const p=await browser.newPage({viewport:{width:390,height:844}})
  p.setDefaultTimeout(10000)
  await p.route('**/*',r=>new URL(r.request().url()).origin===u.ort?r.continue():r.abort())
  const fehler=[]
  p.on('pageerror',e=>fehler.push(e.message))
  const code_verifier=pruefwert(),state=pruefwert()
  const knopf=p.getByRole('button',{name:'Mit Passkey anmelden',exact:true})
  const oeffnen=()=>p.goto(u.ort+start(code_verifier,state))
  async function abschliessen(aktion) {
    const bestaetigung=p.waitForResponse(r=>r.request().method()==='POST' && r.url()===u.ort+'/zweiter-faktor')
    await aktion()
    const antwort=await bestaetigung
    // Schon die Antwort auf den Login muss direkt zur App führen.
    assert.equal(antwort.status(),303)
    assert.match(antwort.headers().location,/^\/api\/v1\/auth\/callback\?/)
    await p.waitForURL(url=>url.pathname==='/api/v1/auth/callback')
    const werte=new URL(p.url()).searchParams
    assert.equal(werte.get('state'),state)
    assert.equal(werte.get('iss'),new URL(ziel).origin)
    assert.ok(werte.get('code'))
    const header={'X-Mitte-Build':'1'}
    const r=await anfrage(u.ort,'/api/v1/auth/token',{
      client_id,grant_type:'authorization_code',code_verifier,code:werte.get('code'),redirect_uri:ziel
    },'POST',header)
    assert.equal(r.status,200)
    header.Authorization='Bearer '+(await r.json()).access_token
    return header
  }
  return {u,p,mail,passwort,ios,fehler,knopf,oeffnen,abschliessen}
}

test('Mit Passkey direkt in die iPhone-App zurückkehren und das eigene Profil laden',async t=>{
  const {u,p,mail,passwort,fehler,knopf,oeffnen,abschliessen}=await vorbereiten(t)
  const b=u.browser(),geraet=passkeygeraet()
  await b('/anmelden',{mail,passwort})
  await b('/zweiter-faktor',{code:'123456'})
  assert.equal((await b('/api/passkeys/bestaetigen',{passwort,code:'123456'},1)).status,204)
  const angebot=await (await b('/api/passkeys/vorbereiten',{},1)).json()
  assert.equal((await b('/api/passkeys/einrichten',geraet.einrichten(angebot),1)).status,200)

  // Das lokale Testgerät signiert die echte Abfrage des Dienstes. Der Browser
  // läuft auf 127.0.0.1 und darf selbst keinen Passkey für mitte.de nutzen.
  await oeffnen()
  await p.exposeFunction('testPasskey',(rpId,challenge)=>geraet.verwenden({
    rpId,challenge:Buffer.from(challenge).toString('base64url')
  }))
  await p.evaluate(()=>{
    const bytes=wert=>Uint8Array.fromBase64(wert,{alphabet:'base64url'}).buffer
    navigator.credentials.get=async({publicKey})=>{
      const a=await window.testPasskey(publicKey.rpId,Array.from(publicKey.challenge))
      return {...a,rawId:bytes(a.rawId),response:Object.fromEntries(
        Object.entries(a.response).map(([name,wert])=>[name,bytes(wert)]))}
    }
  })
  const header=await abschliessen(()=>knopf.click())
  const profil=await anfrage(u.ort,'/api/v1/me',undefined,'GET',header)
  assert.equal(profil.status,200)
  assert.equal((await profil.json()).name,'Kim')
  assert.deepEqual(fehler,[])
})

test('iPhone freigeben, Aufgabe im Web bearbeiten, Konflikt erkennen und Mindestversion zurücknehmen',async t=>{
  const {u,p,mail,passwort,ios,fehler,knopf,oeffnen,abschliessen}=await vorbereiten(t)
  const passkey=[]
  p.on('request',r=>{if (r.url()===u.ort+'/api/passkeys/anmelden') passkey.push(r)})
  await oeffnen()
  await knopf.waitFor()
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth))
  await p.fill('[name=mail]',mail)
  await p.fill('[name=passwort]',passwort)
  assert.equal(passkey.length,0,'Keine automatische Passkey-Abfrage mit Gerätefreigabe')
  // Ein abgebrochener Passkey darf den anschließenden zweiten Faktor nicht stören.
  await p.evaluate(()=>{navigator.credentials.get=async()=>{throw new DOMException('Abbruch','NotAllowedError')}})
  await knopf.click()
  await p.getByText('Es wurde kein Passkey verwendet.',{exact:false}).waitFor()
  assert.equal(passkey.length,1)
  assert.deepEqual(passkey[0].postDataJSON(),{iphone:new URL(p.url()).searchParams.get('weiter')})
  await p.click('form button.weiter[type=submit]')
  await p.fill('input[name=code]','123456')
  const erlauben=p.getByRole('button',{name:'Anmelden',exact:true})
  await erlauben.waitFor()
  await dunkelLesbar(p,'iPhone verbinden')
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth))
  const header=await abschliessen(()=>erlauben.press('Enter'))
  const aufgabe=(pfad='',body,method,key=randomUUID())=>anfrage(u.ort,'/api/v1/tasks'+pfad,body,method,
    {...header,'Idempotency-Key':key})
  const titel='Die erste Aufgabe am iPhone'
  const erstellt=await aufgabe('',{titel,person:'Kim'})
  assert.equal(erstellt.status,200)
  const {id,fassung}=await erstellt.json()
  const status='/'+id+'/status',key=randomUUID()
  const beginnen=()=>aufgabe(status,{fassung,status:'arbeit'},'PUT',key)
  const begonnen=await (await beginnen()).json()
  assert.deepEqual(begonnen,{id,fassung:2})

  await p.setViewportSize({width:1280,height:840})
  await p.goto(u.ort+'/os/aufgaben/alle')
  await p.getByText(titel,{exact:true}).first().click()
  const wahl=p.locator('.eigenschaften select[name=status]')
  assert.equal(await wahl.inputValue(),'arbeit')
  const gespeichert=p.waitForResponse(r=>r.request().method()==='PUT' && r.url()===u.ort+'/api/stand')
  await wahl.selectOption('fertig')
  assert.equal((await gespeichert).status(),200)
  assert.equal((await aufgabe(status,{fassung:2,status:'offen'},'PUT')).status,409)
  assert.deepEqual(await (await beginnen()).json(),begonnen)
  const lesen=()=>aufgabe('/'+id)
  const stand=await (await lesen()).json()
  assert.equal(stand.status,'fertig')
  assert.equal(stand.fassung,3)

  ios.minimumBuild=2
  assert.equal((await lesen()).status,403)
  assert.equal((await beginnen()).status,403)
  await p.reload()
  assert.equal(await wahl.inputValue(),'fertig')
  ios.minimumBuild=1
  assert.equal((await (await lesen()).json()).status,'fertig')
  assert.deepEqual(fehler,[])
})
