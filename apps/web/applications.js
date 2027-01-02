// Applications are not part of the shared state. They are only loaded for the admins.
const applications = (() => {
  const base='mitglieder/bewerbungen'
  const loaded=new Map(), drafts=new Map()
  const conditions={eingegangen:'Eingegangen',pruefung:'In Prüfung',rueckfrage:'Rückfrage offen',zugesagt:'Zugesagt',abgesagt:'Abgesagt'}
  const historyTexts={eingereicht:'Bewerbung eingereicht',webantwort:'Antwort über MITTE',mailantwort:'Antwort per E-Mail',
    'mcp-bestaetigt':'KI-Entwurf bestätigt','post-zusage':'Zusage gesendet',
    'post-frage':'Rückfrage gesendet','post-absage':'Absage gesendet','post-nachricht':'Nachricht gesendet',eingang:'Bewerbung eingetragen',pruefung:'Prüfung begonnen',rueckfrage:'Rückfrage vermerkt',antwort:'Antwort eingetragen',
    zusage:'Zugesagt',absage:'Abgesagt',oeffnen:'Entscheidung wieder geöffnet',einladung:'Einladung verschickt'}
  let running=false, request=0

  const available=()=>profile().verwaltung && profile().staging && !profile().testbetrieb
  const accessKey=(number='')=>profile().id+'/'+number
  const state=b=>conditions[b.zustand]+(b.beigetreten?' · Beigetreten':b.eingeladen?' · Eingeladen':'')
  const day=value=>date(value+'T12:00:00')
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})
  const send=(action,title,style='sekundaer')=>`<button type="submit" name="aktion" value="${action}" class="${style}">${title}</button>`
  const name=number=>number==='neu'?'Neue Bewerbung':loaded.get(accessKey(number))?.name||'Bewerbung'

  function page(number) {
    if (!profile().verwaltung) return accountContent('Bewerbungen','<p>Nur die Verwaltung kann Bewerbungen sehen.</p>')
    if (profile().testbetrieb) return accountContent('Bewerbungen',
      '<p>Die Testversion zeigt keine Bewerbungen. <a class="quelle" href="https://mitte.de/os/mitglieder/bewerbungen">Auf mitte.de öffnen</a></p>')
    if (!profile().staging) return accountContent('Bewerbungen',
      '<p>In der lokalen Version gibt es keine Bewerbungen. Zum Testen brauchst du den Staging-Dienst mit einer eigenen Datenbank.</p>')
    if (number==='neu') return fresh()
    const value=loaded.get(accessKey(number))
    if (!value || value.fehler) return accountContent(number?'Bewerbung':'Bewerbungen',
      `<p role="status">${value?.fehler||'Wird geladen …'}</p>`)
    return number?single(value):list(value)
  }

  function list(all) {
    const isOpen=all.filter(b=>!['zugesagt','abgesagt'].includes(b.zustand))
    const decided=all.filter(b=>!isOpen.includes(b))
    const group=(title,list,empty)=>`<h2 class="bewerbungsgruppe">${title}</h2>
      <div class="liste">${list.map(b=>`<a class="reihe" href="/os/${base}/${b.id}">
        <span class="beschreibung"><strong>${text(b.name)}</strong><small>${state(b)} ${point} Eingang ${day(b.eingang)}</small></span>
      </a>`).join('')||`<p class="leer">${empty}</p>`}</div>`
    return header('Bewerbungen',`<a class="zeile primaer" href="/os/${base}/neu">${icon('plus',16)}Bewerbung eintragen</a>`)+
      group('Offen',isOpen,'Keine offenen Bewerbungen.')+group('Entschieden',decided,'Noch keine Entscheidungen.')
  }

  function fresh() {
    const e=drafts.get(accessKey('neu'))||{}
    return accountContent('Neue Bewerbung',`
      <p class="leise">Übertrage nur, was ihr für die Bewerbung braucht. Lass Telefonnummern, Geburtsdaten und Anhänge weg.</p>
      <label>Name<input name="name" required data-grenze="100" autocomplete="off" data-1p-ignore value="${text(e.name||'')}"></label>
      <label>E-Mail-Adresse<input name="mail" type="email" required data-grenze="254" autocomplete="off" data-1p-ignore value="${text(e.mail||'')}"></label>
      <label>Eingegangen am<input name="eingang" type="date" required max="${today()}" value="${text(e.eingang||today())}"></label>
      <label>Bewerbungstext<textarea name="inhalt" rows="9" required data-grenze="20000">${text(e.inhalt||'')}</textarea></label>
      <p role="alert" id="bewerbungsmeldung"></p>
      <div class="aktionen">${send('eingang','Bewerbung eintragen','primaer')}</div>`,submit)
  }

  function steps(b) {
    const openEntry=send('oeffnen','Entscheidung wieder öffnen')
    const write=b.direkt?'Antworten auf die E-Mail und über den Link erscheinen im Verlauf.':'Antworten über den Link erscheinen im Verlauf. Direkte E-Mail-Antworten gehen an Christian.'
    if (b.zustand==='eingegangen') return `<p>Damit setzt du die Bewerbung intern auf „In Prüfung“. Es wird keine E-Mail verschickt.</p>
      <div class="aktionen">${send('pruefung','Prüfung beginnen','primaer')}</div>`
    const draft=drafts.get(accessKey(b.id))||{}
    const isOpen=['pruefung','rueckfrage'].includes(b.zustand)
    const kind=draft.art||(isOpen?'frage':'nachricht')
    const mail=`<section class="bewerbungspost">
      <h2>E-Mail an ${text(b.name)}</h2>
      <p class="leise">${text(b.mail)} · ${write}</p>
      <label>Nachrichtentyp<select name="art">${Object.entries(isOpen?{frage:'Rückfrage',nachricht:'Nachricht',absage:'Absage'}:{nachricht:'Nachricht'}).map(([id,name])=>`<option value="${id}" ${kind===id?'selected':''}>${name}</option>`).join('')}</select></label>
      <label>Dein Text<textarea name="nachricht" data-grenze="20000" rows="4" placeholder="Anrede und Gruß ergänzt MITTE.">${text(draft.nachricht||'')}</textarea></label>
      <small id="folge"></small>
      <div class="aktionen"><button type="button" class="sekundaer" id="briefvorschau">E-Mail ansehen</button>${send('senden','E-Mail senden','primaer')}</div>
    </section>`
    if (isOpen) {
      const reply=b.zustand==='rueckfrage'
      return `${mail}<aside class="bewerbungspost"><h2>Interne Entscheidung</h2><p class="leise">Diese Schritte lösen keine E-Mail aus. Nach der Zusage kannst du die Einladung separat versenden.</p>
        <label>${reply?'Antwort':'Rückfrage'} oder interne Begründung<textarea name="notiz" aria-describedby="bewerbungsmeldung" rows="3" data-grenze="5000">${text(drafts.get(accessKey(b.id))?.notiz||'')}</textarea></label>
        <div class="aktionen">${reply?send('antwort','Antwort vermerken'):send('rueckfrage','Rückfrage vermerken')}
          ${send('absage','Absage vermerken')}${send('zusage','Zusage vermerken')}</div></aside>`
    }
    if (b.zustand==='abgesagt') return `<p>${b.verlauf.findLast(v=>['absage','post-absage'].includes(v.aktion))?.aktion==='post-absage'?'Die Absage wurde per E-Mail verschickt.':'Die Absage ist intern vermerkt. Es wurde keine E-Mail verschickt.'}</p>
      <div class="aktionen">${openEntry}</div>${mail}`
    if (b.beigetreten) return '<p>Die Person ist beigetreten.</p>'
    return `<p>${b.eingeladen?'Die Einladung wurde verschickt. Du kannst sie erneut senden.':'Erst mit dem Versand gibst du die Registrierung frei. Danach steht die Entscheidung fest.'}</p>
      <aside class="bewerbungspost">
        <strong>Einladung per E-Mail an ${text(b.mail)}</strong>
        <p>Die MITTE-Mail enthält den Registrierungslink. Deine Notizen bleiben intern.</p>
        <p class="leise">${b.direkt?'Direkte E-Mail-Antworten erscheinen im Verlauf.':'Antworten gehen an christian@mitte.de und erscheinen hier nicht automatisch.'}</p>
        <a class="quelle" href="/api/einladung" target="_blank" rel="noopener">Vorschau der E-Mail</a>
      </aside>
      <div class="aktionen">${b.eingeladen?'':openEntry}${send('einladung',b.eingeladen?'Einladung erneut senden':'Einladung senden',b.eingeladen?'sekundaer':'primaer')}</div>${mail}`
  }

  function suggestion(b) {
    const e=b.entwurf
    if (!e) return ''
    const kind={frage:'Rückfrage',zusage:'Zusage',absage:'Absage'}[e.art]
    const sequence={frage:'Der Stand wechselt zu „Rückfrage offen“.',zusage:'Du sagst zu. Die Einladung zur Registrierung verschickst du separat.',
      absage:'Du sagst ab. Die Bewerbung wird geschlossen.'}[e.art]
    return `<section class="bewerbungspost ki-entwurf">
      <h2>${kind} prüfen</h2>
      <p class="leise">Entwurf von ${text(e.app)} · gültig bis ${new Date(e.bis).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})} Uhr</p>
      <strong>An ${text(b.name)} · ${text(b.mail)}</strong>
      <p class="brieftext">Hallo ${text(b.name)},\n\n${text(e.nachricht)}\n\nViele Grüße vom MITTE-Team</p>
      <small>MITTE ergänzt einen persönlichen Antwortlink. ${sequence}</small>
      <div class="aktionen">
        <button type="button" class="primaer" data-entwurf="bestaetigen">${kind} bestätigen und senden</button>
        <button type="button" class="sekundaer" data-entwurf="verwerfen">Entwurf verwerfen</button>
      </div></section>`
  }

  function single(b) {
    return accountContent(b.name,`
      ${b.profil?.foto?`<img class="bewerbungsfoto" src="data:image/jpeg;base64,${text(b.profil.foto)}" alt="">`:''}
      <dl class="profilangaben">
        ${[['linkedin','LinkedIn'],['x','X']].map(([key,title])=>b.profil?.[key]?`<div><dt>${title}</dt><dd><a class="quelle" target="_blank" rel="noopener noreferrer" href="${text(b.profil[key])}">${text(b.profil[key])}</a></dd></div>`:'').join('')}
        <div><dt>Stand</dt><dd>${state(b)}</dd></div>
        <div><dt>E-Mail-Adresse</dt><dd>${text(b.mail)}</dd></div>
        <div><dt>Eingegangen am</dt><dd>${day(b.eingang)}</dd></div>
        <div><dt>Bewerbungstext</dt><dd>${text(b.inhalt)}</dd></div>
      </dl>
      ${suggestion(b)}
      <section class="bewerbungsschritt"><h2>Nächster Schritt</h2>${steps(b)}
        <p role="alert" id="bewerbungsmeldung"></p></section>
      <div class="verteilt zeile"><h2>Verlauf</h2><button class="quelle" type="button" id="verlauf-aktualisieren">Aktualisieren</button></div>
      <ol class="bewerbungsverlauf">${b.verlauf.map(v=>`<li>
        <strong>${historyTexts[v.aktion]||text(v.aktion)}</strong>
        <small>${text(v.person)} ${point} <time datetime="${v.zeit}">${new Date(v.zeit).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})}</time></small>
        ${v.notiz?`<p>${text(v.notiz)}</p>`:''}</li>`).join('')}</ol>
      <details><summary class="leise">Bewerbung löschen</summary>
        <p>Text, Kontaktdaten und Verlauf werden gelöscht. In den Tagessicherungen bleiben sie noch rund 31 Tage. ${b.eingeladen?'Die Einladung bleibt gültig.':''}</p>
        ${send('loeschen','Endgültig löschen')}</details>`,submit)
  }

  async function load(number='') {
    const run=++request, key=accessKey(number), path=location.pathname
    let value
    try {
      const reply=await fetch('/api/bewerbungen'+(number?'?id='+encodeURIComponent(number):''),{headers:{'X-Mitte-Profil':String(profile().id)}})
      if (run!==request) return
      if (reply.status===401) return toHomePage()
      if (reply.ok) value=await reply.json()
      else if ([400,404].includes(reply.status)) value={fehler:'Diese Bewerbung gibt es nicht mehr.'}
      else if (reply.status===403) value={fehler:'Nur die Verwaltung kann Bewerbungen sehen.'}
      else throw new Error()
    } catch {
      // Already loaded details stay in place if the connection is briefly
      // lost.
      if (loaded.get(key)) return
      value={fehler:'Die Bewerbungen konnten nicht geladen werden. Bitte lade die Seite neu.'}
    }
    if (run!==request || JSON.stringify(loaded.get(key))===JSON.stringify(value)) return
    loaded.set(key,value)
    if (location.pathname===path) draw()
  }

  function errorText(status,action) {
    if (status===400) return 'Bitte überprüfe deine Angaben.'
    if (['bestaetigen','verwerfen'].includes(action) && [403,409].includes(status)) return 'Der Entwurf oder die Freigabe ist nicht mehr aktuell. Prüfe den Verlauf und fordere bei Bedarf einen neuen Entwurf an.'
    if (status===403) return 'Nur die Verwaltung kann Bewerbungen bearbeiten.'
    if (status===404) return 'Diese Bewerbung gibt es nicht mehr.'
    if (status===422) return 'Diese Adresse ist für den Versand nicht freigegeben.'
    if (status===429) return 'Bitte warte etwas, bevor du die Einladung erneut sendest.'
    if (status===409) return {eingang:'Zu dieser Adresse gibt es schon eine offene Bewerbung.',
      einladung:'Zu dieser Adresse gibt es schon ein Konto oder der Stand hat sich geändert.',
      oeffnen:'Der Stand hat sich geändert oder zu dieser Adresse gibt es eine neuere offene Bewerbung.'}[action]||
      'Der Stand hat sich inzwischen geändert. Bitte prüfe ihn noch einmal.'
    if (['senden','bestaetigen'].includes(action)) return 'Der Versand konnte nicht bestätigt werden. Prüfe den Verlauf und versuche es erneut.'
    return action==='einladung'?'Die Einladung wurde nicht verschickt. Bitte versuche es später erneut.':'Das hat nicht geklappt. Bitte versuche es erneut.'
  }

  async function submit(details) {
    if (running) return
    const {aktion: action,...fields}=Object.fromEntries(details)
    const number=tabBar, key=accessKey(number), path=location.pathname
    const report=content=>{ if (location.pathname===path && $('#bewerbungsmeldung')) $('#bewerbungsmeldung').textContent=content }
    if (!action) return
    const suggestion=['bestaetigen','verwerfen'].includes(action)
    if (action==='bestaetigen' && (fields.nachricht?.trim() || fields.notiz?.trim())) return report('Sichere zuerst deine eigenen Eingaben. Sie werden nicht mitgesendet.')
    if (action==='senden' && !fields.nachricht.trim()) return report('Schreibe zuerst deine Nachricht.')
    if (action==='senden' && fields.notiz?.trim()) return report('Bitte sichere oder entferne zuerst die interne Notiz. Sie wird nie mitgesendet.')
    if (!suggestion && action!=='senden' && action!=='loeschen' && fields.nachricht?.trim()) return report('Bitte sende oder entferne zuerst deinen E-Mail-Entwurf.')
    if (['rueckfrage','antwort'].includes(action) && !fields.notiz.trim()) {
      $('#konto-formular [name=notiz]').focus()
      return report(action==='antwort'?'Bitte trage die Antwort ein.':'Bitte trage die Rückfrage ein.')
    }
    const command=action==='senden'?job(key,fields):action==='eingang'?{aktion: action,...fields}:{aktion: action,id:Number(number),
      ...(suggestion?{entwurf:fields.entwurf}:{}),
      ...(['rueckfrage','antwort','zusage','absage'].includes(action)?{notiz:fields.notiz}:{})}
    const lock=to=>{ if (location.pathname===path) document.querySelectorAll('#konto-formular :is(button,input,textarea,select)').forEach(k=>k.disabled=to) }
    running=true
    lock(true)
    report('')
    let status=0, result
    try {
      const reply=await fetch('/api/bewerbungen',{method:'PUT',headers:{'Content-Type':'application/json','X-Mitte-Profil':String(profile().id)},
        body:JSON.stringify(command)})
      status=reply.status
      if (reply.ok) result=await reply.json()
    } catch { result=null } finally { running=false }
    if (status===401) return toHomePage()
    const here=location.pathname===path
    if (!result) {
      if (here && number!=='neu') await load(number)
      lock(false)
      return report(errorText(status,action))
    }
    if (action!=='verwerfen') drafts.delete(key)
    if (action==='loeschen') loaded.delete(key)
    if (!here) return
    if (action==='loeschen') {
      loaded.delete(accessKey())
      notice('Bewerbung gelöscht.')
      return replacePage(base)
    }
    if (action==='eingang') return replacePage(base+'/'+result.id)
    await load(number)
    lock(false)
  }

  function job(key,f) {
    const b=loaded.get(key)
    const e=drafts.get(key)||{}
    const reference=e.referenz??=crypto.randomUUID()
    return {aktion:'senden',id:b.id,art:f.art,nachricht:f.nachricht,stand:e.stand??b.verlauf.length,referenz: reference}
  }
  function afterwards() {
    if (!available()) return
    const form=$('#konto-formular'), key=accessKey(tabBar)
    for (const button of form?.querySelectorAll('[data-entwurf]')||[]) {
      const draft=loaded.get(key).entwurf.id
      button.onclick=()=>{
        const details=new FormData(form)
        details.set('aktion',button.dataset.entwurf)
        details.set('entwurf',draft)
        void submit(details)
      }
    }
    if (form) form.oninput=()=>{
      $('#bewerbungsmeldung').textContent=''
      const f=Object.fromEntries(new FormData(form))
      f.stand=loaded.get(key)?.verlauf?.length
      drafts.set(key,f)
      sequence()
    }
    function sequence() {
      if (!form?.elements.art) return
      const cancellation=form.elements.art.value==='absage'
      $('#folge').textContent=cancellation?'Mit dem Versand wird die Bewerbung als abgesagt markiert.':
        form.elements.art.value==='frage'?'Mit dem Versand wird die Bewerbung auf „Rückfrage offen“ gesetzt.':'Der Status bleibt unverändert.'
      form.querySelector('[value=senden]').textContent=cancellation?'Absage senden':'E-Mail senden'
    }
    sequence()
    if ($('#briefvorschau')) $('#briefvorschau').onclick=()=>{
      if (!form.elements.nachricht.value.trim()) return form.elements.nachricht.focus()
      const v=document.createElement('form')
      v.method='post'
      v.action='/api/bewerbungen/vorschau'
      v.target='_blank'
      v.rel='noopener'
      for (const [name,value] of Object.entries({profil:profile().id,inhalt:JSON.stringify(job(key,Object.fromEntries(new FormData(form))))})) {
        const input=document.createElement('input')
        Object.assign(input,{type:'hidden',name,value})
        v.append(input)
      }
      document.body.append(v)
      v.submit()
      v.remove()
    }
    if ($('#verlauf-aktualisieren')) $('#verlauf-aktualisieren').onclick=async e=>{
      const button=e.currentTarget
      button.disabled=true
      button.textContent='Aktualisiere …'
      await load(tabBar)
      button.disabled=false
      button.textContent='Aktualisieren'
    }
    if (tabBar!=='neu') void load(tabBar)
  }
  const hasDraft=()=>running || drafts.size>0
  return {hasDraft,seite: page,nachher: afterwards,name,verfuegbar: available}
})()
