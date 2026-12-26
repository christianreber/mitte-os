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
  const bereiche=new Map()
  function person(p) {
    if (!bereiche.has(p.identity)) {
      const kachel=document.createElement('section')
      const name=document.createElement('span')
      name.textContent=(p.name||'Mitglied')+(p===ich?' (du)':'')
      kachel.append(name)
      holen('runde').append(kachel)
      bereiche.set(p.identity,kachel)
    }
    return bereiche.get(p.identity)
  }
  function zeigen(spur,p) {
    if (!spur || p===ich && spur.kind===Track.Kind.Audio) return
    const medium=spur.attach()
    if (p===ich) medium.muted=true
    person(p).prepend(medium)
  }
  const entfernen=spur=>spur?.detach().forEach(e=>e.remove())
  function beschriften() {
    holen('mikrofon').textContent=ich.isMicrophoneEnabled?'Stummschalten':'Mikrofon an'
    holen('kamera').textContent=ich.isCameraEnabled?'Kamera aus':'Kamera an'
    holen('teilen').textContent=ich.isScreenShareEnabled?'Freigabe beenden':'Bildschirm teilen'
  }
  let ende=false
  function beenden(meldung) {
    if (ende) return
    ende=true
    raum.disconnect()
    holen('runde').replaceChildren()
    bereiche.clear()
    holen('werkzeuge').hidden=holen('ton').hidden=beitreten.hidden=true
    melden(meldung)
  }
  raum.on(RoomEvent.ParticipantConnected,person)
    .on(RoomEvent.ParticipantDisconnected,p=>{bereiche.get(p.identity)?.remove();bereiche.delete(p.identity)})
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
