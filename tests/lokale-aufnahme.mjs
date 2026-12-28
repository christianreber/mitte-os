// Nur für die lokale Vorschau. Chrome empfängt die im Raum veröffentlichten Spuren.
// Der Aufnahmedienst von LiveKit Cloud und der externe Speicher bleiben unbenutzt.
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'
import {AccessToken} from 'livekit-server-sdk'
import {aufnahmedienst} from '../apps/staging/aufnahmespeicher.mjs'
import {testaufnahme} from './testaufnahme.mjs'

export async function lokaleAufnahme(video) {
  if (!video?.lokal || !/^ws:\/\/127\.0\.0\.1:\d+$/.test(video.url)) throw Error('Für Aufnahmen ist lokales LiveKit erforderlich.')
  const {anwesende,melden}=aufnahmedienst(video,{})
  const {speicher,dateien}=testaufnahme()
  const offen=new Map()
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']})
  const skript=fileURLToPath(new URL('../node_modules/livekit-client/dist/livekit-client.umd.js',import.meta.url))
  async function starten(raum,datei) {
    const id=randomUUID()
    const karte=new AccessToken(video.key,video.secret,{identity:'vorschau-'+id,ttl:60})
    karte.addGrant({room:raum,roomJoin:true,canSubscribe:true,canPublish:false,canPublishData:false,recorder:true,hidden:true})
    const seite=await browser.newPage()
    const vorgang={raum,seite}
    try {
      // Eigener lokaler Ursprung ohne Anmeldedaten oder Zugriff auf Kamera und Mikrofon.
      const ursprung=video.url.replace(/^ws:/,'http:')+'/'
      const antwort=await seite.goto(ursprung)
      if (seite.url()!==ursprung || await antwort.text()!=='OK') throw Error('Lokales LiveKit nicht erreichbar.')
      await seite.addScriptTag({path:skript})
      const teile=[]
      await seite.exposeFunction('ablegen',teil=>{teile.push(Buffer.from(teil,'base64'))})
      await seite.exposeFunction('abschliessen',dauer=>{
        if (dauer && teile.length) {
          const inhalt=Buffer.concat(teile)
          dateien.set(datei,inhalt)
          vorgang.datei={dauer,groesse:inhalt.length}
        }
        vorgang.beendet=true
      })
      await seite.evaluate(aufzeichnen,{url:video.url,token:await karte.toJwt()})
      offen.set(id,vorgang)
      return {id,laeuft:true}
    } catch (fehler) {
      await seite.close()
      throw fehler
    }
  }
  async function beenden(id) {
    const v=offen.get(id)
    if (v && !v.beendet && !v.seite.isClosed()) await v.seite.evaluate(()=>window.anhalten())
  }
  async function stand(id) {
    const v=offen.get(id)
    if (!v) return {beendet:true}
    if (!v.beendet && !v.seite.isClosed()) return {beendet:false}
    await v.seite.close()
    offen.delete(id)
    return {beendet:true,datei:v.datei}
  }
  const offene=async raum=>[...offen].filter(([,v])=>v.raum===raum && !v.beendet).map(([id])=>id)
  return {dienst:{anwesende,melden,starten,beenden,stand,offene},speicher,dateien,vorgaenge:offen,schliessen:()=>browser.close()}
}

