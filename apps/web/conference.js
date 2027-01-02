import {roomChat} from './room-chat.js'
import {roomDevices} from './room-devices.js'
import {roomRecording,guestRecordings} from './room-recording.js'

;(async()=>{
  const fetchData=id=>document.getElementById(id)
  const id=location.pathname.split('/').at(-1)
  const headers={'X-Mitte-Profil':document.body.dataset.konto}
  // A direct call has exactly two participants and neither an event nor
  // admission.
  const direct=document.body.dataset.anruf!==undefined
  const path=(direct?'/api/anrufe/':'/api/termine/')+id
  // Only clicking "Anrufen" or "Annehmen" skips the preview, not a copied link.
  const immediately=direct && location.hash==='#direkt'
  if (immediately) history.replaceState(null,'',location.pathname)
  const report=s=>{fetchData('status').textContent=s}
  const join=fetchData('beitreten')
  const account=Number(headers['X-Mitte-Profil'])
  const profiles=new Map(JSON.parse(decodeURIComponent(document.body.dataset.profile||'[]')).map(p=>[p.konto,p]))
  const guest=!profiles.has(account)
  const partner=direct?[...profiles.values()].find(p=>p.konto!==account)??{konto:0,name:'Mitglied'}:null
  let ownRequest
  async function receiver(action,request=ownRequest,signal,extra='') {
    const r=await fetch(path+'/wartebereich'+extra,{method:'POST',headers:{...headers,'Content-Type':'application/json'},
      body:JSON.stringify({aktion: action,anfrage: request}),keepalive:action==='zurueckziehen',signal})
    if (!r.ok) throw Object.assign(new Error(),{status:r.status})
    return r.json()
  }
  function withdraw() {
    if (ownRequest) void receiver('zurueckziehen').catch(()=>{})
    ownRequest=undefined
  }
  function knock() {
    const wait=fetchData('warten'),button=fetchData('anfragen'),status=fetchData('wartestatus')
    report('')
    fetchData('zurueck').textContent='← Alle Termine'
    wait.hidden=false
    if (document.body.dataset.aufnahmen) void guestRecordings(path,headers,fetchData('gastaufnahmen'))
    addEventListener('pagehide',withdraw,{once:true})
    return new Promise(resolve=>{
      let clock
      function done(text) {
        clearTimeout(clock)
        ownRequest=undefined
        button.textContent='Einlass anfragen'
        button.disabled=false
        status.textContent=text
      }
      async function lookUp(request) {
        try {
          const r=await receiver('status',request)
          if (request!==ownRequest) return
          if (r.status==='erlaubt') {
            wait.hidden=true
            return resolve({...r.raum,titel:'MITTE Video'})
          }
          if (r.status==='abgelehnt') return done('Deine Anfrage wurde abgelehnt. Du kannst in einer Minute erneut fragen.')
          clock=setTimeout(()=>lookUp(request),2000)
        } catch {
          if (request===ownRequest) done('Deine Anfrage ist abgelaufen oder die Verbindung wurde unterbrochen.')
        }
      }
      button.onclick=async()=>{
        if (ownRequest) {
          withdraw()
          return done('Anfrage zurückgezogen.')
        }
        button.disabled=true
        try {
          const r=await receiver('anfragen')
          ownRequest=r.anfrage
          button.textContent='Anfrage zurückziehen'
          button.disabled=false
          status.textContent='Du wartest auf Einlass …'
          await lookUp(r.anfrage)
        } catch (e) {
          done(e.status===429?'Bitte warte einen Moment bis zur nächsten Anfrage.':'Einlass ist gerade nicht möglich. Prüfe den Link und die Uhrzeit.')
        }
      }
    })
  }
  const load=async signal=>{
    if (guest) return (await receiver('status',ownRequest,signal)).raum
    const r=await fetch(path,{headers,signal})
    if (!r.ok) throw Object.assign(new Error(),{status:r.status})
    return direct?{...await r.json(),titel:'Anruf mit '+partner.name}:r.json()
  }
  let event
  try { event=guest?await knock():await load() } catch { return report(direct?'Der Anruf ist nicht mehr verfügbar.':'Der Termin ist nicht verfügbar.') }
  const icon=path=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
  const microphone=icon('M9 5a3 3 0 016 0v6a3 3 0 01-6 0z M5 10v1a7 7 0 0014 0v-1 M12 18v4')
  const silent=icon('M9 5a3 3 0 016 0v5 M9 9v2a3 3 0 004.4 2.6 M5 10v1a7 7 0 0012 4.9 M19 12v-2 M12 18v4 M2 2l20 20')
  const camera=icon('M4 5h10a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V7a2 2 0 012-2z M16 10l6-4v12l-6-4')
  const withoutImage=icon('M9 5h5a2 2 0 012 2v3l6-4v12l-3-2 M16 16v1a2 2 0 01-2 2H4a2 2 0 01-2-2V7a2 2 0 012-2h1 M2 2l20 20')
  const share=icon('M7 18H4a2 2 0 01-2-2V6a2 2 0 012-2h16a2 2 0 012 2v10a2 2 0 01-2 2h-3 M12 21V9 M8 13l4-4 4 4')
  const phone=icon('M2 13c4-6 16-6 20 0v3a1 1 0 01-1.3 1l-4-1.4a1 1 0 01-.7-1v-1.8a14 14 0 00-8 0v1.8a1 1 0 01-.7 1l-4 1.4A1 1 0 012 16z')
  fetchData('verlassen').innerHTML=fetchData('aufgelegt').innerHTML=phone
  fetchData('stumm').innerHTML=silent
  const onboarding=fetchData('einstieg')
  const ownImage=fetchData('eigenbild')
  const notice=fetchData('hinweis')
  function image(nr,name) {
    const circle=document.createElement('span')
    circle.className='portrait'
    circle.setAttribute('aria-hidden','true')
    circle.dataset.farbe=String(nr%5)
    circle.textContent=name.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase()
    const photo=profiles.get(nr)?.foto
    if (/^[a-f0-9]{16}$/.test(photo)) {
      const img=new Image()
      img.alt=''
      img.onload=()=>circle.replaceChildren(img)
      img.onerror=()=>img.remove()
      img.src='/api/bilder/'+photo
      circle.append(img)
    }
    return circle
  }
  function details() {
    if (guest) {
      fetchData('termin').textContent='Alle Termine'
      fetchData('personen').hidden=true
      fetchData('eigenname').textContent='Du'
      fetchData('vorschau').prepend(image(account,'Du'))
    } else if (direct) {
      const target='/os/nachrichten/mitglied-'+encodeURIComponent(partner.name)
      fetchData('zurueck').textContent='← Zu den Nachrichten'
      fetchData('termin').textContent='Nachricht schreiben'
      fetchData('zurueck').href=fetchData('termin').href=target
      fetchData('zeit').hidden=true
    } else fetchData('zurueck').href=fetchData('termin').href='/os/termine/'+event.id
    fetchData('titel').textContent=fetchData('raumtitel').textContent=event.titel
    document.title=guest?'MITTE Video':event.titel+' · MITTE Video'
    if (guest) {
      fetchData('zeit').textContent='Du wurdest eingelassen. Tritt innerhalb einer Minute bei.'
      return
    }
    const time=new Date(event.zeit??event.beginn)
    fetchData('zeit').dateTime=time.toISOString()
    if (!direct) fetchData('zeit').textContent=time.toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'short',year:'numeric'})
      .replace(',','').replace(/\. (?=\d{4}$)/,' ')+' · '+
      time.toLocaleTimeString('de-DE',{timeStyle:'short'}).replace(/^0/,'').replace(/:00$/,'')+' Uhr · '+event.dauer+' Min'
    for (const nr of event.kreis??[account,partner.konto]) {
      const name=profiles.get(nr)?.name??'Ehemaliges Mitglied'
      const line=document.createElement('li')
      line.append(image(nr,name),name)
      if (nr===account) {
        fetchData('vorschau').prepend(image(nr,name))
        fetchData('eigenname').textContent=name
        const du=document.createElement('span')
        du.textContent='(du)'
        line.append(du)
      }
      fetchData('personen').append(line)
    }
    const q=event.quelle
    const target={frage:'Zur Diskussion',aufgabe:'Zur Aufgabe',wissen:'Zum Artikel'}[q?.art]
    if (target) {
      fetchData('quelle').href='/os/'+q.art+'/'+q.id
      fetchData('quelle').textContent=target+' →'
      fetchData('quelle').hidden=false
    }
  }
  details()
  if (event.abgesagt) return report('Dieser Termin wurde abgesagt.')
  if (!window.LivekitClient) return report('Der Videodienst konnte nicht geladen werden.')
  const {Room,RoomEvent,Track}=window.LivekitClient
  const room=new Room({adaptiveStream:true,dynacast:true})
  const me=room.localParticipant
  const round=fetchData('runde')
  const tiles=new Map(),tracks=new Map()
  const thumbnails=fetchData('miniaturen'),view=fetchData('ansicht')
  const raster=icon('M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z')
  const links=icon('M3 4h18v16H3z M9 4v16 M3 12h6')
  let pinned=null,speaker=null,gallery=false,page=0,replacement=null,change,candidate
  function arrange() {
    if (replacement || document.fullscreenElement) return
    const covered=matchMedia('(max-width:540px)').matches && !!document.querySelector('aside:not([hidden])')
    round.inert=covered
    const all=[...tiles.values()]
    const screen=all.findLast(k=>k.classList.contains('freigabe'))
    const large=gallery?null:pinned || screen || speaker || all.find(k=>!k.classList.contains('eigen')) || all[0]
    const small=all.filter(k=>k!==large)
    const quer=round.clientWidth>round.clientHeight
    const perPage=round.clientWidth<680 || round.clientHeight<400?4:9
    const pages=gallery?Math.max(1,Math.ceil(small.length/perPage)):1
    page=Math.max(0,Math.min(page,pages-1))
    const visible=gallery?small.slice(page*perPage,(page+1)*perPage):small
    fetchData('seiten').hidden=covered || pages===1
    fetchData('seiten').querySelector('span').textContent=(page+1)+' von '+pages
    fetchData('vorher').disabled=page===0
    fetchData('nachher').disabled=page>=pages-1
    view.hidden=all.length<2
    view.innerHTML=gallery?links+'Sprecher':raster+'Galerie'
    round.classList.toggle('fokus',!gallery && small.length>0)
    thumbnails.hidden=!small.length
    const n=visible.length
    const columns=n<2?1:n===2?(quer?2:1):n<=4?2:quer?3:n<=6?2:3
    thumbnails.style.setProperty('--spalten',columns)
    // Move only the two changing tiles. The others keep video and reading position.
    if (large && large.parentElement!==round) shift(large,round)
    small.forEach((k,i)=>{
      if (k.parentElement!==thumbnails) shift(k,thumbnails,thumbnails.children[i])
    })
    for (const k of all) {
      k.hidden=gallery && !visible.includes(k)
      k.classList.toggle('gross',k===large)
      const button=k.querySelector('[data-fokus]')
      button.hidden=all.length<2
      button.setAttribute('aria-pressed',String(k===pinned))
      name(button,k===pinned?'Anheften lösen':'Anheften',k)
    }
  }
  function shift(k,target,before=null) {
    if (k.isConnected && target.moveBefore) target.moveBefore(k,before)
    else {
      target.insertBefore(k,before)
      const video=k.querySelector('video')
      if (video) video.play().catch(()=>{})
    }
  }
  function speak(active) {
    const ids=new Set(active.map(p=>'kamera:'+p.identity))
    for (const [id,k] of tiles) k.classList.toggle('spricht',ids.has(id))
    const fresh=tiles.get(ids.values().next().value)
    // Keep the picture steady during short noises and pauses in
    // speech.
    if (fresh===candidate) return
    clearTimeout(change)
    candidate=fresh
    if (!fresh || fresh===speaker) return
    change=setTimeout(()=>{
      if (!fresh.isConnected) return
      speaker=fresh
      if (!gallery && !pinned) arrange()
    },350)
  }
  view.onclick=()=>{
    gallery=!gallery
    pinned=null
    page=0
    arrange()
  }
  fetchData('vorher').onclick=()=>{page--;arrange()}
  fetchData('nachher').onclick=()=>{page++;arrange()}
  addEventListener('resize',arrange)
  function name(button,title,k) {
    button.title=title
    button.setAttribute('aria-label',title+' · '+k.getAttribute('aria-label'))
  }
  function refreshFullscreen() {
    for (const k of tiles.values()) {
      const full=k===document.fullscreenElement || k===replacement
      k.classList.toggle('fuellend',k===replacement)
      const button=k.querySelector('[data-vollbild]')
      button.setAttribute('aria-pressed',String(full))
      name(button,full?'Vollbild verlassen':'Vollbild',k)
    }
    if (!replacement && !document.fullscreenElement) arrange()
  }
  document.addEventListener('fullscreenchange',refreshFullscreen)
  const chat=roomChat(room,profiles)
  const loadDevices=roomDevices(room)
  const recording=roomRecording(room,path,headers,{melden: report,beenden: finish})
  fetchData('aufzeichnen').innerHTML=icon('M3 12a9 9 0 1018 0 9 9 0 10-18 0 M9 12a3 3 0 106 0 3 3 0 10-6 0')
  const toggle=[fetchData('chat'),fetchData('einstellungen')]
  const closeEntry=icon('M6 6l12 12M6 18L18 6')
  toggle[0].insertAdjacentHTML('afterbegin',icon('M7 18l-4 3V6a3 3 0 013-3h12a3 3 0 013 3v9a3 3 0 01-3 3H7z M7 8h10M7 12h6'))
  toggle[1].innerHTML=icon('M3 6h3m5 0h10 M3 12h10m5 0h3 M3 18h3m5 0h10 M6 6a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0 M13 12a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0 M6 18a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0')
  fetchData('senden').innerHTML=icon('M12 20V4m-7 7 7-7 7 7')
  function reveal(button) {
    for (const t of toggle) {
      fetchData(t.getAttribute('aria-controls')).hidden=t!==button
      t.setAttribute('aria-expanded',String(t===button))
    }
    void loadDevices()
    if (button===toggle[0]) chat.oeffnen()
    if (button===toggle[1]) fetchData('auswahl').querySelector('button').focus()
    arrange()
  }
  for (const t of toggle) {
    const field=fetchData(t.getAttribute('aria-controls'))
    t.onclick=()=>reveal(field.hidden?t:null)
    const x=field.querySelector('[data-schliessen]')
    x.innerHTML=closeEntry
    x.onclick=()=>{reveal(null);t.focus()}
  }
  const combo=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ ⇧ ':'Strg + Umschalt + '
  fetchData('kuerzel').textContent='Mikrofon  '+combo+'A\nKamera  '+combo+'V'
  addEventListener('keydown',e=>{
    if (end || !onboarding.hidden || e.defaultPrevented) return
    if (e.key==='Escape') {
      if (replacement) {replacement=null;refreshFullscreen()}
      else if (!document.fullscreenElement) document.querySelector('aside:not([hidden]) [data-schliessen]')?.click()
      return
    }
    if (e.repeat || e.isComposing || e.target.closest?.('input,textarea,select,[contenteditable]')) return
    if (!(e.metaKey || e.ctrlKey) || !e.shiftKey || e.altKey) return
    const button={KeyA:'mikrofon',KeyV:'kamera'}[e.code]
    if (button) {e.preventDefault();fetchData(button).click()}
  })
  async function fullscreen(k) {
    if (replacement) replacement=null
    else if (document.fullscreenElement) await document.exitFullscreen().catch(()=>{})
    else {
      try { await k.requestFullscreen() }
      catch { if (k.isConnected) replacement=k }
    }
    refreshFullscreen()
  }
  function tile(p,approval=false) {
    const id=(approval?'bildschirm:':'kamera:')+p.identity
    if (tiles.has(id)) return tiles.get(id)
    const k=document.createElement('section')
    const nr=Number(p.identity.replace(/^mitglied-/,''))
    const name=profiles.get(nr)?.name||p.name||'Mitglied'
    k.className=approval?'kachel freigabe':'kachel'
    k.innerHTML=`<footer class="name"><span class="netz" hidden></span><span class="stumm">${approval?share:silent}</span><span class="text"></span></footer>
      <div class="aktionen"><button data-fokus>${icon('M9 3h6m-5 0-1 7-3 3v2h12v-2l-3-3-1-7 M12 15v6')}</button>
      <button data-vollbild>${icon('M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5')}</button></div>`
    if (!approval) k.prepend(image(nr,name))
    if (p===me && !approval) k.classList.add('eigen')
    const label=(approval?'Bildschirm · ':'')+name+(p===me?' (du)':'')
    k.querySelector('footer .text').textContent=label
    k.setAttribute('aria-label',label)
    const pin=k.querySelector('[data-fokus]')
    pin.onclick=()=>{
      pinned=pinned===k?null:k
      gallery=false
      arrange()
      pin.focus({preventScroll:true})
    }
    k.onclick=e=>{
      if (!gallery && !k.classList.contains('gross') && !e.target.closest('button')) pin.click()
    }
    k.querySelector('[data-vollbild]').onclick=()=>fullscreen(k)
    k.ondblclick=e=>{if (!e.target.closest('button')) void fullscreen(k)}
    tiles.set(id,k)
    thumbnails.append(k)
    if (approval) {pinned=null;gallery=false}
    refreshFullscreen()
    return k
  }
  function network(quality,p) {
    const field=tiles.get('kamera:'+p.identity)?.querySelector('.netz')
    if (!field) return
    field.hidden=quality!=='poor' && quality!=='lost'
    field.textContent=quality==='lost'?'Getrennt':'Schwaches Netz'
  }
  function person(p) {
    if (end) return
    const k=tile(p)
    if (direct && p!==me) {
      k.classList.remove('klingelt')
      shared=true
      ringbackTone?.()
      report('Verbunden')
      checkAlone()
    }
    network(p.connectionQuality,p)
    label()
  }
  function remove(k) {
    if (!k) return
    if (replacement===k) replacement=null
    for (const [id,el] of tiles) if (el===k) tiles.delete(id)
    k.remove()
    if (speaker===k) speaker=null
    if (candidate===k) {candidate=null;clearTimeout(change)}
    if (pinned===k) pinned=null
    arrange()
  }
  function show(track,p) {
    if (!track || end || tracks.has(track) || p===me && track.kind===Track.Kind.Audio) return
    const medium=track.attach()
    if (p===me) medium.muted=true
    const screen=track.source===Track.Source.ScreenShare
    const field=track.kind===Track.Kind.Audio?fetchData('audio'):tile(p,screen)
    medium.playsInline=true
    if (field!==fetchData('audio')) medium.hidden=!!track.isMuted
    field.prepend(medium)
    tracks.set(track,{p,medium,feld: field,bildschirm: screen})
  }
  function removeValue(track) {
    const entry=tracks.get(track)
    if (!entry) return
    tracks.delete(track)
    track.detach(entry.medium)
    entry.medium.remove()
    if (entry.bildschirm && !entry.feld.querySelector('video')) remove(entry.feld)
  }
  function route(p) {
    for (const [track,info] of tracks) if (info.p===p) removeValue(track)
    remove(tiles.get('kamera:'+p.identity))
    if (direct) checkAlone()
  }
  function muted(info) {
    const medium=tracks.get(info.track)?.medium
    if (medium?.tagName==='VIDEO') medium.hidden=info.isMuted
    label()
  }
  // The local tracks leave the preview only after explicitly joining.
  const devices=[
    {art:'audio',titel:'Mikrofon',an:microphone,aus:silent,taste:fetchData('tonprobe'),wahl:fetchData('mikrofone')},
    {art:'video',titel:'Kamera',an:camera,aus:withoutImage,taste:fetchData('bildprobe'),wahl:fetchData('kameras')}
  ]
  let connection=false
  function refresh() {
    for (const g of devices) {
      g.taste.innerHTML=(g.spur?g.an:g.aus)+g.titel+(g.wartet?' …':g.spur?' an':' aus')
      g.taste.setAttribute('aria-pressed',String(!!g.spur))
      g.taste.disabled=g.wahl.disabled=connection || !!g.wartet
    }
    fetchData('stumm').hidden=!!devices[0].spur
    ownImage.hidden=!devices[1].spur
    join.disabled=connection || Date.now()<beginning
    const active=devices.filter(g=>g.spur).map(g=>g.titel)
    fetchData('freigabe').textContent=active.length?'Du trittst mit '+active.join(' und ')+' bei.':''
  }
  function stopProbe(g) {
    if (!g.spur) return
    const track=g.spur
    g.spur=null
    if (g.art==='video') track.detach(ownImage)
    track.stop()
  }
  async function selection(g) {
    const track=g.spur
    const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind===g.art+'input' && d.deviceId)
    if (!track || track!==g.spur || end) return
    g.wahl.replaceChildren(...list.map((d,i)=>new Option(d.label||g.titel+' '+(i+1),d.deviceId)))
    g.wahl.value=track.mediaStreamTrack.getSettings().deviceId??''
    g.wahl.parentElement.hidden=list.length<2
  }
  async function probe(g,change=false) {
    if (g.wartet || connection || end) return
    notice.textContent=''
    if (change && !g.spur) return
    if (g.spur && !change) {
      stopProbe(g)
      return refresh()
    }
    const request=Symbol()
    g.wartet=request
    refresh()
    try {
      const options=g.wahl.value?{deviceId:{exact:g.wahl.value}}:true
      const [track]=await window.LivekitClient.createLocalTracks({
        video:g.art==='video' && options,audio:g.art==='audio' && options
      })
      if (end || g.wartet!==request) return track.stop()
      stopProbe(g)
      g.spur=track
      track.mediaStreamTrack.addEventListener('ended',()=>{
        if (g.spur!==track) return
        stopProbe(g)
        g.wahl.replaceChildren()
        g.wahl.parentElement.hidden=true
        notice.textContent=g.titel+' ist nicht mehr verfügbar.'
        refresh()
      },{once:true})
      if (g.art==='video') track.attach(ownImage)
      void selection(g).catch(()=>{})
    } catch {
      if (g.wartet!==request) return
      stopProbe(g)
      g.wahl.replaceChildren()
      g.wahl.parentElement.hidden=true
      notice.textContent=g.titel+' nicht verfügbar. Prüfe das Gerät und die Zugriffsrechte.'
    } finally {
      if (g.wartet===request) {
        g.wartet=null
        refresh()
      }
    }
  }
  for (const g of devices) {
    g.taste.onclick=()=>probe(g)
    g.wahl.onchange=()=>probe(g,true)
    g.wahl.parentElement.insertAdjacentHTML('beforeend',icon('M6 9l6 6 6-6'))
  }
  async function adopt(g) {
    const track=g.spur
    if (!track) return
    if (g.art==='video') track.detach(ownImage)
    try {
      await me.publishTrack(track)
      if (end) track.stop()
      g.spur=null
    } catch {
      stopProbe(g)
      if (!end) report(g.titel+' konnte nicht eingeschaltet werden.')
    }
  }
  function label() {
    for (const [id,active,to,off,action] of [
      ['mikrofon',me.isMicrophoneEnabled,microphone,silent,me.isMicrophoneEnabled?'Stummschalten':'Mikrofon an'],
      ['kamera',me.isCameraEnabled,camera,withoutImage,me.isCameraEnabled?'Kamera aus':'Kamera an'],
      ['teilen',me.isScreenShareEnabled,share,share,me.isScreenShareEnabled?'Freigabe beenden':'Bildschirm teilen']
    ]) {
      const button=fetchData(id)
      button.setAttribute('aria-pressed',String(!!active))
      button.innerHTML=active?to:off
      button.title=action+(id==='teilen'?'':' ('+combo+(id==='mikrofon'?'A':'V')+')')
      button.setAttribute('aria-label',action)
    }
    void loadDevices()
    for (const p of [me,...room.remoteParticipants.values()]) {
      const sound=tiles.get('kamera:'+p.identity)?.querySelector('.stumm')
      if (sound) sound.hidden=!!p.isMicrophoneEnabled
    }
  }
  let end=false
  // In a direct call, nobody waits alone in the room. A short grace period bridges
  // dropped connections and switching to another device.
  let shared=false,participated=false,adopted=false,ringbackTone,aloneTimer
  function ring() {
    if (end || room.remoteParticipants.size) return
    tile({identity:'mitglied-'+partner.konto,name:partner.name}).classList.add('klingelt')
    ringbackTone=ringtone(false)
    arrange()
  }
  function checkAlone() {
    clearTimeout(aloneTimer)
    if (end || room.remoteParticipants.size || !shared && event.status==='klingelt') return
    aloneTimer=setTimeout(()=>finish(shared?partner.name+' ist nicht mehr verbunden.':partner.name+' konnte nicht beitreten.'),15000)
  }
  function callers(a) {
    if (a.grund==='abgelehnt') return finish(partner.name+' kann gerade nicht sprechen.','Anruf abgelehnt')
    if (a.grund==='verpasst') return finish(partner.name+(event.von===account?' hat nicht abgenommen.':' hat aufgelegt.'),
      event.von===account?'Nicht erreicht':'Verpasster Anruf')
    finish(event.titel)
  }
  const requests=fetchData('anfragenliste'),callLink=fetchData('anruflink')
  let receiverTimer
  async function checkAdmission() {
    if (end || guest || direct) return
    try {
      const {anfragen:list}=await receiver('liste')
      if (end) return
      const first=list[0]
      requests.hidden=!first
      if (!first) requests.replaceChildren()
      else if (requests.firstChild?.dataset.anfrage!==first.anfrage) {
        const question=document.createElement('p')
        question.dataset.anfrage=first.anfrage
        question.textContent=first.name+' möchte beitreten.'
        requests.replaceChildren(question)
        for (const [action,title] of [['ablehnen','Ablehnen'],['zulassen','Einlassen']]) {
          const button=document.createElement('button')
          button.textContent=title
          button.className=action==='zulassen'?'primaer':''
          button.onclick=async()=>{
            for (const b of requests.querySelectorAll('button')) b.disabled=true
            try { await receiver(action,first.anfrage) }
            catch { report('Die Anfrage ist nicht mehr verfügbar oder wurde schon beantwortet.') }
            if (requests.contains(button)) {
              requests.hidden=true
              requests.replaceChildren()
            }
          }
          requests.append(button)
        }
      }
    } catch { requests.hidden=true }
    if (!end) receiverTimer=setTimeout(checkAdmission,3500)
  }
  callLink.innerHTML=icon('M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l2-2')
  callLink.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(location.origin+location.pathname)
      report('Link kopiert · Neue Gäste müssen Einlass anfragen.')
    } catch { report('Der Anruflink konnte nicht kopiert werden. Bitte versuche es erneut.') }
  }
  function finish(statusMessage,heading) {
    if (end) return
    end=true
    clearTimeout(receiverTimer)
    clearTimeout(aloneTimer)
    ringbackTone?.()
    // Hanging up ends the direct call for both. A taken-over conversation continues.
    if (participated && !adopted) void fetch(path+'/beenden',{method:'POST',headers,keepalive:true}).catch(()=>{})
    if (heading) fetchData('abschluss').querySelector('h1').textContent=heading
    requests.hidden=callLink.hidden=true
    withdraw()
    clearTimeout(change)
    chat.beenden()
    recording.beenden()
    for (const g of devices) stopProbe(g)
    room.disconnect()
    for (const track of tracks.keys()) removeValue(track)
    round.replaceChildren()
    tiles.clear()
    pinned=speaker=replacement=null
    fetchData('bereich').hidden=view.hidden=fetchData('aufnahme').hidden=true
    void loadDevices()
    fetchData('seiten').hidden=true
    fetchData('werkzeuge').hidden=fetchData('ton').hidden=join.hidden=true
    onboarding.hidden=fetchData('raumtitel').hidden=fetchData('status').hidden=fetchData('zurueck').hidden=true
    document.body.classList.remove('gespraech')
    fetchData('grund').textContent=statusMessage
    fetchData('abschluss').hidden=false
    fetchData('abschluss').querySelector('h1').focus()
  }
  room.on(RoomEvent.ParticipantConnected,person)
    .on(RoomEvent.ParticipantDisconnected,route)
    .on(RoomEvent.ActiveSpeakersChanged,speak)
    .on(RoomEvent.ConnectionQualityChanged,network)
    .on(RoomEvent.RecordingStatusChanged,active=>{fetchData('aufnahme').hidden=end || !active && !recording.laeuft()})
    .on(RoomEvent.TrackPublished,label)
    .on(RoomEvent.TrackUnpublished,label)
    .on(RoomEvent.TrackMuted,muted)
    .on(RoomEvent.TrackUnmuted,muted)
    .on(RoomEvent.TrackSubscribed,(track,info,p)=>show(track,p))
    .on(RoomEvent.TrackUnsubscribed,removeValue)
    .on(RoomEvent.LocalTrackPublished,info=>{show(info.track,me);label()})
    .on(RoomEvent.LocalTrackUnpublished,info=>{removeValue(info.track);label()})
    .on(RoomEvent.AudioPlaybackStatusChanged,()=>{fetchData('ton').hidden=room.canPlaybackAudio})
    .on(RoomEvent.Reconnecting,()=>{
      chat.pause(true)
      report('Die Verbindung wird wiederhergestellt …')
    })
    .on(RoomEvent.Reconnected,()=>{
      chat.pause(false)
      report('Wieder verbunden')
      label()
    })
    .on(RoomEvent.Disconnected,reason=>{
      if (direct && reason!==undefined) {
        const {DUPLICATE_IDENTITY,ROOM_DELETED}=window.LivekitClient.DisconnectReason
        adopted=reason===DUPLICATE_IDENTITY
        if (adopted) return finish('Du führst das Gespräch in einem anderen Fenster oder auf einem anderen Gerät weiter.','Anruf übernommen')
        if (reason===ROOM_DELETED) return void load().then(callers,()=>finish(event.titel))
      }
      if (onboarding.hidden) finish('Die Verbindung zum Anruf wurde beendet.')
    })
  fetchData('ton').onclick=()=>room.startAudio()
  fetchData('verlassen').onclick=()=>finish(event.titel)
  addEventListener('pagehide',()=>finish(event.titel))
  for (const [id,toggle] of [
    ['mikrofon',()=>me.setMicrophoneEnabled(!me.isMicrophoneEnabled)],
    ['kamera',()=>me.setCameraEnabled(!me.isCameraEnabled)],
    ['teilen',()=>me.setScreenShareEnabled(!me.isScreenShareEnabled)]
  ]) {
    const button=fetchData(id)
    button.onclick=async()=>{
      button.disabled=true
      try { await toggle(); label(); report(direct && !shared?'Es klingelt …':'Verbunden') }
      catch { report('Freigabe abgebrochen oder nicht möglich. Prüfe die Zugriffsrechte.') }
      finally { button.disabled=false }
    }
  }
  const beginning=guest || direct?0:event.zeit-15*60000
  const closing=direct?Infinity:guest?event.schluss:event.zeit+(event.dauer+15)*60000
  const admissionEnd=closing-15*60000
  let deadline
  function ready() {
    if (end || connection) return
    clearTimeout(deadline)
    refresh()
    if (Date.now()>=admissionEnd) return finish('Der Termin ist vorbei.')
    if (Date.now()<beginning) {
      fetchData('einlass').textContent='Einlass ab '+new Date(beginning).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})+' Uhr'
      deadline=setTimeout(ready,Math.min(60000,beginning-Date.now()))
      return
    }
    fetchData('einlass').textContent=''
    deadline=setTimeout(ready,Math.min(60000,admissionEnd-Date.now()))
  }
  join.onclick=async()=>{
    if (connection || end || join.disabled) return
    connection=true
    participated=direct
    // Browser permissions granted later must no longer turn anything on when
    // joining.
    for (const g of devices) g.wartet=null
    refresh()
    fetchData('einlass').textContent='Verbindung wird aufgebaut …'
    try {
      // The redirects in front of the service do not pass custom headers through.
      const agreement=document.body.dataset.aufnahmen?'?aufnahme=zugestimmt':''
      const r=guest?null:await fetch(path+'/einlass'+agreement,{method:'POST',headers})
      if (r && !r.ok) throw new Error()
      const {url,token}=guest?await receiver('beitreten',undefined,undefined,agreement):await r.json()
      if (end) return
      await room.connect(url,token)
      if (end) return room.disconnect()
      // The prepared devices may send only after the sync.
      if (!await recording.verbinden()) return
      onboarding.hidden=true
      document.body.classList.add('gespraech')
      callLink.hidden=guest || direct
      void checkAdmission()
      fetchData('raumtitel').hidden=fetchData('bereich').hidden=false
      fetchData('aufnahme').hidden=!room.isRecording && !recording.laeuft()
      person(me)
      room.remoteParticipants.forEach(person)
      if (direct && event.von===account && event.status==='klingelt') ring()
      join.hidden=true
      fetchData('werkzeuge').hidden=false
      for (const g of devices) fetchData(g.art==='video'?'kamera':'mikrofon').disabled=!!g.spur
      label()
      arrange()
      fetchData('teilen').hidden=!navigator.mediaDevices?.getDisplayMedia
      report(direct?(shared?'Verbunden':'Es klingelt …'):'Verbunden · '+(url.startsWith('ws:')?'Lokaler Test':'LiveKit Cloud'))
      let outage=0
      // Check the state while the browser is still asking for the microphone.
      if (direct) void valid()
      await Promise.all(devices.map(adopt))
      if (end) return
      if (immediately) {
        await me.setMicrophoneEnabled(true).catch(()=>{
          if (!end) report('Dein Mikrofon ist aus. Prüfe die Berechtigung und schalte es unten ein.')
        })
        if (end) return
      }
      fetchData('mikrofon').disabled=fetchData('kamera').disabled=false
      if (document.activeElement===document.body) fetchData('mikrofon').focus()
      label()
      // A brief outage of the service does not interrupt the running conversation. A clear
      // rejection ends it immediately, missing responses after one minute.
      async function valid() {
        if (end) return
        let pause=15000
        try {
          const t=await load(AbortSignal.timeout(10000))
          if (direct) {
            if (end) return
            event.status=t.status
            if (t.status==='beendet') return callers(t)
            if (t.status==='klingelt') pause=2000
            else if (!shared && !aloneTimer) checkAlone()
          } else if (t.folge!==event.folge || t.abgesagt) return finish('Der Termin wurde geändert oder ist beendet.')
          outage=0
        } catch (error) {
          // After a restart, the service no longer knows the call. The conversation continues.
          if (direct && shared && error.status===404) return
          outage||=Date.now()
          if ([401,403,404].includes(error.status) || Date.now()-outage>=60000) {
            return finish('Der Zugang lässt sich nicht mehr bestätigen.')
          }
          pause=5000
        }
        if (Date.now()>=closing) return finish('Der Termin wurde geändert oder ist beendet.')
        setTimeout(valid,pause)
      }
      if (!direct) valid()
    } catch {
      if (end) return
      if (onboarding.hidden) return finish('Die Verbindung wurde unterbrochen.')
      if (guest) return finish('Bitte öffne den Anruflink erneut und frage nach Einlass.')
      if (direct) {
        // The call may have been declined or ended while joining.
        const state=await load().catch(()=>null)
        if (end) return
        if (state?.status==='beendet') return callers(state)
      }
      connection=false
      ready()
      fetchData('einlass').textContent='Verbindung fehlgeschlagen. '+(direct?'Versuche es erneut.':'Prüfe den Termin und versuche es erneut.')
    }
  }
  if (direct && event.status==='beendet') return callers(event)
  report('')
  onboarding.hidden=false
  await recording.vorbereiten()
  ready()
  if (immediately) join.click()
})()
