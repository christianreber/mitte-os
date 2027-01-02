export function roomDevices(room) {
  const {RoomEvent,Track}=window.LivekitClient
  const fetchData=id=>document.getElementById(id)
  const fields=['audioinput','audiooutput','videoinput'].map(fetchData)
  const error=fetchData('geraetefehler'),noise=fetchData('rauschen')
  const exit=typeof HTMLMediaElement.prototype.setSinkId==='function'
  const fuzzy=fetchData('unscharf'),control=fetchData('kontrolle')
  const access=[fetchData('tonzugriff'),fetchData('bildzugriff')]
  const track=kind=>room.localParticipant.getTrackPublication(kind)?.track
  let state=0,change=false

  // Listing requests no access. Muted devices also stay muted during selection.
  async function load() {
    const nr=++state
    if (fetchData('auswahl').hidden || fetchData('bereich').hidden) {
      control.srcObject=null
      return
    }
    if (change) return
    let list
    try {
      list=await navigator.mediaDevices.enumerateDevices()
    } catch {
      error.textContent='Die Geräteliste konnte nicht geladen werden.'
      return
    }
    if (state!==nr || change) return
    const camera=room.localParticipant.isCameraEnabled && track(Track.Source.Camera)?.mediaStreamTrack
    control.hidden=!camera
    if (!camera) control.srcObject=null
    else if (control.srcObject?.getVideoTracks()[0]!==camera) control.srcObject=new MediaStream([camera])
    for (const field of fields) {
      const kind=field.id
      const output=kind==='audiooutput'
      const devices=list.filter(d=>d.kind===kind && d.deviceId && (!output || exit))
      field.replaceChildren(...devices.map((d,i)=>new Option(d.label||'Gerät '+(i+1),d.deviceId)))
      if (!devices.length) {
        field.add(new Option(output?'Systemeinstellung':'Standardgerät',''))
      }
      if (!output) {
        const button=kind==='audioinput'?access[0]:access[1]
        button.hidden=devices.length>0
        button.disabled=false
        field.parentElement.hidden=!button.hidden
      }
      const active=room.getActiveDevice(kind)
      if (devices.some(d=>d.deviceId===active)) field.value=active
      field.disabled=!devices.length
    }
    fetchData('rechte').textContent=[
      access.some(t=>!t.hidden)?'Zur Erkennung greift MITTE Video kurz auf das Gerät zu. Die anderen hören und sehen davon nichts.':'',
      !exit?'Die Tonausgabe wählst du in den Systemeinstellungen.':''
    ].filter(Boolean).join(' ')
    const value=track(Track.Source.Microphone)?.mediaStreamTrack.getSettings().noiseSuppression
    fetchData('filter').hidden=typeof value!=='boolean' || !room.localParticipant.isMicrophoneEnabled
    noise.checked=!!value
    const soft=camera?camera.getCapabilities?.().backgroundBlur:null
    fetchData('weich').hidden=!Array.isArray(soft) || !soft.includes(true) || !soft.includes(false)
    fuzzy.checked=!!camera && !!camera.getSettings().backgroundBlur
    noise.disabled=fuzzy.disabled=false
  }
  async function modify(action) {
    change=true
    error.textContent=''
    for (const field of [...fields,...access,noise,fuzzy]) field.disabled=true
    try {
      await action()
    } catch {
      error.textContent='Wechsel fehlgeschlagen. Prüfe das Gerät und die Zugriffsrechte.'
    } finally {
      change=false
      await load()
    }
  }
  for (const field of fields) field.onchange=()=>modify(async()=>{
    if (!await room.switchActiveDevice(field.id,field.value)) throw new Error()
  })
  for (const button of access) button.onclick=()=>modify(async()=>{
    // These short local tracks are never passed to LiveKit.
    const stream=await navigator.mediaDevices.getUserMedia({audio:button===access[0],video:button===access[1]})
    for (const s of stream.getTracks()) s.stop()
  })
  noise.onchange=()=>modify(async()=>{
    // Some browsers apply the filter only when the microphone is opened.
    const sound=track(Track.Source.Microphone)
    await sound.restartTrack({...sound.constraints,noiseSuppression:noise.checked})
    if (sound.mediaStreamTrack.getSettings().noiseSuppression!==noise.checked) throw new Error()
  })
  fuzzy.onchange=()=>modify(async()=>{
    const image=track(Track.Source.Camera).mediaStreamTrack
    await image.applyConstraints({...image.getConstraints(),backgroundBlur:fuzzy.checked})
    if (image.getSettings().backgroundBlur!==fuzzy.checked) throw new Error()
  })
  room.on(RoomEvent.MediaDevicesChanged,load).on(RoomEvent.ActiveDeviceChanged,load)
  return load
}
