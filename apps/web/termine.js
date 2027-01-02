const termine=(()=>{
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  const datum=t=>new Date(t).toLocaleString('de-DE',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',year:'numeric'})
  const lokal=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16)
  const name=k=>daten.konten.find(p=>p.konto===k)?.name??'Ehemaliges Mitglied'
  const alleNamen=t=>t.kreis.map(k=>text(name(k))).join(', ')
  const ortText=ort=>ort.art==='livekit'?'MITTE Video · LiveKit':ort.art==='adresse'?text(ort.wert):'Externer Videolink'
  const auswahl={ja:'Ja',vielleicht:'Vielleicht',nein:'Nein'}
  const ende=t=>t.zeit?t.zeit+t.dauer*60000:t.zeiten.at(-1)
  const abgelaufen=t=>t.abgesagt || ende(t)<=Date.now()
  const einlassAb=t=>t.zeit-15*60000
  const eintritt=t=>t.zeit && !abgelaufen(t) && Date.now()>=einlassAb(t)
  const absagestatus=t=>t.zeit?'Abgesagt':'Abgebrochen'
  function antwortstand(t) {
    const jetzt=Date.now(),eigene=t.antworten[profil().id]
    const gesamt=t.zeiten.filter(z=>z>jetzt).length
    const beantwortet=t.zeiten.filter((z,i)=>z>jetzt && eigene?.[i]).length
    return {gesamt,beantwortet,offen:beantwortet<gesamt}
  }
  function kennung(t) {
    if (t.abgesagt) return absagestatus(t)
    if (abgelaufen(t)) return 'Vorbei'
    if (t.zeit) return 'Bestätigt'
    const {gesamt,beantwortet,offen}=antwortstand(t)
    if (!beantwortet) return 'Terminfindung'
    return offen?beantwortet+' von '+gesamt+' beantwortet':'Geantwortet'
  }
  const host=()=>profil().konferenz
  const rueckmeldung={ja:'Zugesagt',nein:'Abgelehnt',vielleicht:'Vielleicht'}
  const teilnahme=(t,k)=>k===t.von?'Organisation':rueckmeldung[t.teilnahmen?.[k]?.wahl]??'Offen'
  const privat=()=>`<span class="termin-privat" title="Nur Eingeladene sehen diesen Termin">${icon('schloss',14)} Privat</span>`
  const versandhinweis=(fest,absage=false,geaendert=false)=>{
    if (profil().terminTestpost) return 'Lokaler Test. Die E-Mails bleiben im Testpostfach.'
    if (!profil().terminversand) return 'Es wird keine E-Mail verschickt.'
    return fest?'Du und deine Gäste erhalten je nach Einstellung '+(absage?'eine Absage per E-Mail.':'eine persönliche Kalendereinladung. Bei Antworten erhältst du eine Aktualisierung.'):
      geaendert?'Gäste mit offenen Antworten erhalten je nach Einstellung eine E-Mail.':'Die Gäste erhalten je nach Einstellung eine E-Mail.'
  }
  const rahmen=(art='',quelle='')=>`<div data-termine="${art}" data-quelle="${text(quelle)}"></div>`
  let liste=[],konto,abfrage=0,uhr,vollstaendig=false
  const eintragAktualisieren=eintrag=>{
    const i=liste.findIndex(e=>e.id===eintrag.id)
    liste=i>=0?liste.with(i,eintrag):[...liste,eintrag]
  }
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
    const aktion=beendet || t.zeit || !antwortstand(t).offen?'Termin ansehen':'Verfügbarkeit angeben'
    const wann=t.zeit?datum(t.zeit):t.zeiten.length===1?'Vorschlag für '+datum(t.zeiten[0]):t.zeiten.length+' Terminvorschläge'
    const status=t.abgesagt?absagestatus(t):beendet?'Vorbei':t.zeit?'Fester Termin':'Terminfindung'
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
    if (detail) return '<a class="weiter" href="/os/termine">← Alle Termine</a>'+rahmen('liste')+`<section data-aufnahmen="${text(id)}" hidden></section>`
    return kopf('Termine',
      `<div class="termin-aktionen">${profil().terminTestpost?'<a class="weiter" href="/api/termine/testpost" target="_blank" rel="noopener">Testpostfach ↗</a>':''}<button type="button" class="sekundaer" data-planen="">${icon('kalender',16)} Termin finden</button>
       <button type="button" class="primaer" data-planen="" data-fest>${icon('plus',16)} Fester Termin</button></div>`)+
      `<div class="reiter"><a href="/os/termine" ${!id?'aria-current="page"':''}>Anstehend</a>
        <a href="/os/termine/archiv" ${id?'aria-current="page"':''}>Vergangen &amp; abgesagt</a></div>`+rahmen('liste')
  }
  function beitritt(t) {
    if (!eintritt(t) || t.ort.art==='adresse') return ''
    const video=t.ort.art==='livekit'
    if (video && (host()==='fehlt' || !videoMoeglich())) return ''
    const ziel=video?'/os/konferenz/'+t.id:t.ort.wert
    return `<a class="primaer termin-beitritt" target="_blank" rel="noopener noreferrer" href="${text(ziel)}"
      aria-label="Videoanruf beitreten – ${text(t.titel)}"><span>Videoanruf </span>beitreten ↗</a>`
  }
  function zeilen(liste) {
    return '<div class="liste">'+liste.map(t=>{
      const direkt=beitritt(t)
      const status=!abgelaufen(t) && t.zeit && t.von!==profil().id?teilnahme(t,profil().id):
        !abgelaufen(t) && !t.zeit && !antwortstand(t).beantwortet?'Deine Antwort fehlt':kennung(t)
      const zeit=t.zeit?datum(t.zeit):t.zeiten.length===1?datum(t.zeiten[0]):t.zeiten.length+' Vorschläge'
      return `<div class="termin-zeile-liste"><a class="reihe" href="/os/termine/${t.id}">
        <span class="ergebnis">${icon('kalender',18)}</span><span class="beschreibung">
        <strong>${text(t.titel)}</strong><small>${privat()} · ${status} · ${zeit} · ${t.dauer} Min.</small></span>${direkt?'':icon('rechts',16)}</a>${direkt}</div>`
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
  const stimmen=(t,i,wahl)=>auswahl[wahl]+' · '+t.kreis.filter(k=>t.antworten[k]?.[i]===wahl).length
  const personenJeZeit=(t,i)=>t.kreis.filter(k=>t.antworten[k]?.[i]).map(k=>name(k)+' – '+auswahl[t.antworten[k][i]]).join(' · ')
  function verfuegbarkeit(t) {
    const ich=profil().id
    const zeilen=t.zeiten.map((zeit,i)=>{
      const zeitpunkt=datum(zeit)
      const alt=zeit<=Date.now()
      const antworten=Object.keys(auswahl).map(wahl=>
        `<label><input type="radio" name="zeit-${zeit}" value="${wahl}" ${t.antworten[ich]?.[i]===wahl?'checked':''} ${alt?'disabled':''}>
          <span>${stimmen(t,i,wahl)}</span></label>`).join('')
      return `<fieldset data-zeit="${zeit}"><legend>${zeitpunkt}${alt?' · vorbei':''}</legend><div class="termin-wahl">${antworten}</div>
        <small data-stimmen>${text(personenJeZeit(t,i))}</small><div class="termin-fehler" role="alert"></div></fieldset>`
    }).join('')
    return `<form data-terminantwort>
      <div class="termin-frage"><strong>${abgelaufen(t)?'Die Terminfindung ist beendet.':'Wann kannst du?'}</strong><small role="status"></small></div>
      ${abgelaufen(t)?'':'<small>Jede Auswahl wird sofort gespeichert und ist für alle Eingeladenen sichtbar.</small>'}
      ${zeilen}</form>`
  }
  const gleicheSuche=(alt,neu)=>!neu.abgesagt && !neu.zeit && neu.vorschlagsversion===alt.vorschlagsversion
  // Eine noch unbestätigte Auswahl übersteht das Neuladen in diesem Tab. Sie gehört zu Konto, Termin und Vorschlagsversion.
  function merkzettel(t,ich) {
    const praefix='mitte-terminantwort:',eigene=praefix+ich+':'
    const name=zeit=>eigene+t.id+':'+zeit
    try {
      for (const k of Object.keys(sessionStorage)) if (k.startsWith(praefix) && !k.startsWith(eigene)) sessionStorage.removeItem(k)
    } catch {}
    return {
      lesen(zeit) {
        try {
          const m=JSON.parse(sessionStorage.getItem(name(zeit)))
          if (m && Object.hasOwn(auswahl,m.wahl) && Array.isArray(m.unbestaetigt) && m.vorschlaege===(t.vorschlagsversion??0)) return m
        } catch {}
      },
      schreiben(zeit,m) {
        try { sessionStorage.setItem(name(zeit),JSON.stringify({...m,vorschlaege:t.vorschlagsversion??0})) } catch {}
      },
      loeschen(zeit) { try { sessionStorage.removeItem(name(zeit)) } catch {} }
    }
  }
  function antwortenVerbinden(artikel,t,form) {
    const ich=profil().id
    const merken=merkzettel(t,ich)
    // Je Uhrzeit: zuletzt bestätigter Wert und eigene Anfragen, deren Ausgang unbekannt ist.
    const verlauf=new Map()
    const status=form.querySelector('[role=status]')
    const aktiv=new Set()
    const zeilen=[...form.querySelectorAll('fieldset')]
    function aktualisieren() {
      artikel.dataset.version=t.version
      artikel.querySelector('.termin-status').textContent=kennung(t)
      zeilen.forEach((zeile,i)=>{
        zeile.querySelector('[data-stimmen]').textContent=personenJeZeit(t,i)
        for (const input of zeile.querySelectorAll('input')) {
          input.nextElementSibling.textContent=stimmen(t,i,input.value)
          if (!aktiv.has(zeile) && !zeile.querySelector('.termin-fehler button')) {
            input.checked=t.antworten[ich]?.[i]===input.value
          }
        }
      })
    }
    function melden(zeile,meldung,konflikt) {
      const neu=document.createElement('button')
      neu.type='button'
      neu.className='weiter'
      neu.textContent=konflikt?'Aktuellen Stand laden':'Erneut versuchen'
      neu.onclick=()=>{
        if (!konflikt) return antworten(zeile)
        merken.loeschen(Number(zeile.dataset.zeit))
        delete form.dataset.eingabe
        stand.delete(artikel.parentElement)
        anzeigen()
      }
      zeile.querySelector('.termin-fehler').replaceChildren(meldung,neu)
    }
    const andereAntwort=wahl=>(wahl?'Inzwischen ist „'+auswahl[wahl]+'“ gespeichert.':'Deine Antwort hat sich inzwischen geändert.')+' Prüfe den aktuellen Stand.'
    // Pro Uhrzeit immer nur eine Anfrage. Schnelle Wechsel übernehmen die letzte Auswahl.
    async function antworten(zeile) {
      if (aktiv.has(zeile)) return
      const zeit=Number(zeile.dataset.zeit),i=t.zeiten.indexOf(zeit)
      const fehler=zeile.querySelector('.termin-fehler')
      const gewaehlt=()=>form.elements['zeit-'+zeit].value
      const v=verlauf.get(zeile)??{unbestaetigt:new Set()}
      verlauf.set(zeile,v)
      const sichern=()=>merken.schreiben(zeit,{wahl:gewaehlt(),vorher:v.vorher,unbestaetigt:[...v.unbestaetigt]})
      aktiv.add(zeile)
      fehler.replaceChildren()
      form.dataset.eingabe='1'
      status.textContent='Wird gespeichert …'
      for (const b of artikel.querySelectorAll('.termin-links button')) b.disabled=true
      try {
        v.vorher=t.antworten[ich]?.[i]??null
        do {
          const wahl=gewaehlt()
          const neu=!v.unbestaetigt.has(wahl)
          v.unbestaetigt.add(wahl)
          sichern()
          let ziel
          try {
            ziel=await senden('/'+t.id,'PUT',{aktion:'antwort',zeit,wahl,vorher:v.vorher,version:t.version})
          } catch (e) {
            // Abgelehnte Anfragen haben nichts gespeichert. Ohne Antwort oder bei Serverfehlern bleibt das offen.
            if (neu && e.status>=400 && e.status<500) v.unbestaetigt.delete(wahl)
            if (e.status!==409 || ich!==profil().id) throw e
            ziel=await senden('/'+t.id)
            if (ich!==profil().id) return
            const gespeichert=ziel.antworten[ich]?.[i]??null
            if (!gleicheSuche(t,ziel) || gespeichert===v.vorher) throw e
            if (ziel.version>t.version) Object.assign(t,ziel)
            v.vorher=gespeichert
            // Nur eine eigene Antwort mit verlorener Bestätigung ersetzen. Eine Wahl aus einem anderen Fenster bleibt bestehen.
            if (gespeichert!==wahl && !v.unbestaetigt.has(gespeichert)) {
              v.unbestaetigt.clear()
              throw Object.assign(new Error(andereAntwort(gespeichert)),{status:409})
            }
            continue
          }
          if (ich!==profil().id) return
          // Antworten verschiedener Zeilen können in umgekehrter Reihenfolge eintreffen.
          if (ziel.version>t.version) Object.assign(t,ziel)
          v.vorher=wahl
          v.unbestaetigt.clear()
        } while (gewaehlt()!==v.vorher)
        v.unbestaetigt.clear()
        if (merken.lesen(zeit)?.wahl===v.vorher) merken.loeschen(zeit)
      } catch (e) {
        const konflikt=[401,403,404,409].includes(e.status)
        if (e.status===409) merken.loeschen(zeit)
        melden(zeile,konflikt?e.message:'Antwort nicht gespeichert.',konflikt)
      } finally {
        aktiv.delete(zeile)
        if (form.isConnected && ich===profil().id) {
          aktualisieren()
          if (!aktiv.size) {
            const fehlerhaft=!!form.querySelector('.termin-fehler button')
            if (!fehlerhaft) delete form.dataset.eingabe
            status.textContent=fehlerhaft?'Nicht gespeichert':'Gespeichert'
            for (const b of artikel.querySelectorAll('.termin-links button')) b.disabled=fehlerhaft
          }
        }
      }
    }
    form.onsubmit=e=>e.preventDefault()
    form.onchange=e=>{
      const zeile=e.target.closest('fieldset')
      const v=verlauf.get(zeile)
      if (aktiv.has(zeile)) merken.schreiben(Number(zeile.dataset.zeit),{wahl:e.target.value,vorher:v.vorher,unbestaetigt:[...v.unbestaetigt]})
      antworten(zeile)
    }
    for (const [i,zeile] of zeilen.entries()) {
      const zeit=t.zeiten[i],m=merken.lesen(zeit),gespeichert=t.antworten[ich]?.[i]??null
      if (!m || zeit<=Date.now() || m.wahl===gespeichert) {
        merken.loeschen(zeit)
        continue
      }
      form.elements['zeit-'+zeit].value=m.wahl
      verlauf.set(zeile,{unbestaetigt:new Set(m.unbestaetigt)})
      if (gespeichert===m.vorher || m.unbestaetigt.includes(gespeichert)) antworten(zeile)
      else {
        form.dataset.eingabe='1'
        status.textContent='Nicht gespeichert'
        melden(zeile,andereAntwort(gespeichert),true)
        for (const b of artikel.querySelectorAll('.termin-links button')) b.disabled=true
      }
    }
  }
  function terminbeginn(zeit) {
    const beginn=new Date(zeit)
    const tag=beginn.toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'short',year:'numeric'})
      .replace(',','').replace(/\. (?=\d{4}$)/,' ')
    const uhrzeit=beginn.toLocaleTimeString('de-DE',{timeStyle:'short'}).replace(/^0/,'').replace(/:00$/,'')
    return tag+' · '+uhrzeit+' Uhr'
  }
  function gesperrterBeitritt(t) {
    if (!t.zeit || t.ort.art!=='livekit' || abgelaufen(t)) return ''
    const vorher=Date.now()<einlassAb(t)
    const fehlt=host()==='fehlt'
    if (!vorher && !fehlt) return ''
    return `<div class="termin-einlass">
      <button type="button" class="primaer termin-beitritt" disabled aria-describedby="termin-einlass-hinweis">Videoanruf beitreten ↗</button>
      <small id="termin-einlass-hinweis">${vorher?`Einlass ab ${terminbeginn(einlassAb(t))} (15 Min vor Beginn)`:''}
        ${fehlt?'<span>MITTE Video ist hier noch nicht eingerichtet.</span>':''}</small>
    </div>`
  }
  function treffpunkt(t,direkt) {
    if (t.abgesagt || abgelaufen(t)) return ''
    if (t.ort.art==='adresse') return text(t.ort.wert)
    if (t.ort.art==='link') return direkt?'':`<a class="weiter" target="_blank" rel="noopener noreferrer" href="${text(t.ort.wert)}">Videolink öffnen ↗</a>`
    if (host()!=='fehlt' && eintritt(t) && inDesktopApp()) {
      if (direkt) return `<a class="weiter" href="/os/konferenz/${t.id}#browser" target="_blank" rel="noopener noreferrer">Im Browser öffnen ↗</a>`
      return '<button class="weiter" data-anruflink>Anruflink für den Browser kopieren</button>'
    }
    return ''
  }
  function zusagen(t) {
    if (!t.zeit || t.von===profil().id || t.abgesagt || t.zeit+t.dauer*60000<=Date.now()) return ''
    const wert=t.teilnahmen?.[profil().id]?.wahl
    return `<div class="termin-zusage">
      <div role="group" aria-label="Deine Teilnahme" class="termin-wahl">
        <strong>Bist du dabei?</strong>
        ${Object.entries({ja:'Zusagen',vielleicht:'Vielleicht',nein:'Ablehnen'}).map(([wahl,titel])=>
          `<button type="button" data-teilnahme="${wahl}" aria-pressed="${wahl===wert}">${titel}</button>`).join('')}
      </div>
      <small>Alle Eingeladenen sehen deine Antwort.${t.kalenderstand?' Die Organisation erhält sie auch im Kalender.':''}</small>
      <p class="termin-fehler" role="status"></p>
    </div>`
  }
  function details(t) {
    if (!t) return '<p class="leer">Dieser Termin ist für dich nicht verfügbar.</p>'
    const eigen=t.von===profil().id
    const planen=eigen && !abgelaufen(t)
    const direkt=beitritt(t)
    const ort=t.zeit?treffpunkt(t,direkt):ortText(t.ort)
    const teilnehmer=t.kreis.map(k=>{
      const mail=t.teilnehmerMails?.[k]
      const status=t.zeit && !t.abgesagt?`<span class="termin-teilnahme" data-wahl="${t.teilnahmen?.[k]?.wahl??''}">${teilnahme(t,k)}</span>`:''
      return `<li>${profilverweis(name(k))}${mail?`<small>${text(mail)}</small>`:''}${status}</li>`
    }).join('')
    const status=t.zeit && !abgelaufen(t)?'':kennung(t)
    const zeit=t.zeit?`<time title="${text(zone)}" datetime="${new Date(t.zeit).toISOString()}">${terminbeginn(t.zeit)}</time>`:''
    const eintragen=eigen && !t.abgesagt
    const kalender=t.zeit?`<a class="weiter" download href="/api/termine/${t.id}/kalender.ics${eintragen?'?eintrag=1':''}"
      title="Kalenderdatei (.ics) zum Öffnen in deiner Kalender-App">${icon('kalender',16)} ${t.abgesagt?'Absage herunterladen':eintragen?'In Kalender eintragen':'Termin herunterladen'}</a>`:''
    return `<article class="termin-detail" data-termin="${t.id}" data-version="${t.version}">
      <div class="termin-kopf"><div>
        <div class="termin-titel"><h1>${text(t.titel)}</h1>${privat()}${meldestelle.flagge('termine',t.id,name(t.von),0,t.version)}</div>
        <div class="termin-datum">${status?`<span class="termin-status">${status}</span> · `:''}${zeit?zeit+' · ':''}${t.dauer} Min</div>
        ${ort?`<div class="leise">${ort}</div>`:''}
      </div>${direkt || gesperrterBeitritt(t)}</div>
      ${zusagen(t)}
      <ul class="termin-teilnehmer" role="list" aria-label="Teilnehmende">${teilnehmer}</ul>
      <div class="termin-links">${kalender}
        ${planen?`<button class="${t.zeit?'weiter':'primaer'}" data-bestaetigen>${t.zeit?'Termin ändern':'Termin festlegen'}</button>
          ${!t.zeit?'<button class="weiter" data-vorschlaege>Termin ändern</button>':''}
          <button class="weiter" data-absagen>${t.zeit?'Termin absagen':'Terminfindung abbrechen'}</button>`:''}
        ${abgelaufen(t)?'<button class="weiter" data-entfernen>Aus meiner Liste entfernen</button>':''}
        ${quelle(t)}</div>
      ${t.zeit || t.abgesagt?'':verfuegbarkeit(t)}
      </article>`
  }

  function anzeigenIn(feld) {
    const art=feld.dataset.termine
    const aktuell=liste.filter(t=>!abgelaufen(t)).sort((a,b)=>(a.zeit||a.zeiten.find(z=>z>Date.now()))-(b.zeit||b.zeiten.find(z=>z>Date.now())))
    if (art==='start') {
      const meine=aktuell.filter(t=>t.zeit?t.teilnahmen?.[profil().id]?.wahl!=='nein':t.von===profil().id || antwortstand(t).offen)
      return meine.length?`<section>${abschnitt('Deine Termine','<a class="weiter" href="/os/termine">Alle ansehen →</a>')}${zeilen(meine.slice(0,3))}</section>`:''
    }
    if (id && id!=='archiv') return details(liste.find(t=>t.id===id))
    const sicht=id?liste.filter(abgelaufen).reverse():aktuell
    return sicht.length?zeilen(sicht):'<p class="leer">Hier gibt es noch keine Termine.</p>'
  }
  async function senden(pfad,methode='GET',befehl) {
    const antwort=await fetch('/api/termine'+pfad,{method:methode,
      ...befehl?.aktion==='antwort' && {keepalive:true,signal:AbortSignal.timeout(15000)},
      headers:{'X-Mitte-Profil':String(profil().id),'Content-Type':'application/json'},body:JSON.stringify(befehl)})
    if (!antwort.ok) throw Object.assign(new Error(({400:'Prüfe Zeiten, Ort und Empfänger.',401:'Bitte melde dich erneut an.',
      403:'Dafür fehlt dir die Berechtigung.',404:'Dieser Termin ist nicht verfügbar.',
      409:'Der Termin hat sich geändert. Bitte öffne ihn erneut und prüfe die Antworten.'})[antwort.status]||'Speichern fehlgeschlagen.'),{status:antwort.status})
    return antwort.json()
  }
  function zeichne(feld) {
    if (!['liste','start'].includes(feld.dataset.termine)) return verlaufZeichnen(feld)
    const html=anzeigenIn(feld)
    if (stand.get(feld)===html) return
    stand.set(feld,html)
    const fokus=feld.querySelector('[data-teilnahme]:focus')?.dataset.teilnahme
    const eingabe=feld.querySelector('[data-terminantwort] input:focus')
    feld.innerHTML=html
    if (fokus) feld.querySelector(`[data-teilnahme="${fokus}"]`)?.focus({preventScroll:true})
    if (eingabe) feld.querySelector(`input[name="${eingabe.name}"][value="${eingabe.value}"]`)?.focus({preventScroll:true})
    feld.hidden=!html
    const artikel=feld.querySelector('[data-termin]')
    if (!artikel) return
    const t=liste.find(t=>t.id===artikel.dataset.termin)
    const kopieren=artikel.querySelector('[data-anruflink]')
    if (kopieren) kopieren.onclick=async()=>{
      const link=location.origin+'/os/konferenz/'+t.id
      try {
        await navigator.clipboard.writeText(link)
        kopieren.textContent='Anruflink kopiert'
      } catch {
        const feld=document.createElement('input')
        feld.readOnly=true
        feld.value=link
        feld.setAttribute('aria-label','Anruflink zum Kopieren')
        kopieren.replaceWith(feld)
        feld.select()
      }
    }
    const form=artikel.querySelector('form')
    if (form) antwortenVerbinden(artikel,t,form)
    const zusage=artikel.querySelector('.termin-zusage')
    if (zusage) for (const taste of zusage.querySelectorAll('[data-teilnahme]')) {
      taste.onclick=()=>{
        const vorher=t.teilnahmen?.[profil().id],wahl=taste.dataset.teilnahme
        if (wahl===vorher?.wahl) return
        speichern(zusage,t,{aktion:'teilnahme',wahl,folge:t.folge,vorher:vorher?.stand??null})
      }
    }
    const entfernen=artikel.querySelector('[data-entfernen]')
    if (entfernen) entfernen.onclick=()=>{
      const form=dialog('Aus meiner Liste entfernen?',`<p>„${text(t.titel)}“ verschwindet nur aus deiner Terminübersicht. Andere erhalten keine E-Mail. Einträge im Kalender bleiben erhalten.</p>`,'Entfernen')
      form.onsubmit=e=>{
        e.preventDefault()
        speichern(form,t,{aktion:'ausblenden'})
      }
    }
    const ok=artikel.querySelector('[data-bestaetigen]')
    if (ok) {
      ok.onclick=()=>festlegen(t)
      const bearbeiten=artikel.querySelector('[data-vorschlaege]')
      if (bearbeiten) bearbeiten.onclick=()=>festlegen(t,false,true)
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
    if (konto!==profil().id) { liste=[]; vollstaendig=false; konto=profil().id }
    const detail=seite==='termine' && id && id!=='archiv'
    // Beim Zurückkehren steht die bekannte Liste sofort bereit, damit die Scrollposition bleibt.
    if (vollstaendig || (detail && liste.some(t=>t.id===id))) {
      for (const feld of felder) if (feld.isConnected) zeichne(feld)
    }
    try {
      const termine=await senden(detail?'/'+id:'')
      if (nr!==abfrage || konto!==profil().id) return
      // Ein schon laufender Abruf darf keine jüngere Eingabe oder gespeicherte Antwort zurücksetzen.
      if (detail && ($('[data-terminantwort][data-eingabe]') || Number($('[data-termin]')?.dataset.version)>termine.version)) return
      if (detail) eintragAktualisieren(termine)
      else { liste=termine; vollstaendig=true }
      for (const feld of felder) if (feld.isConnected) zeichne(feld)
    } catch (e) {
      if (nr!==abfrage || konto!==profil().id) return
      if (detail && e.status===404) {
        liste=liste.filter(t=>t.id!==id)
        for (const feld of felder) if (feld.isConnected) zeichne(feld)
      } else for (const feld of felder) if (feld.isConnected && !feld.firstChild) {
        feld.hidden=false
        feld.innerHTML='<p class="leise">Termine konnten nicht geladen werden. <button class="weiter">Erneut versuchen</button></p>'
        feld.querySelector('button').onclick=anzeigen
      }
    } finally {
      if (nr===abfrage) {
        const jetzt=Date.now()
        const wartezeit=liste.reduce((ms,t)=>!t.abgesagt && ende(t)>jetzt?Math.min(ms,ende(t)-jetzt):ms,15000)
        uhr=setTimeout(auffrischen,wartezeit)
      }
    }
  }
  function auffrischen() {
    if (document.hidden || $('.termin-dialog[open], [data-terminantwort][data-eingabe]')) uhr=setTimeout(auffrischen,4000)
    else anzeigen()
  }
  async function speichern(form,t,befehl,beiKonflikt) {
    const teilnahme=befehl.aktion==='teilnahme'
    const taste=form.querySelector('button[type=submit],button:not([type])')
    if (form.getAttribute('aria-busy')==='true' || taste?.disabled) return
    const status=form.querySelector('.termin-fehler')
    // Während des Speicherns bleibt genau der geprüfte Stand im Dialog.
    const inhalt=form.querySelector('.termin-inhalt'),fokus=inhalt?.contains(document.activeElement)?document.activeElement:null
    form.setAttribute('aria-busy','true')
    if (inhalt) inhalt.inert=true
    if (taste) taste.disabled=true
    try {
      if (profil().terminversand && !['teilnahme','ausblenden'].includes(befehl.aktion)) befehl.perMail=true
      let ziel
      while (!ziel) {
        try {
          ziel=await senden(t?'/'+t.id:'',t?'PUT':'POST',t?{...befehl,version:t.version}:befehl)
        } catch (e) {
          if (e.status!==409 || !await beiKonflikt?.(befehl)) throw e
        }
      }
      ++abfrage
      if (!form.isConnected || konto!==profil().id) return anzeigen()
      form.closest('dialog')?.close()
      if (befehl.aktion==='ausblenden') {
        liste=liste.filter(e=>e.id!==t.id)
        navigieren('termine/archiv')
        hinweis('Aus deiner Liste entfernt.')
        return
      }
      if (weg()==='termine/'+ziel.id) {
        eintragAktualisieren({...ziel,teilnehmerMails:t?.teilnehmerMails})
        zeichne($('[data-termine="liste"]'))
        hinweis(teilnahme?'Deine Antwort ist gespeichert.':ziel.abgesagt?absagestatus(ziel)+'.':'Termin gespeichert.')
      } else if (!t && befehl.quelle && form.dataset.ausKommentar) {
        eintragAktualisieren(ziel)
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
          anzeigen()
        }
        status.replaceChildren(e.message,' ',neu)
        return
      }
      status.textContent=e instanceof TypeError?'Verbindung unterbrochen. Versuche es erneut.':e.message
    } finally {
      form.removeAttribute('aria-busy')
      if (inhalt) inhalt.inert=false
      if (taste) taste.disabled=false
      if (form.isConnected) fokus?.focus({preventScroll:true})
    }
  }
  function dialog(titel,inhalt,aktion,schliessen='Abbrechen') {
    const fenster=document.createElement('dialog')
    fenster.className='termin-dialog'
    fenster.setAttribute('aria-labelledby','termin-kopf')
    fenster.innerHTML=`<form><div class="termin-inhalt"><div class="termin-titel"><h2 id="termin-kopf">${titel}</h2>${privat()}</div>${inhalt}</div>
      <p class="termin-fehler" role="alert"></p>
      <div class="termin-aktionen"><button type="button" class="weiter">${schliessen}</button><button type="submit" class="primaer">${aktion}</button></div></form>`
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
  function gaesteFeld() {
    return `      <div class="empfangswahl termin-gaeste"><div class="ausgewaehlt" aria-live="polite"></div></div>
      <small data-teamhinweis role="status"></small>
      <input type="text" role="combobox" aria-label="Mitglied suchen" placeholder="Name eingeben …" autocomplete="off"
        aria-autocomplete="list" aria-controls="termin-treffer" aria-expanded="false" data-1p-ignore>
      <div id="termin-treffer" role="listbox" aria-label="Passende Mitglieder" hidden></div>
      <small data-leer role="status" hidden>Keine weiteren Treffer.</small>`
  }
  function gaesteVerbinden(form,personen,teams,voraus,bisher,wechsel) {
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
      wechsel?.(gewaehlt)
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
    if (bisher) {
      for (const k of bisher) gewaehlt.add(k)
      anzeigen()
    } else vorauswaehlen()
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
  function zeitfeld(zeit) {
    return `<div class="termin-zeit"><input name="zeit" type="datetime-local" value="${lokal(zeit)}" data-ursprung="${zeit}" ${zeit<=Date.now()?'readonly':'required'}>
      <button type="button" class="symbol" aria-label="Vorschlag entfernen">${icon('schliessen',16)}</button></div>`
  }
  function zeitwahl(zeiten) {
    return `<fieldset><legend><span data-beginn>Vorschläge</span> · ${text(zone)}</legend>
      <div data-zeiten>${zeiten.map(zeitfeld).join('')}</div>
      <button type="button" class="termin-mehr">${icon('plus',15)} Weitere Zeit</button></fieldset>`
  }
  function zeitenLesen(form) {
    return [...form.querySelectorAll('[data-zeiten] input:enabled')].map(feld=>{
      const ursprung=Number(feld.dataset.ursprung)
      if (feld.value===lokal(ursprung)) return ursprung
      const zeit=Date.parse(feld.value)
      return Number.isFinite(zeit) && lokal(zeit)===feld.value?zeit:NaN
    }).sort((a,b)=>a-b)
  }
  function zeitenVerbinden(form) {
    const zeiten=form.querySelector('[data-zeiten]')
    const mehr=form.querySelector('.termin-mehr')
    function abgleichen() {
      const fest=form.elements.modus?.value==='fest'
      form.querySelector('[data-beginn]').textContent=fest?'Beginn':'Vorschläge'
      mehr.hidden=fest || zeiten.children.length>=12
      const einzeln=zeiten.querySelectorAll('input:not([readonly])').length<=1
      for (const [i,zeile] of [...zeiten.children].entries()) {
        const input=zeile.querySelector('input')
        zeile.hidden=input.disabled=fest && i>0
        input.setAttribute('aria-label',fest?'Beginn':'Terminvorschlag '+(i+1))
        const entfernen=zeile.querySelector('button')
        entfernen.hidden=fest || einzeln || input.readOnly
        entfernen.setAttribute('aria-label','Vorschlag '+(i+1)+' entfernen')
      }
    }
    function geaendert(feld) {
      abgleichen()
      feld.focus()
      feld.dispatchEvent(new Event('input',{bubbles:true}))
    }
    mehr.onclick=()=>{
      const letzter=Date.parse(zeiten.lastElementChild.querySelector('input').value)
      const naechster=new Date(letzter>Date.now()?letzter:Math.ceil(Date.now()/3600000)*3600000)
      naechster.setDate(naechster.getDate()+1)
      zeiten.insertAdjacentHTML('beforeend',zeitfeld(naechster.getTime()))
      geaendert(zeiten.lastElementChild.querySelector('input'))
    }
    zeiten.onclick=e=>{
      const taste=e.target.closest('button')
      if (!taste || taste.hidden) return
      const zeile=taste.closest('.termin-zeit')
      const daneben=zeile.nextElementSibling || zeile.previousElementSibling
      zeile.remove()
      geaendert(daneben.querySelector('input'))
    }
    abgleichen()
    return abgleichen
  }
  function erstellen(art,nr,{fest=false,ausKommentar=false}={}) {
    const f=({frage:fragen,aufgabe:aufgaben,wissen:daten.dokumente})[art]?.find(e=>e.id===nr)
    const g=art==='chat'?gemeinsam.gespraeche().find(g=>g.verlauf.some(m=>m.id===nr)):null
    if (art && !g && !f) return hinweis('Dieser Beitrag ist nicht mehr verfügbar.')
    const quelle=f?.fassungen?.at(-1)??f
    const voraus=g?g.an:f?[quelle.person,f.erstelltVon,...loeschungen.vorhandene(f.beitraege??f.kommentare).map(b=>b.person)]:[]
    const personen=mitglieder().filter(p=>!g || voraus.includes(p.name))
    const beteiligt=personen.some(p=>voraus.includes(p.name))
    const teams=g?[]:daten.teams
    const vorschlag=Math.ceil(Date.now()/3600000)*3600000+3600000
    const vorgang=neuId()
    const form=dialog('Termin planen',`
      <fieldset class="termin-modus" aria-label="Art des Termins">
        <label><input type="radio" name="modus" value="fest" ${fest?'checked':''}><span>Fester Termin</span></label>
        <label><input type="radio" name="modus" value="suche" ${fest?'':'checked'}><span>Termin finden</span></label>
      </fieldset>
      <label>Titel<input name="titel" autofocus required maxlength="160" placeholder="Worum geht es?" value="${text(quelle?.titel??'')}"></label>
      ${zeitwahl([vorschlag,vorschlag+86400000])}
      <div class="termin-zeile"><label>Dauer (Min.)<input type="number" name="dauer" min="5" max="480" step="1" value="45" required></label>
      ${ortFeld()}</div>
      <fieldset><legend>Wen möchtest du einladen?</legend>
      ${g?'<p>Du kannst nur Personen aus diesem Chat einladen.</p>':`<select aria-label="Personen vorauswählen" name="gruppe">
        <option value="">Einzelne Mitglieder</option>${beteiligt?'<option value="beteiligte" selected>Beteiligte aus dem Beitrag</option>':''}
        ${teams.map((t,i)=>`<option value="team-${i}">Team ${text(t.name)}</option>`).join('')}
        ${profil().verwaltung?'<option value="alle">Alle Mitglieder</option>':''}</select>`}
      ${gaesteFeld()}
      <small>Nur Eingeladene sehen den Termin, die Namen, E-Mail-Adressen und Antworten. <span data-versand>${versandhinweis(fest)}</span></small></fieldset>
      ${ausKommentar?'<small>Die Einladung erscheint im Verlauf und unter „Termine“. Dein Text bleibt als Entwurf erhalten.</small>':''}`,'Terminfindung starten')
    if (ausKommentar) form.dataset.ausKommentar='1'
    const gaesteAuswahl=gaesteVerbinden(form,personen,teams,voraus)
    const ort=ortVerbinden(form)
    const vorschlaege=zeitenVerbinden(form)
    function abgleichen() {
      fest=form.elements.modus.value==='fest'
      form.querySelector('[data-versand]').textContent=versandhinweis(fest)
      form.querySelector('[type=submit]').textContent=fest?'Termin anlegen':'Terminfindung starten'
      vorschlaege()
    }
    form.querySelector('.termin-modus').onchange=abgleichen
    abgleichen()
    const gruppe=form.elements.gruppe
    form.onsubmit=e=>{
      e.preventDefault()
      const d=new FormData(form)
      const gaeste=[...gaesteAuswahl]
      const zeiten=zeitenLesen(form)
      const warnung=form.querySelector('.termin-fehler')
      if (form.querySelector('[role=combobox]').value.trim()) return warnung.textContent='Wähle einen Namen aus oder leere das Suchfeld.'
      if (!g && !profil().verwaltung && gaeste.length>1 && gaeste.length===personen.length) return warnung.textContent='Nur die Verwaltung kann alle Mitglieder gleichzeitig einladen.'
      if (!gaeste.length) return warnung.textContent='Wähle mindestens eine weitere Person aus.'
      if (zeiten.some(z=>!(z>Date.now())) || new Set(zeiten).size!==zeiten.length) return warnung.textContent=fest?'Wähle eine gültige Zeit in der Zukunft.':'Wähle unterschiedliche, gültige Zeiten in der Zukunft.'
      speichern(form,null,{vorgang,...fest && {fest:true},titel:d.get('titel'),dauer:Number(d.get('dauer')),zeiten,ort:ort(),gaeste,alle:gruppe?.value==='alle',...art && {quelle:{art,id:nr}}})
    }
  }
  function festlegen(t,absage=false,sucheAendern=false) {
    const abbruch=absage && !t.zeit
    const titel=abbruch?'Terminfindung abbrechen?':absage?'Wirklich absagen?':t.zeit || sucheAendern?'Termin ändern':'Termin festlegen'
    const folge=abbruch?'Die Terminfindung wird für alle Eingeladenen abgebrochen. Es wird kein Termin festgelegt.':
      absage?'Die Absage gilt für alle Eingeladenen.':t.zeit?'Bei einer neuen Uhrzeit werden alle Gäste erneut um Antwort gebeten.':'Alle Gäste können für den festen Termin neu zu- oder absagen.'
    const aktion=sucheAendern?'Änderungen speichern':abbruch?'Jetzt abbrechen':absage?'Jetzt absagen':t.zeit?'Änderung bestätigen':'Termin bestätigen'
    const form=dialog(titel,`<p>${text(t.titel)} · ${t.dauer} Min.</p>
      ${sucheAendern?zeitwahl(t.zeiten):''}
      ${absage || sucheAendern?'':t.zeit?`<label>Beginn · ${zone}<input type="datetime-local" name="zeit" required value="${lokal(t.zeit)}"></label>`:
        `<fieldset><legend>Wähle eine Zeit · ${zone}</legend>${t.zeiten.map((zeit,i)=>{
          const ja=t.kreis.filter(k=>t.antworten[k]?.[i]==='ja').length
          const vielleicht=t.kreis.filter(k=>t.antworten[k]?.[i]==='vielleicht').length
          return `<label><input type="radio" name="zeit" required value="${zeit}" ${zeit<=Date.now()?'disabled':''}>${datum(zeit)} · ${ja} Ja, ${vielleicht} vielleicht</label>`
        }).join('')}</fieldset>`}
      ${absage || sucheAendern?'':ortFeld(t.ort)}
      ${absage?`<p>Für ${t.kreis.length} Personen · ${alleNamen(t)}</p>`:
        `<fieldset><legend>Gäste</legend>${gaesteFeld()}
          <small>Du organisierst den Termin. Nur Eingeladene sehen die Details.</small></fieldset>`}
      <small data-aenderung></small>`,aktion,abbruch?'Zurück':undefined)
    const ort=absage || sucheAendern?null:ortVerbinden(form)
    const vorher=t.kreis.filter(k=>k!==t.von)
    const chat=t.quelle?.art==='chat'
    const beteiligt=chat?gemeinsam.gespraeche().find(g=>g.verlauf.some(m=>m.id===t.quelle.id))?.an:[]
    const personen=mitglieder().filter(p=>!chat || vorher.includes(p.konto) || beteiligt?.includes(p.name))
    for (const konto of vorher) if (!personen.some(p=>p.konto===konto)) personen.push({konto,name:name(konto)})
    const meldung=form.querySelector('[data-aenderung]')
    const warnung=form.querySelector('.termin-fehler')
    if (sucheAendern) {
      zeitenVerbinden(form)
      warnung.insertAdjacentHTML('beforebegin','<small data-verlust role="status"></small>')
    }
    const geaendert=zeiten=>zeiten.length!==t.zeiten.length || zeiten.some((z,i)=>z!==t.zeiten[i])
    const verlust=zeiten=>t.zeiten.reduce((sum,z,i)=>sum+(zeiten.includes(z)?0:t.kreis.filter(k=>t.antworten[k]?.[i]).length),0)
    // Neue Antworten der Gäste dürfen begonnene Änderungen nicht verwerfen. Entfallen dadurch mehr Stimmen, entscheidet die Organisation erneut.
    async function nachziehen(befehl) {
      const ich=profil().id
      const neu=await senden('/'+t.id)
      if (ich!==profil().id || !form.isConnected || neu.version===t.version || !gleicheSuche(t,neu) ||
        JSON.stringify(neu.kreis)!==JSON.stringify(t.kreis)) return false
      // Verglichen wird der gesendete Stand. Wurde das Formular trotz Sperre verändert, entscheidet die Organisation neu.
      const zeiten=befehl.zeiten??t.zeiten
      const gesendet=JSON.stringify(zeiten)===JSON.stringify(zeitenLesen(form)) &&
        (befehl.gaeste??vorher).every(k=>auswahl.has(k)) && (befehl.gaeste??vorher).length===auswahl.size
      const bisher=verlust(zeiten)
      Object.assign(t,neu)
      abgleichen(auswahl)
      if (gesendet && verlust(zeiten)===bisher) return true
      throw new Error('Inzwischen haben Gäste geantwortet. Deine Änderungen sind noch da. Prüfe sie und speichere erneut.')
    }
    const beginn=()=>t.zeit?Date.parse(form.elements.zeit.value):Number(new FormData(form).get('zeit'))
    function abgleichen(wahl) {
      const hinzu=[...wahl].filter(k=>!vorher.includes(k))
      const weg=vorher.filter(k=>!wahl.has(k))
      const zeiten=sucheAendern?zeitenLesen(form):[]
      const gleich=sucheAendern?!geaendert(zeiten):t.zeit && beginn()===t.zeit && ort().art===t.ort.art && ort().wert===t.ort.wert
      const info=[]
      if (sucheAendern) {
        const anzahl=verlust(zeiten)
        form.querySelector('[data-verlust]').textContent=!anzahl?'':anzahl===1?
          'Eine Antwort auf die bisherige Zeit entfällt.':'Für geänderte oder entfernte Zeiten entfallen '+anzahl+' Antworten.'
        if (!gleich) info.push('Antworten auf unveränderte Zeiten bleiben erhalten.')
        if (!warnung.querySelector('button')) warnung.textContent=''
      } else if (!gleich) info.push(folge)
      if (hinzu.length) info.push('Du lädst '+hinzu.map(name).join(', ')+' ein.')
      if (weg.length) info.push('Du entfernst '+weg.map(name).join(', ')+'.')
      if (t.zeit && !wahl.size) info.push('Nur du bleibst im Termin.')
      if (!gleich || !profil().terminversand || profil().terminTestpost) info.push(versandhinweis(!sucheAendern,false,sucheAendern))
      else if (t.zeit) info.push('Je nach Einstellung erhältst du die neue Gästeliste, neue Gäste eine Einladung und entfernte Gäste eine Absage.')
      else info.push('Nur neue Gäste erhalten je nach Einstellung eine E-Mail.')
      meldung.textContent=info.join(' ')
      form.querySelector('[type=submit]').disabled=form.getAttribute('aria-busy')==='true' || !!gleich && !hinzu.length && !weg.length
    }
    const auswahl=absage?null:gaesteVerbinden(form,personen,[],[],vorher,abgleichen)
    if (absage) meldung.textContent=folge+' '+versandhinweis(!abbruch,true)
    else form.oninput=form.onchange=()=>abgleichen(auswahl)
    form.onsubmit=e=>{
      e.preventDefault()
      if (absage) return speichern(form,t,{aktion:'absagen'})
      if (form.querySelector('[role=combobox]').value.trim()) return warnung.textContent='Wähle einen Namen aus oder leere das Suchfeld.'
      const gaeste=[...auswahl]
      if (!t.zeit && !gaeste.length) return warnung.textContent='Wähle mindestens eine weitere Person aus.'
      if (!chat && !profil().verwaltung && gaeste.length>1 && gaeste.length===personen.length) return warnung.textContent='Nur die Verwaltung kann alle Mitglieder gleichzeitig einladen.'
      const anders=vorher.length!==gaeste.length || vorher.some(k=>!auswahl.has(k))
      if (sucheAendern) {
        const zeiten=zeitenLesen(form)
        if (!geaendert(zeiten)) return speichern(form,t,{aktion:'gaeste',gaeste},nachziehen)
        if (zeiten.some(z=>!(z>Date.now()) && !t.zeiten.includes(z)) || new Set(zeiten).size!==zeiten.length || !(zeiten.at(-1)>Date.now())) {
          warnung.textContent='Wähle für jeden neuen Vorschlag eine andere Zeit in der Zukunft.'
          return
        }
        return speichern(form,t,{aktion:'vorschlaege',zeiten,...anders && {gaeste}},nachziehen)
      }
      const zeit=beginn()
      if (t.zeit && zeit!==t.zeit && (!(zeit>Date.now()) || lokal(zeit)!==form.elements.zeit.value)) return warnung.textContent='Wähle eine gültige Zeit in der Zukunft.'
      if (t.zeit && zeit===t.zeit && zeit<=Date.now() && (ort().art!==t.ort.art || ort().wert!==t.ort.wert)) return warnung.textContent='Bei laufenden Terminen kannst du nur die Gäste ändern.'
      speichern(form,t,{aktion:'festlegen',zeit,ort:ort(),...anders && {gaeste}})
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
  return {start,seite:ansicht,verlauf,anzeigen,ausKommentar,dialog}
})()
