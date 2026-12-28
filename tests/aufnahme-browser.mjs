// Prüft Zustimmung, Anzeige, Wiedergabe und Löschen in Chrome. LiveKit und S3 sind durch erfundene Dienste ersetzt.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {chromium} from 'playwright-core'
import {pruefumgebung} from './pruefumgebung.mjs'
import {testaufnahme} from './testaufnahme.mjs'
import {konferenzZugang} from '../apps/api/konferenz.mjs'
import {aufnahmedienst} from '../apps/staging/aufnahmespeicher.mjs'

if (process.argv.includes('--aufnahme')) throw new Error('Echte Aufnahmen nur über tests/zusammenarbeit-vorschau.mjs mit --aufnahme und LiveKit Cloud.')
const echt=konferenzZugang()
if (echt && !echt.lokal) throw new Error('Nur ein lokaler LiveKit-Server ist zulässig.')
const video=echt??{url:'ws://127.0.0.1:57999',key:'test',secret:'x'.repeat(32),lokal:true}
const lk=testaufnahme()
if (process.env.MITTE_TESTVIDEO) lk.inhalt=await readFile(process.env.MITTE_TESTVIDEO)
if (echt) {
  const {anwesende,melden}=aufnahmedienst(echt,{})
  Object.assign(lk.dienst,{anwesende,melden})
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
  const raum=u.ort+'/os/konferenz/'+termin.id,name='aufnahme-termin-'+termin.id+'-0'
  const anwesend=(...k)=>{ if (!echt) lk.anwesend(name,...k) }
  const anstossen=async(...seiten)=>{ if (!echt) for (const p of seiten) await p.evaluate(()=>
    window.testRaum.ereignisse.DataReceived.forEach(f=>f(new Uint8Array([1]),undefined,0,'mitte.aufnahme'))) }
  async function beitreten(p) {
    await p.goto(raum)
    await p.waitForSelector('#einstieg')
    assert.equal(await p.locator('#anwesend,#aufnahmehinweis').count(),0)
    const taste=p.getByRole('button',{name:'Beitreten',exact:true})
    await taste.waitFor()
    assert.equal(await taste.innerText(),'Beitreten')
    await p.getByText('Mit dem Beitritt erlaubst du Aufnahmen.',{exact:true}).waitFor()
    await taste.click()
  }
  for (const p of [kim,max]) {
    await beitreten(p)
    await p.waitForSelector('#werkzeuge')
    assert.equal(await p.locator('#anwesend').count(),0)
    await p.getByText('Möchtest du ein Recording starten?').waitFor()
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  anwesend(1,2)
  await bild(kim,'1-frage')
  await bild(max,'2-schmal')
  await kim.getByRole('button',{name:'Hinweis ausblenden'}).click()
  assert.equal(await kim.isVisible('#aufnahmefrage'),false)
  assert.ok(await max.isVisible('#aufnahmefrage'))
  await anstossen(kim)
  await kim.click('#aufzeichnen')
  await kim.keyboard.press('Escape')
  assert.equal(await kim.isVisible('#aufnahmefrage'),false)
  assert.equal(lk.vorgaenge.size,0)
  await max.click('#aufnahmespaeter')
  await max.click('#aufzeichnen')
  await max.keyboard.press('Enter')
  await max.waitForSelector('#aufnahmestopp')
  await u.aufnahmen.warten()
  await anstossen(kim,max)
  for (const p of [kim,max]) {
    await p.waitForSelector('#aufnahme')
    await p.waitForSelector('#aufnahme[title="Aufnahme läuft"]')
    assert.equal(await p.isVisible('#aufnahmefrage'),false)
    assert.equal(await p.isVisible('#aufnahmestopp'),p===max)
  }
  assert.equal(lk.vorgaenge.size,1)
  await bild(kim,'3-punkt')
  await bild(max,'4-stopp')
  if (echt) {
    // Ein erfundener Bildschirm statt einer Freigabe des echten Schreibtisches.
    await kim.evaluate(()=>{
      navigator.mediaDevices.getDisplayMedia=async()=>{
        const bild=document.createElement('canvas'),pinsel=bild.getContext('2d')
        bild.width=960
        bild.height=540
        const strom=bild.captureStream(30)
        const uhr=setInterval(()=>{
          if (!strom.active) return clearInterval(uhr)
          pinsel.fillStyle='#16754c'
          pinsel.fillRect(0,0,bild.width,bild.height)
          pinsel.fillStyle='#ffffff'
          pinsel.fillText('Testfreigabe '+Date.now(),24,36)
        },33)
        return strom
      }
    })
    for (let runde=0;runde<2;runde++) {
      await kim.click('#teilen')
      await max.waitForFunction(()=>document.querySelector('.freigabe video')?.videoWidth>0)
      assert.ok(await max.isVisible('#aufnahme'))
      if (runde===0) {
        const voll=max.locator('.freigabe [data-vollbild]')
        await voll.click()
        await max.waitForFunction(()=>getComputedStyle(document.querySelector('.freigabe'),'::before').width==='10px')
        await voll.click()
      }
      await kim.click('#teilen')
      await max.locator('.freigabe video').waitFor({state:'detached'})
    }
  }
  const lea=await anmelden('lea',900)
  await lea.goto(raum)
  await lea.getByText('Aufnahme läuft. Mit dem Beitritt stimmst du zu.',{exact:true}).waitFor()
  await lea.getByRole('button',{name:'Beitreten',exact:true}).click()
  await lea.waitForSelector('#werkzeuge')
  await lea.waitForSelector('#aufnahme')
  assert.equal(await lea.isVisible('#aufnahmestopp'),false)
  assert.equal(await lea.isVisible('#aufnahmefrage'),false)
  const detail=await max.context().newPage()
  await detail.setViewportSize({width:390,height:800})
  await detail.goto(u.ort+'/os/termine/'+termin.id)
  const status=detail.locator('[data-aufnahmen] [role=status]')
  await status.getByText('Die Aufnahme läuft.').waitFor({timeout:5000})
  await max.click('#aufnahmestopp')
  await max.waitForSelector('#aufnahmestopp:disabled')
  assert.ok(await max.isVisible('#aufnahme'))
  await status.getByText('Die Aufnahme wird verarbeitet …').waitFor({timeout:5500})
  lk.abschliessen()
  await u.aufnahmen.takt(true)
  await u.aufnahmen.warten()
  await anstossen(kim,max,lea)
  for (const p of [kim,max,lea]) {
    await p.locator('#aufnahme').waitFor({state:'hidden',timeout:15000})
    assert.equal(await p.isVisible('#aufnahmefrage'),false)
  }
  await detail.locator('[data-aufnahmen] video').waitFor({timeout:5500})
  assert.equal(await status.textContent(),'')
  await detail.close()
  for (const p of [kim,max]) await p.goto(u.ort+'/os/termine/'+termin.id)
  await kim.locator('[data-aufnahmen] video').waitFor()
  if (process.env.MITTE_TESTVIDEO) await kim.waitForFunction(()=>document.querySelector('[data-aufnahmen] video').readyState>0)
  assert.equal(await max.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  const laden=max.getByRole('link',{name:/Aufnahme vom .* herunterladen/})
  await laden.scrollIntoViewIfNeeded()
  await bild(max,'5-herunterladen')
  const [datei]=await Promise.all([max.waitForEvent('download'),laden.click()])
  assert.match(datei.suggestedFilename(),/^MITTE-Video-.*\.mp4$/)
  assert.deepEqual(await readFile(await datei.path()),lk.inhalt)
  await datei.delete()
  await max.locator('[data-loeschen]').click()
  await max.getByRole('button',{name:'Für alle löschen'}).click()
  await max.getByText(/· Gelöscht|^Gelöscht/).waitFor()
  assert.equal(await max.locator('[data-aufnahmen] video').count(),0)
  assert.equal(await laden.count(),0)
  assert.equal(lk.dateien.size,0)
  assert.deepEqual(fehler,[])
  console.log('Aufnahme simuliert. Zustimmung, Wiedergabe, Download und Löschen geprüft.')
} finally {
  await browser?.close()
  for (const fn of ende.reverse()) await fn()
}