// Läuft in einem eigenen Browserfenster. Auch später eingeschaltete Geräte und
// Bildschirmfreigaben fließen in dieselbe MP4-Datei ein.
async function aufzeichnen({url,token}) {
  const {Room,RoomEvent,Track}=window.LivekitClient
  const raum=new Room()
  const ton=new AudioContext({sampleRate:48_000}),mischung=ton.createMediaStreamDestination()
  // Auch ohne Mikrofon muss die Tonspur ab dem ersten Bild laufen.
  const stille=ton.createConstantSource()
  stille.offset.value=0
  stille.connect(mischung)
  stille.start()
  const flaeche=document.createElement('canvas'),pinsel=flaeche.getContext('2d')
  flaeche.width=1280
  flaeche.height=720
  const bildrate=30
  // Ein Takt für Zeichnen und Aufnehmen, auch beim Wechsel der Freigabe.
  const strom=flaeche.captureStream(0)
  const [bildspur]=strom.getVideoTracks()
  strom.addTrack(mischung.stream.getAudioTracks()[0])
  const recorder=new MediaRecorder(strom,{mimeType:'video/mp4;codecs=avc1.42E01E,mp4a.40.2',videoBitsPerSecond:1200000})
  const bilder=new Map(),toene=new Map()
  let empfangen=false,rueckkehr
  // Für kleine Kacheln nur die benötigte Bildgröße anfordern. Bei einem
  // schnellen Wechsel der Freigabe nicht kurz auf das volle Bild umschalten.
  function bildgroesse() {
    clearTimeout(rueckkehr)
    if (!bilder.size) return
    const spalten=Math.ceil(Math.sqrt(bilder.size))
    const groesse={width:Math.ceil(flaeche.width/spalten),height:Math.ceil(flaeche.height/spalten)}
    function anfordern() {
      for (const {info} of bilder.values()) info.setVideoDimensions(groesse)
    }
    if (bilder.size===1) rueckkehr=setTimeout(anfordern,1500)
    else anfordern()
  }
  raum.on(RoomEvent.TrackSubscribed,(spur,info)=>{
    const element=spur.attach()
    element.muted=true
    document.body.append(element)
    void element.play().catch(()=>{})
    if (spur.kind===Track.Kind.Video) {
      bilder.set(spur,{element,info})
      bildgroesse()
    } else {
      const quelle=ton.createMediaStreamSource(new MediaStream([spur.mediaStreamTrack]))
      quelle.connect(mischung)
      toene.set(spur,quelle)
    }
  }).on(RoomEvent.TrackUnsubscribed,spur=>{
    toene.get(spur)?.disconnect()
    toene.delete(spur)
    if (bilder.delete(spur)) bildgroesse()
    for (const element of spur.detach()) element.remove()
  })
  function zeichnen() {
    const aktiv=spur=>!spur.isMuted && !spur.mediaStreamTrack.muted
    const sichtbar=[]
    for (const [spur,{element}] of bilder) {
      if (aktiv(spur) && element.readyState>=2) sichtbar.push(element)
    }
    empfangen ||= sichtbar.length>0 || [...toene.keys()].some(aktiv)
    pinsel.fillStyle='#181818'
    pinsel.fillRect(0,0,1280,720)
    const spalten=Math.ceil(Math.sqrt(sichtbar.length))
    for (const [i,bild] of sichtbar.entries()) {
      const w=1280/spalten,h=720/Math.ceil(sichtbar.length/spalten)
      const faktor=Math.min(w/bild.videoWidth,h/bild.videoHeight)
      const breite=bild.videoWidth*faktor,hoehe=bild.videoHeight*faktor
      pinsel.drawImage(bild,i%spalten*w+(w-breite)/2,Math.floor(i/spalten)*h+(h-hoehe)/2,breite,hoehe)
    }
    bildspur.requestFrame()
  }
  await ton.resume()
  await raum.connect(url,token)
  const beginn=performance.now()
  let sichern=Promise.resolve()
  recorder.ondataavailable=({data})=>{
    if (data.size) sichern=sichern.then(async()=>window.ablegen(new Uint8Array(await data.arrayBuffer()).toBase64()))
  }
  recorder.onerror=()=>{empfangen=false}
  recorder.onstop=async()=>{
    clearInterval(uhr)
    clearTimeout(rueckkehr)
    const dauer=Math.max(1,Math.round((performance.now()-beginn)/1000))
    try {
      await raum.disconnect()
      await ton.close()
      await sichern
    } catch { empfangen=false }
    await window.abschliessen(empfangen?dauer:0)
  }
  window.anhalten=()=>{if (recorder.state==='recording') recorder.stop()}
  raum.on(RoomEvent.ParticipantDisconnected,()=>{
    if (!raum.remoteParticipants.size) window.anhalten()
  }).on(RoomEvent.Disconnected,window.anhalten)
  const uhr=setInterval(zeichnen,1000/bildrate)
  recorder.start(1000)
  zeichnen()
  if (!raum.remoteParticipants.size) window.anhalten()
}
