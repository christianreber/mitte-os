// Your own account comes from the session. The other profiles are only visible for collaboration.
const {profil: profile, teamNames, memberAccount, contactList, accountPage, connectProfile, angemeldet: signedIn, zugang: access, loadAccounts} = (() => {
  let me
  const contactFields = {
    instagram:'Instagram', x:'X', linkedin:'LinkedIn', crunchbase:'Crunchbase', github:'GitHub',
    telefon:'Telefon', kontaktmail:'E-Mail', webseite1:'Website', webseite2:'Weitere Website'
  }
  const state = {
    angemeldet: null,
    team: people.map(([identifier, name], i) => ({
      name, mail: `${identifier}@mitte.de`, verwaltung: i === 0, status: 'aktiv'
    })).concat(people.length?{
      name: 'Anna Beispiel', mail: 'anna@mitte.de', status: 'offen',
      beitrag: 'Ich möchte testen, ob neue Mitglieder den Einstieg bei MITTE finden.'
    }:[]),
  }
  const signedIn = () => state.angemeldet !== null
  const {team} = state
  // Existing sample profiles also get a fictional location.
  const examplePlaces = {lea:'Berlin', jonas:'Leipzig', sara:'Köln', david:'Hamburg', paul:'München'}
  for (const [identifier,name] of people) {
    const person = team.find(p => p.name === name && p.mail === identifier+'@mitte.de')
    if (person) person.ort ??= examplePlaces[identifier]
  }
  function loadAccounts(data,account=me,members=[]) {
    data.feedback??=[]
    me=account
    if (data.konten && data.konten!==team) team.splice(0,team.length,...data.konten)
    if (!data.konten) team.push(...members)
    data.konten=team
    state.angemeldet=team.findIndex(p=>p.konto===me.id && p.name===me.name)
    if (state.angemeldet<0) throw new Error('Das angemeldete Profil fehlt.')
  }
  // Bots only write in conversations. They cannot be chosen for tasks, teams and events.
  const teamNames = (withBots = false) => team.filter(person => person.status === 'aktiv' && (withBots || !person.bot)).map(person => person.name)
  const memberAccount = name => team.find(p => p.status === 'aktiv' && p.name === name)
  function profile() {
    return me || {name:'Gast',verwaltung:false}
  }
  const button = (target, title, value = '', style = 'sekundaer') =>
    `<button type="button" class="${style}" data-aktion="konto-${target}" data-wert="${value}">${title}</button>`
  const point = (target, image, title, value) => button(target, `${icon(image)} ${title}`, value, 'menuepunkt')
  const next = title => `<button type="submit" class="primaer">${title}</button>`
  const back = target => button(target, 'Zurück')
  const address = person => `<strong>${text(person.name)}</strong><br>${text(person.mail)}`

  // Only filled-in details. A link is only created from web addresses, phone numbers and email
  // addresses.
  function contactList(contact={}) {
    return Object.entries(contactFields).filter(([field])=>contact?.[field]).map(([field,title])=>{
      const value=String(contact[field])
      let target=''
      if (field==='telefon') target='tel:'+value.replace(/^(\+.*?)\(0\)/,'$1').replace(/[^\d+]/g,'')
      else if (field==='kontaktmail') target='mailto:'+encodeURIComponent(value).replace('%40','@')
      else if (/^https?:\/\//i.test(value)) target=value
      const display=value.replace(/^https?:\/\/(?:www\.)?/i,'').replace(/\/$/,'')
      return [title,target?`<a class="textlink" href="${text(target)}" rel="noreferrer">${text(display)}</a>`:text(value)]
    })
  }
  function contactInput(contact={}) {
    const input=(field,features,limit=200)=>`<label class="profilort">${contactFields[field]}
      <input name="${field}" ${features} data-grenze="${limit}" value="${text(contact[field]||'')}"></label>`
    const address='inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false"'
    return `<fieldset class="kontaktangaben" aria-describedby="kontakthilfe">
      <legend>Kontakt und Links (optional)</legend>
      <small id="kontakthilfe">Alle angemeldeten Mitglieder sehen, was du hier einträgst, auch Telefonnummer und E-Mail-Adresse.
        Leere Felder erscheinen nicht. Die Adresse, mit der du dich anmeldest, zeigen wir anderen Mitgliedern nicht.</small>
      <div class="kontaktfelder">
        ${input('telefon','type="tel" autocomplete="tel" placeholder="+49 30 1234567"',30)}
        ${input('kontaktmail','type="email" autocomplete="off" data-1p-ignore placeholder="name@beispiel.de"',254)}
        ${['instagram','x','linkedin','crunchbase','github'].map(field=>input(field,address+' placeholder="@name oder Link"',2048)).join('')}
        ${input('webseite1',address+' placeholder="https://beispiel.de"')}
        ${input('webseite2',address+' placeholder="https://beispiel.de"')}
      </div>
    </fieldset>`
  }

  function accountPage(target,value) {
    if (profile().staging && profile().verwaltung && ['mitglieder','pruefen','freigabe'].includes(target)) return administration()
    const pages={profil:myProfile,sicherheit: security,benachrichtigungen: notifications,...(profile().verwaltung?{verwaltung: administration,mitglieder: members,pruefen: check,freigabe: approval}:{})}
    const number=Number(value || 0)
    if (!Object.hasOwn(pages,target) || !team[number]) return myProfile()
    return pages[target](number)
  }
  function notifications() {
    const notices=(profile().hinweise||[]).slice(0,5)
    const last=notices.length?section('Zuletzt erhalten')+noticeList(notices):''
    if (profile().testbetrieb && !profile().terminversand) return accountContent('Benachrichtigungen',`
      <p>Der Testdienst verschickt keine E-Mails. Beide Dienste nutzen dasselbe Konto.</p>
      <a class="textlink" href="https://mitte.de/os/konto/benachrichtigungen">E-Mail-Einstellungen auf mitte.de ändern →</a>
      ${systemNotices.selectionHtml()}
      ${last}`)
    return accountContent('Benachrichtigungen',`
      <p class="leise">${profile().versand?'Wähle, welche Nachrichten du zusätzlich per E-Mail erhalten möchtest.':'E-Mail-Vorschau · Es werden keine E-Mails verschickt.'}</p>
      ${profile().testbetrieb?'<p class="leise">Deine Einstellungen gelten auch auf mitte.de.</p>':''}
      ${profile().terminTestpost?'<p><a class="textlink" href="/api/termine/testpost" target="_blank" rel="noopener">Lokales Testpostfach ↗</a></p>':''}
      ${mailSelection()}
      ${profile().staging?`<div class="vorschauwahl">
        <label><input id="mailvorschau" type="checkbox" ${profile().mailvorschau?'checked':''} aria-describedby="vorschauhilfe">
          Text von Direkt- und Gruppennachrichten in E-Mails anzeigen</label>
        <small id="vorschauhilfe">Bis zu 500 Zeichen. Name und Profilbild bleiben auch ohne Text sichtbar.</small>
        <span role="status" id="vorschauinfo"></span>
      </div>`:''}
      ${systemNotices.selectionHtml()}
      ${last}`)
  }
  // The confirmation is its own form. Credentials never belong in the profile change.
  function passkeyArea() {
    if (!profile().staging) return ''
    return `<section class="geraete" id="passkeybereich" aria-labelledby="passkeytitel">
        <div class="verteilt"><h2 id="passkeytitel">Passkeys (optional)</h2>
          ${profile().testbetrieb?'':`<div class="zeile">
            <button type="button" class="weiter" id="passkey-abbrechen" hidden>Abbrechen</button>
            <button type="button" class="sekundaer" id="passkey-neu" hidden>Passkey hinzufügen</button>
          </div>`}
        </div>
        <small>Melde dich mit Fingerabdruck, Gesichtserkennung oder Gerätesperre an. Dein Passwort und der Code aus der App bleiben gültig. Du brauchst sie, wenn dein Gerät verloren geht.</small>
        ${profile().testbetrieb?'<small>Passkeys verwaltest du auf <a class="textlink" href="https://mitte.de/os/konto/sicherheit">mitte.de</a>.</small>':''}
        <div id="passkeyliste"></div>
        <form id="passkey-bestaetigung" method="post" action="/api/passkeys/bestaetigen" aria-labelledby="bestaetigungstitel" hidden>
          <strong id="bestaetigungstitel">Bestätige, dass du es bist</strong>
          <div class="zeile" id="mit-passkey" hidden><button type="button" class="sekundaer">Mit Passkey bestätigen</button></div>
          <label>E-Mail-Adresse<input id="bestaetigung-mail" name="username" type="email" autocomplete="username" value="${text(profile().mail)}" readonly></label>
          <label>Passwort<input id="bestaetigung-passwort" name="password" type="password" autocomplete="current-password" data-grenze="256" required></label>
          <label>Code aus der App<input id="bestaetigung-code" name="code" data-1p-ignore inputmode="numeric" autocomplete="one-time-code" data-grenze="6" pattern="[0-9]{6}" required></label>
          <div class="zeile">
            <button type="submit" class="primaer" id="bestaetigen">Bestätigen</button>
            <button type="button" class="weiter" id="bestaetigung-abbrechen">Abbrechen</button>
          </div>
        </form>
        <div id="passkeyinfo" role="status"></div>
      </section>`
  }

  function myProfile() {
    const person=team[state.angemeldet]
    return accountContent('Mein Profil', `
      <div class="profilzeile">
        <label class="profilfoto" for="profilbild">${image(person.name)}<img class="person" alt="Vorschau" hidden></label>
        <div class="profilname"><strong>${text(person.name)}</strong><span class="leise">${text(profile().mail)}</span></div>
        <div class="fotowechsel">
          <label class="fotoknopf sekundaer">
            ${icon('bild',16)} ${person.foto?'Foto ändern':'Foto hinzufügen'}
            <input id="profilbild" name="foto" type="file" accept="image/jpeg,image/png,image/webp" data-1p-ignore aria-label="Profilfoto" aria-describedby="fotohilfe">
          </label>
          <small id="fotohilfe">JPEG, PNG oder WebP · bis 10 MB</small>
        </div>
      </div>
      <label class="profilort">Ort<input name="ort" autocomplete="address-level2" data-grenze="60" placeholder="Stadt oder Region" ${person.ort?'required':''} value="${text(person.ort||'')}"></label>
      <label class="profilort">Wo möchtest du unterstützen? (optional)
        <textarea name="beitrag" rows="2" data-grenze="300" placeholder="Zum Beispiel bei der Recherche">${text(person.beitrag||'')}</textarea>
      </label>
      <small>Foto, Ort und dein Beitrag sind für alle Mitglieder sichtbar. Dein Foto erscheint auch in E-Mails zu deinen Beiträgen.</small>
      ${contactInput(person.kontakt)}
      <div id="profilfehler" role="alert"></div>
      <div class="aktionen">
        <button type="reset" class="weiter" hidden>Abbrechen</button>
        <button type="submit" class="primaer" disabled>Speichern</button>
      </div>`,async fields=>{
      const form=$('#konto-formular')
      const save=form.querySelector('[type=submit]')
      if (save.disabled) return
      const place=fields.get('ort').trim()
      if (place===(person.ort||'')) fields.delete('ort')
      else fields.set('alterOrt',person.ort||'')
      if (form.elements.beitrag.value.trim()===(person.beitrag||'')) fields.delete('beitrag')
      else fields.set('alterBeitrag',person.beitrag||'')
      for (const field of Object.keys(contactFields)) {
        const previous=person.kontakt?.[field]||''
        if (fields.get(field).trim()===previous) fields.delete(field)
        else fields.set('bisher-'+field,previous)
      }
      if (!form.elements.foto.files.length) fields.delete('foto')
      else fields.set('altesFoto',person.foto||'')
      for (const field of form.elements) field.disabled=true
      save.textContent='Wird gespeichert …'
      const error=await saveProfile(fields)
      if (!form.isConnected) {
        if (error) notice(error)
        else bar()
        return
      }
      if (error) {
        for (const field of form.elements) field.disabled=false
        save.textContent='Speichern'
        $('#profilfehler').textContent=error
        return
      }
      draw()
      notice('Profil gespeichert.')
    })
  }

  function security() {
    const access=profile().staging?'Zwei-Faktor-Anmeldung aktiv':'Lokales Testkonto ohne Zwei-Faktor-Anmeldung'
    return `<div class="kontosicherheit">
      ${header('Sicherheit')}
      <div class="kontozugang verteilt">
        <span class="zeile leise">${icon('schloss',16)}${access}</span>
        ${button('abmelden','Abmelden')}
      </div>
      ${passkeyArea()}
      ${profile().staging && !profile().testbetrieb?'<section class="geraete" id="rueckweg"></section>':''}
      <section class="geraete" aria-labelledby="geraetetitel">
        <div class="verteilt"><h2 id="geraetetitel">Angemeldete Geräte</h2>
          <button type="button" class="weiter" id="geraete-laden">Aktualisieren</button>
        </div>
        <small>Jeder Browser hat eine eigene Sitzung${profile().testbetrieb?' auf Staging':''}. Die letzte Aktivität ist eine ungefähre Angabe.</small>
        <div id="sitzungen"></div>
        <div id="geraeteinfo" role="status"></div>
      </section>
      ${profile().sperren?`<section class="geraete"><h2>Datenschutz</h2>
        <a href="/teilnahme/" class="textlink" target="_blank" rel="noopener">Teilnahmeregeln</a>
        <div class="verteilt"><span>Politische Meinungen</span><button type="button" class="sekundaer" data-meinungen>Einwilligung verwalten</button></div></section>`:''}
      ${accountDeletion()}
    </div>`
  }

  function accountDeletion() {
    if (!profile().staging) return ''
    const content=profile().testbetrieb?'<small>Dein Konto löschst du auf <a class="textlink" href="https://mitte.de/os/konto/sicherheit">mitte.de</a>.</small>':
      profile().verwaltung?'<small>Verwaltungskonten lassen sich hier nicht löschen. Zuerst muss der Betrieb das Verwaltungsrecht entziehen.</small>':
      `<small>Dein Profil und deine Zugänge werden entfernt. Deine Beiträge bleiben ohne deinen Namen erhalten.</small>
        <div class="zeile"><button class="sekundaer" type="button" data-weg="loeschen">Konto löschen</button></div>
        <div id="loeschnachweis"></div><div role="status" id="loeschinfo"></div>`
    return `<section class="geraete" id="kontoloeschung" aria-labelledby="loeschtitel"><h2 id="loeschtitel">Konto löschen</h2>${content}</section>`
  }

  function connectPasskeys() {
    const area=$('#passkeybereich')
    if (!area) return
    const list=$('#passkeyliste'),info=$('#passkeyinfo'),fresh=$('#passkey-neu'),question=$('#passkey-bestaetigung')
    const pw=$('#bestaetigung-passwort'),code=$('#bestaetigung-code'),withPasskey=$('#mit-passkey'),cancel=$('#passkey-abbrechen')
    const fixed=!!profile().testbetrieb
    const supported=typeof passkeyDevice!=='undefined' && passkeyDevice.verfuegbar
    const headers={'Content-Type':'application/json','X-Mitte-Profil':String(profile().id)}
    const day=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium'})
    let passkeys=[],after=null,busy=false,offer,deadline
    async function send(route,content={}) {
      const r=await fetch('/api/passkeys/'+route,{method:'PUT',headers,body:JSON.stringify(content)})
      if (r.status===401) toHomePage()
      if (!r.ok) throw Object.assign(new Error(),{status:r.status,weg: route,text:await r.text()})
      return r.status===204?null:r.json()
    }
    const line=p=>`<div class="geraet verteilt" data-nummer="${text(p.nummer)}">
      <div class="passkeyname"><strong>${text(p.name)}</strong>
        <small>Eingerichtet am ${day.format(new Date(p.erstellt))} · ${p.benutzt?'zuletzt verwendet am '+day.format(new Date(p.benutzt)):'noch nicht verwendet'}${p.synchron?' · kann auf mehreren Geräten gespeichert sein':''}</small>
      </div>
      ${fixed?'':`<div class="zeile">
        <button type="button" class="weiter" data-tat="abbrechen" hidden>Abbrechen</button>
        <button type="button" class="weiter" data-tat="umbenennen" aria-label="${text(p.name)} umbenennen">Umbenennen</button>
        <button type="button" class="sekundaer" data-tat="entfernen" aria-label="${text(p.name)} entfernen">Entfernen</button>
      </div>`}
    </div>`
    async function show(statusMessage='') {
      try {
        const r=await fetch('/api/passkeys',{headers})
        if (r.status===401) return toHomePage()
        if (!r.ok) throw new Error()
        passkeys=await r.json()
        list.innerHTML=passkeys.map(line).join('')
        if (!statusMessage && (busy || offer || after)) return
        info.textContent=statusMessage||(!supported?'Hier sind keine Passkeys verfügbar. Du kannst dich mit Passwort und App-Code anmelden.':
          passkeys.length?'':'Du hast noch keinen Passkey.')
      } catch {
        info.textContent='Deine Passkeys konnten nicht geladen werden. Bitte lade die Seite neu.'
      }
    }
    function ask(work) {
      after=work
      fresh.hidden=true
      question.hidden=false
      withPasskey.hidden=!supported || !passkeys.length
      info.textContent=''
      ;(withPasskey.hidden?pw:withPasskey.querySelector('button')).focus()
    }
    function closeEntry() {
      question.hidden=true
      fresh.hidden=!supported
      question.reset()
      pw.value=code.value=''
      checkInputs(question)
      after=null
    }
    // Only the first attempt may require a confirmation. After that, explain errors
    // directly.
    async function run(work,repeat=work) {
      if (busy || !area.isConnected) return
      busy=true
      area.setAttribute('aria-busy','true')
      for (const button of area.querySelectorAll('button')) button.disabled=true
      let sequence
      try { sequence=await work() } catch (e) {
        if (e.status===403 && repeat) sequence=()=>ask(repeat)
        else info.textContent=supported && passkeyDevice.abgebrochen(e)?'Abgebrochen. Es wurde nichts geändert.':
          e.name==='InvalidStateError'?'Auf diesem Gerät ist bereits ein Passkey für dein Konto gespeichert.':
          e.status===403 && e.weg==='bestaetigen'?'Das hat nicht gepasst. Prüfe dein Passwort und den aktuellen Code.':
          e.status===403?'Die Bestätigung ist nicht mehr gültig. Starte den Vorgang erneut.':
          e.weg==='einrichten' && e.status===400?'Die Passkey-Anfrage ist ungültig oder abgelaufen. Bitte starte die Einrichtung erneut.':
          e.status===409?'Du kannst höchstens zehn Passkeys einrichten. Entferne zuerst einen anderen.':
          e.status===404?'Dieser Passkey ist nicht mehr vorhanden. Bitte lade die Seite neu.':
          e.status===429?e.text:'Das hat nicht geklappt. Bitte versuche es erneut.'
      } finally {
        busy=false
        area.removeAttribute('aria-busy')
        for (const button of area.querySelectorAll('button')) button.disabled=false
      }
      sequence?.()
    }
    function discard() {
      clearTimeout(deadline)
      offer=null
      area.removeAttribute('data-bereit')
      cancel.hidden=true
      fresh.className='sekundaer'
      fresh.textContent='Passkey hinzufügen'
    }
    async function prepare() {
      const options=await send('vorbereiten')
      return ()=>{
        if (!area.isConnected) return
        offer={optionen: options,bis:Date.now()+options.timeout}
        area.setAttribute('data-bereit','')
        cancel.hidden=false
        fresh.className='primaer'
        fresh.textContent='Passkey jetzt einrichten'
        info.textContent='Bestätigt. Du kannst den Passkey jetzt einrichten. Wähle im nächsten Schritt zum Beispiel 1Password oder den Schlüsselbund deines Geräts.'
        fresh.focus()
        deadline=setTimeout(expired,options.timeout)
      }
    }
    function expired() {
      discard()
      info.textContent='Die Bestätigung ist abgelaufen. Bitte starte die Einrichtung erneut.'
    }
    async function add() {
      // The click opens the dialog immediately. There is no network call in between.
      const timeout=offer.bis-Date.now()
      if (timeout<=0) return expired()
      info.textContent='Folge den Anweisungen deines Geräts.'
      let reply
      try { reply=await passkeyDevice.einrichten({...offer.optionen,timeout}) }
      catch (e) {
        if (!passkeyDevice.abgebrochen(e)) discard()
        throw e
      }
      discard()
      info.textContent='Passkey wird gespeichert …'
      await send('einrichten',reply)
      await show('Passkey eingerichtet. Du kannst dich ab jetzt damit anmelden.')
    }
    const remove=number=>async()=>{
      await send(number+'/entfernen')
      await show('Passkey entfernt. Lösche ihn auch in der Passwortverwaltung deines Geräts.')
    }
    const confirm=proof=>run(async()=>{
      if (!after) return
      info.textContent='Bestätigung wird geprüft …'
      await send('bestaetigen',await proof())
      const work=after
      closeEntry()
      info.textContent='Bestätigt. Einen Moment …'
      return ()=>run(work,null)
    },null)
    const withPassword=()=>confirm(()=>({passwort:pw.value,code:code.value.replace(/\s/g,'')}))
    if (fresh) {
      fresh.hidden=!supported
      fresh.onclick=()=>offer?run(add,null):run(prepare)
      cancel.onclick=()=>{
        discard()
        info.textContent='Einrichtung abgebrochen.'
        fresh.focus()
      }
    }
    question.onsubmit=e=>{
      e.preventDefault()
      void withPassword()
    }
    $('#bestaetigung-abbrechen').onclick=()=>{
      closeEntry()
      info.textContent=''
      fresh.focus()
    }
    withPasskey.querySelector('button').onclick=()=>confirm(async()=>
      ({passkey:await passkeyDevice.verwenden(await send('pruefung'))}))
    list.addEventListener('keydown',e=>{
      if (e.key!=='Enter' || e.target.tagName!=='INPUT') return
      e.preventDefault()
      e.target.closest('[data-nummer]').querySelector('[data-tat=umbenennen]').click()
    })
    list.onclick=e=>{
      const button=e.target.closest('[data-tat]')
      if (!button) return
      const entry=button.closest('[data-nummer]'),number=entry.dataset.nummer
      const [abort,rename,route]=entry.querySelectorAll('[data-tat]')
      const name=entry.querySelector('strong'),field=entry.querySelector('input')
      if (button===abort) return void show()
      if (button===route) {
        if (abort.hidden) {
          abort.hidden=false
          rename.hidden=true
          route.textContent='Jetzt entfernen'
          return
        }
        return void run(remove(number))
      }
      if (!field) {
        const input=document.createElement('input')
        input.value=name.textContent
        input.maxLength=60
        input.autocomplete='off'
        input.setAttribute('aria-label','Name des Passkeys')
        name.replaceWith(input)
        abort.hidden=false
        route.hidden=true
        rename.textContent='Speichern'
        rename.setAttribute('aria-label','Namen speichern')
        input.select()
        return
      }
      if (!field.value.trim()) return field.focus()
      void run(async()=>{
        await send(number+'/benennen',{name:field.value})
        await show('Name gespeichert.')
      },null)
    }
    void show()
  }

  function connectDevices() {
    const list=$('#sitzungen'),info=$('#geraeteinfo'),load=$('#geraete-laden')
    const headers={'X-Mitte-Profil':String(profile().id)}
    const time=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short'})
    async function show(statusMessage='') {
      load.disabled=true
      info.textContent='Geräte werden geladen …'
      try {
        const r=await fetch('/api/sitzungen',{headers})
        if (r.status===401) return toHomePage()
        if (!r.ok) throw new Error()
        const sessions=await r.json()
        list.innerHTML=sessions.map(s=>`<div class="geraet verteilt">
          <div><strong>${text(s.geraet||'Unbekanntes Gerät')}</strong>
            <small>${s.aktuell?'Diese Sitzung':s.aktiv?'Zuletzt aktiv am '+time.format(new Date(s.aktiv))+' Uhr':'Frühere Anmeldung'}</small>
          </div>
          ${s.aktuell?'':`<div class="zeile">
            <button type="button" class="weiter" data-abbruch hidden>Abbrechen</button>
            <button type="button" class="sekundaer" data-beenden="${text(s.nummer)}">Abmelden</button>
          </div>`}
        </div>`).join('')
        info.textContent=statusMessage
      } catch {
        info.textContent='Die Liste konnte nicht geladen werden. Bitte aktualisiere sie.'
      } finally { load.disabled=false }
    }
    load.onclick=()=>show()
    list.onclick=async e=>{
      const button=e.target.closest('button')
      if (!button || load.disabled) return
      const target=button.parentElement.querySelector('[data-beenden]')
      const abort=button.parentElement.querySelector('[data-abbruch]')
      if (button===abort || abort.hidden) {
        abort.hidden=button===abort
        target.textContent=abort.hidden?'Abmelden':'Jetzt abmelden'
        return
      }
      load.disabled=target.disabled=abort.disabled=true
      try {
        const r=await fetch('/api/sitzungen/'+target.dataset.beenden+'/beenden',{method:'PUT',headers})
        if (r.status===401) return toHomePage()
        if (!r.ok && r.status!==404) throw new Error()
        await show(r.ok?'Sitzung beendet.':'Diese Sitzung ist nicht mehr verfügbar.')
      } catch {
        info.textContent='Abmelden fehlgeschlagen. Bitte versuche es erneut.'
        load.disabled=target.disabled=abort.disabled=false
      }
    }
    void show()
  }
  function connectProfile() {
    systemNotices.verbinden()
    const toggle=$('#mailvorschau')
    if (toggle) {
      toggle.onchange=async()=>{
        const info=$('#vorschauinfo')
        const active=toggle.checked
        const account=profile()
        toggle.disabled=true
        toggle.form.setAttribute('data-geaendert','')
        info.textContent='Wird gespeichert …'
        try {
          const reply=await fetch('/api/mailvorschau',{method:'PUT',body:JSON.stringify({aktiv: active}),
            headers:{'Content-Type':'application/json','X-Mitte-Profil':String(account.id)}})
          if (!reply.ok || (await reply.json()).aktiv!==active) throw new Error()
          account.mailvorschau=active
          info.textContent='Gespeichert'
        } catch {
          toggle.checked=account.mailvorschau
          info.textContent='Speichern fehlgeschlagen. Bitte versuche es erneut.'
        } finally {
          toggle.disabled=false
          toggle.form.removeAttribute('data-geaendert')
        }
      }
      return
    }
    if ($('.kontosicherheit')) {
      connectPasskeys()
      void connectSecurity()
      connectDevices()
      return
    }
    const photo=$('#konto-formular #profilbild')
    if (!photo) return
    const form=photo.form
    const place=form.elements.ort
    const contact=Object.keys(contactFields).map(field=>form.elements[field])
    const error=$('#profilfehler')
    const previous=form.querySelector('.profilfoto .person')
    const preview=form.querySelector('.profilfoto img[hidden]')
    const save=form.querySelector('[type=submit]')
    const cancel=form.querySelector('[type=reset]')
    let loading=false
    function check() {
      const changed=!!photo.files.length || place.value.trim()!==place.defaultValue ||
        form.elements.beitrag.value.trim()!==form.elements.beitrag.defaultValue ||
        contact.some(field=>field.value.trim()!==field.defaultValue)
      form.toggleAttribute('data-geaendert',changed)
      cancel.hidden=!changed
      save.disabled=!changed || loading || !photo.validity.valid || !place.validity.valid || (place.required && !place.value.trim())
    }
    form.onreset=()=>{
      draw()
      refresh()
    }
    for (const field of [form.elements.beitrag,...contact]) field.oninput=check
    place.oninput=()=>{
      if (photo.validity.valid) error.textContent=place.required && !place.value.trim()?'Gib deine Stadt oder Region an.':''
      check()
    }
    photo.onchange=async()=>{
      const file=photo.files[0]
      photo.setCustomValidity('')
      error.textContent=''
      previous.hidden=false
      preview.hidden=true
      loading=!!file
      check()
      if (!file) return
      const source=URL.createObjectURL(file)
      try {
        if (file.size>10*1024*1024) error.textContent='Das Foto darf höchstens 10 MB groß sein.'
        else if (!['image/jpeg','image/png','image/webp'].includes(file.type)) error.textContent='Bitte wähle ein JPEG-, PNG- oder WebP-Bild.'
        else {
          preview.src=source
          await preview.decode()
          if (photo.files[0]!==file) return
          previous.hidden=true
          preview.hidden=false
        }
      } catch {
        if (photo.files[0]===file) error.textContent='Das Foto ist nicht lesbar. Bitte wähle ein anderes Bild.'
      } finally {
        URL.revokeObjectURL(source)
        if (photo.files[0]===file) {
          photo.setCustomValidity(error.textContent)
          loading=false
          check()
        }
      }
    }
  }
  function administration() {
    if (profile().testbetrieb) return accountContent('Verwaltung','<a class="weiter" href="https://mitte.de/verwaltung">Zugänge auf mitte.de verwalten →</a>')
    if (profile().staging) return accountContent('Verwaltung','<a class="weiter" href="/verwaltung">Einladungen und Zugänge verwalten →</a>')
    const count = team.filter(person => person.status === 'offen').length
    return accountContent('Verwaltung', `
      <div class="liste">
        ${point('mitglieder', 'team', 'Mitglieder' + (count ? ` · ${count} ${count === 1 ? 'Anfrage' : 'Anfragen'}` : ''))}

      </div>
      <div class="aktionen">${back('profil')}</div>`)
  }
  function members() {
    const requests = team.map((person, i) => person.status === 'offen'
      ? point('pruefen', 'person', `${text(person.name)} · Prüfen`, i) : '').join('')
    const active = team.filter(person => ['aktiv', 'freigegeben'].includes(person.status))
    return accountContent('Mitglieder', `
      <h3>Anfragen</h3>
      <div class="liste">${requests || '<p class="leise">Keine offenen Anfragen</p>'}</div>
      <h3>Team</h3>
      <div class="liste">${active.map(person => `
        <div class="verteilt eintrag"><span>${text(person.name)}</span><span class="leise">${person.verwaltung ? 'Kernteam' : person.status === 'aktiv' ? 'Mitglied' : 'Freigegeben'}</span></div>`).join('')}</div>
      <div class="aktionen">${back('verwaltung')}</div>`)
  }
  function check(i) {
    const person = team[i]
    if (person.status !== 'offen') return members()
    return accountContent('Anfrage prüfen', `
      <p>${address(person)}</p><p class="zeile">${icon('haken')} E-Mail bestätigt</p>
      <p>„${posts.withLinks(person.beitrag)}“</p>
      <p class="leise">Die Freigabe gilt nur für die Mitarbeit. Eine @mitte.de-Adresse ist dafür weder erforderlich noch automatisch enthalten.</p>
      <div class="aktionen">${back('mitglieder')}${button('ablehnen', 'Ablehnen', i)}${next('Mitarbeit freigeben')}</div>`, () => {
      if (team[i] !== person) return replacePage('konto/mitglieder')
      person.status = 'freigegeben'
      backUp()
      replacePage('konto/freigabe/'+i)
    })
  }
  function approval(i) {
    if (team[i].status !== 'freigegeben') return members()
    return accountContent('Mitarbeit freigegeben', `
      <p>Die Beispielanfrage von ${text(team[i].name)} ist freigegeben. Es wurde kein Zugang erstellt.</p>
      <div class="aktionen">${back('mitglieder')}</div>`)
  }
  function reject(i) {
    if (team[i].status !== 'offen') return
    team[i].status = 'abgelehnt'
    backUp()
    replacePage('konto/mitglieder')
  }
  function access(action, value) {
    if (!action.startsWith('konto-')) return false
    const target=action.slice(6)
    if (target==='abmelden') signOut()
    else if (target==='ablehnen' && profile().verwaltung && !profile().staging) reject(Number(value))
    else navigate('konto/'+target+(value!==''?'/'+value:''))
    return true
  }
  return {profil: profile, teamNames, memberAccount, contactList, accountPage, connectProfile, angemeldet: signedIn, zugang: access, loadAccounts}
})()
