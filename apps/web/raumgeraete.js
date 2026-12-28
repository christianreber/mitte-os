export function raumgeraete(raum) {
  const {RoomEvent,Track}=window.LivekitClient
  const holen=id=>document.getElementById(id)
  const felder=['audioinput','audiooutput','videoinput'].map(holen)
  const fehler=holen('geraetefehler'),rauschen=holen('rauschen')
  const ausgang=typeof HTMLMediaElement.prototype.setSinkId==='function'
  const unscharf=holen('unscharf'),kontrolle=holen('kontrolle')
  const zugriff=[holen('tonzugriff'),holen('bildzugriff')]
  const spur=art=>raum.localParticipant.getTrackPublication(art)?.track
  let stand=0,wechsel=false

  // Auflisten fordert keinen Zugriff an. Auch bei der Auswahl bleiben stumme Geräte stumm.
  async function laden() {
    const nr=++stand
    if (holen('auswahl').hidden || holen('bereich').hidden) {
      kontrolle.srcObject=null
      return
    }
    if (wechsel) return
    let liste
    try {
      liste=await navigator.mediaDevices.enumerateDevices()
    } catch {
      fehler.textContent='Die Geräteliste konnte nicht geladen werden.'
      return
    }
    if (stand!==nr || wechsel) return
    const kamera=raum.localParticipant.isCameraEnabled && spur(Track.Source.Camera)?.mediaStreamTrack
    kontrolle.hidden=!kamera
    if (!kamera) kontrolle.srcObject=null
    else if (kontrolle.srcObject?.getVideoTracks()[0]!==kamera) kontrolle.srcObject=new MediaStream([kamera])
    for (const feld of felder) {
      const art=feld.id
      const ausgabe=art==='audiooutput'
      const geraete=liste.filter(d=>d.kind===art && d.deviceId && (!ausgabe || ausgang))
      feld.replaceChildren(...geraete.map((d,i)=>new Option(d.label||'Gerät '+(i+1),d.deviceId)))
      if (!geraete.length) {
        feld.add(new Option(ausgabe?'Systemeinstellung':'Standardgerät',''))
      }
      if (!ausgabe) {
        const taste=art==='audioinput'?zugriff[0]:zugriff[1]
        taste.hidden=geraete.length>0
        taste.disabled=false
        feld.parentElement.hidden=!taste.hidden
      }
      const aktiv=raum.getActiveDevice(art)
      if (geraete.some(d=>d.deviceId===aktiv)) feld.value=aktiv
      feld.disabled=!geraete.length
    }
    holen('rechte').textContent=[
      zugriff.some(t=>!t.hidden)?'Zur Erkennung greift MITTE Video kurz auf das Gerät zu. Die anderen hören und sehen davon nichts.':'',
      !ausgang?'Die Tonausgabe wählst du in den Systemeinstellungen.':''
    ].filter(Boolean).join(' ')
    const wert=spur(Track.Source.Microphone)?.mediaStreamTrack.getSettings().noiseSuppression
    holen('filter').hidden=typeof wert!=='boolean' || !raum.localParticipant.isMicrophoneEnabled
    rauschen.checked=!!wert
    const weich=kamera?kamera.getCapabilities?.().backgroundBlur:null
    holen('weich').hidden=!Array.isArray(weich) || !weich.includes(true) || !weich.includes(false)
    unscharf.checked=!!kamera && !!kamera.getSettings().backgroundBlur
    rauschen.disabled=unscharf.disabled=false
  }
  async function aendern(aktion) {
    wechsel=true
    fehler.textContent=''
    for (const feld of [...felder,...zugriff,rauschen,unscharf]) feld.disabled=true
    try {
      await aktion()
    } catch {
      fehler.textContent='Wechsel fehlgeschlagen. Prüfe das Gerät und die Zugriffsrechte.'
    } finally {
      wechsel=false
      await laden()
    }
  }
  for (const feld of felder) feld.onchange=()=>aendern(async()=>{
    if (!await raum.switchActiveDevice(feld.id,feld.value)) throw new Error()
  })
  for (const taste of zugriff) taste.onclick=()=>aendern(async()=>{
    // Diese kurzen lokalen Spuren werden nie an LiveKit übergeben.
    const strom=await navigator.mediaDevices.getUserMedia({audio:taste===zugriff[0],video:taste===zugriff[1]})
    for (const s of strom.getTracks()) s.stop()
  })
  rauschen.onchange=()=>aendern(async()=>{
    // Manche Browser übernehmen den Filter erst beim Öffnen des Mikrofons.
    const ton=spur(Track.Source.Microphone)
    await ton.restartTrack({...ton.constraints,noiseSuppression:rauschen.checked})
    if (ton.mediaStreamTrack.getSettings().noiseSuppression!==rauschen.checked) throw new Error()
  })
  unscharf.onchange=()=>aendern(async()=>{
    const bild=spur(Track.Source.Camera).mediaStreamTrack
    await bild.applyConstraints({...bild.getConstraints(),backgroundBlur:unscharf.checked})
    if (bild.getSettings().backgroundBlur!==unscharf.checked) throw new Error()
  })
  raum.on(RoomEvent.MediaDevicesChanged,laden).on(RoomEvent.ActiveDeviceChanged,laden)
  return laden
}
