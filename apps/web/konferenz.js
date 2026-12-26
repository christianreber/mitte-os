;(async()=>{
  const holen=id=>document.getElementById(id)
  const id=location.pathname.split('/').at(-1)
  const headers={'X-Mitte-Profil':document.body.dataset.konto}
  const pfad='/api/termine/'+id
  const melden=s=>{holen('status').textContent=s}
  const beitreten=holen('beitreten')
  const laden=async()=>{
    const r=await fetch(pfad,{headers})
    if (!r.ok) throw new Error()
    return r.json()
  }
  let termin
  try { termin=await laden() } catch { return melden('Der Termin ist nicht verfügbar.') }
  holen('zurueck').href='/os/termine/'+termin.id
  document.querySelector('h1').textContent=termin.titel
  if (termin.abgesagt) return melden('Dieser Termin wurde abgesagt.')
  if (!window.LivekitClient) return melden('Der Videodienst konnte nicht geladen werden.')
  const {Room,RoomEvent,Track}=window.LivekitClient
  const raum=new Room({adaptiveStream:true,dynacast:true})
  const ich=raum.localParticipant
  const runde=holen('runde')
  const kacheln=new Map(),spuren=new Map()
  let fokus=null,seite=0,ersatz=null
  function anordnen() {
    const quer=innerWidth>innerHeight
    const andere=[...kacheln.values()].filter(k=>k!==fokus)
    const proSeite=fokus?(quer?Math.max(1,Math.min(4,Math.floor(runde.clientHeight/130))):innerWidth<500?2:3):
      (innerWidth<680 || innerHeight<500?4:9)
    const seiten=Math.max(1,Math.ceil(andere.length/proSeite))
    seite=Math.max(0,Math.min(seite,seiten-1))
    const sichtbar=andere.slice(seite*proSeite,(seite+1)*proSeite)
    holen('seiten').hidden=seiten===1
    holen('seiten').querySelector('span').textContent=(seite+1)+' von '+seiten
    holen('vorher').disabled=seite===0
    holen('nachher').disabled=seite>=seiten-1
    runde.classList.toggle('fokus',!!fokus && sichtbar.length>0)
    const n=sichtbar.length
    const spalten=n<2?1:n===2?(quer?2:1):n<=4?2:quer?3:n<=6?2:3
    runde.style.setProperty('--spalten',fokus?1:spalten)
    runde.style.setProperty('--anzahl',Math.max(1,n))
    for (const k of kacheln.values()) {
      const gross=k===fokus
      k.hidden=!gross && !sichtbar.includes(k)
      k.classList.toggle('gross',gross)
      const taste=k.querySelector('[data-fokus]')
      taste.hidden=kacheln.size<2
      taste.setAttribute('aria-pressed',String(gross))
      benennen(taste,gross?'Galerie anzeigen':'In den Fokus nehmen',k)
    }
  }
  holen('vorher').onclick=()=>{seite--;anordnen()}
  holen('nachher').onclick=()=>{seite++;anordnen()}
  addEventListener('resize',anordnen)
  function benennen(taste,titel,k) {
    taste.title=titel
    taste.setAttribute('aria-label',titel+' · '+k.getAttribute('aria-label'))
  }
  function vollbildAktualisieren() {
    for (const k of kacheln.values()) {
      const voll=k===document.fullscreenElement || k===ersatz
      k.classList.toggle('fuellend',k===ersatz)
      const taste=k.querySelector('[data-vollbild]')
      taste.setAttribute('aria-pressed',String(voll))
      benennen(taste,voll?'Vollbild verlassen':'Vollbild',k)
    }
  }
  document.addEventListener('fullscreenchange',vollbildAktualisieren)
  addEventListener('keydown',e=>{
    if (e.key==='Escape' && ersatz) {ersatz=null;vollbildAktualisieren()}
  })
  async function vollbild(k) {
    if (ersatz) ersatz=null
    else if (document.fullscreenElement) await document.exitFullscreen().catch(()=>{})
    else {
      try { await k.requestFullscreen() }
      catch { if (k.isConnected) ersatz=k }
    }
    vollbildAktualisieren()
  }
  const symbol=pfad=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${pfad}"/></svg>`
  function kachel(p,freigabe=false) {
    const id=(freigabe?'bildschirm:':'kamera:')+p.identity
    if (kacheln.has(id)) return kacheln.get(id)
    const k=document.createElement('section')
    const name=p.name||'Mitglied'
    k.className=freigabe?'kachel freigabe':'kachel'
    k.innerHTML=`<span class="initialen" aria-hidden="true"></span><footer><span></span></footer>
      <div class="aktionen"><button data-fokus>${symbol('M4 5h16v14H4z M14 5v14 M14 12h6')}</button>
      <button data-vollbild>${symbol('M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5')}</button></div>`
    k.querySelector('.initialen').textContent=name.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase()
    const label=(freigabe?'Bildschirm · ':'')+name+(p===ich?' (du)':'')
    k.querySelector('footer span').textContent=label
    k.setAttribute('aria-label',label)
    k.querySelector('[data-fokus]').onclick=()=>{fokus=fokus===k?null:k;seite=0;anordnen()}
    k.querySelector('[data-vollbild]').onclick=()=>vollbild(k)
    k.ondblclick=e=>{if (!e.target.closest('button')) void vollbild(k)}
    kacheln.set(id,k)
    runde.append(k)
    if (freigabe) {fokus=k;seite=0}
    anordnen()
    vollbildAktualisieren()
    return k
  }
  function person(p) { kachel(p) }
  function loeschen(k) {
    if (!k) return
    if (ersatz===k) ersatz=null
    for (const [id,el] of kacheln) if (el===k) kacheln.delete(id)
    k.remove()
    if (fokus===k) fokus=[...kacheln.values()].find(el=>el.classList.contains('freigabe'))??null
    anordnen()
  }
  function zeigen(spur,p) {
    if (!spur || ende || spuren.has(spur) || p===ich && spur.kind===Track.Kind.Audio) return
    const medium=spur.attach()
    if (p===ich) medium.muted=true
    const bildschirm=spur.source===Track.Source.ScreenShare
    const feld=spur.kind===Track.Kind.Audio?holen('audio'):kachel(p,bildschirm)
    medium.playsInline=true
    if (feld!==holen('audio')) medium.hidden=!!spur.isMuted
    feld.prepend(medium)
    spuren.set(spur,{p,medium,feld,bildschirm})
  }
  function entfernen(spur) {
    const eintrag=spuren.get(spur)
    if (!eintrag) return
    spuren.delete(spur)
    spur.detach(eintrag.medium)
    eintrag.medium.remove()
    if (eintrag.bildschirm && !eintrag.feld.querySelector('video')) loeschen(eintrag.feld)
  }
  function weg(p) {
    for (const [spur,info] of spuren) if (info.p===p) entfernen(spur)
    loeschen(kacheln.get('kamera:'+p.identity))
  }
  function stumm(info) {
    const medium=spuren.get(info.track)?.medium
    if (medium?.tagName==='VIDEO') medium.hidden=info.isMuted
    beschriften()
  }
  function beschriften() {
    for (const [id,aktiv] of [['mikrofon',ich.isMicrophoneEnabled],['kamera',ich.isCameraEnabled],['teilen',ich.isScreenShareEnabled]]) {
      holen(id).setAttribute('aria-pressed',String(aktiv))
    }
    holen('mikrofon').textContent=ich.isMicrophoneEnabled?'Stummschalten':'Mikrofon an'
    holen('kamera').textContent=ich.isCameraEnabled?'Kamera aus':'Kamera an'
    holen('teilen').textContent=ich.isScreenShareEnabled?'Freigabe beenden':'Bildschirm teilen'
  }
  let ende=false
  function beenden(meldung) {
    if (ende) return
    ende=true
    raum.disconnect()
    for (const spur of spuren.keys()) entfernen(spur)
    runde.replaceChildren()
    kacheln.clear()
    fokus=ersatz=null
    holen('seiten').hidden=true
    holen('werkzeuge').hidden=holen('ton').hidden=beitreten.hidden=true
    melden(meldung)
  }
  raum.on(RoomEvent.ParticipantConnected,person)
    .on(RoomEvent.ParticipantDisconnected,weg)
    .on(RoomEvent.TrackMuted,stumm)
    .on(RoomEvent.TrackUnmuted,stumm)
    .on(RoomEvent.TrackSubscribed,(spur,info,p)=>zeigen(spur,p))
    .on(RoomEvent.TrackUnsubscribed,entfernen)
    .on(RoomEvent.LocalTrackPublished,info=>{zeigen(info.track,ich);beschriften()})
    .on(RoomEvent.LocalTrackUnpublished,info=>{entfernen(info.track);beschriften()})
    .on(RoomEvent.AudioPlaybackStatusChanged,()=>{holen('ton').hidden=raum.canPlaybackAudio})
    .on(RoomEvent.Reconnecting,()=>melden('Die Verbindung wird wiederhergestellt …'))
    .on(RoomEvent.Reconnected,()=>melden('Wieder verbunden'))
    .on(RoomEvent.Disconnected,()=>beenden('Verbindung beendet. Über den Termin kannst du erneut beitreten.'))
  holen('ton').onclick=()=>raum.startAudio()
  holen('verlassen').onclick=()=>beenden('Du hast den Raum verlassen.')
  addEventListener('pagehide',()=>beenden('Du hast den Raum verlassen.'))
  for (const [id,umschalten] of [
    ['mikrofon',()=>ich.setMicrophoneEnabled(!ich.isMicrophoneEnabled)],
    ['kamera',()=>ich.setCameraEnabled(!ich.isCameraEnabled)],
    ['teilen',()=>ich.setScreenShareEnabled(!ich.isScreenShareEnabled)]
  ]) {
    const taste=holen(id)
    taste.onclick=async()=>{
      taste.disabled=true
      try { await umschalten(); beschriften(); melden('Verbunden') }
      catch { melden('Freigabe abgebrochen oder nicht möglich. Prüfe die Berechtigungen im Browser.') }
      finally { taste.disabled=false }
    }
  }
  const beginn=termin.zeit-15*60000
  const schluss=termin.zeit+(termin.dauer+15)*60000
  function bereit() {
    if (ende) return
    if (Date.now()>=schluss) return beenden('Der Termin ist vorbei.')
    if (Date.now()<beginn) {
      melden('Einlass ab '+new Date(beginn).toLocaleString('de-DE'))
      setTimeout(bereit,Math.min(60000,beginn-Date.now()))
      return
    }
    melden('Mikrofon und Kamera bleiben zunächst aus. Die anderen sehen deinen Namen.')
    beitreten.hidden=false
  }
  beitreten.onclick=async()=>{
    beitreten.disabled=true
    melden('Verbindung wird aufgebaut …')
    try {
      const r=await fetch(pfad+'/einlass',{method:'POST',headers})
      if (!r.ok) throw new Error()
      const {url,token}=await r.json()
      await raum.connect(url,token)
      if (ende) return raum.disconnect()
      person(ich)
      raum.remoteParticipants.forEach(person)
      beitreten.hidden=true
      holen('werkzeuge').hidden=false
      beschriften()
      anordnen()
      holen('teilen').hidden=!navigator.mediaDevices?.getDisplayMedia
      melden('Verbunden · '+(url.startsWith('ws:')?'Lokaler Test':'LiveKit Cloud'))
      async function gueltig() {
        if (ende) return
        try {
          const t=await laden()
          if (t.folge!==termin.folge || t.abgesagt || Date.now()>=schluss) return beenden('Der Termin wurde geändert oder ist beendet.')
        } catch { return beenden('Der Zugang lässt sich nicht mehr bestätigen.') }
        setTimeout(gueltig,15000)
      }
      gueltig()
    } catch {
      melden('Verbindung fehlgeschlagen. Prüfe den Termin und versuche es erneut.')
      beitreten.disabled=false
    }
  }
  bereit()
})()
