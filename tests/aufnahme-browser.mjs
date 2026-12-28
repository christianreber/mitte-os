// Prüft Zustimmung, Anzeige, Wiedergabe und Löschen in Chrome. LiveKit und S3 sind durch erfundene Dienste ersetzt.
// Mit lokalem LiveKit und --aufnahme müssen Testbild und Testton im fertigen Video ankommen.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {chromium} from 'playwright-core'
import {pruefumgebung} from './pruefumgebung.mjs'
import {testaufnahme} from './testaufnahme.mjs'
import {lokaleAufnahme} from './lokale-aufnahme.mjs'
import {konferenzZugang} from '../apps/api/konferenz.mjs'
import {aufnahmedienst} from '../apps/staging/aufnahmespeicher.mjs'

const echt=konferenzZugang()
if (echt && !echt.lokal) throw new Error('Nur ein lokaler LiveKit-Server ist zulässig.')
const video=echt??{url:'ws://127.0.0.1:57999',key:'test',secret:'x'.repeat(32),lokal:true}
const aufnehmen=process.argv.includes('--aufnahme')
const lk=aufnehmen?await lokaleAufnahme(echt):testaufnahme()
if (!aufnehmen && process.env.MITTE_TESTVIDEO) lk.inhalt=await readFile(process.env.MITTE_TESTVIDEO)
if (echt && !aufnehmen) {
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
    await kim.evaluate(({aufnehmen,standbild})=>{
      let impuls=()=>false
      const testbild=(farbe,hell)=>{
        const bild=document.createElement('canvas'),pinsel=bild.getContext('2d')
        bild.width=960
        bild.height=540
        const strom=bild.captureStream(0)
        const [spur]=strom.getVideoTracks()
        const uhr=setInterval(()=>{
          pinsel.fillStyle=impuls()?hell:farbe
          pinsel.fillRect(0,0,bild.width,bild.height)
          pinsel.fillStyle='#ffffff'
          pinsel.fillText('Testfreigabe '+Date.now(),24,36)
          // Wie beim Cloud-Test einen laufenden Zeitzeiger zwischen den Farbwechseln zeigen.
          if (!standbild) pinsel.fillRect((performance.now()/4)%bild.width,80,40,40)
          if (!strom.active) clearInterval(uhr)
          else spur.requestFrame()
        },33)
        return strom
      }
      navigator.mediaDevices.getDisplayMedia=async()=>testbild('#16754c','#18ec56')
      if (!aufnehmen) return
      const ton=new AudioContext(),quelle=ton.createOscillator(),ziel=ton.createMediaStreamDestination()
      quelle.frequency.value=523
      const pegel=ton.createGain()
      pegel.gain.value=0.005
      quelle.connect(pegel).connect(ziel)
      quelle.start()
      // Licht- und Tonimpulse folgen derselben Uhr. Die Aufnahme muss die Stille davor erhalten.
      window.impulse=async()=>{
        await ton.resume()
        const start=ton.currentTime+0.4
        const zeitpunkte=[start,start+1.1,start+2.2]
        impuls=()=>zeitpunkte.some(t=>ton.currentTime>=t && ton.currentTime<t+0.45)
        for (const t of zeitpunkte) {
          pegel.gain.setValueAtTime(0.65,t)
          pegel.gain.setValueAtTime(0.005,t+0.45)
        }
      }
      navigator.mediaDevices.getUserMedia=async({video})=>video?testbild('#ed2031','#ffee10'):ziel.stream
    },{aufnehmen,standbild:process.argv.includes('--standbild')})
    if (aufnehmen) {
      await kim.click('#kamera')
      // Das Mikrofon absichtlich erst nach dem Aufnahmestart einschalten.
      await kim.waitForTimeout(1200)
      await kim.click('#mikrofon')
      await kim.waitForSelector('#mikrofon[aria-pressed=true]')
      await kim.waitForSelector('#kamera[aria-pressed=true]')
    }
    // Die zweite Freigabe hat eine neue Videospur. Auch sie muss zum laufenden Ton passen.
    const anzahl=aufnehmen?2:1
    for (let runde=0;runde<anzahl;runde++) {
      await kim.click('#teilen')
      await max.waitForFunction(()=>document.querySelector('.freigabe video')?.videoWidth>0)
      assert.ok(await max.isVisible('#aufnahme'))
      if (runde===0) {
        const voll=max.locator('.freigabe [data-vollbild]')
        await voll.click()
        await max.waitForFunction(()=>getComputedStyle(document.querySelector('.freigabe'),'::before').width==='10px')
        await voll.click()
      }
      if (aufnehmen) {
        await kim.evaluate(()=>window.impulse())
        await kim.waitForTimeout(3400)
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
  if (!aufnehmen) {
    await status.getByText('Die Aufnahme wird verarbeitet …').waitFor({timeout:5500})
    lk.abschliessen()
  }
  await u.aufnahmen.takt(true)
  await u.aufnahmen.warten()
  await anstossen(kim,max,lea)
  for (const p of [kim,max,lea]) {
    await p.locator('#aufnahme').waitFor({state:'hidden',timeout:15000})
    assert.equal(await p.isVisible('#aufnahmefrage'),false)
  }
  await detail.locator('[data-aufnahmen] video').waitFor({timeout:5500})
  assert.equal(await status.textContent(),'')
  if (aufnehmen) {
    const signale=await detail.locator('[data-aufnahmen] video').evaluate(messen)
    assert.equal(signale.ton.length,6,'Sechs Tonimpulse in der MP4 erwartet')
    for (const name of ['kamera','freigabe']) {
      assert.equal(signale[name].length,6,'Sechs Bildimpulse für '+name+' erwartet')
      const abstand=signale[name].map((t,i)=>Math.round((t-signale.ton[i])*1000))
      console.log(name,'Bild minus Ton in Millisekunden',abstand)
      assert.ok(abstand.every(ms=>Math.abs(ms)<200),'Bild und Ton deutlich versetzt')
    }
  }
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
  assert.deepEqual(await readFile(await datei.path()),aufnehmen?[...lk.dateien.values()][0]:lk.inhalt)
  await datei.delete()
  await max.locator('[data-loeschen]').click()
  await max.getByRole('button',{name:'Für alle löschen'}).click()
  await max.getByText(/· Gelöscht|^Gelöscht/).waitFor()
  assert.equal(await max.locator('[data-aufnahmen] video').count(),0)
  assert.equal(await laden.count(),0)
  assert.equal(lk.dateien.size,0)
  assert.deepEqual(fehler,[])
  console.log('Aufnahme mit Zustimmung, Wiedergabe, Download und Löschen geprüft'+
    (aufnehmen?' (lokale Aufnahme mit Kamera, Ton und Freigabe)':' (simulierte Aufnahme)'))
} finally {
  await browser?.close()
  await lk.schliessen?.()
  for (const fn of ende.reverse()) await fn()
}

// Auf der Empfängerseite die MP4-Datei abspielen, ohne den Ton auszugeben.
async function messen(video) {
  const ton=new AudioContext(),analyse=ton.createAnalyser()
  analyse.smoothingTimeConstant=0
  analyse.fftSize=1024
  ton.createMediaElementSource(video).connect(analyse)
  const frequenzen=new Float32Array(analyse.frequencyBinCount)
  const bild=document.createElement('canvas'),pinsel=bild.getContext('2d',{willReadFrequently:true})
  const signal={kamera:[],ton:[],freigabe:[]}
  const hell={}
  function messenBeginn(name,aktiv) {
    if (aktiv && !hell[name]) signal[name].push(video.currentTime)
    hell[name]=aktiv
  }
  await ton.resume()
  await video.play()
  const ende=Date.now()+22000
  while (!video.ended && Date.now()<ende) {
    pinsel.drawImage(video,0,0,2,1)
    const [r1,g1,,,r2,g2]=pinsel.getImageData(0,0,2,1).data
    messenBeginn('kamera',r1>180 && g1>155 || r2>180 && g2>155)
    messenBeginn('freigabe',r1<70 && g1>175 || r2<70 && g2>175)
    analyse.getFloatFrequencyData(frequenzen)
    const laut=Math.max(...frequenzen)
    const hz=frequenzen.indexOf(laut)*ton.sampleRate/analyse.fftSize
    messenBeginn('ton',laut>-32 && Math.abs(hz-523)<35)
    if (Object.values(signal).every(zeiten=>zeiten.length>=6)) break
    await new Promise(fertig=>setTimeout(fertig,15))
  }
  await ton.close()
  return signal
}
