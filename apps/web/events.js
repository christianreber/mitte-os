const events=(()=>{
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  const date=t=>new Date(t).toLocaleString('de-DE',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',year:'numeric'})
  const local=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16)
  const name=k=>data.konten.find(p=>p.konto===k)?.name??'Ehemaliges Mitglied'
  const allNames=t=>t.kreis.map(k=>text(name(k))).join(', ')
  const placeText=place=>place.art==='livekit'?'MITTE Video · LiveKit':place.art==='adresse'?text(place.wert):'Externer Videolink'
  const selection={ja:'Ja',vielleicht:'Vielleicht',nein:'Nein'}
  const end=t=>t.zeit?t.zeit+t.dauer*60000:t.zeiten.at(-1)
  const expired=t=>t.abgesagt || end(t)<=Date.now()
  const admissionFrom=t=>t.zeit-15*60000
  const entrance=t=>t.zeit && !expired(t) && Date.now()>=admissionFrom(t)
  const cancellationStatus=t=>t.zeit?'Abgesagt':'Abgebrochen'
  function replyState(t) {
    const now=Date.now(),own=t.antworten[profile().id]
    const total=t.zeiten.filter(z=>z>now).length
    const answered=t.zeiten.filter((z,i)=>z>now && own?.[i]).length
    return {gesamt: total,beantwortet: answered,offen:answered<total}
  }
  function identifier(t) {
    if (t.abgesagt) return cancellationStatus(t)
    if (expired(t)) return 'Vorbei'
    if (t.zeit) return 'Bestätigt'
    const {gesamt: total,beantwortet: answered,offen: isOpen}=replyState(t)
    if (!answered) return 'Terminfindung'
    return isOpen?answered+' von '+total+' beantwortet':'Geantwortet'
  }
  const host=()=>profile().konferenz
  const feedback={ja:'Zugesagt',nein:'Abgelehnt',vielleicht:'Vielleicht'}
  const participation=(t,k)=>k===t.von?'Organisation':feedback[t.teilnahmen?.[k]?.wahl]??'Offen'
  const isPrivate=()=>`<span class="termin-privat" title="Nur Eingeladene sehen diesen Termin">${icon('schloss',14)} Privat</span>`
  const deliveryNotice=(fixed,cancellation=false,changed=false)=>{
    if (profile().terminTestpost) return 'Lokaler Test. Die E-Mails bleiben im Testpostfach.'
    if (!profile().terminversand) return 'Es wird keine E-Mail verschickt.'
    return fixed?'Du und deine Gäste erhalten je nach Einstellung '+(cancellation?'eine Absage per E-Mail.':'eine persönliche Kalendereinladung. Bei Antworten erhältst du eine Aktualisierung.'):
      changed?'Gäste mit offenen Antworten erhalten je nach Einstellung eine E-Mail.':'Die Gäste erhalten je nach Einstellung eine E-Mail.'
  }
  const frame=(kind='',source='')=>`<div data-termine="${kind}" data-quelle="${text(source)}"></div>`
  let list=[],account,query=0,clock
  const state=new WeakMap()
  const members=()=>data.konten.filter(p=>p.konto && p.status==='aktiv' && !p.bot && p.konto!==profile().id)
  function start() {
    return host()?frame('start'):''
  }
  // The private event stays separate from the shared comment text and its numbering.
  function history(kind,nr) {
    return host() && nr?frame(kind,nr):''
  }
  const createdAt=t=>t.erstellt??t.geaendert
  function card(t) {
    const from=name(t.von)
    const ended=expired(t)
    const action=ended || t.zeit || !replyState(t).offen?'Termin ansehen':'Verfügbarkeit angeben'
    const when=t.zeit?date(t.zeit):t.zeiten.length===1?'Vorschlag für '+date(t.zeiten[0]):t.zeiten.length+' Terminvorschläge'
    const status=t.abgesagt?cancellationStatus(t):ended?'Vorbei':t.zeit?'Fester Termin':'Terminfindung'
    const created=createdAt(t)
    return `<article class="termin-beitrag" data-terminbeitrag="${t.id}">
      <div class="beitragskopf">${profileReference(from,`<strong>${text(from)}</strong>`)}
        <time datetime="${new Date(created).toISOString()}" title="${date(created)}">${distance(created)}</time>
      </div>
      <a class="termin-karte" href="/os/termine/${t.id}">
        <span class="termin-art">${icon('kalender',16)} ${status} · Nur für Eingeladene</span>
        <strong>${text(t.titel)}</strong>
        <span>${when} · ${t.dauer} Min.${t.abgesagt?'':' · '+placeText(t.ort)}</span>
        <span class="termin-ziel">${action} ${icon('rechts',14)}</span>
      </a>
    </article>`
  }
  function drawHistory(field) {
    const parent=field.parentElement
    const matching=list.filter(t=>t.quelle?.art===field.dataset.termine && t.quelle.id===field.dataset.quelle)
      .sort((a,b)=>createdAt(a)-createdAt(b))
    const existing=new Map([...parent.querySelectorAll(':scope > [data-terminbeitrag]')].map(e=>[e.dataset.terminbeitrag,e]))
    const lines=parent.querySelectorAll(':scope > [data-verlauf-zeit]')
    let i=lines.length-1,anchor=field
    const bottom=parent.id==='nachrichtenverlauf' && parent.scrollHeight-parent.clientHeight-parent.scrollTop<4
    for (const t of matching.reverse()) {
      while (i>=0 && Number(lines[i].dataset.verlaufZeit)>createdAt(t)) {
        const after=lines[i--]
        anchor=after.previousElementSibling?.classList.contains('leselinie')?after.previousElementSibling:after
      }
      const old=existing.get(t.id)
      existing.delete(t.id)
      const html=card(t)
      if (old && state.get(old)===html) {
        anchor=old
        continue
      }
      const focus=old?.querySelector(':focus')?.className
      old?.remove()
      anchor.insertAdjacentHTML('beforebegin',html)
      anchor=anchor.previousElementSibling
      state.set(anchor,html)
      if (focus) anchor.querySelector(focus==='profilverweis'?'.profilverweis':'.termin-karte')?.focus({preventScroll:true})
    }
    for (const old of existing.values()) old.remove()
    field.hidden=true
    field.replaceChildren()
    if (bottom) parent.scrollTop=parent.scrollHeight
  }
  function view() {
    if (!host()) return header('Termine')+'<p class="leer">Termine sind hier noch nicht verfügbar.</p>'
    const detail=id && id!=='archiv'
    if (detail) return '<a class="weiter" href="/os/termine">← Alle Termine</a>'+frame('liste')+`<section data-aufnahmen="${text(id)}" hidden></section>`
    return header('Termine',
      `<div class="termin-aktionen">${profile().terminTestpost?'<a class="weiter" href="/api/termine/testpost" target="_blank" rel="noopener">Testpostfach ↗</a>':''}<button type="button" class="sekundaer" data-planen="">${icon('kalender',16)} Termin finden</button>
       <button type="button" class="primaer" data-planen="" data-fest>${icon('plus',16)} Fester Termin</button></div>`)+
      `<div class="reiter"><a href="/os/termine" ${!id?'aria-current="page"':''}>Anstehend</a>
        <a href="/os/termine/archiv" ${id?'aria-current="page"':''}>Vergangen &amp; abgesagt</a></div>`+frame('liste')
  }
  function joining(t) {
    if (!entrance(t) || t.ort.art==='adresse') return ''
    const video=t.ort.art==='livekit'
    if (video && (host()==='fehlt' || !videoPossible())) return ''
    const target=video?'/os/konferenz/'+t.id:t.ort.wert
    return `<a class="primaer termin-beitritt" target="_blank" rel="noopener noreferrer" href="${text(target)}"
      aria-label="Videoanruf beitreten – ${text(t.titel)}"><span>Videoanruf </span>beitreten ↗</a>`
  }
  function lines(list) {
    return '<div class="liste">'+list.map(t=>{
      const direct=joining(t)
      const status=!expired(t) && t.zeit && t.von!==profile().id?participation(t,profile().id):
        !expired(t) && !t.zeit && !replyState(t).beantwortet?'Deine Antwort fehlt':identifier(t)
      const time=t.zeit?date(t.zeit):t.zeiten.length===1?date(t.zeiten[0]):t.zeiten.length+' Vorschläge'
      return `<div class="termin-zeile-liste"><a class="reihe" href="/os/termine/${t.id}">
        <span class="ergebnis">${icon('kalender',18)}</span><span class="beschreibung">
        <strong>${text(t.titel)}</strong><small>${isPrivate()} · ${status} · ${time} · ${t.dauer} Min.</small></span>${direct?'':icon('rechts',16)}</a>${direct}</div>`
    }).join('')+'</div>'
  }
  function source(t) {
    const q=t.quelle
    if (!q) return ''
    if (q.art==='chat') {
      const g=shared.gespraeche().find(g=>g.verlauf.some(m=>m.id===q.id))
      return g?`<a class="weiter" href="/os/${text(g.ziel)}">Zum Gespräch →</a>`:''
    }
    return `<a class="weiter" href="/os/${q.art}/${q.id}">${q.art==='frage'?'Zur Diskussion':q.art==='wissen'?'Zum Artikel':'Zur Aufgabe'} →</a>`
  }
  const votes=(t,i,choice)=>selection[choice]+' · '+t.kreis.filter(k=>t.antworten[k]?.[i]===choice).length
  const peoplePerTime=(t,i)=>t.kreis.filter(k=>t.antworten[k]?.[i]).map(k=>name(k)+' – '+selection[t.antworten[k][i]]).join(' · ')
  function availability(t) {
    const me=profile().id
    const lines=t.zeiten.map((time,i)=>{
      const instant=date(time)
      const old=time<=Date.now()
      const replies=Object.keys(selection).map(choice=>
        `<label><input type="radio" name="zeit-${time}" value="${choice}" ${t.antworten[me]?.[i]===choice?'checked':''} ${old?'disabled':''}>
          <span>${votes(t,i,choice)}</span></label>`).join('')
      return `<fieldset data-zeit="${time}"><legend>${instant}${old?' · vorbei':''}</legend><div class="termin-wahl">${replies}</div>
        <small data-stimmen>${text(peoplePerTime(t,i))}</small><div class="termin-fehler" role="alert"></div></fieldset>`
    }).join('')
    return `<form data-terminantwort>
      <div class="termin-frage"><strong>${expired(t)?'Die Terminfindung ist beendet.':'Wann kannst du?'}</strong><small role="status"></small></div>
      ${expired(t)?'':'<small>Jede Auswahl wird sofort gespeichert und ist für alle Eingeladenen sichtbar.</small>'}
      ${lines}</form>`
  }
  const sameSearch=(old,fresh)=>!fresh.abgesagt && !fresh.zeit && fresh.vorschlagsversion===old.vorschlagsversion
  // A not yet confirmed selection survives a reload in this tab. It belongs to the account, event and proposal version.
  function note(t,me) {
    const prefix='mitte-terminantwort:',own=prefix+me+':'
    const name=time=>own+t.id+':'+time
    try {
      for (const k of Object.keys(sessionStorage)) if (k.startsWith(prefix) && !k.startsWith(own)) sessionStorage.removeItem(k)
    } catch {}
    return {
      lesen(time) {
        try {
          const m=JSON.parse(sessionStorage.getItem(name(time)))
          if (m && Object.hasOwn(selection,m.wahl) && Array.isArray(m.unbestaetigt) && m.vorschlaege===(t.vorschlagsversion??0)) return m
        } catch {}
      },
      schreiben(time,m) {
        try { sessionStorage.setItem(name(time),JSON.stringify({...m,vorschlaege:t.vorschlagsversion??0})) } catch {}
      },
      loeschen(time) { try { sessionStorage.removeItem(name(time)) } catch {} }
    }
  }
  function connectReplies(article,t,form) {
    const me=profile().id
    const remember=note(t,me)
    // Per time: last confirmed value and own requests whose outcome is unknown.
    const history=new Map()
    const status=form.querySelector('[role=status]')
    const active=new Set()
    const lines=[...form.querySelectorAll('fieldset')]
    function refresh() {
      article.dataset.version=t.version
      article.querySelector('.termin-status').textContent=identifier(t)
      lines.forEach((line,i)=>{
        line.querySelector('[data-stimmen]').textContent=peoplePerTime(t,i)
        for (const input of line.querySelectorAll('input')) {
          input.nextElementSibling.textContent=votes(t,i,input.value)
          if (!active.has(line) && !line.querySelector('.termin-fehler button')) {
            input.checked=t.antworten[me]?.[i]===input.value
          }
        }
      })
    }
    function report(line,statusMessage,conflict) {
      const fresh=document.createElement('button')
      fresh.type='button'
      fresh.className='weiter'
      fresh.textContent=conflict?'Aktuellen Stand laden':'Erneut versuchen'
      fresh.onclick=()=>{
        if (!conflict) return replies(line)
        remember.loeschen(Number(line.dataset.zeit))
        delete form.dataset.eingabe
        state.delete(article.parentElement)
        show()
      }
      line.querySelector('.termin-fehler').replaceChildren(statusMessage,fresh)
    }
    const otherReply=choice=>(choice?'Inzwischen ist „'+selection[choice]+'“ gespeichert.':'Deine Antwort hat sich inzwischen geändert.')+' Prüfe den aktuellen Stand.'
    // Only ever one request per time. Quick changes use the latest selection.
    async function replies(line) {
      if (active.has(line)) return
      const time=Number(line.dataset.zeit),i=t.zeiten.indexOf(time)
      const error=line.querySelector('.termin-fehler')
      const chosen=()=>form.elements['zeit-'+time].value
      const v=history.get(line)??{unbestaetigt:new Set()}
      history.set(line,v)
      const backUp=()=>remember.schreiben(time,{wahl:chosen(),vorher:v.vorher,unbestaetigt:[...v.unbestaetigt]})
      active.add(line)
      error.replaceChildren()
      form.dataset.eingabe='1'
      status.textContent='Wird gespeichert …'
      for (const b of article.querySelectorAll('.termin-links button')) b.disabled=true
      try {
        v.vorher=t.antworten[me]?.[i]??null
        do {
          const choice=chosen()
          const fresh=!v.unbestaetigt.has(choice)
          v.unbestaetigt.add(choice)
          backUp()
          let target
          try {
            target=await send('/'+t.id,'PUT',{aktion:'antwort',zeit: time,wahl: choice,vorher:v.vorher,version:t.version})
          } catch (e) {
            // Rejected requests saved nothing. Without a response or on server errors that remains open.
            if (fresh && e.status>=400 && e.status<500) v.unbestaetigt.delete(choice)
            if (e.status!==409 || me!==profile().id) throw e
            target=await send('/'+t.id)
            if (me!==profile().id) return
            const saved=target.antworten[me]?.[i]??null
            if (!sameSearch(t,target) || saved===v.vorher) throw e
            if (target.version>t.version) Object.assign(t,target)
            v.vorher=saved
            // Only replace your own reply whose confirmation was lost. A choice from another window stays.
            if (saved!==choice && !v.unbestaetigt.has(saved)) {
              v.unbestaetigt.clear()
              throw Object.assign(new Error(otherReply(saved)),{status:409})
            }
            continue
          }
          if (me!==profile().id) return
          // Responses for different rows can arrive in reverse order.
          if (target.version>t.version) Object.assign(t,target)
          v.vorher=choice
          v.unbestaetigt.clear()
        } while (chosen()!==v.vorher)
        v.unbestaetigt.clear()
        if (remember.lesen(time)?.wahl===v.vorher) remember.loeschen(time)
      } catch (e) {
        const conflict=[401,403,404,409].includes(e.status)
        if (e.status===409) remember.loeschen(time)
        report(line,conflict?e.message:'Antwort nicht gespeichert.',conflict)
      } finally {
        active.delete(line)
        if (form.isConnected && me===profile().id) {
          refresh()
          if (!active.size) {
            const faulty=!!form.querySelector('.termin-fehler button')
            if (!faulty) delete form.dataset.eingabe
            status.textContent=faulty?'Nicht gespeichert':'Gespeichert'
            for (const b of article.querySelectorAll('.termin-links button')) b.disabled=faulty
          }
        }
      }
    }
    form.onsubmit=e=>e.preventDefault()
    form.onchange=e=>{
      const line=e.target.closest('fieldset')
      const v=history.get(line)
      if (active.has(line)) remember.schreiben(Number(line.dataset.zeit),{wahl:e.target.value,vorher:v.vorher,unbestaetigt:[...v.unbestaetigt]})
      replies(line)
    }
    for (const [i,line] of lines.entries()) {
      const time=t.zeiten[i],m=remember.lesen(time),saved=t.antworten[me]?.[i]??null
      if (!m || time<=Date.now() || m.wahl===saved) {
        remember.loeschen(time)
        continue
      }
      form.elements['zeit-'+time].value=m.wahl
      history.set(line,{unbestaetigt:new Set(m.unbestaetigt)})
      if (saved===m.vorher || m.unbestaetigt.includes(saved)) replies(line)
      else {
        form.dataset.eingabe='1'
        status.textContent='Nicht gespeichert'
        report(line,otherReply(saved),true)
        for (const b of article.querySelectorAll('.termin-links button')) b.disabled=true
      }
    }
  }
  function eventStart(time) {
    const beginning=new Date(time)
    const day=beginning.toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'short',year:'numeric'})
      .replace(',','').replace(/\. (?=\d{4}$)/,' ')
    const timeOfDay=beginning.toLocaleTimeString('de-DE',{timeStyle:'short'}).replace(/^0/,'').replace(/:00$/,'')
    return day+' · '+timeOfDay+' Uhr'
  }
  function lockedJoining(t) {
    if (!t.zeit || t.ort.art!=='livekit' || expired(t)) return ''
    const before=Date.now()<admissionFrom(t)
    const missing=host()==='fehlt'
    if (!before && !missing) return ''
    return `<div class="termin-einlass">
      <button type="button" class="primaer termin-beitritt" disabled aria-describedby="termin-einlass-hinweis">Videoanruf beitreten ↗</button>
      <small id="termin-einlass-hinweis">${before?`Einlass ab ${eventStart(admissionFrom(t))} (15 Min vor Beginn)`:''}
        ${missing?'<span>MITTE Video ist hier noch nicht eingerichtet.</span>':''}</small>
    </div>`
  }
  function meetingPoint(t,direct) {
    if (t.abgesagt || expired(t)) return ''
    if (t.ort.art==='adresse') return text(t.ort.wert)
    if (t.ort.art==='link') return direct?'':`<a class="weiter" target="_blank" rel="noopener noreferrer" href="${text(t.ort.wert)}">Videolink öffnen ↗</a>`
    if (host()!=='fehlt' && entrance(t) && inDesktopApp()) {
      if (direct) return `<a class="weiter" href="/os/konferenz/${t.id}#browser" target="_blank" rel="noopener noreferrer">Im Browser öffnen ↗</a>`
      return '<button class="weiter" data-anruflink>Anruflink für den Browser kopieren</button>'
    }
    return ''
  }
  function accept(t) {
    if (!t.zeit || t.von===profile().id || t.abgesagt || t.zeit+t.dauer*60000<=Date.now()) return ''
    const value=t.teilnahmen?.[profile().id]?.wahl
    return `<div class="termin-zusage">
      <div role="group" aria-label="Deine Teilnahme" class="termin-wahl">
        <strong>Bist du dabei?</strong>
        ${Object.entries({ja:'Zusagen',vielleicht:'Vielleicht',nein:'Ablehnen'}).map(([choice,title])=>
          `<button type="button" data-teilnahme="${choice}" aria-pressed="${choice===value}">${title}</button>`).join('')}
      </div>
      <small>Alle Eingeladenen sehen deine Antwort.${t.kalenderstand?' Die Organisation erhält sie auch im Kalender.':''}</small>
      <p class="termin-fehler" role="status"></p>
    </div>`
  }
  function details(t) {
    if (!t) return '<p class="leer">Dieser Termin ist für dich nicht verfügbar.</p>'
    const own=t.von===profile().id
    const plan=own && !expired(t)
    const direct=joining(t)
    const place=t.zeit?meetingPoint(t,direct):placeText(t.ort)
    const participant=t.kreis.map(k=>{
      const mail=t.teilnehmerMails?.[k]
      const status=t.zeit && !t.abgesagt?`<span class="termin-teilnahme" data-wahl="${t.teilnahmen?.[k]?.wahl??''}">${participation(t,k)}</span>`:''
      return `<li>${profileReference(name(k))}${mail?`<small>${text(mail)}</small>`:''}${status}</li>`
    }).join('')
    const status=t.zeit && !expired(t)?'':identifier(t)
    const time=t.zeit?`<time title="${text(zone)}" datetime="${new Date(t.zeit).toISOString()}">${eventStart(t.zeit)}</time>`:''
    const register=own && !t.abgesagt
    const calendar=t.zeit?`<a class="weiter" download href="/api/termine/${t.id}/kalender.ics${register?'?eintrag=1':''}"
      title="Kalenderdatei (.ics) zum Öffnen in deiner Kalender-App">${icon('kalender',16)} ${t.abgesagt?'Absage herunterladen':register?'In Kalender eintragen':'Termin herunterladen'}</a>`:''
    return `<article class="termin-detail" data-termin="${t.id}" data-version="${t.version}">
      <div class="termin-kopf"><div>
        <div class="termin-titel"><h1>${text(t.titel)}</h1>${isPrivate()}${toastRegion.flag('termine',t.id,name(t.von),0,t.version)}</div>
        <div class="termin-datum">${status?`<span class="termin-status">${status}</span> · `:''}${time?time+' · ':''}${t.dauer} Min</div>
        ${place?`<div class="leise">${place}</div>`:''}
      </div>${direct || lockedJoining(t)}</div>
      ${accept(t)}
      <ul class="termin-teilnehmer" role="list" aria-label="Teilnehmende">${participant}</ul>
      <div class="termin-links">${calendar}
        ${plan?`<button class="${t.zeit?'weiter':'primaer'}" data-bestaetigen>${t.zeit?'Termin ändern':'Termin festlegen'}</button>
          ${!t.zeit?'<button class="weiter" data-vorschlaege>Termin ändern</button>':''}
          <button class="weiter" data-absagen>${t.zeit?'Termin absagen':'Terminfindung abbrechen'}</button>`:''}
        ${expired(t)?'<button class="weiter" data-entfernen>Aus meiner Liste entfernen</button>':''}
        ${source(t)}</div>
      ${t.zeit || t.abgesagt?'':availability(t)}
      </article>`
  }

  function showIn(field) {
    const kind=field.dataset.termine
    const current=list.filter(t=>!expired(t)).sort((a,b)=>(a.zeit||a.zeiten.find(z=>z>Date.now()))-(b.zeit||b.zeiten.find(z=>z>Date.now())))
    if (kind==='start') {
      const my=current.filter(t=>t.zeit?t.teilnahmen?.[profile().id]?.wahl!=='nein':t.von===profile().id || replyState(t).offen)
      return my.length?`<section>${section('Deine Termine','<a class="weiter" href="/os/termine">Alle ansehen →</a>')}${lines(my.slice(0,3))}</section>`:''
    }
    if (id && id!=='archiv') return details(list.find(t=>t.id===id))
    const view=id?list.filter(expired).reverse():current
    return view.length?lines(view):'<p class="leer">Hier gibt es noch keine Termine.</p>'
  }
  async function send(path,method='GET',command) {
    const reply=await fetch('/api/termine'+path,{method:method,
      ...command?.aktion==='antwort' && {keepalive:true,signal:AbortSignal.timeout(15000)},
      headers:{'X-Mitte-Profil':String(profile().id),'Content-Type':'application/json'},body:JSON.stringify(command)})
    if (!reply.ok) throw Object.assign(new Error(({400:'Prüfe Zeiten, Ort und Empfänger.',401:'Bitte melde dich erneut an.',
      403:'Dafür fehlt dir die Berechtigung.',404:'Dieser Termin ist nicht verfügbar.',
      409:'Der Termin hat sich geändert. Bitte öffne ihn erneut und prüfe die Antworten.'})[reply.status]||'Speichern fehlgeschlagen.'),{status:reply.status})
    return reply.json()
  }
  function draw(field) {
    if (!['liste','start'].includes(field.dataset.termine)) return drawHistory(field)
    const html=showIn(field)
    if (state.get(field)===html) return
    state.set(field,html)
    const focus=field.querySelector('[data-teilnahme]:focus')?.dataset.teilnahme
    const input=field.querySelector('[data-terminantwort] input:focus')
    field.innerHTML=html
    if (focus) field.querySelector(`[data-teilnahme="${focus}"]`)?.focus({preventScroll:true})
    if (input) field.querySelector(`input[name="${input.name}"][value="${input.value}"]`)?.focus({preventScroll:true})
    field.hidden=!html
    const article=field.querySelector('[data-termin]')
    if (!article) return
    const t=list.find(t=>t.id===article.dataset.termin)
    const copy=article.querySelector('[data-anruflink]')
    if (copy) copy.onclick=async()=>{
      const link=location.origin+'/os/konferenz/'+t.id
      try {
        await navigator.clipboard.writeText(link)
        copy.textContent='Anruflink kopiert'
      } catch {
        const field=document.createElement('input')
        field.readOnly=true
        field.value=link
        field.setAttribute('aria-label','Anruflink zum Kopieren')
        copy.replaceWith(field)
        field.select()
      }
    }
    const form=article.querySelector('form')
    if (form) connectReplies(article,t,form)
    const acceptance=article.querySelector('.termin-zusage')
    if (acceptance) for (const button of acceptance.querySelectorAll('[data-teilnahme]')) {
      button.onclick=()=>{
        const before=t.teilnahmen?.[profile().id],choice=button.dataset.teilnahme
        if (choice===before?.wahl) return
        save(acceptance,t,{aktion:'teilnahme',wahl: choice,folge:t.folge,vorher:before?.stand??null})
      }
    }
    const remove=article.querySelector('[data-entfernen]')
    if (remove) remove.onclick=()=>{
      const form=dialog('Aus meiner Liste entfernen?',`<p>„${text(t.titel)}“ verschwindet nur aus deiner Terminübersicht. Andere erhalten keine E-Mail. Einträge im Kalender bleiben erhalten.</p>`,'Entfernen')
      form.onsubmit=e=>{
        e.preventDefault()
        save(form,t,{aktion:'ausblenden'})
      }
    }
    const ok=article.querySelector('[data-bestaetigen]')
    if (ok) {
      ok.onclick=()=>fix(t)
      const edit=article.querySelector('[data-vorschlaege]')
      if (edit) edit.onclick=()=>fix(t,false,true)
      article.querySelector('[data-absagen]').onclick=()=>fix(t,true)
    }
  }
  async function show() {
    clearTimeout(clock)
    const nr=++query
    if (!host()) return
    for (const button of all('[data-planen]')) button.onclick=()=>create(button.dataset.planen,button.dataset.quelle,{fest:button.hasAttribute('data-fest')})
    const fields=all('[data-termine]')
    if (!fields.length) return
    if (account!==profile().id) { list=[]; account=profile().id }
    const detail=page==='termine' && id && id!=='archiv'
    try {
      const events=await send(detail?'/'+id:'')
      if (nr!==query || account!==profile().id) return
      // A fetch already in progress must not reset newer input or a saved reply.
      if (detail && ($('[data-terminantwort][data-eingabe]') || Number($('[data-termin]')?.dataset.version)>events.version)) return
      list=detail?[events]:events
      for (const field of fields) if (field.isConnected) draw(field)
    } catch (e) {
      if (nr!==query || account!==profile().id) return
      if (detail && e.status===404) {
        list=[]
        for (const field of fields) if (field.isConnected) draw(field)
      } else for (const field of fields) if (field.isConnected && !field.firstChild) {
        field.hidden=false
        field.innerHTML='<p class="leise">Termine konnten nicht geladen werden. <button class="weiter">Erneut versuchen</button></p>'
        field.querySelector('button').onclick=show
      }
    } finally {
      if (nr===query) {
        const now=Date.now()
        const waitTime=list.reduce((ms,t)=>!t.abgesagt && end(t)>now?Math.min(ms,end(t)-now):ms,15000)
        clock=setTimeout(refresh,waitTime)
      }
    }
  }
  function refresh() {
    if (document.hidden || $('.termin-dialog[open], [data-terminantwort][data-eingabe]')) clock=setTimeout(refresh,4000)
    else show()
  }
  async function save(form,t,command,onConflict) {
    const participation=command.aktion==='teilnahme'
    const button=form.querySelector('button[type=submit],button:not([type])')
    if (form.getAttribute('aria-busy')==='true' || button?.disabled) return
    const status=form.querySelector('.termin-fehler')
    // While saving, exactly the checked state stays in the dialog.
    const content=form.querySelector('.termin-inhalt'),focus=content?.contains(document.activeElement)?document.activeElement:null
    form.setAttribute('aria-busy','true')
    if (content) content.inert=true
    if (button) button.disabled=true
    try {
      if (profile().terminversand && !['teilnahme','ausblenden'].includes(command.aktion)) command.perMail=true
      let target
      while (!target) {
        try {
          target=await send(t?'/'+t.id:'',t?'PUT':'POST',t?{...command,version:t.version}:command)
        } catch (e) {
          if (e.status!==409 || !await onConflict?.(command)) throw e
        }
      }
      ++query
      if (!form.isConnected || account!==profile().id) return show()
      form.closest('dialog')?.close()
      if (command.aktion==='ausblenden') {
        navigate('termine/archiv')
        notice('Aus deiner Liste entfernt.')
        return
      }
      if (route()==='termine/'+target.id) {
        list=[{...target,teilnehmerMails:t?.teilnehmerMails}]
        draw($('[data-termine="liste"]'))
        notice(participation?'Deine Antwort ist gespeichert.':target.abgesagt?cancellationStatus(target)+'.':'Termin gespeichert.')
      } else if (!t && command.quelle && form.dataset.ausKommentar) {
        list=[...list.filter(t=>t.id!==target.id),target]
        const field=all('[data-termine]').find(f=>f.dataset.termine===target.quelle.art && f.dataset.quelle===target.quelle.id)
        if (field) {
          drawHistory(field)
          field.parentElement.querySelector(`[data-terminbeitrag="${target.id}"]`)?.scrollIntoView({block:'nearest'})
        }
        notice(target.kreis.length===2?'Eine Person in MITTE OS eingeladen.':(target.kreis.length-1)+' Personen in MITTE OS eingeladen.')
      } else navigate('termine/'+target.id)
      await show()
    } catch (e) {
      if (e.status===409) {
        const fresh=document.createElement('button')
        fresh.type='button'
        fresh.className='weiter'
        fresh.textContent='Aktuellen Stand laden'
        fresh.onclick=()=>{
          form.closest('dialog')?.close()
          show()
        }
        status.replaceChildren(e.message,' ',fresh)
        return
      }
      status.textContent=e instanceof TypeError?'Verbindung unterbrochen. Versuche es erneut.':e.message
    } finally {
      form.removeAttribute('aria-busy')
      if (content) content.inert=false
      if (button) button.disabled=false
      if (form.isConnected) focus?.focus({preventScroll:true})
    }
  }
  function dialog(title,content,action,closeEntry='Abbrechen') {
    const view=document.createElement('dialog')
    view.className='termin-dialog'
    view.setAttribute('aria-labelledby','termin-kopf')
    view.innerHTML=`<form><div class="termin-inhalt"><div class="termin-titel"><h2 id="termin-kopf">${title}</h2>${isPrivate()}</div>${content}</div>
      <p class="termin-fehler" role="alert"></p>
      <div class="termin-aktionen"><button type="button" class="weiter">${closeEntry}</button><button type="submit" class="primaer">${action}</button></div></form>`
    document.body.append(view)
    const form=view.querySelector('form')
    form.querySelector('.termin-aktionen .weiter').onclick=()=>view.close()
    view.onclose=()=>view.remove()
    view.showModal()
    return form
  }
  function placeField(place={art:host()==='fehlt'?'link':'livekit'}) {
    return `<div class="termin-ort"><label>Ort<select name="art">
      ${[['livekit','MITTE Video · LiveKit'],['link','Eigener Videolink'],['adresse','Vor Ort']].map(([value,name])=>`<option value="${value}" ${value===place.art?'selected':''} ${value==='livekit' && host()==='fehlt'?'disabled':''}>${name}</option>`).join('')}
      </select></label><label data-ort><span></span><input name="ort" value="${text(place.wert||'')}"></label></div>`
  }
  function connectPlace(form) {
    const {art: kind,ort: place}=form.elements
    function switchTo() {
      const video=kind.value==='livekit'
      const link=kind.value==='link'
      place.closest('label').hidden=place.disabled=video
      place.required=!video
      place.type=link?'url':'text'
      place.maxLength=link?1000:160
      place.previousElementSibling.textContent=link?'Link mit https://':'Adresse'
      if (link) place.pattern='https://.+'
      else place.removeAttribute('pattern')
    }
    kind.onchange=switchTo
    switchTo()
    return ()=>({art:kind.value,...!place.disabled && {wert:place.value.trim()}})
  }
  function guestField() {
    return `      <div class="empfangswahl termin-gaeste"><div class="ausgewaehlt" aria-live="polite"></div></div>
      <small data-teamhinweis role="status"></small>
      <input type="text" role="combobox" aria-label="Mitglied suchen" placeholder="Name eingeben …" autocomplete="off"
        aria-autocomplete="list" aria-controls="termin-treffer" aria-expanded="false" data-1p-ignore>
      <div id="termin-treffer" role="listbox" aria-label="Passende Mitglieder" hidden></div>
      <small data-leer role="status" hidden>Keine weiteren Treffer.</small>`
  }
  function connectGuests(form,people,teams,ahead,previous,change) {
    const group=form.elements.gruppe
    const chosen=new Set()
    const names=form.querySelector('.ausgewaehlt')
    const field=form.querySelector('[role=combobox]')
    const list=form.querySelector('#termin-treffer')
    const empty=form.querySelector('[data-leer]')
    const notice=form.querySelector('[data-teamhinweis]')
    let match=[],index=-1
    function closeEntry() {
      index=-1
      list.hidden=empty.hidden=true
      field.setAttribute('aria-expanded','false')
      field.removeAttribute('aria-activedescendant')
    }
    function show() {
      closeEntry()
      field.value=''
      names.innerHTML=people.filter(p=>chosen.has(p.konto)).map(p=>
        `<button type="button" data-konto="${p.konto}" aria-label="${text(p.name)} entfernen">
          ${image(p.name)}<span>${text(p.name)}</span>${icon('schliessen',13)}</button>`).join('')
      names.parentElement.hidden=!chosen.size
      change?.(chosen)
      notice.textContent=group?.value.startsWith('team-') && !chosen.size?'Keine weiteren aktiven Mitglieder in diesem Team.':''
      form.querySelector('.termin-fehler').textContent=''
    }
    function preselect() {
      const value=group?.value??'beteiligte'
      const team=value.startsWith('team-')?teams[Number(value.slice(5))]:null
      const selection=new Set(value==='beteiligte'?ahead:team?.mitglieder)
      chosen.clear()
      for (const p of people) if (value==='alle' || selection.has(p.name)) chosen.add(p.konto)
      show()
    }
    if (group) group.onchange=preselect
    if (previous) {
      for (const k of previous) chosen.add(k)
      show()
    } else preselect()
    function single(account) {
      if (group) group.value=''
      if (chosen.has(account)) chosen.delete(account)
      else chosen.add(account)
      show()
      field.focus()
    }
    names.onclick=e=>{
      const button=e.target.closest('button')
      if (button) single(Number(button.dataset.konto))
    }
    function search() {
      closeEntry()
      const search=field.value.trim().toLowerCase()
      if (!search) return
      match=people.filter(p=>!chosen.has(p.konto) && p.name.toLowerCase().includes(search)).slice(0,6)
      empty.hidden=!!match.length
      if (!match.length) return
      list.innerHTML=match.map((p,i)=>`<div role="option" aria-selected="false" id="termin-gast-${i}" data-index="${i}">
        ${image(p.name)}${text(p.name)}</div>`).join('')
      list.hidden=false
      field.setAttribute('aria-expanded','true')
      list.scrollIntoView({block:'nearest'})
    }
    field.oninput=field.onfocus=search
    field.onblur=closeEntry
    field.onkeydown=e=>{
      if (e.isComposing) return
      if (e.key==='Escape' && field.value) {
        e.preventDefault()
        field.value=''
        return closeEntry()
      }
      if (e.key==='Enter') {
        e.preventDefault()
        if (!list.hidden && (index>=0 || match.length===1)) single(match[Math.max(0,index)].konto)
        return
      }
      if (list.hidden || !['ArrowUp','ArrowDown'].includes(e.key)) return
      e.preventDefault()
      if (index>=0) list.children[index].setAttribute('aria-selected','false')
      if (e.key==='ArrowDown') index=(index+1)%match.length
      else index=index<=0?match.length-1:index-1
      const active=list.children[index]
      active.setAttribute('aria-selected','true')
      field.setAttribute('aria-activedescendant',active.id)
      active.scrollIntoView({block:'nearest'})
    }
    list.onmousedown=e=>e.preventDefault()
    list.onclick=e=>{
      const option=e.target.closest('[data-index]')
      if (option) single(match[option.dataset.index].konto)
    }
    return chosen
  }
  function timeField(time) {
    return `<div class="termin-zeit"><input name="zeit" type="datetime-local" value="${local(time)}" data-ursprung="${time}" ${time<=Date.now()?'readonly':'required'}>
      <button type="button" class="symbol" aria-label="Vorschlag entfernen">${icon('schliessen',16)}</button></div>`
  }
  function timeChoice(times) {
    return `<fieldset><legend><span data-beginn>Vorschläge</span> · ${text(zone)}</legend>
      <div data-zeiten>${times.map(timeField).join('')}</div>
      <button type="button" class="termin-mehr">${icon('plus',15)} Weitere Zeit</button></fieldset>`
  }
  function readTimes(form) {
    return [...form.querySelectorAll('[data-zeiten] input:enabled')].map(field=>{
      const origin=Number(field.dataset.ursprung)
      if (field.value===local(origin)) return origin
      const time=Date.parse(field.value)
      return Number.isFinite(time) && local(time)===field.value?time:NaN
    }).sort((a,b)=>a-b)
  }
  function connectTimes(form) {
    const times=form.querySelector('[data-zeiten]')
    const more=form.querySelector('.termin-mehr')
    function sync() {
      const fixed=form.elements.modus?.value==='fest'
      form.querySelector('[data-beginn]').textContent=fixed?'Beginn':'Vorschläge'
      more.hidden=fixed || times.children.length>=12
      const single=times.querySelectorAll('input:not([readonly])').length<=1
      for (const [i,line] of [...times.children].entries()) {
        const input=line.querySelector('input')
        line.hidden=input.disabled=fixed && i>0
        input.setAttribute('aria-label',fixed?'Beginn':'Terminvorschlag '+(i+1))
        const remove=line.querySelector('button')
        remove.hidden=fixed || single || input.readOnly
        remove.setAttribute('aria-label','Vorschlag '+(i+1)+' entfernen')
      }
    }
    function changed(field) {
      sync()
      field.focus()
      field.dispatchEvent(new Event('input',{bubbles:true}))
    }
    more.onclick=()=>{
      const last=Date.parse(times.lastElementChild.querySelector('input').value)
      const next=new Date(last>Date.now()?last:Math.ceil(Date.now()/3600000)*3600000)
      next.setDate(next.getDate()+1)
      times.insertAdjacentHTML('beforeend',timeField(next.getTime()))
      changed(times.lastElementChild.querySelector('input'))
    }
    times.onclick=e=>{
      const button=e.target.closest('button')
      if (!button || button.hidden) return
      const line=button.closest('.termin-zeit')
      const beside=line.nextElementSibling || line.previousElementSibling
      line.remove()
      changed(beside.querySelector('input'))
    }
    sync()
    return sync
  }
  function create(kind,nr,{fest: fixed=false,ausKommentar: fromComment=false}={}) {
    const f=({frage:questions,aufgabe:tasks,wissen:data.dokumente})[kind]?.find(e=>e.id===nr)
    const g=kind==='chat'?shared.gespraeche().find(g=>g.verlauf.some(m=>m.id===nr)):null
    if (kind && !g && !f) return notice('Dieser Beitrag ist nicht mehr verfügbar.')
    const source=f?.fassungen?.at(-1)??f
    const ahead=g?g.an:f?[source.person,f.erstelltVon,...deletions.vorhandene(f.beitraege??f.kommentare).map(b=>b.person)]:[]
    const people=members().filter(p=>!g || ahead.includes(p.name))
    const involved=people.some(p=>ahead.includes(p.name))
    const teams=g?[]:data.teams
    const suggestion=Math.ceil(Date.now()/3600000)*3600000+3600000
    const operation=newId()
    const form=dialog('Termin planen',`
      <fieldset class="termin-modus" aria-label="Art des Termins">
        <label><input type="radio" name="modus" value="fest" ${fixed?'checked':''}><span>Fester Termin</span></label>
        <label><input type="radio" name="modus" value="suche" ${fixed?'':'checked'}><span>Termin finden</span></label>
      </fieldset>
      <label>Titel<input name="titel" autofocus required maxlength="160" placeholder="Worum geht es?" value="${text(source?.titel??'')}"></label>
      ${timeChoice([suggestion,suggestion+86400000])}
      <div class="termin-zeile"><label>Dauer (Min.)<input type="number" name="dauer" min="5" max="480" step="1" value="45" required></label>
      ${placeField()}</div>
      <fieldset><legend>Wen möchtest du einladen?</legend>
      ${g?'<p>Du kannst nur Personen aus diesem Chat einladen.</p>':`<select aria-label="Personen vorauswählen" name="gruppe">
        <option value="">Einzelne Mitglieder</option>${involved?'<option value="beteiligte" selected>Beteiligte aus dem Beitrag</option>':''}
        ${teams.map((t,i)=>`<option value="team-${i}">Team ${text(t.name)}</option>`).join('')}
        ${profile().verwaltung?'<option value="alle">Alle Mitglieder</option>':''}</select>`}
      ${guestField()}
      <small>Nur Eingeladene sehen den Termin, die Namen, E-Mail-Adressen und Antworten. <span data-versand>${deliveryNotice(fixed)}</span></small></fieldset>
      ${fromComment?'<small>Die Einladung erscheint im Verlauf und unter „Termine“. Dein Text bleibt als Entwurf erhalten.</small>':''}`,'Terminfindung starten')
    if (fromComment) form.dataset.ausKommentar='1'
    const guestSelection=connectGuests(form,people,teams,ahead)
    const place=connectPlace(form)
    const suggestions=connectTimes(form)
    function sync() {
      fixed=form.elements.modus.value==='fest'
      form.querySelector('[data-versand]').textContent=deliveryNotice(fixed)
      form.querySelector('[type=submit]').textContent=fixed?'Termin anlegen':'Terminfindung starten'
      suggestions()
    }
    form.querySelector('.termin-modus').onchange=sync
    sync()
    const group=form.elements.gruppe
    form.onsubmit=e=>{
      e.preventDefault()
      const d=new FormData(form)
      const guests=[...guestSelection]
      const times=readTimes(form)
      const warning=form.querySelector('.termin-fehler')
      if (form.querySelector('[role=combobox]').value.trim()) return warning.textContent='Wähle einen Namen aus oder leere das Suchfeld.'
      if (!g && !profile().verwaltung && guests.length>1 && guests.length===people.length) return warning.textContent='Nur die Verwaltung kann alle Mitglieder gleichzeitig einladen.'
      if (!guests.length) return warning.textContent='Wähle mindestens eine weitere Person aus.'
      if (times.some(z=>!(z>Date.now())) || new Set(times).size!==times.length) return warning.textContent=fixed?'Wähle eine gültige Zeit in der Zukunft.':'Wähle unterschiedliche, gültige Zeiten in der Zukunft.'
      save(form,null,{vorgang: operation,...fixed && {fest:true},titel:d.get('titel'),dauer:Number(d.get('dauer')),zeiten: times,ort:place(),gaeste: guests,alle:group?.value==='alle',...kind && {quelle:{art: kind,id:nr}}})
    }
  }
  function fix(t,cancellation=false,changeSearch=false) {
    const abort=cancellation && !t.zeit
    const title=abort?'Terminfindung abbrechen?':cancellation?'Wirklich absagen?':t.zeit || changeSearch?'Termin ändern':'Termin festlegen'
    const sequence=abort?'Die Terminfindung wird für alle Eingeladenen abgebrochen. Es wird kein Termin festgelegt.':
      cancellation?'Die Absage gilt für alle Eingeladenen.':t.zeit?'Bei einer neuen Uhrzeit werden alle Gäste erneut um Antwort gebeten.':'Alle Gäste können für den festen Termin neu zu- oder absagen.'
    const action=changeSearch?'Änderungen speichern':abort?'Jetzt abbrechen':cancellation?'Jetzt absagen':t.zeit?'Änderung bestätigen':'Termin bestätigen'
    const form=dialog(title,`<p>${text(t.titel)} · ${t.dauer} Min.</p>
      ${changeSearch?timeChoice(t.zeiten):''}
      ${cancellation || changeSearch?'':t.zeit?`<label>Beginn · ${zone}<input type="datetime-local" name="zeit" required value="${local(t.zeit)}"></label>`:
        `<fieldset><legend>Wähle eine Zeit · ${zone}</legend>${t.zeiten.map((time,i)=>{
          const yes=t.kreis.filter(k=>t.antworten[k]?.[i]==='ja').length
          const maybe=t.kreis.filter(k=>t.antworten[k]?.[i]==='vielleicht').length
          return `<label><input type="radio" name="zeit" required value="${time}" ${time<=Date.now()?'disabled':''}>${date(time)} · ${yes} Ja, ${maybe} vielleicht</label>`
        }).join('')}</fieldset>`}
      ${cancellation || changeSearch?'':placeField(t.ort)}
      ${cancellation?`<p>Für ${t.kreis.length} Personen · ${allNames(t)}</p>`:
        `<fieldset><legend>Gäste</legend>${guestField()}
          <small>Du organisierst den Termin. Nur Eingeladene sehen die Details.</small></fieldset>`}
      <small data-aenderung></small>`,action,abort?'Zurück':undefined)
    const place=cancellation || changeSearch?null:connectPlace(form)
    const before=t.kreis.filter(k=>k!==t.von)
    const chat=t.quelle?.art==='chat'
    const involved=chat?shared.gespraeche().find(g=>g.verlauf.some(m=>m.id===t.quelle.id))?.an:[]
    const people=members().filter(p=>!chat || before.includes(p.konto) || involved?.includes(p.name))
    for (const account of before) if (!people.some(p=>p.konto===account)) people.push({konto: account,name:name(account)})
    const statusMessage=form.querySelector('[data-aenderung]')
    const warning=form.querySelector('.termin-fehler')
    if (changeSearch) {
      connectTimes(form)
      warning.insertAdjacentHTML('beforebegin','<small data-verlust role="status"></small>')
    }
    const changed=times=>times.length!==t.zeiten.length || times.some((z,i)=>z!==t.zeiten[i])
    const loss=times=>t.zeiten.reduce((sum,z,i)=>sum+(times.includes(z)?0:t.kreis.filter(k=>t.antworten[k]?.[i]).length),0)
    // New guest replies must not discard changes already started. If this removes more votes, the organizer decides again.
    async function catchUp(command) {
      const me=profile().id
      const fresh=await send('/'+t.id)
      if (me!==profile().id || !form.isConnected || fresh.version===t.version || !sameSearch(t,fresh) ||
        JSON.stringify(fresh.kreis)!==JSON.stringify(t.kreis)) return false
      // The sent state is compared. If the form was changed despite the lock, the organizer decides again.
      const times=command.zeiten??t.zeiten
      const sent=JSON.stringify(times)===JSON.stringify(readTimes(form)) &&
        (command.gaeste??before).every(k=>selection.has(k)) && (command.gaeste??before).length===selection.size
      const previous=loss(times)
      Object.assign(t,fresh)
      sync(selection)
      if (sent && loss(times)===previous) return true
      throw new Error('Inzwischen haben Gäste geantwortet. Deine Änderungen sind noch da. Prüfe sie und speichere erneut.')
    }
    const beginning=()=>t.zeit?Date.parse(form.elements.zeit.value):Number(new FormData(form).get('zeit'))
    function sync(choice) {
      const added=[...choice].filter(k=>!before.includes(k))
      const route=before.filter(k=>!choice.has(k))
      const times=changeSearch?readTimes(form):[]
      const equal=changeSearch?!changed(times):t.zeit && beginning()===t.zeit && place().art===t.ort.art && place().wert===t.ort.wert
      const info=[]
      if (changeSearch) {
        const count=loss(times)
        form.querySelector('[data-verlust]').textContent=!count?'':count===1?
          'Eine Antwort auf die bisherige Zeit entfällt.':'Für geänderte oder entfernte Zeiten entfallen '+count+' Antworten.'
        if (!equal) info.push('Antworten auf unveränderte Zeiten bleiben erhalten.')
        if (!warning.querySelector('button')) warning.textContent=''
      } else if (!equal) info.push(sequence)
      if (added.length) info.push('Du lädst '+added.map(name).join(', ')+' ein.')
      if (route.length) info.push('Du entfernst '+route.map(name).join(', ')+'.')
      if (t.zeit && !choice.size) info.push('Nur du bleibst im Termin.')
      if (!equal || !profile().terminversand || profile().terminTestpost) info.push(deliveryNotice(!changeSearch,false,changeSearch))
      else if (t.zeit) info.push('Je nach Einstellung erhältst du die neue Gästeliste, neue Gäste eine Einladung und entfernte Gäste eine Absage.')
      else info.push('Nur neue Gäste erhalten je nach Einstellung eine E-Mail.')
      statusMessage.textContent=info.join(' ')
      form.querySelector('[type=submit]').disabled=form.getAttribute('aria-busy')==='true' || !!equal && !added.length && !route.length
    }
    const selection=cancellation?null:connectGuests(form,people,[],[],before,sync)
    if (cancellation) statusMessage.textContent=sequence+' '+deliveryNotice(!abort,true)
    else form.oninput=form.onchange=()=>sync(selection)
    form.onsubmit=e=>{
      e.preventDefault()
      if (cancellation) return save(form,t,{aktion:'absagen'})
      if (form.querySelector('[role=combobox]').value.trim()) return warning.textContent='Wähle einen Namen aus oder leere das Suchfeld.'
      const guests=[...selection]
      if (!t.zeit && !guests.length) return warning.textContent='Wähle mindestens eine weitere Person aus.'
      if (!chat && !profile().verwaltung && guests.length>1 && guests.length===people.length) return warning.textContent='Nur die Verwaltung kann alle Mitglieder gleichzeitig einladen.'
      const different=before.length!==guests.length || before.some(k=>!selection.has(k))
      if (changeSearch) {
        const times=readTimes(form)
        if (!changed(times)) return save(form,t,{aktion:'gaeste',gaeste: guests},catchUp)
        if (times.some(z=>!(z>Date.now()) && !t.zeiten.includes(z)) || new Set(times).size!==times.length || !(times.at(-1)>Date.now())) {
          warning.textContent='Wähle für jeden neuen Vorschlag eine andere Zeit in der Zukunft.'
          return
        }
        return save(form,t,{aktion:'vorschlaege',zeiten: times,...different && {gaeste: guests}},catchUp)
      }
      const time=beginning()
      if (t.zeit && time!==t.zeit && (!(time>Date.now()) || local(time)!==form.elements.zeit.value)) return warning.textContent='Wähle eine gültige Zeit in der Zukunft.'
      if (t.zeit && time===t.zeit && time<=Date.now() && (place().art!==t.ort.art || place().wert!==t.ort.wert)) return warning.textContent='Bei laufenden Terminen kannst du nur die Gäste ändern.'
      save(form,t,{aktion:'festlegen',zeit: time,ort:place(),...different && {gaeste: guests}})
    }
  }
  function fromComment(form) {
    if (!host()) return
    if (form.id==='beitrag') return ()=>create('frage',id,{ausKommentar:true})
    if (form.id==='kommentar' && ['aufgabe','wissen'].includes(page)) return ()=>create(page,id,{ausKommentar:true})
    if (form.id==='direktnachricht') {
      const g=shared.gespraeche().find(g=>g.ziel===form.dataset.ziel)
      const source=g?.verlauf.find(m=>m.id)
      if (source) return ()=>create('chat',source.id,{ausKommentar:true})
    }
  }
  return {start,seite:view,verlauf: history,anzeigen: show,ausKommentar: fromComment,dialog}
})()
