const termine=(()=>{
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  const datum=t=>new Date(t).toLocaleString('de-DE',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',year:'numeric'})
  const lokal=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16)
  const name=k=>daten.konten.find(p=>p.konto===k)?.name??'Ehemaliges Mitglied'
  const alleNamen=t=>t.kreis.map(k=>text(name(k))).join(', ')
  const ortText=ort=>ort.art==='livekit'?'MITTE Video · LiveKit':ort.art==='adresse'?text(ort.wert):'Externer Videolink'
  const auswahl={ja:'Ja',vielleicht:'Vielleicht',nein:'Nein'}
  const abgelaufen=t=>t.abgesagt || (t.zeit?t.zeit+(t.dauer+(t.ort.art==='livekit'?15:0))*60000<=Date.now():t.zeiten.at(-1)<=Date.now())
  const eintritt=t=>t.zeit && !t.abgesagt && Date.now()>=t.zeit-900000 && Date.now()<t.zeit+(t.dauer+15)*60000
  const kennung=t=>t.abgesagt?'Abgesagt':abgelaufen(t)?'Vorbei':t.zeit?'Bestätigt':t.antworten[profil().id]?'Geantwortet':'Terminfindung'
  const host=()=>profil().konferenz
  const versandhinweis=()=>profil().terminversand?'Die Gäste erhalten je nach Einstellung eine E-Mail.':'Es wird keine E-Mail verschickt.'
  const rahmen=(art='',quelle='')=>`<div data-termine="${art}" data-quelle="${text(quelle)}"></div>`
  let liste=[],konto,abfrage=0,uhr
  const stand=new WeakMap()
  const mitglieder=()=>daten.konten.filter(p=>p.konto && p.status==='aktiv' && p.konto!==profil().id)
  function start() {
    return host()?rahmen('start'):''
  }
  // Der private Termin bleibt getrennt vom gemeinsamen Kommentartext und dessen Nummerierung.
  function verlauf(art,nr) {
    return host() && nr?rahmen(art,nr):''
  }
  const erstelltAm=t=>t.erstellt??t.geaendert
  function karte(t) {
    const von=name(t.von)
    const beendet=abgelaufen(t)
    const aktion=beendet || t.zeit?'Termin ansehen':t.antworten[profil().id]?'Antwort ändern':'Verfügbarkeit angeben'
    const wann=t.zeit?datum(t.zeit):t.zeiten.length===1?'Vorschlag für '+datum(t.zeiten[0]):t.zeiten.length+' Terminvorschläge'
    const status=t.abgesagt?'Abgesagt':beendet?'Vorbei':t.zeit?'Fester Termin':'Terminfindung'
    const erstellt=erstelltAm(t)
    return `<article class="termin-beitrag" data-terminbeitrag="${t.id}">
      <div class="beitragskopf">${profilverweis(von,`<strong>${text(von)}</strong>`)}
        <time datetime="${new Date(erstellt).toISOString()}" title="${datum(erstellt)}">${abstand(erstellt)}</time>
      </div>
      <a class="termin-karte" href="/os/termine/${t.id}">
        <span class="termin-art">${icon('kalender',16)} ${status} · Nur für Eingeladene</span>
        <strong>${text(t.titel)}</strong>
        <span>${wann} · ${t.dauer} Min.${t.abgesagt?'':' · '+ortText(t.ort)}</span>
        <span class="termin-ziel">${aktion} ${icon('rechts',14)}</span>
      </a>
    </article>`
  }
  function verlaufZeichnen(feld) {
    const eltern=feld.parentElement
    const passend=liste.filter(t=>t.quelle?.art===feld.dataset.termine && t.quelle.id===feld.dataset.quelle)
      .sort((a,b)=>erstelltAm(a)-erstelltAm(b))
    const vorhandene=new Map([...eltern.querySelectorAll(':scope > [data-terminbeitrag]')].map(e=>[e.dataset.terminbeitrag,e]))
    const zeilen=eltern.querySelectorAll(':scope > [data-verlauf-zeit]')
    let i=zeilen.length-1,anker=feld
    const unten=eltern.id==='nachrichtenverlauf' && eltern.scrollHeight-eltern.clientHeight-eltern.scrollTop<4
    for (const t of passend.reverse()) {
      while (i>=0 && Number(zeilen[i].dataset.verlaufZeit)>erstelltAm(t)) {
        const danach=zeilen[i--]
        anker=danach.previousElementSibling?.classList.contains('leselinie')?danach.previousElementSibling:danach
      }
      const alt=vorhandene.get(t.id)
      vorhandene.delete(t.id)
      const html=karte(t)
      if (alt && stand.get(alt)===html) {
        anker=alt
        continue
      }
      const fokus=alt?.querySelector(':focus')?.className
      alt?.remove()
      anker.insertAdjacentHTML('beforebegin',html)
      anker=anker.previousElementSibling
      stand.set(anker,html)
      if (fokus) anker.querySelector(fokus==='profilverweis'?'.profilverweis':'.termin-karte')?.focus({preventScroll:true})
    }
    for (const alt of vorhandene.values()) alt.remove()
    feld.hidden=true
    feld.replaceChildren()
    if (unten) eltern.scrollTop=eltern.scrollHeight
  }
  function ansicht() {
    if (!host()) return kopf('Termine')+'<p class="leer">Termine sind hier noch nicht verfügbar.</p>'
    const detail=id && id!=='archiv'
    if (detail) return '<a class="weiter" href="/os/termine">← Alle Termine</a>'+rahmen('liste')
    return kopf('Termine',
      `<div class="termin-aktionen"><button type="button" class="sekundaer" data-planen="">${icon('kalender',16)} Termin finden</button>
       <button type="button" class="primaer" data-planen="" data-fest>${icon('plus',16)} Fester Termin</button></div>`)+
      `<div class="reiter"><a href="/os/termine" ${!id?'aria-current="page"':''}>Anstehend</a>
        <a href="/os/termine/archiv" ${id?'aria-current="page"':''}>Vergangen &amp; abgesagt</a></div>`+rahmen('liste')
  }
  function beitritt(t) {
    if (!eintritt(t) || t.ort.art==='adresse') return ''
    const video=t.ort.art==='livekit'
    if (video && (host()==='fehlt' || inDesktopApp())) return ''
    const ziel=video?'/os/konferenz/'+t.id:t.ort.wert
    return `<a class="primaer termin-beitritt" target="_blank" rel="noopener noreferrer" href="${text(ziel)}"
      aria-label="Videoanruf beitreten – ${text(t.titel)}"><span>Videoanruf </span>beitreten ↗</a>`
  }
  function zeilen(liste) {
    return '<div class="liste">'+liste.map(t=>{
      const direkt=beitritt(t)
      const status=!abgelaufen(t) && !t.zeit && !t.antworten[profil().id]?'Deine Antwort fehlt':kennung(t)
      const zeit=t.zeit?datum(t.zeit):t.zeiten.length===1?datum(t.zeiten[0]):t.zeiten.length+' Vorschläge'
      return `<div class="termin-zeile-liste"><a class="reihe" href="/os/termine/${t.id}">
        <span class="ergebnis">${icon('kalender',18)}</span><span class="beschreibung">
        <strong>${text(t.titel)}</strong><small>${status} · ${zeit} · ${t.dauer} Min.</small></span>${direkt?'':icon('rechts',16)}</a>${direkt}</div>`
    }).join('')+'</div>'
  }
  function quelle(t) {
    const q=t.quelle
    if (!q) return ''
    if (q.art==='chat') {
      const g=gemeinsam.gespraeche().find(g=>g.verlauf.some(m=>m.id===q.id))
      return g?`<a class="weiter" href="/os/${text(g.ziel)}">Zum Gespräch →</a>`:''
    }
    return `<a class="weiter" href="/os/${q.art}/${q.id}">${q.art==='frage'?'Zur Diskussion':q.art==='wissen'?'Zum Artikel':'Zur Aufgabe'} →</a>`
  }
  function verfuegbarkeit(t) {
    const ich=profil().id
    const zeilen=t.zeiten.map((zeit,i)=>{
      const zeitpunkt=datum(zeit)
      const alt=zeit<=Date.now()
      const antworten=Object.entries(auswahl).map(([wahl,titel])=>{
        const leute=t.kreis.filter(k=>t.antworten[k]?.[i]===wahl)
        return `<label><input type="radio" name="zeit-${i}" value="${wahl}" ${t.antworten[ich]?.[i]===wahl?'checked':''} ${alt?'disabled':'required'}>
          <span>${titel} · ${leute.length}</span></label>`
      }).join('')
      return `<fieldset><legend>${zeitpunkt}${alt?' · vorbei':''}</legend><div class="termin-wahl">${antworten}</div>
        <small>${t.kreis.filter(k=>t.antworten[k]?.[i]).map(k=>text(name(k))+' – '+auswahl[t.antworten[k][i]]).join(' · ')}</small></fieldset>`
    }).join('')
    return `<p>${abgelaufen(t)?'Die Terminfindung ist beendet.':'Wann kannst du? Alle Eingeladenen sehen deine Antwort.'}</p>
      <form data-terminantwort>${zeilen}${abgelaufen(t)?'':`<button class="sekundaer">${t.antworten[ich]?'Antwort ändern':'Verfügbarkeit speichern'}</button>`}
      <p class="termin-fehler" role="status"></p></form>`
  }
  function zeitraum(t) {
    const ende=new Date(t.zeit+t.dauer*60000)
    const gleicherTag=new Date(t.zeit).toDateString()===ende.toDateString()
    const bis=gleicherTag?ende.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}):datum(ende)
    return datum(t.zeit)+'–'+bis+' Uhr'
  }
  function treffpunkt(t,direkt) {
    if (t.abgesagt || abgelaufen(t)) return ''
    if (t.ort.art==='adresse') return text(t.ort.wert)
    if (t.ort.art==='link') return direkt?'':`<a class="weiter" target="_blank" rel="noopener noreferrer" href="${text(t.ort.wert)}">Videolink öffnen ↗</a>`
    if (host()==='fehlt') return 'MITTE Video ist hier noch nicht eingerichtet.'
    if (!eintritt(t)) return 'MITTE Video · Einlass ab '+datum(t.zeit-900000)
    if (inDesktopApp()) return 'Im Browser öffnen · '+text(location.origin+'/os/konferenz/'+t.id)
    return ''
  }
  function details(t) {
    if (!t) return '<p class="leer">Dieser Termin ist für dich nicht verfügbar.</p>'
    const eigen=t.von===profil().id
    const planen=eigen && !abgelaufen(t) && (!t.zeit || t.zeit+t.dauer*60000>Date.now())
    const direkt=beitritt(t)
    const ort=t.zeit?treffpunkt(t,direkt):ortText(t.ort)
    const gaeste=t.kreis.filter(k=>k!==t.von).map(k=>text(name(k)))
    const mehr=gaeste.length>3
    const gastliste=mehr?`<details><summary>${gaeste.length} Gäste</summary>${gaeste.join(', ')}</details>`:gaeste.join(', ')
    const kalender=t.zeit?`<a class="weiter" download href="/api/termine/${t.id}/kalender.ics"
      title="Kalenderdatei (.ics) mit deiner eigenen E-Mail-Adresse">${icon('kalender',16)} ${t.abgesagt?'Absage herunterladen':t.folge?'Kalender aktualisieren':'Zum Kalender hinzufügen'}</a>`:''
    return `<article class="termin-detail" data-termin="${t.id}" data-version="${t.version}">
      <div class="termin-kopf"><div>
        <h1>${text(t.titel)}</h1>
        <div class="termin-datum"><span class="termin-status">${kennung(t)}</span>
          ${t.zeit?` · <time title="${text(zone)}" datetime="${new Date(t.zeit).toISOString()}">${zeitraum(t)}</time>`:''} · ${t.dauer} Min.</div>
        ${ort?`<div class="leise">${ort}</div>`:''}
      </div>${direkt}</div>
      <div class="termin-autor">${profilverweis(name(t.von))} <span class="leise">· ${mehr?'':gaeste.length===1?'Gast':'Gäste'}</span>
        ${mehr?gastliste:`<span class="leise">${gastliste}</span>`}</div>
      ${t.zeit || t.abgesagt?'':verfuegbarkeit(t)}
      <div class="termin-links">${kalender}${quelle(t)}
        ${planen && !t.zeit?'<button class="primaer" data-bestaetigen>Termin festlegen</button>':''}
        ${eigen?`<details class="termin-optionen"><summary>Weitere Optionen</summary>
          <div class="termin-aktionen">
          ${planen && t.zeit?'<button class="weiter" data-bestaetigen>Termin ändern</button>':''}
          <a class="weiter" href="/api/termine/${t.id}/vorschau" target="_blank" rel="noopener">Mailvorschau ↗</a>
          ${planen?`<button class="weiter" data-absagen>${t.zeit?'Termin absagen':'Terminfindung beenden'}</button>`:''}
          </div></details>`:''}
      </div>
      </article>`
  }

  function anzeigenIn(feld) {
    const art=feld.dataset.termine
    const aktuell=liste.filter(t=>!abgelaufen(t)).sort((a,b)=>(a.zeit||a.zeiten.find(z=>z>Date.now()))-(b.zeit||b.zeiten.find(z=>z>Date.now())))
    if (art==='start') {
      const meine=aktuell.filter(t=>t.zeit || t.von===profil().id || !t.antworten[profil().id])
      return meine.length?`<section>${abschnitt('Deine Termine','<a class="weiter" href="/os/termine">Alle ansehen →</a>')}${zeilen(meine.slice(0,3))}</section>`:''
    }
    if (id && id!=='archiv') return details(liste.find(t=>t.id===id))
    const sicht=id?liste.filter(abgelaufen).reverse():aktuell
    return sicht.length?zeilen(sicht):'<p class="leer">Hier gibt es noch keine Termine.</p>'
  }
  async function senden(pfad,methode='GET',befehl) {
    const antwort=await fetch('/api/termine'+pfad,{method:methode,headers:{'X-Mitte-Profil':String(profil().id),'Content-Type':'application/json'},body:JSON.stringify(befehl)})
    if (!antwort.ok) throw Object.assign(new Error(({400:'Prüfe Zeiten, Ort und Empfänger.',401:'Bitte melde dich erneut an.',
      403:'Dafür fehlt dir die Berechtigung.',404:'Dieser Termin ist nicht verfügbar.',
      409:'Der Termin hat sich geändert. Bitte öffne ihn erneut und prüfe die Antworten.'})[antwort.status]||'Speichern fehlgeschlagen.'),{status:antwort.status})
    return antwort.json()
  }
  function zeichne(feld) {
    if (!['liste','start'].includes(feld.dataset.termine)) return verlaufZeichnen(feld)
    const html=anzeigenIn(feld)
    if (stand.get(feld)===html) return
    const offen=feld.querySelector('.termin-optionen[open]')
    stand.set(feld,html)
    feld.innerHTML=html
    if (offen) feld.querySelector('.termin-optionen')?.setAttribute('open','')
    feld.hidden=!html
    const artikel=feld.querySelector('[data-termin]')
    if (!artikel) return
    const t=liste.find(t=>t.id===artikel.dataset.termin)
    const form=artikel.querySelector('form')
    if (form) form.oninput=()=>{form.dataset.eingabe='1'}
    if (form) form.onsubmit=async e=>{
      e.preventDefault()
      const werte=t.zeiten.map((z,i)=>form.elements['zeit-'+i].value || null)
      await speichern(form,t,{aktion:'antwort',werte,vorher:t.antworten[profil().id]??null})
    }
    const ok=artikel.querySelector('[data-bestaetigen]')
    if (ok) {
      ok.onclick=()=>festlegen(t)
      artikel.querySelector('[data-absagen]').onclick=()=>festlegen(t,true)
    }
  }
  async function anzeigen() {
    clearTimeout(uhr)
    const nr=++abfrage
    if (!host()) return
    for (const taste of alle('[data-planen]')) taste.onclick=()=>erstellen(taste.dataset.planen,taste.dataset.quelle,{fest:taste.hasAttribute('data-fest')})
    const felder=alle('[data-termine]')
    if (!felder.length) return
    if (konto!==profil().id) { liste=[]; konto=profil().id }
    try {
      const termine=await senden('')
      if (nr!==abfrage || konto!==profil().id) return
      liste=termine
      for (const feld of felder) if (feld.isConnected) zeichne(feld)
    } catch {
      if (nr===abfrage) for (const feld of felder) if (feld.isConnected && !feld.firstChild) {
        feld.hidden=false
        feld.innerHTML='<p class="leise">Termine konnten nicht geladen werden. <button class="weiter">Erneut versuchen</button></p>'
        feld.querySelector('button').onclick=anzeigen
      }
    } finally {
      if (nr===abfrage) uhr=setTimeout(auffrischen,15000)
    }
  }
  function auffrischen() {
    if (document.hidden || $('.termin-dialog[open], [data-terminantwort]:focus-within, [data-terminantwort][data-eingabe]')) uhr=setTimeout(auffrischen,4000)
    else anzeigen()
  }
  async function speichern(form,t,befehl) {
    const taste=form.querySelector('button[type=submit],button:not([type])')
    if (taste.disabled) return
    const status=form.querySelector('.termin-fehler')
    taste.disabled=true
    try {
      if (profil().terminversand && befehl.aktion!=='antwort') befehl.perMail=true
      const ziel=await senden(t?'/'+t.id:'',t?'PUT':'POST',t?{...befehl,version:t.version}:befehl)
      ++abfrage
      if (!form.isConnected || konto!==profil().id) return anzeigen()
      form.closest('dialog')?.close()
      if (weg()==='termine/'+ziel.id) {
        liste=[ziel]
        zeichne($('[data-termine="liste"]'))
        hinweis(befehl.aktion==='antwort'?'Deine Antwort ist gespeichert.':ziel.abgesagt?'Abgesagt.':'Termin gespeichert.')
      } else if (!t && befehl.quelle && form.dataset.ausKommentar) {
        liste=[...liste.filter(t=>t.id!==ziel.id),ziel]
        const feld=alle('[data-termine]').find(f=>f.dataset.termine===ziel.quelle.art && f.dataset.quelle===ziel.quelle.id)
        if (feld) {
          verlaufZeichnen(feld)
          feld.parentElement.querySelector(`[data-terminbeitrag="${ziel.id}"]`)?.scrollIntoView({block:'nearest'})
        }
        hinweis(ziel.kreis.length===2?'Eine Person in MITTE OS eingeladen.':(ziel.kreis.length-1)+' Personen in MITTE OS eingeladen.')
      } else navigieren('termine/'+ziel.id)
      await anzeigen()
    } catch (e) {
      if (e.status===409) {
        const neu=document.createElement('button')
        neu.type='button'
        neu.className='weiter'
        neu.textContent='Aktuellen Stand laden'
        neu.onclick=()=>{
          form.closest('dialog')?.close()
          delete form.dataset.eingabe
          anzeigen()
        }
        status.replaceChildren(e.message,' ',neu)
        return
      }
      status.textContent=e instanceof TypeError?'Verbindung unterbrochen. Versuche es erneut.':e.message
    } finally { taste.disabled=false }
  }
  function dialog(titel,inhalt,aktion) {
    const fenster=document.createElement('dialog')
    fenster.className='termin-dialog'
    fenster.setAttribute('aria-labelledby','termin-kopf')
    fenster.innerHTML=`<form><div class="termin-inhalt"><h2 id="termin-kopf">${titel}</h2>${inhalt}</div>
      <p class="termin-fehler" role="alert"></p>
      <div class="termin-aktionen"><button type="button" class="weiter">Abbrechen</button><button type="submit" class="primaer">${aktion}</button></div></form>`
    document.body.append(fenster)
    const form=fenster.querySelector('form')
    form.querySelector('.termin-aktionen .weiter').onclick=()=>fenster.close()
    fenster.onclose=()=>fenster.remove()
    fenster.showModal()
    return form
  }
  function ortFeld(ort={art:host()==='fehlt'?'link':'livekit'}) {
    return `<div class="termin-ort"><label>Ort<select name="art">
      ${[['livekit','MITTE Video · LiveKit'],['link','Eigener Videolink'],['adresse','Vor Ort']].map(([wert,name])=>`<option value="${wert}" ${wert===ort.art?'selected':''} ${wert==='livekit' && host()==='fehlt'?'disabled':''}>${name}</option>`).join('')}
      </select></label><label data-ort><span></span><input name="ort" value="${text(ort.wert||'')}"></label></div>`
  }
  function ortVerbinden(form) {
    const {art,ort}=form.elements
    function wechseln() {
      const video=art.value==='livekit'
      const link=art.value==='link'
      ort.closest('label').hidden=ort.disabled=video
      ort.required=!video
      ort.type=link?'url':'text'
      ort.maxLength=link?1000:160
      ort.previousElementSibling.textContent=link?'Link mit https://':'Adresse'
      if (link) ort.pattern='https://.+'
      else ort.removeAttribute('pattern')
    }
    art.onchange=wechseln
    wechseln()
    return ()=>({art:art.value,...!ort.disabled && {wert:ort.value.trim()}})
  }
  function gaesteVerbinden(form,personen,teams,voraus) {
    const gruppe=form.elements.gruppe
    const gewaehlt=new Set()
    const namen=form.querySelector('.ausgewaehlt')
    const feld=form.querySelector('[role=combobox]')
    const liste=form.querySelector('#termin-treffer')
    const leer=form.querySelector('[data-leer]')
    const hinweis=form.querySelector('[data-teamhinweis]')
    let treffer=[],index=-1
    function schliessen() {
      index=-1
      liste.hidden=leer.hidden=true
      feld.setAttribute('aria-expanded','false')
      feld.removeAttribute('aria-activedescendant')
    }
    function anzeigen() {
      schliessen()
      feld.value=''
      namen.innerHTML=personen.filter(p=>gewaehlt.has(p.konto)).map(p=>
        `<button type="button" data-konto="${p.konto}" aria-label="${text(p.name)} entfernen">
          ${bild(p.name)}<span>${text(p.name)}</span>${icon('schliessen',13)}</button>`).join('')
      namen.parentElement.hidden=!gewaehlt.size
      hinweis.textContent=gruppe?.value.startsWith('team-') && !gewaehlt.size?'Keine weiteren aktiven Mitglieder in diesem Team.':''
      form.querySelector('.termin-fehler').textContent=''
    }
    function vorauswaehlen() {
      const wert=gruppe?.value??'beteiligte'
      const team=wert.startsWith('team-')?teams[Number(wert.slice(5))]:null
      const auswahl=new Set(wert==='beteiligte'?voraus:team?.mitglieder)
      gewaehlt.clear()
      for (const p of personen) if (wert==='alle' || auswahl.has(p.name)) gewaehlt.add(p.konto)
      anzeigen()
    }
    if (gruppe) gruppe.onchange=vorauswaehlen
    vorauswaehlen()
    function einzeln(konto) {
      if (gruppe) gruppe.value=''
      if (gewaehlt.has(konto)) gewaehlt.delete(konto)
      else gewaehlt.add(konto)
      anzeigen()
      feld.focus()
    }
    namen.onclick=e=>{
      const taste=e.target.closest('button')
      if (taste) einzeln(Number(taste.dataset.konto))
    }
    function suchen() {
      schliessen()
      const suche=feld.value.trim().toLowerCase()
      if (!suche) return
      treffer=personen.filter(p=>!gewaehlt.has(p.konto) && p.name.toLowerCase().includes(suche)).slice(0,6)
      leer.hidden=!!treffer.length
      if (!treffer.length) return
      liste.innerHTML=treffer.map((p,i)=>`<div role="option" aria-selected="false" id="termin-gast-${i}" data-index="${i}">
        ${bild(p.name)}${text(p.name)}</div>`).join('')
      liste.hidden=false
      feld.setAttribute('aria-expanded','true')
      liste.scrollIntoView({block:'nearest'})
    }
    feld.oninput=feld.onfocus=suchen
    feld.onblur=schliessen
    feld.onkeydown=e=>{
      if (e.isComposing) return
      if (e.key==='Escape' && feld.value) {
        e.preventDefault()
        feld.value=''
        return schliessen()
      }
      if (e.key==='Enter') {
        e.preventDefault()
        if (!liste.hidden && (index>=0 || treffer.length===1)) einzeln(treffer[Math.max(0,index)].konto)
        return
      }
      if (liste.hidden || !['ArrowUp','ArrowDown'].includes(e.key)) return
      e.preventDefault()
      if (index>=0) liste.children[index].setAttribute('aria-selected','false')
      if (e.key==='ArrowDown') index=(index+1)%treffer.length
      else index=index<=0?treffer.length-1:index-1
      const aktiv=liste.children[index]
      aktiv.setAttribute('aria-selected','true')
      feld.setAttribute('aria-activedescendant',aktiv.id)
      aktiv.scrollIntoView({block:'nearest'})
    }
    liste.onmousedown=e=>e.preventDefault()
    liste.onclick=e=>{
      const option=e.target.closest('[data-index]')
      if (option) einzeln(treffer[option.dataset.index].konto)
    }
    return gewaehlt
  }
  function erstellen(art,nr,{fest=false,ausKommentar=false}={}) {
    const f=({frage:fragen,aufgabe:aufgaben,wissen:daten.dokumente})[art]?.find(e=>e.id===nr)
    const g=art==='chat'?gemeinsam.gespraeche().find(g=>g.verlauf.some(m=>m.id===nr)):null
    if (art && !g && !f) return hinweis('Dieser Beitrag ist nicht mehr verfügbar.')
    const quelle=f?.fassungen?.at(-1)??f
    const voraus=g?g.an:f?[quelle.person,f.erstelltVon,...(f.beitraege??f.kommentare??[]).map(b=>b.person)]:[]
    const personen=mitglieder().filter(p=>!g || voraus.includes(p.name))
    const beteiligt=personen.some(p=>voraus.includes(p.name))
    const teams=g?[]:daten.teams
    const vorschlag=Math.ceil(Date.now()/3600000)*3600000+3600000
    const feld=zeit=>`<div class="termin-zeit"><input name="zeit" type="datetime-local" aria-label="Terminvorschlag" value="${lokal(zeit)}" required>
      <button type="button" class="symbol" aria-label="Vorschlag entfernen">${icon('schliessen',16)}</button></div>`
    const vorgang=neuId()
    const form=dialog('Termin planen',`
      <fieldset class="termin-modus" aria-label="Art des Termins">
        <label><input type="radio" name="modus" value="fest" ${fest?'checked':''}><span>Fester Termin</span></label>
        <label><input type="radio" name="modus" value="suche" ${fest?'':'checked'}><span>Termin finden</span></label>
      </fieldset>
      <label>Titel<input name="titel" autofocus required maxlength="160" placeholder="Worum geht es?" value="${text(quelle?.titel??'')}"></label>
      <fieldset><legend><span data-beginn></span> · ${zone}</legend><div data-zeiten>${feld(vorschlag)}${feld(vorschlag+86400000)}</div>
      <button type="button" class="termin-mehr">+ Weitere Zeit</button></fieldset>
      <div class="termin-zeile"><label>Dauer (Min.)<input type="number" name="dauer" min="5" max="480" step="1" value="45" required></label>
      ${ortFeld()}</div>
      <fieldset><legend>Wen möchtest du einladen?</legend>
      ${g?'<p>Nur Personen aus diesem Chat können teilnehmen.</p>':`<select aria-label="Personen vorauswählen" name="gruppe">
        <option value="">Einzelne Mitglieder</option>${beteiligt?'<option value="beteiligte" selected>Beteiligte aus dem Beitrag</option>':''}
        ${teams.map((t,i)=>`<option value="team-${i}">Team ${text(t.name)}</option>`).join('')}
        ${profil().verwaltung?'<option value="alle">Alle Mitglieder</option>':''}</select>`}
      <div class="empfangswahl termin-gaeste"><div class="ausgewaehlt" aria-live="polite"></div></div>
      <small data-teamhinweis role="status"></small>
      <input type="text" role="combobox" aria-label="Mitglied suchen" placeholder="Name eingeben …" autocomplete="off"
        aria-autocomplete="list" aria-controls="termin-treffer" aria-expanded="false" data-1p-ignore>
      <div id="termin-treffer" role="listbox" aria-label="Passende Mitglieder" hidden></div>
      <small data-leer role="status" hidden>Keine weiteren Treffer.</small>
      <small>Du bist dabei. Nur Eingeladene sehen den Termin und alle Antworten. Die Gästeliste bleibt fest. ${versandhinweis()}</small></fieldset>
      ${ausKommentar?'<small>Die Einladung erscheint im Verlauf und unter „Termine“. Dein Text bleibt als Entwurf erhalten.</small>':''}`,'Terminfindung starten')
    if (ausKommentar) form.dataset.ausKommentar='1'
    const gaesteAuswahl=gaesteVerbinden(form,personen,teams,voraus)
    const ort=ortVerbinden(form)
    const zeiten=form.querySelector('[data-zeiten]')
    const mehr=form.querySelector('.termin-mehr')
    function abgleichen() {
      fest=form.elements.modus.value==='fest'
      form.querySelector('[data-beginn]').textContent=fest?'Beginn':'Vorschläge'
      form.querySelector('[type=submit]').textContent=fest?'Termin anlegen':'Terminfindung starten'
      mehr.hidden=fest || zeiten.children.length>=12
      for (const [i,zeile] of [...zeiten.children].entries()) {
        const input=zeile.querySelector('input')
        zeile.hidden=input.disabled=fest && i>0
        input.setAttribute('aria-label',fest?'Beginn':'Terminvorschlag '+(i+1))
        zeile.querySelector('button').hidden=fest || zeiten.children.length===1
      }
    }
    form.querySelector('.termin-modus').onchange=abgleichen
    abgleichen()
    mehr.onclick=()=>{
      const letzter=zeiten.lastElementChild.querySelector('input').value
      zeiten.insertAdjacentHTML('beforeend',feld((Date.parse(letzter)||vorschlag)+86400000))
      abgleichen()
      zeiten.lastElementChild.querySelector('input').focus()
    }
    zeiten.onclick=e=>{
      if (e.target.closest('button') && zeiten.children.length>1) e.target.closest('.termin-zeit').remove()
      abgleichen()
    }
    const gruppe=form.elements.gruppe
    form.onsubmit=e=>{
      e.preventDefault()
      const d=new FormData(form)
      const gaeste=[...gaesteAuswahl]
      const zeiten=d.getAll('zeit').map(s=>Date.parse(s))
      const warnung=form.querySelector('.termin-fehler')
      if (form.querySelector('[role=combobox]').value.trim()) return warnung.textContent='Wähle einen Namen aus oder leere das Suchfeld.'
      if (!g && !profil().verwaltung && gaeste.length>1 && gaeste.length===personen.length) return warnung.textContent='Nur die Verwaltung kann alle Mitglieder gleichzeitig einladen.'
      if (!gaeste.length) return warnung.textContent='Wähle mindestens eine weitere Person aus.'
      if (zeiten.some((z,i)=>!(z>Date.now()) || lokal(z)!==d.getAll('zeit')[i]) || new Set(zeiten).size!==zeiten.length) return warnung.textContent=fest?'Wähle eine gültige Zeit in der Zukunft.':'Wähle unterschiedliche, gültige Zeiten in der Zukunft.'
      speichern(form,null,{vorgang,...fest && {fest:true},titel:d.get('titel'),dauer:Number(d.get('dauer')),zeiten,ort:ort(),gaeste,alle:gruppe?.value==='alle',...art && {quelle:{art,id:nr}}})
    }
  }
  function festlegen(t,absage=false) {
    const titel=absage?'Wirklich absagen?':t.zeit?'Termin ändern':'Termin festlegen'
    const form=dialog(titel,`<p>${text(t.titel)} · ${t.dauer} Min.</p>
      ${absage?'':t.zeit?`<label>Beginn · ${zone}<input type="datetime-local" name="zeit" required value="${lokal(t.zeit)}"></label>`:
        `<fieldset><legend>Wähle eine Zeit · ${zone}</legend>${t.zeiten.map((zeit,i)=>{
          const ja=t.kreis.filter(k=>t.antworten[k]?.[i]==='ja').length
          const vielleicht=t.kreis.filter(k=>t.antworten[k]?.[i]==='vielleicht').length
          return `<label><input type="radio" name="zeit" required value="${zeit}" ${zeit<=Date.now()?'disabled':''}>${datum(zeit)} · ${ja} Ja, ${vielleicht} vielleicht</label>`
        }).join('')}</fieldset>`}
      ${absage?'':ortFeld(t.ort)}
      <p>Für ${t.kreis.length} Personen · ${alleNamen(t)}</p>
      <small>${absage?'Die Absage gilt für alle Eingeladenen.':'Auch wer mit Nein geantwortet hat, sieht den endgültigen Termin.'} ${versandhinweis()}</small>`,absage?'Jetzt absagen':t.zeit?'Änderung bestätigen':'Termin bestätigen')
    const ort=absage?null:ortVerbinden(form)
    form.onsubmit=e=>{
      e.preventDefault()
      const wert=new FormData(form).get('zeit')
      if (t.zeit && !absage && (!(Date.parse(wert)>Date.now()) || lokal(Date.parse(wert))!==wert)) return form.querySelector('.termin-fehler').textContent='Wähle eine gültige Zeit in der Zukunft.'
      speichern(form,t,absage?{aktion:'absagen'}:{aktion:'festlegen',zeit:t.zeit?Date.parse(wert):Number(wert),ort:ort()})
    }
  }
  function ausKommentar(form) {
    if (!host()) return
    if (form.id==='beitrag') return ()=>erstellen('frage',id,{ausKommentar:true})
    if (form.id==='kommentar' && ['aufgabe','wissen'].includes(seite)) return ()=>erstellen(seite,id,{ausKommentar:true})
    if (form.id==='direktnachricht') {
      const g=gemeinsam.gespraeche().find(g=>g.ziel===form.dataset.ziel)
      const quelle=g?.verlauf.find(m=>m.id)
      if (quelle) return ()=>erstellen('chat',quelle.id,{ausKommentar:true})
    }
  }
  return {start,seite:ansicht,verlauf,anzeigen,ausKommentar}
})()
