// Direkte Anrufe zwischen zwei erfundenen Mitgliedern in Chrome. Klingeln, Annehmen und Auflegen
// laufen über den echten lokalen Dienst. Nur die Verbindung zum Videodienst ist ersetzt.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const datei=fileURLToPath(new URL('roadmap-vorschau.mjs',import.meta.url))
const vorschau=spawn(process.execPath,[datei,'0','--umfragen'],{
  env:{...process.env,LIVEKIT_URL:'ws://127.0.0.1:57999',LIVEKIT_API_KEY:'test',LIVEKIT_API_SECRET:'x'.repeat(32)},
  stdio:['ignore','pipe','inherit']
})
const videodienst=`
  class Room {
    localParticipant={identity:'ich',name:'Ich',trackPublications:new Map(),getTrackPublication:()=>null,
      publishTrack:async()=>{},setMicrophoneEnabled:async an=>{this.localParticipant.isMicrophoneEnabled=an},setCameraEnabled:async()=>{}}
    remoteParticipants=new Map()
    ereignisse={}
    canPlaybackAudio=true
    on(name,f){this.ereignisse[name]=f;return this}
    getActiveDevice(){}
    async switchActiveDevice(){return true}
    registerTextStreamHandler(){}
    unregisterTextStreamHandler(){}
    async connect(){window.testRaum=this}
    async disconnect(){this.getrennt=true}
    dazu(konto,name){
      const p={identity:'mitglied-'+konto,name,trackPublications:new Map(),getTrackPublication:()=>null}
      this.remoteParticipants.set(p.identity,p)
      this.ereignisse.ParticipantConnected(p)
    }
  }
  const createLocalTracks=async()=>[{mediaStreamTrack:{getSettings:()=>({}),addEventListener(){}},kind:'audio',source:'mikrofon',
    attach:el=>el||document.createElement('audio'),detach(){},stop(){}}]
  window.LivekitClient={Room,createLocalTracks,DisconnectReason:{DUPLICATE_IDENTITY:2,ROOM_DELETED:5},RoomEvent:new Proxy({},{get:(_,name)=>name}),
    Track:{Kind:{Audio:'audio'},Source:{ScreenShare:'teilen',Microphone:'mikrofon',Camera:'kamera'}}}
`
let browser
try {
  const [zeile]=await Promise.race([once(vorschau.stdout,'data'),once(vorschau,'exit').then(()=>{throw Error('Vorschau beendet')})])
  const basis=new URL(zeile.toString().split('\n')[0]).origin
  assert.ok(basis.startsWith('http://127.0.0.1:'))
  browser=await chromium.launch({channel:'chrome',headless:true})
  const fehler=[]
  async function anmelden(wer) {
    const kontext=await browser.newContext({viewport:{width:1200,height:800}})
    kontext.setDefaultTimeout(8000)
    kontext.on('page',seite=>seite.on('pageerror',e=>fehler.push(e.message)))
    await kontext.route('**/os/livekit.js',r=>r.fulfill({contentType:'text/javascript',body:videodienst}))
    const p=await kontext.newPage()
    await p.goto(basis+'/anmelden?weiter=/os/')
    await p.fill('[name=mail]',wer+'@example.org')
    await p.fill('#passwort','Mitte-Roadmap-2026!')
    await p.click('button[type=submit]')
    await p.waitForSelector('#navigation nav')
    return p
  }
  const karte='.anrufkarte'
  const kim=await anmelden('kim'),max=await anmelden('max')
  const zweiterTab=await max.context().newPage()
  await zweiterTab.goto(basis+'/os/aufgaben')
  await kim.goto(basis+'/os/nachrichten/mitglied-Max%20Beispiel')
  const anrufen=async seite=>{
    const [fenster]=await Promise.all([seite.waitForEvent('popup'),seite.click('main [data-aktion=anrufen]')])
    await fenster.waitForSelector('.klingelt')
    assert.equal(await fenster.locator('#anwesend').count(),0)
    return fenster
  }

  // Annehmen: Es klingelt in jedem Tab, auch während Max schreibt, und endet überall mit dem Abheben.
  await max.goto(basis+'/os/nachrichten/mitglied-Kim%20Beispiel')
  await max.locator('main [contenteditable=true], main textarea').first().click()
  await max.keyboard.type('Ein angefangener Satz')
  let kimsAnruf=await anrufen(kim)
  await max.waitForSelector(karte)
  await zweiterTab.waitForSelector(karte)
  assert.match(await max.innerText(karte),/Kim Beispiel\s*ruft dich an/)
  assert.match(await max.title(),/Kim Beispiel ruft an/)
  await max.keyboard.type(' bleibt stehen')
  assert.equal(await max.evaluate(()=>document.activeElement.value??document.activeElement.textContent),'Ein angefangener Satz bleibt stehen')
  if (process.env.MITTE_BILDER) await max.screenshot({path:process.env.MITTE_BILDER+'/anruf-breit.png'})
  assert.ok(await max.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  const [maxAnruf]=await Promise.all([max.waitForEvent('popup'),max.click(karte+' .primaer')])
  await maxAnruf.waitForSelector('#werkzeuge')
  assert.equal(await maxAnruf.locator('#anwesend').count(),0)
  await zweiterTab.waitForSelector(karte,{state:'detached'})
  assert.doesNotMatch(await max.title(),/ruft an/)
  const maxNummer=await kim.getAttribute('main [data-aktion=anrufen]','data-wert')
  await kimsAnruf.evaluate(nr=>window.testRaum.dazu(nr,'Max Beispiel'),maxNummer)
  await kimsAnruf.getByText('Verbunden',{exact:true}).waitFor()
  assert.equal(await kimsAnruf.locator('.klingelt').count(),0)

  // Eine dritte Person hört, dass besetzt ist, und bleibt im Arbeitsbereich.
  const lea=await anmelden('lea')
  await lea.goto(basis+'/os/nachrichten/mitglied-Max%20Beispiel')
  await lea.click('main [data-aktion=anrufen]')
  await lea.getByText('Dieses Mitglied ist gerade in einem anderen Anruf.').waitFor()
  assert.equal(lea.context().pages().length,1)
  assert.equal(await lea.locator(karte).count(),0)

  // Auflegen beendet das Gespräch für beide.
  await maxAnruf.click('#verlassen')
  await maxAnruf.getByText('Das Gespräch ist beendet.').waitFor()
  // Der Videodienst meldet Kims Seite den geschlossenen Raum. Den Grund fragt sie bei MITTE ab.
  await kimsAnruf.evaluate(()=>window.testRaum.ereignisse.Disconnected(5))
  await kimsAnruf.getByText('Das Gespräch ist beendet.').waitFor()
  await Promise.all([maxAnruf.close(),kimsAnruf.close()])

  // Ablehnen mit der Tastatur auf einem schmalen Bildschirm.
  await max.setViewportSize({width:375,height:667})
  kimsAnruf=await anrufen(kim)
  await max.waitForSelector(karte)
  if (process.env.MITTE_BILDER) await max.screenshot({path:process.env.MITTE_BILDER+'/anruf-schmal.png'})
  const rahmen=await max.locator(karte).boundingBox()
  assert.ok(rahmen.x>=0 && rahmen.x+rahmen.width<=375 && rahmen.y>=0)
  await max.locator(karte+' .ablehnen').focus()
  await max.keyboard.press('Enter')
  await kimsAnruf.getByText('Anruf abgelehnt').waitFor()
  await kimsAnruf.close()
  assert.equal(await max.locator(karte).count(),0)

  // Verpasst: Kim legt vorher auf. Der Hinweis bietet den Rückruf an und verschwindet in allen Tabs.
  kimsAnruf=await anrufen(kim)
  await max.waitForSelector(karte+' .ablehnen')
  await kimsAnruf.click('#verlassen')
  await max.locator(karte).getByText('Verpasster Anruf').waitFor()
  await zweiterTab.locator(karte).getByText('Verpasster Anruf').waitFor()
  await kimsAnruf.close()
  const [rueckruf]=await Promise.all([max.waitForEvent('popup'),max.click(karte+' .primaer')])
  await zweiterTab.waitForSelector(karte,{state:'detached'})
  await kim.waitForSelector(karte)
  assert.match(await kim.innerText(karte),/Max Beispiel/)
  await kim.click(karte+' .ablehnen')
  await rueckruf.getByText('Anruf abgelehnt').waitFor()
  await rueckruf.close()

  // Nur der verpasste Anruf steht danach im Chat. Die angerufene Person kann von dort zurückrufen.
  const vermerk=max.locator('.nachricht .anrufvermerk')
  await vermerk.getByText('Verpasster Anruf').waitFor()
  assert.equal(await vermerk.count(),1)
  assert.equal(await max.locator('.nachricht [data-aktion=anrufen]').innerText(),'Zurückrufen')
  if (process.env.MITTE_BILDER) await max.screenshot({path:process.env.MITTE_BILDER+'/verpasst-chat.png'})
  await kim.evaluate(()=>navigieren('nachrichten'))
  await kim.locator('.gespraech').getByText('Anruf nicht angenommen').waitFor()
  await kim.evaluate(()=>navigieren(gemeinsam.direkt('Max Beispiel')))
  await kim.locator('.anrufvermerk').getByText('Anruf nicht angenommen').waitFor()
  assert.equal(await kim.locator('.nachricht [data-aktion=anrufen]').count(),0)

  // Die Online-Liste bietet beim Überfahren je Person eine Nachricht und einen Anruf an.
  await kim.hover('#anwesend')
  const online=kim.locator('.onlinefenster')
  const nachricht=online.getByRole('link',{name:'Nachricht an Max Beispiel'})
  const telefon=online.getByRole('button',{name:'Max Beispiel anrufen'})
  for (const taste of [nachricht,telefon]) {
    await taste.hover()
    const flaeche=await taste.boundingBox()
    const bild=await taste.locator('svg').boundingBox()
    assert.ok(Math.abs(bild.x+bild.width/2-flaeche.x-flaeche.width/2)<=0.5,'Symbol waagerecht zentriert')
    assert.ok(Math.abs(bild.y+bild.height/2-flaeche.y-flaeche.height/2)<=0.5,'Symbol senkrecht zentriert')
  }
  assert.equal(await online.getByRole('button',{name:'Kim Beispiel anrufen'}).count(),0)
  if (process.env.MITTE_BILDER) await kim.screenshot({path:process.env.MITTE_BILDER+'/online-anruf.png'})
  const [ausListe]=await Promise.all([kim.waitForEvent('popup'),telefon.click()])
  await max.click(karte+' .ablehnen')
  await ausListe.getByText('Anruf abgelehnt').waitFor()
  await online.waitFor({state:'detached'})

  // Lehnt Max ab, bevor Kims Seite beigetreten ist, nennt sie den Grund statt eines Verbindungsfehlers.
  await kim.context().route('**/einlass',async r=>{
    await Promise.all([max.waitForResponse(a=>a.url().endsWith('/beenden')),max.click(karte+' .ablehnen')])
    await r.continue()
  },{times:1})
  const [frueh]=await Promise.all([kim.waitForEvent('popup'),kim.click('main [data-aktion=anrufen]')])
  await frueh.getByText('Anruf abgelehnt').waitFor()

  assert.deepEqual(fehler,[])
  console.log('Direkte Anrufe mit Klingeln, Annehmen, Ablehnen, Besetzt und Rückruf in Chrome geprüft.')
} finally {
  vorschau.kill()
  await browser?.close()
}
