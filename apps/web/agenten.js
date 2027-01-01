// Entwürfe und Läufe gehören immer zur aktuell angemeldeten Person.
// Aus Anzeigen, Aktualisieren und Öffnen einer Aufgabe entsteht kein Auftrag.
const agenten=(()=>{
  const {anrede,aufgabe,namen,standard}=auftragswunsch
  const staende={wartet:'Prüft Boat-Kontingent',startet:'Startet die VM',richtetEin:'Lädt MITTE OS',
    arbeitet:'Bearbeitet die Aufgabe',sichert:'Sichert die Änderungen',vorschau:'Nimmt Bilder und Videos auf',entfernt:'Entfernt die VM',
    pruefen:'Zur Prüfung',abgebrochen:'Abgebrochen',fehler:'Auftrag fehlgeschlagen'}
  const marke='<img src="/os/medien/zeichen.webp" width="22" alt="">'
  let fenster,zeitgeber
  const wurzel='/api/agenten'
  const nutzbar=a=>a.stand==='pruefen' && !!a.antwort
  // Die Anmeldung beim Modellanbieter läuft nur in Boat. MITTE fragt keine Zugänge ab.
  const modellzugang=name=>`<a href="https://boat.dev/dashboard?tab=agents" target="_blank" rel="noopener noreferrer">${name}</a>`
  function livelink(link) {
    try {
      const ziel=new URL(link)
      return ziel.protocol==='https:' && ziel.hostname.endsWith('.on.boat.dev')?ziel.href:''
    } catch { return '' }
  }
  async function abrufen(f,pfad,method='GET') {
    const r=await fetch(wurzel+pfad,{method,signal:AbortSignal.any([f.abbruch.signal,AbortSignal.timeout(25000)]),
      headers:{'X-Mitte-Profil':String(f.konto)}})
    if (!r.ok || fenster!==f) throw new Error()
    return r.json()
  }
  // Das Feld erscheint nur, solange Boat fehlt. Dort steht vor der Freigabe, wer was erhält.
  function vorschau(f) {
    const {form,alt,feld,stand}=f
    const inhalt=form.elements.inhalt.value
    f.wunsch=f.kommentar?anrede(inhalt):aufgabe({titel:form.elements.titel?.value.trim(),inhalt},alt)
    feld.hidden=!f.wunsch || !stand || stand.verbunden
    if (f.wunsch && !stand && !f.liest) aktualisieren(f)
  }
  function verbindung(f) {
    const {stand,feld}=f
    const ort=feld.querySelector('[data-boat]')
    if (stand.anmeldung?.startsWith('https://boat.dev/api/boat/oauth2/authorize?')) {
      const link=document.createElement('a')
      link.href=stand.anmeldung
      link.target='_blank'
      link.rel='noopener noreferrer'
      link.textContent='Boat verbinden'
      ort.replaceChildren(link)
    } else ort.textContent='Boat ist für diesen Arbeitsbereich noch nicht eingerichtet.'
    vorschau(f)
  }
  // Je Auftrag nur einmal laden, auch wenn die Karte neu gezeichnet wird.
  function ergebnis(f,a) {
    const key=a.kennung+a.stand
    if (!f.ergebnisse.has(key)) f.ergebnisse.set(key,abrufen(f,'?aufgabe='+a.aufgabe+'&kennung='+a.kennung)
      .then(r=>r.auftraege[0]).catch(fehler=>{ f.ergebnisse.delete(key); throw fehler }))
    return f.ergebnisse.get(key)
  }
  function zeigen(f,laeufe) {
    const letztes=laeufe.find(nutzbar)?.kennung
    const weiter=!laeufe.some(a=>a.aktiv) && letztes
    for (const ort of f.orte) {
      const liste=laeufe.filter(a=>a.nr===Number(ort.dataset.auftraege))
      const stand=JSON.stringify(liste.map(a=>[a.kennung,a.stand,a.loeschung,a.live,a.kennung===letztes,a.kennung===weiter]))
      if (ort.dataset.stand===stand) continue
      ort.dataset.stand=stand
      ort.innerHTML=liste.map(a=>`<section class="agentenlauf" data-lauf="${text(a.kennung)}">
        <div class="agentenkopf">${marke}<strong>Mitte</strong><span>${text(namen[a.agent])}</span>
          <span class="agentenstand ${a.aktiv?'laeuft':a.stand==='pruefen'?'bereit':''}">${text(staende[a.stand])}</span>
        </div>
        ${a.antwort?`<div class="agententext">${beitraege.agentenLesen(a.antwort)}</div>`:''}
        ${a.hinweis?`<div class="agentenfehler">${text(a.hinweis)}</div>`:''}
        ${a.live && livelink(a.live.link)?`<div class="agentenlive"><a href="${text(livelink(a.live.link))}" target="_blank" rel="noopener noreferrer">Live testen</a>
          <span>Offen bis ${new Date(a.live.bis).toLocaleTimeString('de-DE',{timeStyle:'short'})} Uhr · erfundene Daten</span>
          <button type="button" data-abbrechen>Vorschau beenden</button></div>`:''}
        ${a.vorschaufehler?'<div class="agentenfehler">Die Live-Vorschau ließ sich nicht starten. Antwort und Dateiänderungen sind vollständig.</div>':''}
        ${a.modellzugang==='fehlt'?`<div>${modellzugang('Für '+text(namen[a.agent])+' in Boat anmelden')}</div>`:''}
        ${a.loeschung==='ungewiss'?`<div class="agentenfehler">Löschung nicht bestätigt. Prüfe VM ${text(a.vm)} in Boat.</div>`:''}
        ${a.loeschung==='ausstehend'?`<div>Die Löschung von ${text(a.vm)} ist noch offen. <button type="button" data-loeschung>Löschung prüfen</button></div>`:''}
        ${a.vorschau?(a.kennung===letztes?'<div data-agentenvideo></div>':'')+
          '<details data-agentenmedien><summary>Vorher und nachher vergleichen</summary><div></div></details>':''}
        ${a.aufnahme==='ohne'?'<div class="agentenhinweis">Der Agent hat keine sichtbare Änderung gemeldet. Deshalb gibt es keine Bilder und Videos.</div>':''}
        ${a.medienfehler?'<div class="agentenfehler">Ein Teil der Vorschau fehlt oder überschreitet die Dateigrenze.</div>':''}
        ${a.geaendert?'<details data-aenderungen><summary>'+(a.vorgaenger?'Alle Dateiänderungen':'Dateiänderungen')+' ansehen</summary><div></div></details>':''}
        <div class="agentenfuss">Nur für dich${a.aktiv && !['entfernt','vorschau'].includes(a.stand)?'<button type="button" data-abbrechen>Abbrechen</button>':''}
          ${a.kennung===weiter?'<button type="button" data-weiter>Weiter daran arbeiten</button>':''}
          ${a.antwort?'<button type="button" data-entwurf>Als Kommentar übernehmen</button>':''}
        </div>
      </section>`).join('')
      for (const [i,abschnitt] of [...ort.children].entries()) {
        const a=liste[i]
        abschnitt.querySelector('[data-loeschung]')?.addEventListener('click',async e=>{
          const knopf=e.currentTarget
          knopf.disabled=true
          try {
            const r=await abrufen(f,'/loeschung?aufgabe='+a.aufgabe+'&kennung='+a.kennung,'POST')
            hinweis(r.geloescht?'Boat hat die Löschung bestätigt.':'Die Löschung ist noch nicht bestätigt. Prüfe den Stand in Boat.')
            if (r.geloescht) aktualisieren(f)
          } catch { hinweis('Prüfe deine Boat-Verbindung und den Löschstatus in Boat.') }
          finally { knopf.disabled=false }
        })
        abschnitt.querySelector('[data-abbrechen]')?.addEventListener('click',async e=>{
          e.currentTarget.disabled=true
          try { await abrufen(f,'/abbrechen?kennung='+a.kennung,'POST') }
          catch { hinweis('Der Abbruch wurde nicht bestätigt. Prüfe den aktuellen Stand.') }
          aktualisieren(f)
        })
        abschnitt.querySelector('[data-weiter]')?.addEventListener('click',()=>{
          const key=notizSchluessel()
          if (f.form.elements.inhalt.value.trim()) return hinweis('Sichere zuerst deinen Kommentar. Dein Entwurf bleibt erhalten.')
          notizen.set(key,{...notizen.get(key),wert:'@mitte '+a.agent+' '})
          zeichnen()
          const feld=$('#kommentar textarea')
          feld.setSelectionRange(feld.value.length,feld.value.length)
          schreibansicht.fokussieren(feld)
        })
        abschnitt.querySelector('[data-entwurf]')?.addEventListener('click',()=>{
          const key=notizSchluessel()
          const wert=f.form.elements.inhalt.value
          if (wert.trim()) return hinweis('Sichere zuerst deinen Kommentar. Dein Entwurf bleibt erhalten.')
          // Nicht als Markdown-Anweisung, Link oder neuer @mitte-Auftrag übernehmen.
          const zaun='\x60'.repeat(Math.max(3,...Array.from(a.antwort.matchAll(/\x60+/g),m=>m[0].length+1)))
          notizen.set(key,{...notizen.get(key),wert:'Ergebnis von '+namen[a.agent]+'\n\n'+zaun+'\n'+a.antwort+'\n'+zaun})
          zeichnen()
          schreibansicht.fokussieren($('#kommentar textarea'))
        })
        const film=abschnitt.querySelector('[data-agentenvideo]')
        if (film) ergebnis(f,a).then(eintrag=>zeigenNachher(f,eintrag,film)).catch(()=>{
          if (fenster===f) film.textContent='Das Video ließ sich nicht laden. Öffne die Aufgabe erneut.'
        })
        for (const details of abschnitt.querySelectorAll('details')) {
          details.ontoggle=async()=>{
            if (!details.open || details.dataset.geladen) return
            details.dataset.geladen='ja'
            const platz=details.lastElementChild
            platz.textContent='Wird geladen …'
            try {
              const eintrag=await ergebnis(f,a)
              if (details.hasAttribute('data-agentenmedien')) medien(f,eintrag,platz)
              else unterschied(eintrag,platz)
            } catch {
              delete details.dataset.geladen
              platz.textContent='Verbindung unterbrochen. Öffne die Ansicht erneut.'
            }
          }
        }
      }
    }
  }
  function vergroessern(bild,titel) {
    const dialog=document.createElement('dialog')
    dialog.className='medienvorschau'
    dialog.setAttribute('aria-label',titel)
    dialog.innerHTML=`<div><span>${text(titel)}</span><button type="button" aria-label="Vorschau schließen" autofocus>${icon('schliessen',20)}</button></div>`
    const gross=document.createElement('img')
    gross.src=bild.src
    gross.alt=bild.alt
    dialog.append(gross)
    dialog.querySelector('button').onclick=()=>dialog.close()
    dialog.onclick=e=>{ if (e.target===dialog) dialog.close() }
    dialog.onclose=()=>dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
  }
  const hinweise={unvollstaendig:'Der Bedienablauf kam hier nicht bis zum Ende.',fehler:'Die Aufnahme ist hier fehlgeschlagen.'}
  function rahmen(titel,inhalt) {
    const figur=document.createElement('figure'),label=document.createElement('figcaption')
    label.textContent=titel
    figur.append(label,inhalt)
    return figur
  }
  function standbild(dateien,stand,titel) {
    const bild=document.createElement('img'),taste=document.createElement('button')
    bild.src='data:image/png;base64,'+dateien[stand+'.png']
    bild.alt='Ansicht '+titel.toLowerCase()
    taste.type='button'
    taste.className='agentenbild'
    taste.setAttribute('aria-label',bild.alt+' vergrößern')
    taste.append(bild)
    taste.onclick=()=>vergroessern(bild,titel)
    return taste
  }
  function video(f,dateien,stand,titel) {
    const film=document.createElement('video')
    const inhalt=Uint8Array.from(atob(dateien[stand+'.mp4']),c=>c.charCodeAt(0))
    const quelle=URL.createObjectURL(new Blob([inhalt],{type:'video/mp4'}))
    f.abbruch.signal.addEventListener('abort',()=>URL.revokeObjectURL(quelle),{once:true})
    film.src=quelle
    if (dateien[stand+'.png']) film.poster='data:image/png;base64,'+dateien[stand+'.png']
    film.controls=film.playsInline=true
    film.setAttribute('aria-label','Video '+titel.toLowerCase())
    return film
  }
  // Direkt unter der Antwort steht nur der neue Stand. Ohne Video genügt das Bild.
  function zeigenNachher(f,{medien:dateien},ort) {
    if (dateien['nachher.mp4']) ort.replaceChildren(video(f,dateien,'nachher','Nachher'))
    else if (dateien['nachher.png']) ort.replaceChildren(standbild(dateien,'nachher','Nachher'))
  }
  function medien(f,{medien:dateien,aufnahme},ort) {
    ort.replaceChildren()
    const staende=[['vorher','Vorher'],['nachher','Nachher']]
    for (const [endung,bauen] of [['.png',(stand,titel)=>rahmen(titel+(hinweise[aufnahme?.[stand]]?' · '+hinweise[aufnahme[stand]]:''),standbild(dateien,stand,titel))],
      ['.mp4',(stand,titel)=>rahmen('Video '+titel.toLowerCase(),video(f,dateien,stand,titel))]]) {
      const reihe=document.createElement('div')
      reihe.className='agentenbilder'
      for (const [stand,titel] of staende) if (dateien[stand+endung]) reihe.append(bauen(stand,titel))
      if (reihe.childElementCount) ort.append(reihe)
    }
  }
  function unterschied(a,ort) {
    const patch=a.patch
    if (!patch) throw new Error()
    ort.innerHTML=`<div class="agentenfuss">Ausgangsstand ${text(a.basis.slice(0,8))}
      <button type="button">Patch speichern</button></div><pre tabindex="0" aria-label="Dateiänderungen"></pre>`
    const code=ort.querySelector('pre')
    // Beschränkte Vorschau. Die heruntergeladene Datei enthält den vollständigen Patch.
    const zeilen=patch.slice(0,60000).split('\n')
    for (const zeile of zeilen.slice(0,600)) {
      const span=document.createElement('span')
      if (zeile.startsWith('+')) span.className='hinzu'
      if (zeile.startsWith('-')) span.className='weg'
      span.textContent=zeile+'\n'
      code.append(span)
    }
    if (zeilen.length>600 || patch.length>60000) code.append('Gekürzte Ansicht. Speichere den Patch für alle Änderungen.')
    ort.querySelector('button').onclick=()=>{
      const link=document.createElement('a')
      link.href=URL.createObjectURL(new Blob([patch],{type:'text/plain'}))
      link.download='mitte-'+a.kennung+'.patch'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    }
  }
  async function aktualisieren(f) {
    if (fenster!==f) return
    // Die Rückkehr aus Boat kann in eine laufende Abfrage fallen.
    if (f.liest) return void (f.nochmal=true)
    clearTimeout(zeitgeber)
    f.liest=true
    try {
      const stand=await abrufen(f,f.kommentar?'?aufgabe='+f.alt.id:'')
      if (fenster!==f) return
      f.stand=stand
      f.wiederholen=f.unterbrochen=false
      verbindung(f)
      zeigen(f,stand.auftraege)
      if (stand.auftraege.some(a=>a.aktiv)) zeitgeber=setTimeout(()=>aktualisieren(f),2000)
      else if (stand.auftraege.some(a=>a.live)) zeitgeber=setTimeout(()=>aktualisieren(f),15000)
    } catch {
      if (fenster!==f) return
      f.unterbrochen=true
      if (f.stand?.auftraege.some(a=>a.aktiv) || f.wiederholen) {
        f.wiederholen=true
        zeitgeber=setTimeout(()=>aktualisieren(f),5000)
      }
      f.stand=null
    } finally {
      f.liest=false
      if (f.nochmal) {
        f.nochmal=false
        aktualisieren(f)
      }
    }
  }
  function anzeigen() {
    const bisher=fenster
    fenster?.abbruch.abort()
    clearTimeout(zeitgeber)
    fenster=null
    if (seite!=='aufgabe') return
    const form=$('#aufgaben-editor')||$('#kommentar')
    if (!form) return
    const kommentar=form.id==='kommentar',alt=aufgaben.find(a=>a.id===id)
    const feld=document.createElement('div')
    feld.className='agentenwahl'
    feld.hidden=true
    feld.innerHTML=`<div class="agentenkopf">${marke}<strong>Verbinde dein Boat-Konto</strong></div>
      <div>Mit @mitte bearbeitet ein Agent deine Aufgabe in deinem Boat-Konto. Boat und der Modellanbieter erhalten dafür Titel, Beschreibung und deine Anweisung, bei Folgeaufträgen auch das letzte Ergebnis. VM und Modell laufen auf deine Kosten, aus deinem Boat-Guthaben höchstens 5 Cent pro Auftrag.</div>
      <div class="agentenfuss" data-boat></div>`
    if (kommentar) form.prepend(feld)
    else form.querySelector('.entwurfsfehler').before(feld)
    const f=fenster={kommentar,form,feld,alt,konto:profil().id,abbruch:new AbortController(),ergebnisse:new Map(),orte:alle('[data-auftraege]')}
    form.addEventListener('input',()=>vorschau(f),{signal:f.abbruch.signal})
    window.addEventListener('focus',()=>{ if (f.wunsch || f.stand) aktualisieren(f) },{signal:f.abbruch.signal})
    // Ein Datenabgleich zeichnet die Seite neu. Bis zur nächsten Antwort gilt der bekannte Stand, damit Karten stehen und Senden möglich bleiben.
    if (bisher?.stand && bisher.kommentar===kommentar && bisher.alt?.id===alt?.id && bisher.konto===f.konto) {
      f.stand=bisher.stand
      verbindung(f)
      zeigen(f,f.stand.auftraege)
    } else vorschau(f)
    if (kommentar && (aufgabe(alt) || alt.kommentare.some(k=>!k.geloescht && anrede(k.inhalt)))) aktualisieren(f)
  }
  function vorbereiten(form,aufgabe,entwurf) {
    const f=fenster
    if (!f || f.form!==form) return
    vorschau(f)
    if (!f.wunsch) return
    if (!f.stand?.verbunden) {
      const text=f.unterbrochen?'Verbindung unterbrochen. Versuche es erneut. Dein Entwurf bleibt erhalten.':
        !f.stand?'Die Verbindung wird geprüft. Versuche es gleich erneut.':
          f.stand.eingerichtet?'Verbinde zuerst dein persönliches Boat-Konto. Dein Entwurf bleibt erhalten.':
            'Boat ist noch nicht eingerichtet. Dein Entwurf bleibt erhalten.'
      aktualisieren(f)
      hinweis(text)
      return false
    }
    entwurf.auftragskennung??=neuId()
    // Ein Kommentar baut immer auf dem letzten hier sichtbaren Ergebnis auf.
    return {kennung:entwurf.auftragskennung,aufgabe,agent:f.wunsch.agent||standard,
      vorgaenger:f.kommentar && f.stand.auftraege.find(nutzbar)?.kennung||null}
  }
  // Unter Sicherheit steht die Verbindung nur, solange sie besteht und sich hier lösen lässt.
  async function kontozeile(ort) {
    // Ohne Einwilligung ist nur das Konto geöffnet, nicht der Arbeitsbereich.
    if (document.body.classList.contains('nur-konto')) return
    const rufen=async(pfad,method)=>{
      const r=await fetch(wurzel+pfad,{method,signal:AbortSignal.timeout(25000),headers:{'X-Mitte-Profil':String(profil().id)}})
      if (!r.ok) throw new Error()
      return r.json()
    }
    const stand=await rufen('','GET').catch(()=>null)
    if (!stand?.trennbar || !ort?.isConnected) return
    ort.innerHTML='<h2>Boat</h2><div class="geraet verteilt"><span role="status">Verbunden für Aufträge an @mitte</span><button class="sekundaer" type="button">Boat trennen</button></div>'
    ort.hidden=false
    const taste=ort.querySelector('button')
    taste.onclick=async()=>{
      taste.disabled=true
      try {
        const r=await rufen('/trennen','POST')
        ort.querySelector('span').textContent=r.widerrufen?'Boat ist getrennt.':'Lokal getrennt. Prüfe die Freigabe in Boat.'
        taste.remove()
      } catch {
        taste.disabled=false
        hinweis('Die Trennung wurde nicht bestätigt.')
      }
    }
  }
  return {anzeigen,vorbereiten,kontozeile,verbunden:()=>!!fenster?.stand?.verbunden}
})()
