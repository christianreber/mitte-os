// Prüft Zustimmung, Anzeige, Wiedergabe und Löschen in Chrome. LiveKit und S3 sind durch erfundene Dienste ersetzt.
// Mit LIVEKIT_URL eines lokalen Servers laufen Raum, Hinweise und Ausschluss echt. Nur die Aufnahme bleibt erfunden.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {chromium} from 'playwright-core'
import {pruefumgebung} from './pruefumgebung.mjs'
import {testaufnahme,beispieltext} from './testaufnahme.mjs'
import {konferenzZugang} from '../apps/api/konferenz.mjs'
import {aufnahmedienst} from '../apps/staging/aufnahmespeicher.mjs'

const echt=konferenzZugang()
if (echt && !echt.lokal) throw new Error('Nur ein lokaler LiveKit-Server ist zulässig.')
const video=echt??{url:'ws://127.0.0.1:57999',key:'test',secret:'x'.repeat(32),lokal:true}
const lk=testaufnahme(async()=>beispieltext)
if (process.env.MITTE_TESTVIDEO) lk.inhalt=await readFile(process.env.MITTE_TESTVIDEO)
if (echt) {
  const {anwesende,melden,ausschliessen}=aufnahmedienst(echt,{})
  Object.assign(lk.dienst,{anwesende,melden,ausschliessen})
}
const bilder=process.env.MITTE_BILDER
const ende=[]
let browser
try {
  const suche=createServer().listen(0,'127.0.0.1')
  await once(suche,'listening')
  const {port}=suche.address()
  await new Promise(fertig=>suche.close(fertig))
  const u=await pruefumgebung({after:fn=>ende.push(fn)},port,false,false,'127.0.0.1',undefined,video,false,true,false,lk)
  const passwort='Mitte-Aufnahme-2026!'
  for (const name of ['Kim','Max','Lea','Jonas']) {
    const uid=randomUUID()
    u.konten.set(uid,passwort)
    u.faktoren.add(uid)
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES($1,$2,$3)',[name.toLowerCase()+'@example.org',name+' Beispiel',uid])
  }
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']})
  const fehler=[]
  async function anmelden(wer,breite=1200) {
    const kontext=await browser.newContext({viewport:{width:breite,height:800},deviceScaleFactor:bilder?2:1})
    if (!echt) await kontext.route('**/os/livekit.js',r=>r.fulfill({contentType:'text/javascript',body:`
      class Room {
        localParticipant={identity:'mitglied-'+document.body.dataset.konto,name:'Du',getTrackPublication:()=>null}
        remoteParticipants=new Map()
        ereignisse={}
        on(name,f){(this.ereignisse[name]??=[]).push(f);return this}
        getActiveDevice(){}
        registerTextStreamHandler(){}
        unregisterTextStreamHandler(){}
        async connect(){window.testRaum=this}
        disconnect(){this.getrennt=true}
      }
      window.LivekitClient={Room,createLocalTracks:async()=>{throw Error()},RoomEvent:new Proxy({},{get:(_,name)=>name}),
        Track:{Kind:{Audio:'audio'},Source:{ScreenShare:'teilen'}}}`}))
    const p=await kontext.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror',e=>fehler.push(e.message))
    await p.goto(u.ort+'/anmelden')
    await p.fill('[name=mail]',wer+'@example.org')
    await p.fill('[name=passwort]',passwort)
    await p.click('button[type=submit]')
    await p.fill('[name=code]','123456')
    await p.click('button[type=submit]')
    await p.waitForURL(url=>url.pathname.startsWith('/os'))
    return p
  }
  const bild=async(p,name)=>{ if (bilder) await p.screenshot({path:bilder+'/'+name+'.png'}) }
  const kim=await anmelden('kim'),max=await anmelden('max',390)
  const termin=await kim.evaluate(async()=>{
    const r=await fetch('/api/termine',{method:'POST',headers:{'Content-Type':'application/json','X-Mitte-Profil':'1'},body:JSON.stringify({
      titel:'Offene Runde zur Bürgerbeteiligung',zeiten:[Math.ceil(Date.now()/60000)*60000+300000],dauer:45,gaeste:[2,3],ort:{art:'livekit'},fest:true})})
    return r.json()
  })
  const raum=u.ort+'/os/konferenz/'+termin.id,name='termin-'+termin.id+'-0'
  const anwesend=(...k)=>lk.anwesend(name,...k)
  const anstossen=async(...seiten)=>{ if (!echt) for (const p of seiten) await p.evaluate(()=>
    window.testRaum.ereignisse.DataReceived.forEach(f=>f(new Uint8Array([1]),undefined,0,'mitte.aufnahme'))) }
  async function beitreten(p) {
    await p.goto(raum)
    await p.waitForSelector('#einstieg')
    await p.click('#beitreten')
  }
  for (const p of [kim,max]) {
    await beitreten(p)
    await p.waitForSelector('#werkzeuge')
  }
  anwesend(1,2)
  await kim.waitForSelector('#aufzeichnen')
  assert.equal(await max.locator('#aufzeichnen').isVisible(),false)
  await kim.click('#aufzeichnen')
  await kim.getByText('Gespräch aufzeichnen?').waitFor()
  await bild(kim,'1-anfragen')
  await kim.getByRole('button',{name:'Zustimmung einholen'}).click()
  await kim.getByText('Warten auf Zustimmung').waitFor()
  await anstossen(max)
  await max.getByText('Darf dieses Gespräch aufgezeichnet werden?').waitFor()
  assert.doesNotMatch(await max.locator('#aufnahmefrage').innerText(),/Mistral/)
  assert.ok(await max.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.equal(lk.vorgaenge.size,0)
  // Eine Ablehnung beendet nur die Anfrage, nicht das Gespräch.
  await max.getByRole('button',{name:'Ablehnen'}).click()
  await max.locator('#aufnahmefrage').waitFor({state:'hidden'})
  await anstossen(kim)
  await kim.getByText('Keine Aufnahme, Zustimmung fehlt').waitFor()
  assert.ok(await max.isVisible('#werkzeuge'))
  await kim.click('#aufzeichnen')
  await kim.getByRole('button',{name:'Mit KI-Zusammenfassung'}).click()
  await anstossen(max)
  await max.getByText(/Mistral AI schreibt/).waitFor()
  await bild(max,'2-zustimmen')
  await max.getByRole('button',{name:'Zustimmen'}).click()
  await max.locator('#aufnahme').waitFor()
  await anstossen(kim)
  for (const p of [kim,max]) await p.locator('#aufnahme').waitFor()
  assert.equal(lk.vorgaenge.size,2)
  await bild(kim,'3-laeuft')
  // Wer später kommt, sieht den Hinweis und stimmt mit dem zweiten Klick zu.
  const lea=await anmelden('lea',900)
  await beitreten(lea)
  await lea.getByText('Dieses Gespräch wird aufgezeichnet').waitFor()
  assert.equal(await lea.locator('#werkzeuge').isVisible(),false)
  await lea.locator('#beitreten').scrollIntoViewIfNeeded()
  await bild(lea,'4-nachzuegler')
  await lea.getByRole('button',{name:'Zustimmen und beitreten'}).click()
  await lea.waitForSelector('#werkzeuge')
  await lea.locator('#aufnahme').waitFor()
  // Alle Aufgezeichneten können beenden.
  await max.click('#aufnahmestopp')
  await max.locator('#aufnahme').waitFor({state:'hidden'})
  await anstossen(kim)
  await kim.getByText(/Aufnahme beendet/).waitFor()
  lk.abschliessen()
  for (let i=0;i<3;i++) await u.aufnahmen.takt(true)
  await u.aufnahmen.warten()
  for (const p of [kim,max]) await p.goto(u.ort+'/os/termine/'+termin.id)
  await kim.locator('[data-aufnahmen] video').waitFor()
  await kim.getByText(beispieltext.kurz).waitFor()
  assert.equal(await kim.locator('[data-aufnahmen] li b').count(),0,'Text der KI wird nicht als HTML gelesen')
  assert.equal(await max.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await kim.getByText('Mitschrift',{exact:true}).click()
  await kim.getByRole('button',{name:'Ab 1:05 abspielen'}).waitFor()
  if (bilder) await kim.waitForFunction(()=>document.querySelector('[data-aufnahmen] video').readyState>1)
  await kim.locator('[data-aufnahmen]').evaluate(e=>e.scrollIntoView())
  await bild(kim,'5-abspielen')
  await max.locator('[data-aufnahmen]').evaluate(e=>e.scrollIntoView())
  await bild(max,'6-abspielen-schmal')
  await max.locator('[data-loeschen]').click()
  await max.getByRole('button',{name:'Für alle löschen'}).click()
  await max.getByText(/· Gelöscht|^Gelöscht/).waitFor()
  assert.equal(await max.locator('[data-aufnahmen] video').count(),0)
  assert.equal(lk.dateien.size,0)
  if (echt) {
    // Ohne Zustimmung darf eine umgangene Raumseite nicht im Gespräch bleiben.
    await beitreten(kim)
    await kim.waitForSelector('#werkzeuge')
    await beitreten(max)
    await max.waitForSelector('#werkzeuge')
    await kim.click('#aufzeichnen')
    await kim.getByRole('button',{name:'Zustimmung einholen'}).click()
    await lea.locator('#aufnahmefrage').getByRole('button',{name:'Zustimmen'}).click()
    await max.locator('#aufnahmefrage').getByRole('button',{name:'Zustimmen'}).click()
    await max.locator('#aufnahme').waitFor()
    await u.pool.query("UPDATE mitte.aufnahme SET zustimmungen=zustimmungen-'2' WHERE status='laeuft'")
    await u.aufnahmen.takt(true)
    await max.locator('#abschluss').waitFor()
    assert.ok(await kim.isVisible('#werkzeuge'))
  }
  assert.deepEqual(fehler,[])
  console.log('Aufnahme mit Zustimmung, Wiedergabe und Löschen geprüft'+(echt?' (lokaler LiveKit-Server)':''))
} finally {
  await browser?.close()
  for (const fn of ende.reverse()) await fn()
}
