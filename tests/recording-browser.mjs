// Checks consent, display, playback and deletion in Chrome. LiveKit and S3 are replaced by fake services.
import assert from 'node:assert/strict'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {chromium} from 'playwright-core'
import {testEnvironment} from './test-environment.mjs'
import {testRecording} from './test-recording.mjs'
import {conferenceAccess} from '../apps/api/conference.mjs'
import {recordingService} from '../apps/staging/recording-storage.mjs'

if (process.argv.includes('--aufnahme')) throw new Error('Echte Aufnahmen nur über tests/collaboration-preview.mjs mit --aufnahme und LiveKit Cloud.')
const real=conferenceAccess()
if (real && !real.lokal) throw new Error('Nur ein lokaler LiveKit-Server ist zulässig.')
const video=real??{url:'ws://127.0.0.1:57999',key:'test',secret:'x'.repeat(32),lokal:true}
const lk=testRecording()
if (process.env.MITTE_TESTVIDEO) lk.inhalt=await readFile(process.env.MITTE_TESTVIDEO)
if (real) {
  const {anwesende: presentMembers,melden: report}=recordingService(real,{})
  Object.assign(lk.dienst,{anwesende: presentMembers,melden: report})
}
const images=process.env.MITTE_BILDER
const end=[]
let browser
try {
  const search=createServer().listen(0,'127.0.0.1')
  await once(search,'listening')
  const {port}=search.address()
  await new Promise(done=>search.close(done))
  const u=await testEnvironment({after:fn=>end.push(fn)},port,false,false,'127.0.0.1',undefined,video,false,true,false,lk)
  const password='Mitte-Aufnahme-2026!'
  for (const name of ['Kim','Max','Lea','Jonas']) {
    const uid=randomUUID()
    u.konten.set(uid,password)
    u.faktoren.add(uid)
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',[name.toLowerCase()+'@example.org',name+' Beispiel',uid,onSignIn({meinungen:revision})])
  }
  browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']})
  const error=[]
  async function signIn(who,width=1200) {
    const context=await browser.newContext({viewport:{width:width,height:800},deviceScaleFactor:images?2:1})
    if (!real) await context.route('**/os/livekit.js',r=>r.fulfill({contentType:'text/javascript',body:`
      class Room {
        localParticipant={identity:'mitglied-'+document.body.dataset.konto,name:'Du',getTrackPublication:()=>null}
        remoteParticipants=new Map()
        events={}
        on(name,f){(this.events[name]??=[]).push(f);return this}
        getActiveDevice(){}
        registerTextStreamHandler(){}
        unregisterTextStreamHandler(){}
        async connect(){window.testRoom=this}
        disconnect(){this.disconnected=true}
      }
      window.LivekitClient={Room,createLocalTracks:async()=>{throw Error()},RoomEvent:new Proxy({},{get:(_,name)=>name}),
        Track:{Kind:{Audio:'audio'},Source:{ScreenShare:'teilen'}}}`}))
    const p=await context.newPage()
    p.setDefaultTimeout(8000)
    p.on('pageerror',e=>error.push(e.message))
    await p.goto(u.ort+'/anmelden')
    await p.fill('[name=mail]',who+'@example.org')
    await p.fill('[name=passwort]',password)
    await p.click('button[type=submit]')
    await p.fill('[name=code]','123456')
    await p.click('button[type=submit]')
    await p.waitForURL(url=>url.pathname.startsWith('/os'))
    return p
  }
  const image=async(p,name)=>{ if (images) await p.screenshot({path:images+'/'+name+'.png'}) }
  const kim=await signIn('kim'),max=await signIn('max',390)
  const event=await kim.evaluate(async()=>{
    const r=await fetch('/api/termine',{method:'POST',headers:{'Content-Type':'application/json','X-Mitte-Profil':'1'},body:JSON.stringify({
      titel:'Offene Runde zur Bürgerbeteiligung',zeiten:[Math.ceil(Date.now()/60000)*60000+300000],dauer:45,gaeste:[2,3],ort:{art:'livekit'},fest:true})})
    return r.json()
  })
  const room=u.ort+'/os/konferenz/'+event.id,name='aufnahme-termin-'+event.id+'-0'
  const present=(...k)=>{ if (!real) lk.anwesend(name,...k) }
  const trigger=async(...pages)=>{ if (!real) for (const p of pages) await p.evaluate(()=>
    window.testRoom.events.DataReceived.forEach(f=>f(new Uint8Array([1]),undefined,0,'mitte.aufnahme'))) }
  async function join(p) {
    await p.goto(room)
    await p.waitForSelector('#einstieg')
    assert.equal(await p.locator('#anwesend,#aufnahmehinweis').count(),0)
    const button=p.getByRole('button',{name:'Beitreten',exact:true})
    await button.waitFor()
    assert.equal(await button.innerText(),'Beitreten')
    await p.getByText('Mit dem Beitritt erlaubst du Aufnahmen.',{exact:true}).waitFor()
    assert.equal(await p.locator('#aufnahmeinfo a').getAttribute('href'),'/datenschutz/#aufnahmen')
    await button.click()
  }
  for (const p of [kim,max]) {
    await join(p)
    await p.waitForSelector('#werkzeuge')
    assert.equal(await p.locator('#anwesend').count(),0)
    await p.getByText('Möchtest du ein Recording starten?').waitFor()
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  present(1,2)
  await image(kim,'1-frage')
  await image(max,'2-schmal')
  await kim.getByRole('button',{name:'Hinweis ausblenden'}).click()
  assert.equal(await kim.isVisible('#aufnahmefrage'),false)
  assert.ok(await max.isVisible('#aufnahmefrage'))
  await trigger(kim)
  await kim.click('#aufzeichnen')
  await kim.keyboard.press('Escape')
  assert.equal(await kim.isVisible('#aufnahmefrage'),false)
  assert.equal(lk.vorgaenge.size,0)
  await max.click('#aufnahmespaeter')
  await max.click('#aufzeichnen')
  await max.keyboard.press('Enter')
  await max.waitForSelector('#aufnahmestopp')
  await u.aufnahmen.warten()
  await trigger(kim,max)
  for (const p of [kim,max]) {
    await p.waitForSelector('#aufnahme')
    await p.waitForSelector('#aufnahme[title="Aufnahme läuft"]')
    assert.equal(await p.isVisible('#aufnahmefrage'),false)
    assert.equal(await p.isVisible('#aufnahmestopp'),p===max)
  }
  assert.equal(lk.vorgaenge.size,1)
  await image(kim,'3-punkt')
  await image(max,'4-stopp')
  if (real) {
    // An invented screen instead of sharing the real desktop.
    await kim.evaluate(()=>{
      navigator.mediaDevices.getDisplayMedia=async()=>{
        const image=document.createElement('canvas'),brush=image.getContext('2d')
        image.width=960
        image.height=540
        const stream=image.captureStream(30)
        const clock=setInterval(()=>{
          if (!stream.active) return clearInterval(clock)
          brush.fillStyle='#16754c'
          brush.fillRect(0,0,image.width,image.height)
          brush.fillStyle='#ffffff'
          brush.fillText('Testfreigabe '+Date.now(),24,36)
        },33)
        return stream
      }
    })
    for (let round=0;round<2;round++) {
      await kim.click('#teilen')
      await max.waitForFunction(()=>document.querySelector('.freigabe video')?.videoWidth>0)
      assert.ok(await max.isVisible('#aufnahme'))
      if (round===0) {
        const full=max.locator('.freigabe [data-vollbild]')
        await full.click()
        await max.waitForFunction(()=>getComputedStyle(document.querySelector('.freigabe'),'::before').width==='10px')
        await full.click()
      }
      await kim.click('#teilen')
      await max.locator('.freigabe video').waitFor({state:'detached'})
    }
  }
  const lea=await signIn('lea',900)
  await lea.goto(room)
  await lea.getByText('Aufnahme läuft. Mit dem Beitritt stimmst du zu.',{exact:true}).waitFor()
  await lea.getByRole('button',{name:'Beitreten',exact:true}).click()
  await lea.waitForSelector('#werkzeuge')
  await lea.waitForSelector('#aufnahme')
  assert.equal(await lea.isVisible('#aufnahmestopp'),false)
  assert.equal(await lea.isVisible('#aufnahmefrage'),false)
  const detail=await max.context().newPage()
  await detail.setViewportSize({width:390,height:800})
  await detail.goto(u.ort+'/os/termine/'+event.id)
  const status=detail.locator('[data-aufnahmen] [role=status]')
  await status.getByText('Die Aufnahme läuft.').waitFor({timeout:5000})
  await max.click('#aufnahmestopp')
  await max.waitForSelector('#aufnahmestopp:disabled')
  assert.ok(await max.isVisible('#aufnahme'))
  await status.getByText('Die Aufnahme wird verarbeitet …').waitFor({timeout:5500})
  lk.abschliessen()
  await u.aufnahmen.interval(true)
  await u.aufnahmen.warten()
  await trigger(kim,max,lea)
  for (const p of [kim,max,lea]) {
    await p.locator('#aufnahme').waitFor({state:'hidden',timeout:15000})
    assert.equal(await p.isVisible('#aufnahmefrage'),false)
  }
  await detail.locator('[data-aufnahmen] video').waitFor({timeout:5500})
  assert.equal(await status.textContent(),'')
  await detail.close()
  for (const p of [kim,max]) await p.goto(u.ort+'/os/termine/'+event.id)
  await kim.locator('[data-aufnahmen] video').waitFor()
  if (process.env.MITTE_TESTVIDEO) await kim.waitForFunction(()=>document.querySelector('[data-aufnahmen] video').readyState>0)
  assert.equal(await max.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  const load=max.getByRole('link',{name:/Aufnahme vom .* herunterladen/})
  await load.scrollIntoViewIfNeeded()
  await image(max,'5-herunterladen')
  const [file]=await Promise.all([max.waitForEvent('download'),load.click()])
  assert.match(file.suggestedFilename(),/^MITTE-Video-.*\.mp4$/)
  assert.deepEqual(await readFile(await file.path()),lk.inhalt)
  await file.delete()
  await max.locator('[data-loeschen]').click()
  await max.getByRole('button',{name:'Für alle löschen'}).click()
  await max.getByText(/· Gelöscht|^Gelöscht/).waitFor()
  assert.equal(await max.locator('[data-aufnahmen] video').count(),0)
  assert.equal(await load.count(),0)
  assert.equal(lk.dateien.size,0)
  assert.deepEqual(error,[])
  console.log('Aufnahme simuliert. Zustimmung, Wiedergabe, Download und Löschen geprüft.')
} finally {
  await browser?.close()
  for (const fn of end.reverse()) await fn()
}
