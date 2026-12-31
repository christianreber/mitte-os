// Direct calls between two invented members in Chrome. Ringing, answering and hanging up go
// through the real local service. Only the connection to the video service is replaced.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const file=fileURLToPath(new URL('roadmap-preview.mjs',import.meta.url))
const preview=spawn(process.execPath,[file,'0','--umfragen'],{
  env:{...process.env,LIVEKIT_URL:'ws://127.0.0.1:57999',LIVEKIT_API_KEY:'test',LIVEKIT_API_SECRET:'x'.repeat(32)},
  stdio:['ignore','pipe','inherit']
})
const videoService=`
  class Room {
    localParticipant={identity:'ich',name:'Ich',trackPublications:new Map(),getTrackPublication:()=>null,
      publishTrack:async()=>{},setMicrophoneEnabled:async an=>{this.localParticipant.isMicrophoneEnabled=an},setCameraEnabled:async()=>{}}
    remoteParticipants=new Map()
    events={}
    canPlaybackAudio=true
    on(name,f){this.events[name]=f;return this}
    getActiveDevice(){}
    async switchActiveDevice(){return true}
    registerTextStreamHandler(){}
    unregisterTextStreamHandler(){}
    async connect(){window.testRoom=this}
    async disconnect(){this.disconnected=true}
    join(account,name){
      const p={identity:'mitglied-'+account,name,trackPublications:new Map(),getTrackPublication:()=>null}
      this.remoteParticipants.set(p.identity,p)
      this.events.ParticipantConnected(p)
    }
  }
  const createLocalTracks=async()=>[{mediaStreamTrack:{getSettings:()=>({}),addEventListener(){}},kind:'audio',source:'mikrofon',
    attach:el=>el||document.createElement('audio'),detach(){},stop(){}}]
  window.LivekitClient={Room,createLocalTracks,DisconnectReason:{DUPLICATE_IDENTITY:2,ROOM_DELETED:5},RoomEvent:new Proxy({},{get:(_,name)=>name}),
    Track:{Kind:{Audio:'audio'},Source:{ScreenShare:'teilen',Microphone:'mikrofon',Camera:'kamera'}}}
`
let browser
try {
  const [line]=await Promise.race([once(preview.stdout,'data'),once(preview,'exit').then(()=>{throw Error('Vorschau beendet')})])
  const base=new URL(line.toString().split('\n')[0]).origin
  assert.ok(base.startsWith('http://127.0.0.1:'))
  browser=await chromium.launch({channel:'chrome',headless:true})
  const error=[]
  async function signIn(who) {
    const context=await browser.newContext({viewport:{width:1200,height:800}})
    context.setDefaultTimeout(8000)
    context.on('page',page=>page.on('pageerror',e=>error.push(e.message)))
    await context.route('**/os/livekit.js',r=>r.fulfill({contentType:'text/javascript',body:videoService}))
    const p=await context.newPage()
    await p.goto(base+'/anmelden?weiter=/os/')
    await p.fill('[name=mail]',who+'@example.org')
    await p.fill('#passwort','Mitte-Roadmap-2026!')
    await p.click('button[type=submit]')
    await p.waitForSelector('#navigation nav')
    return p
  }
  const card='.anrufkarte'
  const kim=await signIn('kim'),max=await signIn('max')
  const secondTab=await max.context().newPage()
  await secondTab.goto(base+'/os/aufgaben')
  await kim.goto(base+'/os/nachrichten/mitglied-Max%20Beispiel')
  const call=async page=>{
    const [view]=await Promise.all([page.waitForEvent('popup'),page.click('main [data-aktion=anrufen]')])
    await view.waitForSelector('.klingelt')
    assert.equal(await view.locator('#anwesend').count(),0)
    return view
  }

  // Answer: it rings in every tab, even while Max is typing, and stops everywhere once picked up.
  await max.goto(base+'/os/nachrichten/mitglied-Kim%20Beispiel')
  await max.locator('main [contenteditable=true], main textarea').first().click()
  await max.keyboard.type('Ein angefangener Satz')
  let kimsCall=await call(kim)
  await max.waitForSelector(card)
  await secondTab.waitForSelector(card)
  assert.match(await max.innerText(card),/Kim Beispiel\s*ruft dich an/)
  assert.match(await max.title(),/Kim Beispiel ruft an/)
  await max.keyboard.type(' bleibt stehen')
  assert.equal(await max.evaluate(()=>document.activeElement.value??document.activeElement.textContent),'Ein angefangener Satz bleibt stehen')
  if (process.env.MITTE_BILDER) await max.screenshot({path:process.env.MITTE_BILDER+'/anruf-breit.png'})
  assert.ok(await max.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  const [maxCall]=await Promise.all([max.waitForEvent('popup'),max.click(card+' .primaer')])
  await maxCall.waitForSelector('#werkzeuge')
  assert.equal(await maxCall.locator('#anwesend').count(),0)
  await secondTab.waitForSelector(card,{state:'detached'})
  assert.doesNotMatch(await max.title(),/ruft an/)
  const maxNumber=await kim.getAttribute('main [data-aktion=anrufen]','data-wert')
  await kimsCall.evaluate(nr=>window.testRoom.join(nr,'Max Beispiel'),maxNumber)
  await kimsCall.getByText('Verbunden',{exact:true}).waitFor()
  assert.equal(await kimsCall.locator('.klingelt').count(),0)

  // A third person hears that the line is busy and stays in the workspace.
  const lea=await signIn('lea')
  await lea.goto(base+'/os/nachrichten/mitglied-Max%20Beispiel')
  await lea.click('main [data-aktion=anrufen]')
  await lea.getByText('Dieses Mitglied ist gerade in einem anderen Anruf.').waitFor()
  assert.equal(lea.context().pages().length,1)
  assert.equal(await lea.locator(card).count(),0)

  // Hanging up ends the conversation for both.
  await maxCall.click('#verlassen')
  await maxCall.getByText('Das Gespräch ist beendet.').waitFor()
  // The video service reports the closed room to Kim's side. That side asks MITTE for the
  // reason.
  await kimsCall.evaluate(()=>window.testRoom.events.Disconnected(5))
  await kimsCall.getByText('Das Gespräch ist beendet.').waitFor()
  await Promise.all([maxCall.close(),kimsCall.close()])

  // Decline with the keyboard on a narrow screen.
  await max.setViewportSize({width:375,height:667})
  kimsCall=await call(kim)
  await max.waitForSelector(card)
  if (process.env.MITTE_BILDER) await max.screenshot({path:process.env.MITTE_BILDER+'/anruf-schmal.png'})
  const frame=await max.locator(card).boundingBox()
  assert.ok(frame.x>=0 && frame.x+frame.width<=375 && frame.y>=0)
  await max.locator(card+' .ablehnen').focus()
  await max.keyboard.press('Enter')
  await kimsCall.getByText('Anruf abgelehnt').waitFor()
  await kimsCall.close()
  assert.equal(await max.locator(card).count(),0)

  // Missed: Kim hangs up first. The notice offers a callback and disappears in all tabs.
  kimsCall=await call(kim)
  await max.waitForSelector(card+' .ablehnen')
  await kimsCall.click('#verlassen')
  await max.locator(card).getByText('Verpasster Anruf').waitFor()
  await secondTab.locator(card).getByText('Verpasster Anruf').waitFor()
  await kimsCall.close()
  const [callback]=await Promise.all([max.waitForEvent('popup'),max.click(card+' .primaer')])
  await secondTab.waitForSelector(card,{state:'detached'})
  await kim.waitForSelector(card)
  assert.match(await kim.innerText(card),/Max Beispiel/)
  await kim.click(card+' .ablehnen')
  await callback.getByText('Anruf abgelehnt').waitFor()
  await callback.close()

  // Afterwards only the missed call is in the chat. The person who was called can call back from
  // there.
  const remark=max.locator('.nachricht .anrufvermerk')
  await remark.getByText('Verpasster Anruf').waitFor()
  assert.equal(await remark.count(),1)
  assert.equal(await max.locator('.nachricht [data-aktion=anrufen]').innerText(),'Zurückrufen')
  if (process.env.MITTE_BILDER) await max.screenshot({path:process.env.MITTE_BILDER+'/verpasst-chat.png'})
  await kim.evaluate(()=>navigate('nachrichten'))
  await kim.locator('.gespraech').getByText('Anruf nicht angenommen').waitFor()
  await kim.evaluate(()=>navigate(shared.direkt('Max Beispiel')))
  await kim.locator('.anrufvermerk').getByText('Anruf nicht angenommen').waitFor()
  assert.equal(await kim.locator('.nachricht [data-aktion=anrufen]').count(),0)

  // On hover, the online list offers a message and a call for each person.
  await kim.hover('#anwesend')
  const online=kim.locator('.onlinefenster')
  const message=online.getByRole('link',{name:'Nachricht an Max Beispiel'})
  const phone=online.getByRole('button',{name:'Max Beispiel anrufen'})
  for (const button of [message,phone]) {
    await button.hover()
    const surface=await button.boundingBox()
    const image=await button.locator('svg').boundingBox()
    assert.ok(Math.abs(image.x+image.width/2-surface.x-surface.width/2)<=0.5,'Symbol waagerecht zentriert')
    assert.ok(Math.abs(image.y+image.height/2-surface.y-surface.height/2)<=0.5,'Symbol senkrecht zentriert')
  }
  assert.equal(await online.getByRole('button',{name:'Kim Beispiel anrufen'}).count(),0)
  if (process.env.MITTE_BILDER) await kim.screenshot({path:process.env.MITTE_BILDER+'/online-anruf.png'})
  const [fromList]=await Promise.all([kim.waitForEvent('popup'),phone.click()])
  await max.click(card+' .ablehnen')
  await fromList.getByText('Anruf abgelehnt').waitFor()
  await online.waitFor({state:'detached'})

  // If Max declines before Kim's side has joined, it names the reason instead of a connection error.
  await kim.context().route('**/einlass',async r=>{
    await Promise.all([max.waitForResponse(a=>a.url().endsWith('/beenden')),max.click(card+' .ablehnen')])
    await r.continue()
  },{times:1})
  const [early]=await Promise.all([kim.waitForEvent('popup'),kim.click('main [data-aktion=anrufen]')])
  await early.getByText('Anruf abgelehnt').waitFor()

  assert.deepEqual(error,[])
  console.log('Direkte Anrufe mit Klingeln, Annehmen, Ablehnen, Besetzt und Rückruf in Chrome geprüft.')
} finally {
  preview.kill()
  await browser?.close()
}
