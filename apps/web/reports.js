// The report stays in the dialog. A check in the history must not store confidential data in the post.
const toastRegion=(()=>{
  const symbolIcon='<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4c6-5 9 5 15 0v11c-6 5-9-5-15 0"/></svg>'
  const names={fragen:'Diskussion',aufgaben:'Aufgabe',dokumente:'Artikel',feedback:'Feedback',
    nachrichten:'Private Nachricht',termine:'Termin',aufnahmen:'Aufnahme',profil:'Profil',teams:'Team',projekte:'Projekt'}
  function locked(area,id,nr=0) {
    return profile().sperren?.includes([area,id,nr].join('/'))
  }
  function instant(time,person) {
    if (!time) return ''
    const date=new Date(time)
    const day=date.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'})
    const clock=date.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})
    return `Gemeldet am ${day} um ${clock} Uhr${person?' von\u00a0'+text(person):''}`
  }
  function checkKey(testCase,title,style='textlink') {
    return `<button type="button" class="${style}" data-pruefen="${text(testCase.id)}">${title}</button>`
  }
  function noticeLine(time,person,again=false) {
    return `<div class="meldestatus">${symbolIcon}<div><strong>${again?'Erneut in Prüfung':'In Prüfung'}</strong>
      <span>${instant(time,person)}</span></div></div>`
  }
  function place(area,id,nr=0) {
    const info=profile().meldeinfos?.[[area,id,nr].join('/')]
    const testCase=profile().pruefstellen?.find(m=>m.bereich===area && m.eintrag===id && m.nr===nr)
    if (!testCase && !locked(area,id,nr)) return ''
    return `<div class="meldehinweis"${testCase?' data-pruefstelle="'+text(testCase.id)+'"':''}>
      ${info || !testCase?noticeLine(info?.zeit,info?.eigen?'dir':''):''}
      ${testCase?checkKey(testCase,info?'Prüfen':'Erneut prüfen'):''}</div>`
  }
  function flag(area,id,person,nr=0,state) {
    if (!profile().sperren || !id || person===profile().name || locked(area,id,nr)) return ''
    const label=(nr>0?'Kommentar':nr<0 && area==='fragen'?'Entscheidung':nr<0 && area==='projekte'?'Release':names[area])+' melden'
    return `<button class="symbol meldeflagge" type="button" aria-label="${label}" title="${label}" aria-haspopup="dialog"
      data-melden="${text(area)}" data-eintrag="${text(id)}" data-nr="${nr}" data-fassung="${state??revisions[area+'/'+id]}">${symbolIcon}</button>`
  }
  function group(action,flag) {
    return flag?`<div class="zeile">${flag}${action}</div>`:action
  }
  function access(account,start=false) {
    const n=account.offeneMeldungen||0
    if (!account.sperren || (start && !n && !account.widerrufe?.length)) return ''
    const title=start?(account.widerrufe?.length?'Widerrufe prüfen':n===1?'Eine Meldung prüfen':n+' Meldungen prüfen'):'Meldungen'
    if (start && n===1 && !account.widerrufe?.length && account.pruefstellen?.length===1) {
      return checkKey(account.pruefstellen[0],symbolIcon+title,'meldestart')
    }
    return `<button type="button" data-meldeliste aria-haspopup="dialog" class="${start?'meldestart':'menuepunkt'}">${symbolIcon}${title}</button>`
  }
  function view(title) {
    const d=document.createElement('dialog')
    d.className='meldefenster'
    d.setAttribute('aria-labelledby','meldetitel')
    d.innerHTML=`<div class="verteilt"><h2 id="meldetitel">${title}</h2><button class="symbol" type="button" aria-label="Schließen">${icon('schliessen',16)}</button></div>
      <div class="meldeinhalt"></div><p role="alert"></p>`
    d.querySelector('button').onclick=()=>d.close()
    d.onclose=()=>d.remove()
    document.body.append(d)
    return d
  }
  async function request(d,data,area='meldungen') {
    const warning=d.querySelector('[role=alert]')
    warning.textContent=''
    if (d.inert) return
    const account=profile().id
    d.inert=true
    try {
      const reply=await fetch('/api/'+area,{method:data?'PUT':'GET',cache:'no-store',
        headers:{'X-Mitte-Profil':String(account),'Content-Type':'application/json'},body:JSON.stringify(data)})
      if (!reply.ok) {
        if (d.id==='teilnahme-einstieg' && reply.status===409) return location.reload()
        warning.textContent=({403:'Du kannst diesen Fall nicht selbst prüfen oder melden.',
          409:area==='teilnahme'?'Die Auswahl hat sich geändert. Bitte öffne den Dialog erneut.':'Die Stelle hat sich geändert oder wurde schon gemeldet. Bitte prüfe den aktuellen Stand.',
          503:area==='meldungen'?'Meldungen sind gerade nicht verfügbar. Bitte versuche es erneut oder schreib an christian@mitte.de.':undefined,
          429:area==='teilnahme'?'Zu viele Versuche. Bitte warte einen Moment.':'Zu viele Meldungen in kurzer Zeit. Bei dringenden Fällen schreib an christian@mitte.de.'})[reply.status]||
          'Bitte prüfe deine Angaben und versuche es erneut.'
        return
      }
      const result=await reply.json()
      if (profile().id===account && d.isConnected) return result
    } catch { warning.textContent=area==='teilnahme'?'Verbindung fehlgeschlagen. Bitte prüfe den Stand erneut.':'Verbindung fehlgeschlagen. Prüfe unter „Meldungen“, ob der Vorgang angekommen ist.' }
    finally { d.inert=false }
  }
  function report(button) {
    const {melden:area,eintrag: entry,nr,fassung: revision}=button.dataset
    const isPrivate=['nachrichten','termine','aufnahmen'].includes(area)
    const d=view(button.title)
    const withName=['fragen','aufgaben','feedback','dokumente'].includes(area)
    d.querySelector('.meldeinhalt').innerHTML=`<form>
      <p>${area==='nachrichten'?'Die Verwaltung erhält genau diese Nachricht mit Anhängen, keinen weiteren Chatverlauf. ':area==='aufnahmen'?'Die Verwaltung kann diese private Aufnahme ansehen. ':area==='termine'?'Die Verwaltung sieht den Titel und Ort dieses privaten Termins. ':''}Die erste Meldung blendet den Inhalt für alle aus, bis die Verwaltung entscheidet. Bereits freigegebene Inhalte bleiben bei erneuter Prüfung sichtbar.${withName?' Wer den Fall prüft, sieht deinen Namen. Andere Mitglieder sehen ihn in der Meldung nicht.':''}</p>
      <label>Was sollen wir prüfen?<textarea required minlength="5" maxlength="500" rows="3" placeholder="Beschreibe kurz die Stelle und den Grund."></textarea></label>
      <label class="meldewahl"><input type="checkbox" required>Ich melde nach bestem Wissen und Gewissen.${isPrivate?' Dieser Inhalt darf zur Prüfung weitergegeben werden.':''}</label>
      <div class="zeile"><button class="primaer" type="submit">Meldung senden</button><button type="button" class="weiter">Abbrechen</button></div></form>`
    const form=d.querySelector('form')
    form.querySelector('button[type=button]').onclick=()=>d.close()
    form.onsubmit=async e=>{
      e.preventDefault()
      e.stopPropagation()
      const r=await request(d,{aktion:'melden',bereich: area,eintrag: entry,nr:Number(nr),fassung:Number(revision),
        grund:form.querySelector('textarea').value.trim(),bestaetigt:form.querySelector('input').checked,privat: isPrivate})
      if (!r) return
      d.close()
      plan(0)
      if (area==='termine' || area==='aufnahmen') events.anzeigen()
      notice(r.verdeckt?'Gemeldet und vorläufig ausgeblendet.':'Zur erneuten Prüfung gemeldet.')
    }
    d.showModal()
  }
  function decisionField(m) {
    return `<form data-fall="${text(m.id)}"><label>Begründung für beide Seiten<textarea rows="2" required minlength="5" maxlength="500" placeholder="Entscheidung erklären, keine Namen nennen"></textarea></label>
          <div class="zeile"><button type="submit" class="primaer" value="freigegeben">Freigeben</button>
          ${m.text?'<button type="submit" class="sekundaer" value="entfernt">Entfernen</button>':''}</div></form>`
  }
  function attachments(m) {
    return (m.dateien||[]).map(b=>`<p><a class="textlink" target="_blank" rel="noopener noreferrer" href="/api/meldungen/${text(m.id)}/${text(b.id)}">Anhang prüfen · ${text(b.format)}</a></p>`).join('')
  }
  async function decide(e,d) {
    e.preventDefault()
    e.stopPropagation()
    if (!e.submitter) return
    const r=await request(d,{aktion:e.submitter.value,id:e.target.dataset.fall,begruendung:e.target.querySelector('textarea').value.trim()})
    if (!r) return
    if (d instanceof HTMLDialogElement) d.close()
    else {
      checks.delete(d.dataset.fall)
      d.textContent=r.stand==='freigegeben'?'Inhalt freigegeben.':'Inhalt entfernt.'
    }
    plan(0)
    notice(r.stand==='freigegeben'?'Inhalt freigegeben.':'Inhalt entfernt.')
  }
  // Keep only in the current window. The link contains neither the report reason nor the case
  // number.
  const checks=new Map()
  function space(testCase) {
    return document.querySelector('[data-pruefstelle="'+CSS.escape(testCase)+'"]')
  }
  function afterwards() {
    for (const [testCase,field] of checks) {
      const place=space(testCase)
      if (place && profile().verwaltung) place.replaceWith(field)
      else checks.delete(testCase)
    }
  }
  async function check(button) {
    const testCase=button.dataset.pruefen
    const m=profile().pruefstellen?.find(f=>f.id===testCase)
    button.closest('dialog')?.close()
    if (!m) return notice('Diese Meldung ist nicht mehr offen.')
    const existing=checks.get(testCase)
    if (existing) {
      existing.focus()
      return
    }
    if (!space(testCase)) {
      const path={fragen:'frage',aufgaben:'aufgabe',feedback:'feedback',dokumente:'wissen'}[m.bereich]
      const extra=m.nr>0?'?kommentar='+m.nr:m.nr<0?'/v'+(-m.nr):''
      navigate(path+'/'+m.eintrag+extra)
    }
    const place=space(testCase)
    if (!place) return notice('Die Stelle hat sich geändert. Bitte öffne die Meldungen erneut.')
    const field=document.createElement('section')
    field.className='meldepruefung'
    field.dataset.fall=testCase
    field.tabIndex=-1
    field.setAttribute('aria-label','Meldung prüfen')
    field.innerHTML='<p role="status">Meldung wird geladen …</p><p role="alert"></p>'
    checks.set(testCase,field)
    place.replaceWith(field)
    const cases=await request(field,undefined,'meldungen?fall='+encodeURIComponent(testCase))
    if (!field.isConnected) return
    if (!cases?.length) {
      checks.delete(testCase)
      place.querySelector('[role=alert]')?.remove()
      place.append(field.querySelector('[role=alert]'))
      field.replaceWith(place)
      if (cases) { plan(0); notice('Diese Meldung ist nicht mehr offen.') }
      return
    }
    const entry=cases[0]
    field.innerHTML=`${noticeLine(entry.gemeldet,entry.meldeperson,!entry.verdeckt)}
      ${entry.verdeckt && entry.text?`<blockquote>${text(entry.text)}</blockquote>`:''}
      ${attachments(entry)}
      <p class="meldegrund"><strong>Meldegrund</strong> · ${text(entry.grund)}</p>
      ${decisionField(entry)}<p role="alert"></p>`
    field.onsubmit=e=>decide(e,field)
    field.focus({preventScroll:true})
    const comment=field.closest('.beitragszeile')
    if (comment) showPost(comment)
    else field.scrollIntoView({block:'nearest'})
  }
  async function list() {
    const d=view('Meldungen')
    const field=d.querySelector('.meldeinhalt')
    field.textContent='Meldungen werden geladen …'
    d.showModal()
    const cases=await request(d)
    if (!cases) { field.textContent=''; return }
    const followUpQuestions=(profile().widerrufe||[]).map(w=>`<article><strong>Widerruf · ${text(w.name)}</strong>
      <p>${text(new Date(w.zeit).toLocaleString('de-DE'))} · Bitte die betroffene Verarbeitung sofort stoppen.</p>
      <label><input type="checkbox" data-geprueft> Inhalte, Stimmen und Empfänger geprüft, nötige Einschränkungen, Löschungen und Mitteilungen veranlasst und der Person geantwortet.</label>
      <button class="sekundaer" type="button" data-widerruf="${w.id}" data-zeit="${text(w.zeit)}">Prüfung abgeschlossen</button></article>`).join('')
    field.innerHTML=followUpQuestions+(cases.map(m=>{
      const isOpen=m.stand==='offen'
      const status=isOpen?(m.verdeckt?'In Prüfung · ausgeblendet':'Erneut in Prüfung'):(m.stand==='entfernt'?'Entfernt':'Freigegeben')
      const place=names[m.bereich]+(m.nr>0?' · Kommentar '+m.nr:m.nr<0?' · '+({dokumente:'Version ',fragen:'Entscheidung ',projekte:'Release '}[m.bereich])+(-m.nr):'')
      const check=profile().verwaltung && isOpen
      if (check && profile().pruefstellen?.some(f=>f.id===m.id)) {
        const entry=data[m.bereich]?.find(e=>e.id===m.eintrag)
        const title=m.bereich==='dokumente'?entry?.fassungen.at(-1)?.titel:entry?.titel
        return `<article><strong>${text(title && title!=='In Prüfung'?title:place)}</strong>
          <small>${text(place)} · ${instant(m.gemeldet)}</small>
          ${checkKey(m,m.nr>0?'Zum Kommentar':'Zum Beitrag')}</article>`
      }
      return `<article><strong>${place}</strong> · ${text(status)}
        <small>${text(new Date(m.gemeldet).toLocaleString('de-DE'))} · ${text(m.id)}</small>
        ${m.eigen?'<p>Von dir gemeldet</p>':m.betroffen?'<p>Dein Inhalt wurde gemeldet.</p>':''}
        ${m.grund?`<p><strong>Meldegrund</strong> · ${text(m.grund)}</p>`:''}
        ${m.text?`<blockquote>${text(m.text)}</blockquote>`:''}
        ${check && m.bereich==='aufnahmen'?`<a class="textlink" target="_blank" rel="noopener noreferrer" href="/api/meldungen/${text(m.id)}/aufnahme">Gemeldete Aufnahme prüfen</a>`:''}
        ${attachments(m)}
        ${m.begruendung?`<p>${text(m.begruendung)}</p>`:''}
        ${check?(m.eigen||m.betroffen?'<p>Ein anderes Mitglied der Verwaltung muss entscheiden.</p>':
          decisionField(m)):''}
        </article>`
    }).join('')||'<p>Keine Meldungen vorhanden.</p>')+
      '<p>Fragen oder Einspruch? Schreib mit der Fallnummer an <a class="textlink" href="mailto:christian@mitte.de">christian@mitte.de</a>.</p>'
    for (const button of field.querySelectorAll('[data-widerruf]')) button.onclick=async()=>{
      const confirmation=button.closest('article').querySelector('[data-geprueft]')
      if (!confirmation.checked) {
        d.querySelector('[role=alert]').textContent='Bitte schließe die Prüfung erst nach den genannten Schritten ab.'
        confirmation.focus()
        return
      }
      const r=await request(d,{aktion:'widerruf-geprueft',konto:Number(button.dataset.widerruf),zeit:button.dataset.zeit,bestaetigt:true},'teilnahme')
      if (r) { d.close(); plan(0); notice('Prüfung abgeschlossen.') }
    }
    field.onsubmit=e=>decide(e,d)
  }
  async function participation() {
    const d=view('Politische Meinungen')
    const field=d.querySelector('.meldeinhalt')
    d.showModal()
    const data=await request(d,undefined,'teilnahme')
    if (!data) return
    const active=data.stand?.aktiv===true
    const earlier=active && data.stand.fassung!==data.fassung
    const status=earlier?'Du hast einer früheren Fassung zugestimmt. Für den Arbeitsbereich fehlt deine aktuelle Einwilligung.':
      active?'Eingewilligt am '+text(new Date(data.stand.zeit).toLocaleDateString('de-DE')):'Keine aktive Einwilligung'
    field.innerHTML=`<p>${status}</p>
      <p>${earlier?'Aktuelle Fassung · ':''}${text(data.wortlaut)}</p>
      <p>Die aktuelle Einwilligung ist Voraussetzung für den Arbeitsbereich. Nach einem Widerruf kannst du weiterhin dein Konto verwalten und dich abmelden.
        Ein Widerruf wirkt für die Zukunft. Der Widerruf geht zur Prüfung an die Verwaltung. Bereits geteilte Inhalte werden nicht automatisch gelöscht. <a class="textlink" href="/datenschutz/#meinungen" target="_blank" rel="noopener">Mehr erfahren</a></p>
      <button class="primaer" type="button" data-zustimmung="${!active || earlier}">${active && !earlier?'Einwilligung widerrufen':'Ausdrücklich einwilligen'}</button>
      ${earlier?'<button class="textlink" type="button" data-zustimmung="false">Frühere Einwilligung widerrufen</button>':''}`
    for (const button of field.querySelectorAll('[data-zustimmung]')) button.onclick=async()=>{
      const r=await request(d,{fassung:data.fassung,aktiv:button.dataset.zustimmung==='true',bisher:data.stand?.zeit??null},'teilnahme')
      if (r) location.reload()
    }
  }
  document.addEventListener('click',e=>{
    if (e.target.closest('[data-meinungen]')) void participation()
    const button=e.target.closest('[data-melden]')
    if (button) report(button)
    const target=e.target.closest('[data-pruefen]')
    if (target) void check(target)
    if (e.target.closest('[data-meldeliste]')) void list()
  })
  // The account page has no access to the workspace data.
  async function onboarding(account) {
    const name='Mein Konto'
    loadAccounts({konten:[{konto:account.id,name,status:'aktiv'}]},{...account,name,staging:true,sperren:[]})
    const page=$('#seite')
    document.body.classList.add('nur-konto')
    page.removeAttribute('aria-busy')
    function manage() {
      page.innerHTML='<button class="textlink" id="zum-einstieg">← Zum Arbeitsbereich</button>'+accountPage('sicherheit')
      $('#zum-einstieg').onclick=show
      connectProfile()
    }
    async function show() {
      page.innerHTML=`<form id="teilnahme-einstieg" autocomplete="off" aria-labelledby="teilnahmetitel">
        <h1 id="teilnahmetitel">Politische Meinungen</h1>
        <p>Für den Arbeitsbereich von MITTE OS brauchen wir deine ausdrückliche Einwilligung.</p>
        <p id="wortlaut"></p>
        <p>Du kannst jederzeit unter „Sicherheit“ oder per E-Mail widerrufen. Ohne Einwilligung kannst du dein Konto verwalten und dich abmelden.</p>
        <p><a class="textlink" href="/datenschutz/#meinungen" target="_blank" rel="noopener">Datenschutz</a> ·
          <a class="textlink" href="/teilnahme/" target="_blank" rel="noopener">Teilnahmeregeln</a></p>
        <p role="alert"></p>
        <button class="primaer" type="submit" disabled>Einwilligen und fortfahren</button>
        <div class="verteilt"><button type="button" class="textlink" id="konto-verwalten">Konto verwalten</button>
          <button type="button" class="textlink" id="konto-abmelden">Abmelden</button></div>
      </form>`
      const form=$('#teilnahme-einstieg')
      $('#konto-verwalten').onclick=manage
      $('#konto-abmelden').onclick=signOut
      const data=await request(form,undefined,'teilnahme')
      if (!form.isConnected) return
      const next=form.querySelector('[type=submit]')
      if (data) $('#wortlaut').textContent=data.wortlaut
      else next.textContent='Erneut versuchen'
      next.disabled=false
      form.onsubmit=async e=>{
        e.preventDefault()
        e.stopPropagation()
        if (form.inert) return
        if (!data) return show()
        const r=await request(form,{fassung:data.fassung,bisher:data.stand?.zeit??null,aktiv:true},'teilnahme')
        if (r) location.reload()
      }
    }
    if (location.pathname==='/os/konto/sicherheit') return manage()
    await show()
  }
  return {flag,gruppe: group,gesperrt: locked,zugang: access,stelle: place,nachher: afterwards,einstieg: onboarding}
})()
