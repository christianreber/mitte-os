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
  const rahmen=(art='',quelle='')=>`<div data-termine="${art}" data-quelle="${text(quelle)}"></div>`
  let liste=[],konto,abfrage=0,uhr
  const stand=new WeakMap()
  const mitglieder=()=>daten.konten.filter(p=>p.konto && p.status==='aktiv' && p.konto!==profil().id)
  function start() {
    return host()?rahmen('start'):''
  }
  function bezug(art,e) {
    if (!host() || !e?.id) return ''
    return `<div class="termin-bezug">${rahmen(art,e.id)}
      <button type="button" class="weiter" data-planen="${art}" data-quelle="${text(e.id)}">${icon('kalender',15)} Termin finden</button></div>`
  }
  function chat(g) {
    return bezug('chat',g.verlauf.find(m=>m.id))
  }
  function ansicht() {
    if (!host()) return kopf('Termine')+'<p class="leer">Termine sind derzeit nur in der lokalen Vorschau verfügbar.</p>'
    const detail=id && id!=='archiv'
    return kopf('Termine',detail?'<a class="weiter" href="/os/termine">Alle Termine</a>':
      `<button type="button" class="primaer" data-planen="">${icon('plus',16)} Termin finden</button>`)+
      (detail?'':`<div class="reiter"><a href="/os/termine" ${!id?'aria-current="page"':''}>Anstehend</a>
        <a href="/os/termine/archiv" ${id?'aria-current="page"':''}>Vergangen &amp; abgesagt</a></div>`)+rahmen('liste')
  }
  function zeilen(liste) {
    return `<div class="liste">${liste.map(t=>`<a class="reihe" href="/os/termine/${t.id}">
      <span class="ergebnis">${icon('kalender',18)}</span><span class="beschreibung">
      <strong>${text(t.titel)}</strong><small>${kennung(t)} · ${t.zeit?datum(t.zeit):t.zeiten.length===1?datum(t.zeiten[0]):t.zeiten.length+' Vorschläge'} · ${t.dauer} Min.</small></span>${icon('rechts',16)}</a>`).join('')}</div>`
  }
  function quelle(t) {
    const q=t.quelle
    if (!q) return ''
    if (q.art==='chat') {
      const g=gemeinsam.gespraeche().find(g=>g.verlauf.some(m=>m.id===q.id))
      return g?`<a class="weiter" href="/os/${text(g.ziel)}">Zum Gespräch →</a>`:''
    }
    return `<a class="weiter" href="/os/${q.art}/${q.id}">${q.art==='frage'?'Zur Diskussion':'Zur Aufgabe'} →</a>`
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
    return `<p>Wann kannst du? Alle Eingeladenen sehen die Antworten. ${text(name(t.von))} legt den Termin fest.</p>
      <form data-terminantwort>${zeilen}${abgelaufen(t)?'':`<button class="sekundaer">${t.antworten[ich]?'Antwort ändern':'Verfügbarkeit speichern'}</button>`}
      <p class="termin-fehler" role="status"></p></form>`
  }
  function bestaetigt(t) {
    const weg='/os/konferenz/'+t.id
    const video=t.ort.art==='livekit'
    const link=video?weg:t.ort.wert
    const ort=t.ort.art==='adresse'?ortText(t.ort):video && host()==='fehlt'?'LiveKit ist hier noch nicht eingerichtet.':video && !eintritt(t)?'MITTE Video · Einlass ab '+datum(t.zeit-900000):
      video && inDesktopApp()?`<span>Zum Beitreten im Browser öffnen · ${text(location.origin+weg)}</span>`:
      `<a class="primaer" target="_blank" rel="noopener noreferrer" href="${text(link)}">${video?'Zum Videoanruf':'Videolink öffnen'} ↗</a>`
    return `<section class="einladung">
      <strong>${t.abgesagt?'Termin abgesagt':datum(t.zeit)}</strong>
      ${t.abgesagt?'':`<p>${ort}</p>`}
      <a class="weiter" download href="/api/termine/${t.id}/kalender.ics">${t.abgesagt?'Absage':t.folge?'Änderung':'Kalendereinladung'} herunterladen (.ics) ↓</a>
      <small>Lokale Vorschau · Keine E-Mail verschickt. Die Datei enthält nur deine eigene E-Mail-Adresse.</small>
      </section>`
  }
  function details(t) {
    if (!t) return '<p class="leer">Dieser Termin ist für dich nicht verfügbar.</p>'
    const planen=t.von===profil().id && !abgelaufen(t) && (!t.zeit || t.zeit+t.dauer*60000>Date.now())
    return `<article class="termin-detail" data-termin="${t.id}" data-version="${t.version}">
      <p class="termin-status">${kennung(t)} · ${t.dauer} Minuten · ${zone}</p>
      <h2>${text(t.titel)}</h2>
      <p>${text(name(t.von))} · ${ortText(t.ort)}</p>
      ${quelle(t)}
      ${!t.zeit && !t.abgesagt?'<small class="termin-hinweis">Lokale Vorschau · Es werden keine E-Mails verschickt.</small>':''}
      ${t.zeit?bestaetigt(t):t.abgesagt?'':verfuegbarkeit(t)}
      <p class="leise">Eingeladen (${t.kreis.length}) · ${alleNamen(t)}</p>
      <a class="weiter" href="/api/termine/${t.id}/vorschau" target="_blank" rel="noopener">Vorschau der E-Mail ↗</a>
      ${planen?`<div class="termin-aktionen"><button class="primaer" data-bestaetigen>${t.zeit?'Termin ändern':'Termin festlegen'}</button>
      <button class="weiter" data-absagen>${t.zeit?'Termin absagen':'Terminfindung beenden'}</button></div>`:''}
      </article>`
  }

  function anzeigenIn(feld) {
    const art=feld.dataset.termine
    const aktuell=liste.filter(t=>!abgelaufen(t)).sort((a,b)=>(a.zeit||a.zeiten.find(z=>z>Date.now()))-(b.zeit||b.zeiten.find(z=>z>Date.now())))
    if (art==='start') {
      const meine=aktuell.filter(t=>t.zeit || t.von===profil().id || !t.antworten[profil().id])
      return meine.length?`<section>${abschnitt('Deine Termine','<a class="weiter" href="/os/termine">Alle ansehen →</a>')}${zeilen(meine.slice(0,3))}</section>`:''
    }
    if (art!=='liste') {
      const treffend=aktuell.filter(t=>t.quelle?.art===art && t.quelle.id===feld.dataset.quelle)
      return treffend.length?zeilen(treffend):''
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
    const html=anzeigenIn(feld)
    if (stand.get(feld)===html) return
    stand.set(feld,html)
    feld.innerHTML=html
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
    for (const taste of alle('[data-planen]')) taste.onclick=()=>erstellen(taste.dataset.planen,taste.dataset.quelle)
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
      const ziel=await senden(t?'/'+t.id:'',t?'PUT':'POST',t?{...befehl,version:t.version}:befehl)
      ++abfrage
      if (!form.isConnected) return anzeigen()
      form.closest('dialog')?.close()
      if (weg()==='termine/'+ziel.id) {
        liste=[ziel]
        zeichne($('[data-termine="liste"]'))
        hinweis(befehl.aktion==='antwort'?'Deine Antwort ist gespeichert.':ziel.abgesagt?'Abgesagt.':'Termin gespeichert.')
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
    fenster.innerHTML=`<form><h2 id="termin-kopf">${titel}</h2>${inhalt}
      <p class="termin-fehler" role="alert"></p>
      <div class="termin-aktionen"><button type="button" class="weiter">Abbrechen</button><button type="submit" class="primaer">${aktion}</button></div></form>`
    document.body.append(fenster)
    const form=fenster.querySelector('form')
    form.querySelector('button.weiter').onclick=()=>fenster.close()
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
  function erstellen(art,nr) {
    const f=art==='frage'?findeFrage(nr):art==='aufgabe'?aufgaben.find(a=>a.id===nr):null
    const g=art==='chat'?gemeinsam.gespraeche().find(g=>g.verlauf.some(m=>m.id===nr)):null
    const voraus=g?g.an:f?[f.person,f.erstelltVon,...(f.beitraege??f.kommentare??[]).map(b=>b.person)]:[]
    const personen=mitglieder().filter(p=>!g || voraus.includes(p.name))
    const beteiligt=personen.some(p=>voraus.includes(p.name))
    const teams=g?[]:daten.teams.filter(t=>personen.some(p=>t.mitglieder.includes(p.name)))
    const vorschlag=Math.ceil(Date.now()/3600000)*3600000+3600000
    const feld=zeit=>`<div class="termin-zeit"><input name="zeit" type="datetime-local" aria-label="Terminvorschlag" value="${lokal(zeit)}" required>
      <button type="button" class="symbol" aria-label="Vorschlag entfernen">${icon('schliessen',16)}</button></div>`
    const vorgang=neuId()
    const form=dialog('Termin finden',`
      <label>Titel<input name="titel" autofocus required maxlength="160" placeholder="Worum geht es?" value="${text(f?.titel??'')}"></label>
      <fieldset><legend>Vorschläge · ${zone}</legend><div data-zeiten>${feld(vorschlag)}${feld(vorschlag+86400000)}</div>
      <button type="button" class="termin-mehr">+ Weitere Zeit</button></fieldset>
      <div class="termin-zeile"><label>Dauer (Min.)<input type="number" name="dauer" min="5" max="480" step="1" value="45" required></label>
      ${ortFeld()}</div>
      <fieldset><legend>Wen möchtest du einladen?</legend>
      ${g?'<p>Nur Personen aus diesem Chat können teilnehmen.</p>':`<select aria-label="Personen vorauswählen" name="gruppe">
        <option value="">Einzelne Mitglieder</option>${beteiligt?'<option value="beteiligte" selected>Beteiligte aus dem Beitrag</option>':''}
        ${teams.map((t,i)=>`<option value="team-${i}">Team ${text(t.name)}</option>`).join('')}
        ${profil().verwaltung?'<option value="alle">Alle Mitglieder</option>':''}</select>`}
      <div class="termin-gaeste">${personen.map(p=>`<label><input type="checkbox" name="gast" value="${p.konto}" ${voraus.includes(p.name)?'checked':''}>${text(p.name)}</label>`).join('')}</div>
      <small>Du bist dabei. Nur die ausgewählten Personen sehen den Termin und alle Antworten. Der Kreis bleibt nach dem Start fest.</small></fieldset>`,'Terminfindung starten')
    const ort=ortVerbinden(form)
    const zeiten=form.querySelector('[data-zeiten]')
    const mehr=form.querySelector('.termin-mehr')
    function abgleichen() {
      mehr.hidden=zeiten.children.length>=12
      for (const b of zeiten.querySelectorAll('button')) b.hidden=zeiten.children.length===1
    }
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
    if (gruppe) {
      gruppe.onchange=()=>{
        const wert=gruppe.value
        const auswahl=wert==='beteiligte'?voraus:teams[Number(wert.split('-')[1])]?.mitglieder??[]
        for (const [i,k] of form.querySelectorAll('[name=gast]').entries()) k.checked=wert==='alle'||auswahl.includes(personen[i].name)
      }
      form.querySelector('.termin-gaeste').onchange=()=>{gruppe.value=''}
    }
    form.onsubmit=e=>{
      e.preventDefault()
      const d=new FormData(form)
      const gaeste=d.getAll('gast').map(Number)
      const zeiten=d.getAll('zeit').map(s=>Date.parse(s))
      const warnung=form.querySelector('.termin-fehler')
      if (!g && !profil().verwaltung && gaeste.length>1 && gaeste.length===personen.length) return warnung.textContent='Nur die Verwaltung kann alle Mitglieder gleichzeitig einladen.'
      if (!gaeste.length) return warnung.textContent='Wähle mindestens eine weitere Person aus.'
      if (zeiten.some((z,i)=>!(z>Date.now()) || lokal(z)!==d.getAll('zeit')[i]) || new Set(zeiten).size!==zeiten.length) return warnung.textContent='Wähle unterschiedliche, gültige Zeiten in der Zukunft.'
      speichern(form,null,{vorgang,titel:d.get('titel'),dauer:Number(d.get('dauer')),zeiten,ort:ort(),gaeste,alle:gruppe?.value==='alle',...art && {quelle:{art,id:nr}}})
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
      <small>${absage?'Die Absage gilt für alle Eingeladenen.':'Auch wer mit Nein geantwortet hat, sieht den endgültigen Termin.'} Lokale Vorschau ohne E-Mail-Versand.</small>`,absage?'Jetzt absagen':t.zeit?'Änderung bestätigen':'Termin bestätigen')
    const ort=absage?null:ortVerbinden(form)
    form.onsubmit=e=>{
      e.preventDefault()
      const wert=new FormData(form).get('zeit')
      if (t.zeit && !absage && (!(Date.parse(wert)>Date.now()) || lokal(Date.parse(wert))!==wert)) return form.querySelector('.termin-fehler').textContent='Wähle eine gültige Zeit in der Zukunft.'
      speichern(form,t,absage?{aktion:'absagen'}:{aktion:'festlegen',zeit:t.zeit?Date.parse(wert):Number(wert),ort:ort()})
    }
  }
  return {start,seite:ansicht,bezug,chat,anzeigen}
})()
