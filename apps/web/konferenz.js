import {raumchat} from './raumchat.js'
import {raumgeraete} from './raumgeraete.js'
import {raumaufnahme,gastaufnahmen} from './raumaufnahme.js'

;(async()=>{
  const holen=id=>document.getElementById(id)
  const id=location.pathname.split('/').at(-1)
  const headers={'X-Mitte-Profil':document.body.dataset.konto}
  // Ein direkter Anruf hat genau zwei Beteiligte und weder Termin noch Einlass.
  const direkt=document.body.dataset.anruf!==undefined
  const pfad=(direkt?'/api/anrufe/':'/api/termine/')+id
  // Nur der Klick auf „Anrufen“ oder „Annehmen“ überspringt die Vorschau, kein kopierter Link.
  const sofort=direkt && location.hash==='#direkt'
  if (sofort) history.replaceState(null,'',location.pathname)
  const melden=s=>{holen('status').textContent=s}
  const beitreten=holen('beitreten')
  const konto=Number(headers['X-Mitte-Profil'])
  const profile=new Map(JSON.parse(decodeURIComponent(document.body.dataset.profile||'[]')).map(p=>[p.konto,p]))
  const gast=!profile.has(konto)
  const partner=direkt?[...profile.values()].find(p=>p.konto!==konto)??{konto:0,name:'Mitglied'}:null
  let eigeneAnfrage
  async function empfang(aktion,anfrage=eigeneAnfrage,signal,zusatz='') {
    const r=await fetch(pfad+'/wartebereich'+zusatz,{method:'POST',headers:{...headers,'Content-Type':'application/json'},
      body:JSON.stringify({aktion,anfrage}),keepalive:aktion==='zurueckziehen',signal})
    if (!r.ok) throw Object.assign(new Error(),{status:r.status})
    return r.json()
  }
  function zurueckziehen() {
    if (eigeneAnfrage) void empfang('zurueckziehen').catch(()=>{})
    eigeneAnfrage=undefined
  }
  function anklopfen() {
    const warten=holen('warten'),taste=holen('anfragen'),status=holen('wartestatus')
    melden('')
    holen('zurueck').textContent='← Alle Termine'
    warten.hidden=false
    if (document.body.dataset.aufnahmen) void gastaufnahmen(pfad,headers,holen('gastaufnahmen'))
    addEventListener('pagehide',zurueckziehen,{once:true})
    return new Promise(resolve=>{
      let uhr
      function fertig(text) {
        clearTimeout(uhr)
        eigeneAnfrage=undefined
        taste.textContent='Einlass anfragen'
        taste.disabled=false
        status.textContent=text
      }
      async function nachsehen(anfrage) {
        try {
          const r=await empfang('status',anfrage)
          if (anfrage!==eigeneAnfrage) return
          if (r.status==='erlaubt') {
            warten.hidden=true
            return resolve({...r.raum,titel:'MITTE Video'})
          }
          if (r.status==='abgelehnt') return fertig('Deine Anfrage wurde abgelehnt. Du kannst in einer Minute erneut fragen.')
          uhr=setTimeout(()=>nachsehen(anfrage),2000)
        } catch {
          if (anfrage===eigeneAnfrage) fertig('Deine Anfrage ist abgelaufen oder die Verbindung wurde unterbrochen.')
        }
      }
      taste.onclick=async()=>{
        if (eigeneAnfrage) {
          zurueckziehen()
          return fertig('Anfrage zurückgezogen.')
        }
        taste.disabled=true
        try {
          const r=await empfang('anfragen')
          eigeneAnfrage=r.anfrage
          taste.textContent='Anfrage zurückziehen'
          taste.disabled=false
          status.textContent='Du wartest auf Einlass …'
          await nachsehen(r.anfrage)
        } catch (e) {
          fertig(e.status===429?'Bitte warte einen Moment bis zur nächsten Anfrage.':'Einlass ist gerade nicht möglich. Prüfe den Link und die Uhrzeit.')
        }
      }
    })
  }
  const laden=async signal=>{
    if (gast) return (await empfang('status',eigeneAnfrage,signal)).raum
    const r=await fetch(pfad,{headers,signal})
    if (!r.ok) throw Object.assign(new Error(),{status:r.status})
    return direkt?{...await r.json(),titel:'Anruf mit '+partner.name}:r.json()
  }
  let termin
  try { termin=gast?await anklopfen():await laden() } catch { return melden(direkt?'Der Anruf ist nicht mehr verfügbar.':'Der Termin ist nicht verfügbar.') }
  const symbol=pfad=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${pfad}"/></svg>`
  const mikrofon=symbol('M9 5a3 3 0 016 0v6a3 3 0 01-6 0z M5 10v1a7 7 0 0014 0v-1 M12 18v4')
  const lautlos=symbol('M9 5a3 3 0 016 0v5 M9 9v2a3 3 0 004.4 2.6 M5 10v1a7 7 0 0012 4.9 M19 12v-2 M12 18v4 M2 2l20 20')
  const kamera=symbol('M4 5h10a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V7a2 2 0 012-2z M16 10l6-4v12l-6-4')
  const ohneBild=symbol('M9 5h5a2 2 0 012 2v3l6-4v12l-3-2 M16 16v1a2 2 0 01-2 2H4a2 2 0 01-2-2V7a2 2 0 012-2h1 M2 2l20 20')
  const teilen=symbol('M7 18H4a2 2 0 01-2-2V6a2 2 0 012-2h16a2 2 0 012 2v10a2 2 0 01-2 2h-3 M12 21V9 M8 13l4-4 4 4')
  const telefon=symbol('M2 13c4-6 16-6 20 0v3a1 1 0 01-1.3 1l-4-1.4a1 1 0 01-.7-1v-1.8a14 14 0 00-8 0v1.8a1 1 0 01-.7 1l-4 1.4A1 1 0 012 16z')
  holen('verlassen').innerHTML=holen('aufgelegt').innerHTML=telefon
  holen('stumm').innerHTML=lautlos
  const einstieg=holen('einstieg')
  const eigenbild=holen('eigenbild')
  const hinweis=holen('hinweis')
  function bild(nr,name) {
    const kreis=document.createElement('span')
    kreis.className='portrait'
    kreis.setAttribute('aria-hidden','true')
    kreis.dataset.farbe=String(nr%5)
    kreis.textContent=name.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase()
    const foto=profile.get(nr)?.foto
    if (/^[a-f0-9]{16}$/.test(foto)) {
      const img=new Image()
      img.alt=''
      img.onload=()=>kreis.replaceChildren(img)
      img.onerror=()=>img.remove()
      img.src='/api/bilder/'+foto
      kreis.append(img)
    }
    return kreis
  }
  function details() {
    if (gast) {
      holen('termin').textContent='Alle Termine'
      holen('personen').hidden=true
      holen('eigenname').textContent='Du'
      holen('vorschau').prepend(bild(konto,'Du'))
    } else if (direkt) {
      const ziel='/os/nachrichten/mitglied-'+encodeURIComponent(partner.name)
      holen('zurueck').textContent='← Zu den Nachrichten'
      holen('termin').textContent='Nachricht schreiben'
      holen('zurueck').href=holen('termin').href=ziel
      holen('zeit').hidden=true
    } else holen('zurueck').href=holen('termin').href='/os/termine/'+termin.id
    holen('titel').textContent=holen('raumtitel').textContent=termin.titel
    document.title=gast?'MITTE Video':termin.titel+' · MITTE Video'
    if (gast) {
      holen('zeit').textContent='Du wurdest eingelassen. Tritt innerhalb einer Minute bei.'
      return
    }
    const zeit=new Date(termin.zeit??termin.beginn)
    holen('zeit').dateTime=zeit.toISOString()
    if (!direkt) holen('zeit').textContent=zeit.toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'short',year:'numeric'})
      .replace(',','').replace(/\. (?=\d{4}$)/,' ')+' · '+
      zeit.toLocaleTimeString('de-DE',{timeStyle:'short'}).replace(/^0/,'').replace(/:00$/,'')+' Uhr · '+termin.dauer+' Min'
    for (const nr of termin.kreis??[konto,partner.konto]) {
      const name=profile.get(nr)?.name??'Ehemaliges Mitglied'
      const zeile=document.createElement('li')
      zeile.append(bild(nr,name),name)
      if (nr===konto) {
        holen('vorschau').prepend(bild(nr,name))
        holen('eigenname').textContent=name
        const du=document.createElement('span')
        du.textContent='(du)'
        zeile.append(du)
      }
      holen('personen').append(zeile)
    }
    const q=termin.quelle
    const ziel={frage:'Zur Diskussion',aufgabe:'Zur Aufgabe',wissen:'Zum Artikel'}[q?.art]
    if (ziel) {
      holen('quelle').href='/os/'+q.art+'/'+q.id
      holen('quelle').textContent=ziel+' →'
      holen('quelle').hidden=false
    }
  }
  details()
  if (termin.abgesagt) return melden('Dieser Termin wurde abgesagt.')
  if (!window.LivekitClient) return melden('Der Videodienst konnte nicht geladen werden.')
  const {Room,RoomEvent,Track}=window.LivekitClient
  const raum=new Room({adaptiveStream:true,dynacast:true})
  const ich=raum.localParticipant
  const runde=holen('runde')
  const kacheln=new Map(),spuren=new Map()
  const miniaturen=holen('miniaturen'),ansicht=holen('ansicht')
  const raster=symbol('M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z')
  const links=symbol('M3 4h18v16H3z M9 4v16 M3 12h6')
  let fixiert=null,sprecher=null,galerie=false,seite=0,ersatz=null,wechsel,kandidat
  function anordnen() {
    if (ersatz || document.fullscreenElement) return
    const verdeckt=matchMedia('(max-width:540px)').matches && !!document.querySelector('aside:not([hidden])')
    runde.inert=verdeckt
    const alle=[...kacheln.values()]
    const bildschirm=alle.findLast(k=>k.classList.contains('freigabe'))
    const gross=galerie?null:fixiert || bildschirm || sprecher || alle.find(k=>!k.classList.contains('eigen')) || alle[0]
    const klein=alle.filter(k=>k!==gross)
    const quer=runde.clientWidth>runde.clientHeight
    const proSeite=runde.clientWidth<680 || runde.clientHeight<400?4:9
    const seiten=galerie?Math.max(1,Math.ceil(klein.length/proSeite)):1
    seite=Math.max(0,Math.min(seite,seiten-1))
    const sichtbar=galerie?klein.slice(seite*proSeite,(seite+1)*proSeite):klein
    holen('seiten').hidden=verdeckt || seiten===1
    holen('seiten').querySelector('span').textContent=(seite+1)+' von '+seiten
    holen('vorher').disabled=seite===0
    holen('nachher').disabled=seite>=seiten-1
    ansicht.hidden=alle.length<2
    ansicht.innerHTML=galerie?links+'Sprecher':raster+'Galerie'
    runde.classList.toggle('fokus',!galerie && klein.length>0)
    miniaturen.hidden=!klein.length
    const n=sichtbar.length
    const spalten=n<2?1:n===2?(quer?2:1):n<=4?2:quer?3:n<=6?2:3
    miniaturen.style.setProperty('--spalten',spalten)
    // Nur die beiden wechselnden Kacheln versetzen. Die übrigen behalten Video und Leseposition.
    if (gross && gross.parentElement!==runde) versetzen(gross,runde)
    klein.forEach((k,i)=>{
      if (k.parentElement!==miniaturen) versetzen(k,miniaturen,miniaturen.children[i])
    })
    for (const k of alle) {
      k.hidden=galerie && !sichtbar.includes(k)
      k.classList.toggle('gross',k===gross)
      const taste=k.querySelector('[data-fokus]')
      taste.hidden=alle.length<2
      taste.setAttribute('aria-pressed',String(k===fixiert))
      benennen(taste,k===fixiert?'Anheften lösen':'Anheften',k)
    }
  }
  function versetzen(k,ziel,vor=null) {
    if (k.isConnected && ziel.moveBefore) ziel.moveBefore(k,vor)
    else {
      ziel.insertBefore(k,vor)
      const video=k.querySelector('video')
      if (video) video.play().catch(()=>{})
    }
  }
  function sprechen(aktive) {
    const ids=new Set(aktive.map(p=>'kamera:'+p.identity))
    for (const [id,k] of kacheln) k.classList.toggle('spricht',ids.has(id))
    const neu=kacheln.get(ids.values().next().value)
    // Bei kurzen Geräuschen und Sprechpausen das Bild ruhig halten.
    if (neu===kandidat) return
    clearTimeout(wechsel)
    kandidat=neu
    if (!neu || neu===sprecher) return
    wechsel=setTimeout(()=>{
      if (!neu.isConnected) return
      sprecher=neu
      if (!galerie && !fixiert) anordnen()
    },350)
  }
  ansicht.onclick=()=>{
    galerie=!galerie
    fixiert=null
    seite=0
    anordnen()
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
    if (!ersatz && !document.fullscreenElement) anordnen()
  }
  document.addEventListener('fullscreenchange',vollbildAktualisieren)
  const chat=raumchat(raum,profile)
  const geraeteLaden=raumgeraete(raum)
  const aufzeichnung=raumaufnahme(raum,pfad,headers,{melden,beenden})
  holen('aufzeichnen').innerHTML=symbol('M3 12a9 9 0 1018 0 9 9 0 10-18 0 M9 12a3 3 0 106 0 3 3 0 10-6 0')
  const schalter=[holen('chat'),holen('einstellungen')]
  const schliessen=symbol('M6 6l12 12M6 18L18 6')
  schalter[0].insertAdjacentHTML('afterbegin',symbol('M7 18l-4 3V6a3 3 0 013-3h12a3 3 0 013 3v9a3 3 0 01-3 3H7z M7 8h10M7 12h6'))
  schalter[1].innerHTML=symbol('M3 6h3m5 0h10 M3 12h10m5 0h3 M3 18h3m5 0h10 M6 6a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0 M13 12a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0 M6 18a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0')
  holen('senden').innerHTML=symbol('M12 20V4m-7 7 7-7 7 7')
  function einblenden(taste) {
    for (const t of schalter) {
      holen(t.getAttribute('aria-controls')).hidden=t!==taste
      t.setAttribute('aria-expanded',String(t===taste))
    }
    void geraeteLaden()
    if (taste===schalter[0]) chat.oeffnen()
    if (taste===schalter[1]) holen('auswahl').querySelector('button').focus()
    anordnen()
  }
  for (const t of schalter) {
    const feld=holen(t.getAttribute('aria-controls'))
    t.onclick=()=>einblenden(feld.hidden?t:null)
    const x=feld.querySelector('[data-schliessen]')
    x.innerHTML=schliessen
    x.onclick=()=>{einblenden(null);t.focus()}
  }
  const kombi=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ ⇧ ':'Strg + Umschalt + '
  holen('kuerzel').textContent='Mikrofon  '+kombi+'A\nKamera  '+kombi+'V'
  addEventListener('keydown',e=>{
    if (ende || !einstieg.hidden || e.defaultPrevented) return
    if (e.key==='Escape') {
      if (ersatz) {ersatz=null;vollbildAktualisieren()}
      else if (!document.fullscreenElement) document.querySelector('aside:not([hidden]) [data-schliessen]')?.click()
      return
    }
    if (e.repeat || e.isComposing || e.target.closest?.('input,textarea,select,[contenteditable]')) return
    if (!(e.metaKey || e.ctrlKey) || !e.shiftKey || e.altKey) return
    const taste={KeyA:'mikrofon',KeyV:'kamera'}[e.code]
    if (taste) {e.preventDefault();holen(taste).click()}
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
  function kachel(p,freigabe=false) {
    const id=(freigabe?'bildschirm:':'kamera:')+p.identity
    if (kacheln.has(id)) return kacheln.get(id)
    const k=document.createElement('section')
    const nr=Number(p.identity.replace(/^mitglied-/,''))
    const name=profile.get(nr)?.name||p.name||'Mitglied'
    k.className=freigabe?'kachel freigabe':'kachel'
    k.innerHTML=`<footer class="name"><span class="netz" hidden></span><span class="stumm">${freigabe?teilen:lautlos}</span><span class="text"></span></footer>
      <div class="aktionen"><button data-fokus>${symbol('M9 3h6m-5 0-1 7-3 3v2h12v-2l-3-3-1-7 M12 15v6')}</button>
      <button data-vollbild>${symbol('M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5')}</button></div>`
    if (!freigabe) k.prepend(bild(nr,name))
    if (p===ich && !freigabe) k.classList.add('eigen')
    const label=(freigabe?'Bildschirm · ':'')+name+(p===ich?' (du)':'')
    k.querySelector('footer .text').textContent=label
    k.setAttribute('aria-label',label)
    const pin=k.querySelector('[data-fokus]')
    pin.onclick=()=>{
      fixiert=fixiert===k?null:k
      galerie=false
      anordnen()
      pin.focus({preventScroll:true})
    }
    k.onclick=e=>{
      if (!galerie && !k.classList.contains('gross') && !e.target.closest('button')) pin.click()
    }
    k.querySelector('[data-vollbild]').onclick=()=>vollbild(k)
    k.ondblclick=e=>{if (!e.target.closest('button')) void vollbild(k)}
    kacheln.set(id,k)
    miniaturen.append(k)
    if (freigabe) {fixiert=null;galerie=false}
    vollbildAktualisieren()
    return k
  }
  function netz(qualitaet,p) {
    const feld=kacheln.get('kamera:'+p.identity)?.querySelector('.netz')
    if (!feld) return
    feld.hidden=qualitaet!=='poor' && qualitaet!=='lost'
    feld.textContent=qualitaet==='lost'?'Getrennt':'Schwaches Netz'
  }
  function person(p) {
    if (ende) return
    const k=kachel(p)
    if (direkt && p!==ich) {
      k.classList.remove('klingelt')
      gemeinsam=true
      freiton?.()
      melden('Verbunden')
      alleinPruefen()
    }
    netz(p.connectionQuality,p)
    beschriften()
  }
  function loeschen(k) {
    if (!k) return
    if (ersatz===k) ersatz=null
    for (const [id,el] of kacheln) if (el===k) kacheln.delete(id)
    k.remove()
    if (sprecher===k) sprecher=null
    if (kandidat===k) {kandidat=null;clearTimeout(wechsel)}
    if (fixiert===k) fixiert=null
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
    if (direkt) alleinPruefen()
  }
  function stumm(info) {
    const medium=spuren.get(info.track)?.medium
    if (medium?.tagName==='VIDEO') medium.hidden=info.isMuted
    beschriften()
  }
  // Die lokalen Spuren verlassen die Vorschau erst nach dem ausdrücklichen Beitritt.
  const geraete=[
    {art:'audio',titel:'Mikrofon',an:mikrofon,aus:lautlos,taste:holen('tonprobe'),wahl:holen('mikrofone')},
    {art:'video',titel:'Kamera',an:kamera,aus:ohneBild,taste:holen('bildprobe'),wahl:holen('kameras')}
  ]
  let verbindung=false
  function aktualisieren() {
    for (const g of geraete) {
      g.taste.innerHTML=(g.spur?g.an:g.aus)+g.titel+(g.wartet?' …':g.spur?' an':' aus')
      g.taste.setAttribute('aria-pressed',String(!!g.spur))
      g.taste.disabled=g.wahl.disabled=verbindung || !!g.wartet
    }
    holen('stumm').hidden=!!geraete[0].spur
    eigenbild.hidden=!geraete[1].spur
    beitreten.disabled=verbindung || Date.now()<beginn
    const aktiv=geraete.filter(g=>g.spur).map(g=>g.titel)
    holen('freigabe').textContent=aktiv.length?'Du trittst mit '+aktiv.join(' und ')+' bei.':''
  }
  function probeStoppen(g) {
    if (!g.spur) return
    const spur=g.spur
    g.spur=null
    if (g.art==='video') spur.detach(eigenbild)
    spur.stop()
  }
  async function auswahl(g) {
    const spur=g.spur
    const liste=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind===g.art+'input' && d.deviceId)
    if (!spur || spur!==g.spur || ende) return
    g.wahl.replaceChildren(...liste.map((d,i)=>new Option(d.label||g.titel+' '+(i+1),d.deviceId)))
    g.wahl.value=spur.mediaStreamTrack.getSettings().deviceId??''
    g.wahl.parentElement.hidden=liste.length<2
  }
  async function probe(g,wechsel=false) {
    if (g.wartet || verbindung || ende) return
    hinweis.textContent=''
    if (wechsel && !g.spur) return
    if (g.spur && !wechsel) {
      probeStoppen(g)
      return aktualisieren()
    }
    const anfrage=Symbol()
    g.wartet=anfrage
    aktualisieren()
    try {
      const optionen=g.wahl.value?{deviceId:{exact:g.wahl.value}}:true
      const [spur]=await window.LivekitClient.createLocalTracks({
        video:g.art==='video' && optionen,audio:g.art==='audio' && optionen
      })
      if (ende || g.wartet!==anfrage) return spur.stop()
      probeStoppen(g)
      g.spur=spur
      spur.mediaStreamTrack.addEventListener('ended',()=>{
        if (g.spur!==spur) return
        probeStoppen(g)
        g.wahl.replaceChildren()
        g.wahl.parentElement.hidden=true
        hinweis.textContent=g.titel+' ist nicht mehr verfügbar.'
        aktualisieren()
      },{once:true})
      if (g.art==='video') spur.attach(eigenbild)
      void auswahl(g).catch(()=>{})
    } catch {
      if (g.wartet!==anfrage) return
      probeStoppen(g)
      g.wahl.replaceChildren()
      g.wahl.parentElement.hidden=true
      hinweis.textContent=g.titel+' nicht verfügbar. Prüfe das Gerät und die Zugriffsrechte.'
    } finally {
      if (g.wartet===anfrage) {
        g.wartet=null
        aktualisieren()
      }
    }
  }
  for (const g of geraete) {
    g.taste.onclick=()=>probe(g)
    g.wahl.onchange=()=>probe(g,true)
    g.wahl.parentElement.insertAdjacentHTML('beforeend',symbol('M6 9l6 6 6-6'))
  }
  async function uebernehmen(g) {
    const spur=g.spur
    if (!spur) return
    if (g.art==='video') spur.detach(eigenbild)
    try {
      await ich.publishTrack(spur)
      if (ende) spur.stop()
      g.spur=null
    } catch {
      probeStoppen(g)
      if (!ende) melden(g.titel+' konnte nicht eingeschaltet werden.')
    }
  }
  function beschriften() {
    for (const [id,aktiv,an,aus,aktion] of [
      ['mikrofon',ich.isMicrophoneEnabled,mikrofon,lautlos,ich.isMicrophoneEnabled?'Stummschalten':'Mikrofon an'],
      ['kamera',ich.isCameraEnabled,kamera,ohneBild,ich.isCameraEnabled?'Kamera aus':'Kamera an'],
      ['teilen',ich.isScreenShareEnabled,teilen,teilen,ich.isScreenShareEnabled?'Freigabe beenden':'Bildschirm teilen']
    ]) {
      const taste=holen(id)
      taste.setAttribute('aria-pressed',String(!!aktiv))
      taste.innerHTML=aktiv?an:aus
      taste.title=aktion+(id==='teilen'?'':' ('+kombi+(id==='mikrofon'?'A':'V')+')')
      taste.setAttribute('aria-label',aktion)
    }
    void geraeteLaden()
    for (const p of [ich,...raum.remoteParticipants.values()]) {
      const ton=kacheln.get('kamera:'+p.identity)?.querySelector('.stumm')
      if (ton) ton.hidden=!!p.isMicrophoneEnabled
    }
  }
  let ende=false
  // Beim direkten Anruf wartet niemand allein im Raum. Eine kurze Frist überbrückt
  // Verbindungsabbrüche und den Wechsel auf ein anderes Gerät.
  let gemeinsam=false,teilgenommen=false,uebernommen=false,freiton,alleinUhr
  function klingeln() {
    if (ende || raum.remoteParticipants.size) return
    kachel({identity:'mitglied-'+partner.konto,name:partner.name}).classList.add('klingelt')
    freiton=klingelton(false)
    anordnen()
  }
  function alleinPruefen() {
    clearTimeout(alleinUhr)
    if (ende || raum.remoteParticipants.size || !gemeinsam && termin.status==='klingelt') return
    alleinUhr=setTimeout(()=>beenden(gemeinsam?partner.name+' ist nicht mehr verbunden.':partner.name+' konnte nicht beitreten.'),15000)
  }
  function anrufende(a) {
    if (a.grund==='abgelehnt') return beenden(partner.name+' kann gerade nicht sprechen.','Anruf abgelehnt')
    if (a.grund==='verpasst') return beenden(partner.name+(termin.von===konto?' hat nicht abgenommen.':' hat aufgelegt.'),
      termin.von===konto?'Nicht erreicht':'Verpasster Anruf')
    beenden(termin.titel)
  }
  const anfragen=holen('anfragenliste'),anruflink=holen('anruflink')
  let empfangUhr
  async function einlassPruefen() {
    if (ende || gast || direkt) return
    try {
      const {anfragen:liste}=await empfang('liste')
      if (ende) return
      const erste=liste[0]
      anfragen.hidden=!erste
      if (!erste) anfragen.replaceChildren()
      else if (anfragen.firstChild?.dataset.anfrage!==erste.anfrage) {
        const frage=document.createElement('p')
        frage.dataset.anfrage=erste.anfrage
        frage.textContent=erste.name+' möchte beitreten.'
        anfragen.replaceChildren(frage)
        for (const [aktion,titel] of [['ablehnen','Ablehnen'],['zulassen','Einlassen']]) {
          const taste=document.createElement('button')
          taste.textContent=titel
          taste.className=aktion==='zulassen'?'primaer':''
          taste.onclick=async()=>{
            for (const b of anfragen.querySelectorAll('button')) b.disabled=true
            try { await empfang(aktion,erste.anfrage) }
            catch { melden('Die Anfrage ist nicht mehr verfügbar oder wurde schon beantwortet.') }
            if (anfragen.contains(taste)) {
              anfragen.hidden=true
              anfragen.replaceChildren()
            }
          }
          anfragen.append(taste)
        }
      }
    } catch { anfragen.hidden=true }
    if (!ende) empfangUhr=setTimeout(einlassPruefen,3500)
  }
  anruflink.innerHTML=symbol('M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l2-2')
  anruflink.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(location.origin+location.pathname)
      melden('Link kopiert · Neue Gäste müssen Einlass anfragen.')
    } catch { melden('Der Anruflink konnte nicht kopiert werden. Bitte versuche es erneut.') }
  }
  function beenden(meldung,ueberschrift) {
    if (ende) return
    ende=true
    clearTimeout(empfangUhr)
    clearTimeout(alleinUhr)
    freiton?.()
    // Auflegen beendet den direkten Anruf für beide. Ein übernommenes Gespräch läuft weiter.
    if (teilgenommen && !uebernommen) void fetch(pfad+'/beenden',{method:'POST',headers,keepalive:true}).catch(()=>{})
    if (ueberschrift) holen('abschluss').querySelector('h1').textContent=ueberschrift
    anfragen.hidden=anruflink.hidden=true
    zurueckziehen()
    clearTimeout(wechsel)
    chat.beenden()
    aufzeichnung.beenden()
    for (const g of geraete) probeStoppen(g)
    raum.disconnect()
    for (const spur of spuren.keys()) entfernen(spur)
    runde.replaceChildren()
    kacheln.clear()
    fixiert=sprecher=ersatz=null
    holen('bereich').hidden=ansicht.hidden=holen('aufnahme').hidden=true
    void geraeteLaden()
    holen('seiten').hidden=true
    holen('werkzeuge').hidden=holen('ton').hidden=beitreten.hidden=true
    einstieg.hidden=holen('raumtitel').hidden=holen('status').hidden=holen('zurueck').hidden=true
    document.body.classList.remove('gespraech')
    holen('grund').textContent=meldung
    holen('abschluss').hidden=false
    holen('abschluss').querySelector('h1').focus()
  }
  raum.on(RoomEvent.ParticipantConnected,person)
    .on(RoomEvent.ParticipantDisconnected,weg)
    .on(RoomEvent.ActiveSpeakersChanged,sprechen)
    .on(RoomEvent.ConnectionQualityChanged,netz)
    .on(RoomEvent.RecordingStatusChanged,aktiv=>{holen('aufnahme').hidden=ende || !aktiv && !aufzeichnung.laeuft()})
    .on(RoomEvent.TrackPublished,beschriften)
    .on(RoomEvent.TrackUnpublished,beschriften)
    .on(RoomEvent.TrackMuted,stumm)
    .on(RoomEvent.TrackUnmuted,stumm)
    .on(RoomEvent.TrackSubscribed,(spur,info,p)=>zeigen(spur,p))
    .on(RoomEvent.TrackUnsubscribed,entfernen)
    .on(RoomEvent.LocalTrackPublished,info=>{zeigen(info.track,ich);beschriften()})
    .on(RoomEvent.LocalTrackUnpublished,info=>{entfernen(info.track);beschriften()})
    .on(RoomEvent.AudioPlaybackStatusChanged,()=>{holen('ton').hidden=raum.canPlaybackAudio})
    .on(RoomEvent.Reconnecting,()=>{
      chat.pausieren(true)
      melden('Die Verbindung wird wiederhergestellt …')
    })
    .on(RoomEvent.Reconnected,()=>{
      chat.pausieren(false)
      melden('Wieder verbunden')
      beschriften()
    })
    .on(RoomEvent.Disconnected,grund=>{
      if (direkt && grund!==undefined) {
        const {DUPLICATE_IDENTITY,ROOM_DELETED}=window.LivekitClient.DisconnectReason
        uebernommen=grund===DUPLICATE_IDENTITY
        if (uebernommen) return beenden('Du führst das Gespräch in einem anderen Fenster oder auf einem anderen Gerät weiter.','Anruf übernommen')
        if (grund===ROOM_DELETED) return void laden().then(anrufende,()=>beenden(termin.titel))
      }
      if (einstieg.hidden) beenden('Die Verbindung zum Anruf wurde beendet.')
    })
  holen('ton').onclick=()=>raum.startAudio()
  holen('verlassen').onclick=()=>beenden(termin.titel)
  addEventListener('pagehide',()=>beenden(termin.titel))
  // Bei 720p begrenzt LiveKit Freigaben sonst auf fünf Bilder pro Sekunde.
  // Auch eine bereits laufende Freigabe kann später Teil der Aufnahme werden.
  const bildschirmOptionen=document.body.dataset.aufnahmen
    ?{screenShareEncoding:{maxFramerate:30,maxBitrate:2_500_000}}:undefined
  for (const [id,umschalten] of [
    ['mikrofon',()=>ich.setMicrophoneEnabled(!ich.isMicrophoneEnabled)],
    ['kamera',()=>ich.setCameraEnabled(!ich.isCameraEnabled)],
    ['teilen',()=>ich.setScreenShareEnabled(!ich.isScreenShareEnabled,undefined,bildschirmOptionen)]
  ]) {
    const taste=holen(id)
    taste.onclick=async()=>{
      taste.disabled=true
      try { await umschalten(); beschriften(); melden(direkt && !gemeinsam?'Es klingelt …':'Verbunden') }
      catch { melden('Freigabe abgebrochen oder nicht möglich. Prüfe die Zugriffsrechte.') }
      finally { taste.disabled=false }
    }
  }
  const beginn=gast || direkt?0:termin.zeit-15*60000
  const schluss=direkt?Infinity:gast?termin.schluss:termin.zeit+(termin.dauer+15)*60000
  const einlassEnde=schluss-15*60000
  let frist
  function bereit() {
    if (ende || verbindung) return
    clearTimeout(frist)
    aktualisieren()
    if (Date.now()>=einlassEnde) return beenden('Der Termin ist vorbei.')
    if (Date.now()<beginn) {
      holen('einlass').textContent='Einlass ab '+new Date(beginn).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})+' Uhr'
      frist=setTimeout(bereit,Math.min(60000,beginn-Date.now()))
      return
    }
    holen('einlass').textContent=''
    frist=setTimeout(bereit,Math.min(60000,einlassEnde-Date.now()))
  }
  beitreten.onclick=async()=>{
    if (verbindung || ende || beitreten.disabled) return
    verbindung=true
    teilgenommen=direkt
    // Später erteilte Browserfreigaben dürfen beim Beitritt nichts mehr einschalten.
    for (const g of geraete) g.wartet=null
    aktualisieren()
    holen('einlass').textContent='Verbindung wird aufgebaut …'
    try {
      // Eigene Kopfzeilen reichen die Weiterleitungen vor dem Dienst nicht durch.
      const zustimmung=document.body.dataset.aufnahmen?'?aufnahme=zugestimmt':''
      const r=gast?null:await fetch(pfad+'/einlass'+zustimmung,{method:'POST',headers})
      if (r && !r.ok) throw new Error()
      const {url,token}=gast?await empfang('beitreten',undefined,undefined,zustimmung):await r.json()
      if (ende) return
      await raum.connect(url,token)
      if (ende) return raum.disconnect()
      // Erst nach dem Abgleich dürfen die vorbereiteten Geräte senden.
      if (!await aufzeichnung.verbinden()) return
      einstieg.hidden=true
      document.body.classList.add('gespraech')
      anruflink.hidden=gast || direkt
      void einlassPruefen()
      holen('raumtitel').hidden=holen('bereich').hidden=false
      holen('aufnahme').hidden=!raum.isRecording && !aufzeichnung.laeuft()
      person(ich)
      raum.remoteParticipants.forEach(person)
      if (direkt && termin.von===konto && termin.status==='klingelt') klingeln()
      beitreten.hidden=true
      holen('werkzeuge').hidden=false
      for (const g of geraete) holen(g.art==='video'?'kamera':'mikrofon').disabled=!!g.spur
      beschriften()
      anordnen()
      holen('teilen').hidden=!navigator.mediaDevices?.getDisplayMedia
      melden(direkt?(gemeinsam?'Verbunden':'Es klingelt …'):'Verbunden · '+(url.startsWith('ws:')?'Lokaler Test':'LiveKit Cloud'))
      let ausfall=0
      // Den Stand schon prüfen, während der Browser noch nach dem Mikrofon fragt.
      if (direkt) void gueltig()
      await Promise.all(geraete.map(uebernehmen))
      if (ende) return
      if (sofort) {
        await ich.setMicrophoneEnabled(true).catch(()=>{
          if (!ende) melden('Dein Mikrofon ist aus. Prüfe die Berechtigung und schalte es unten ein.')
        })
        if (ende) return
      }
      holen('mikrofon').disabled=holen('kamera').disabled=false
      if (document.activeElement===document.body) holen('mikrofon').focus()
      beschriften()
      // Ein kurzer Ausfall des Dienstes unterbricht das laufende Gespräch nicht.
      // Eine eindeutige Ablehnung beendet es sofort, fehlende Antworten nach einer Minute.
      async function gueltig() {
        if (ende) return
        let pause=15000
        try {
          const t=await laden(AbortSignal.timeout(10000))
          if (direkt) {
            if (ende) return
            termin.status=t.status
            if (t.status==='beendet') return anrufende(t)
            if (t.status==='klingelt') pause=2000
            else if (!gemeinsam && !alleinUhr) alleinPruefen()
          } else if (t.folge!==termin.folge || t.abgesagt) return beenden('Der Termin wurde geändert oder ist beendet.')
          ausfall=0
        } catch (fehler) {
          // Nach einem Neustart kennt der Dienst den Anruf nicht mehr. Das Gespräch läuft weiter.
          if (direkt && gemeinsam && fehler.status===404) return
          ausfall||=Date.now()
          if ([401,403,404].includes(fehler.status) || Date.now()-ausfall>=60000) {
            return beenden('Der Zugang lässt sich nicht mehr bestätigen.')
          }
          pause=5000
        }
        if (Date.now()>=schluss) return beenden('Der Termin wurde geändert oder ist beendet.')
        setTimeout(gueltig,pause)
      }
      if (!direkt) gueltig()
    } catch {
      if (ende) return
      if (einstieg.hidden) return beenden('Die Verbindung wurde unterbrochen.')
      if (gast) return beenden('Bitte öffne den Anruflink erneut und frage nach Einlass.')
      if (direkt) {
        // Der Anruf kann während des Beitritts abgelehnt oder beendet worden sein.
        const stand=await laden().catch(()=>null)
        if (ende) return
        if (stand?.status==='beendet') return anrufende(stand)
      }
      verbindung=false
      bereit()
      holen('einlass').textContent='Verbindung fehlgeschlagen. '+(direkt?'Versuche es erneut.':'Prüfe den Termin und versuche es erneut.')
    }
  }
  if (direkt && termin.status==='beendet') return anrufende(termin)
  melden('')
  einstieg.hidden=false
  await aufzeichnung.vorbereiten()
  bereit()
  if (sofort) beitreten.click()
})()
