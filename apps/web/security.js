// Every security-relevant action needs its own confirmation.
async function connectSecurity() {
  const box=$('#rueckweg')
  if (!box) return
  const headers={'Content-Type':'application/json','X-Mitte-Profil':String(profile().id)}
  async function load(route,data) {
    const reply=await fetch(route,data?{method:'PUT',headers,body:JSON.stringify(data)}:{headers})
    if (!reply.ok) throw Object.assign(new Error(),{status:reply.status})
    return reply.json()
  }
  function draw({anzahl: count,anfragen: requests}) {
    box.innerHTML=`<h2>Kontozugang</h2>
      <small>Bewahre Wiederherstellungscodes getrennt von deinem Handy auf. Jeder Code gilt einmal und nur zusammen mit deinem Passwort.${profile().verwaltung?' Ohne Code braucht dein Verwaltungskonto zwei andere Admins für die Freigabe.':''}</small>
      <div class="geraet verteilt"><span>${count?count+' von 8 Codes verfügbar':'Noch keine Wiederherstellungscodes'}</span>
        <button class="sekundaer" type="button" data-weg="codes">${count?'Codes ersetzen':'Codes erstellen'}</button></div>
      <div class="geraet verteilt"><span>Authenticator-App</span>
        <button class="sekundaer" type="button" data-weg="wechsel">App wechseln</button></div>
      <a class="textlink" href="/passwort">Passwort zurücksetzen</a>
      ${requests.length?'<h2>Anfragen zum Kontozugang</h2>':''}
      ${requests.map(a=>`<div class="geraet" data-antrag="${text(a.antrag)}">
        <strong>${text(a.name)}</strong> · ${text(a.mail)}
        <small>${date(a.angefragt)} · ${a.verwaltung?'Verwaltung · Zwei unabhängige Freigaben erforderlich':'Mitglied'}</small>
        ${a.geprueft?'<p>Du hast bereits geprüft. Die zweite Freigabe steht aus.</p>':`<div class="zeile">
          <button type="button" class="sekundaer" data-weg="ablehnen">Ablehnen</button>
          <button type="button" class="sekundaer" data-weg="freigeben">${a.verwaltung&&!a.zweite?'Erste Prüfung':'Freigabe prüfen'}</button>
        </div>`}</div>`).join('')}
      <div id="nachweis"></div><div role="status" id="sicherheitsinfo"></div>`
  }
  try { draw(await load('/api/sicherheit')) }
  catch { box.textContent='Kontosicherheit konnte nicht geladen werden. Lade die Seite erneut.'; return }
  let running=false
  const click=e=>{
    const button=e.target.closest('button[data-weg]')
    if (!button || running) return
    const action=button.dataset.weg,application=button.closest('[data-antrag]')?.dataset.antrag
    const remove=action==='loeschen'
    const target=$(remove?'#loeschnachweis':'#nachweis')
    const statusMessage=()=>$(remove?'#loeschinfo':'#sicherheitsinfo')
    const switchTo=action==='wechsel'
    const question={
      codes:'Neue Codes ersetzen alle bisherigen Codes. Du siehst sie nur einmal.',
      wechsel:'Gib dein Passwort und den bisherigen App-Code ein. Die alte App bleibt bis zur Bestätigung aktiv. Bei Verlust kannst du stattdessen dein Passwort und einen Passkey verwenden. Das startet sofort die Ersatzeinrichtung und beendet deine Sitzungen.',
      freigeben:'Bestätige die Identität über einen bereits bekannten Kontaktweg. Nach der letzten Freigabe erhält das Mitglied einen einmaligen Code an seine bisherige Adresse.',
      ablehnen:'Wir informieren das Mitglied per E-Mail. Der Zugang bleibt unverändert.',
      loeschen:'Das lässt sich nicht rückgängig machen.'
    }
    const person=button.closest('[data-antrag]')?.querySelector('strong')?.textContent
    statusMessage().textContent=''
    target.innerHTML=`<form method="post" action="/api/sicherheit">
      ${remove?'':`<strong>${text(button.textContent)}${person?' · '+text(person):''}</strong>`}
      <p>${question[action]}</p>
      ${remove?`<ul>
        <li>Name, E-Mail-Adresse, Profil, Foto, Einstellungen und deine Bewerbung werden gelöscht. Alle Geräte und KI-Apps werden abgemeldet.</li>
        <li>Beiträge, Kommentare, Artikel, Abstimmungen und gesendete Nachrichten bleiben. Statt deines Namens steht dort „Ehemaliges Mitglied“ mit einer Nummer. Was du selbst in Texte geschrieben hast, ändern wir nicht. Kommentare kannst du vorher einzeln löschen.</li>
        <li>Kommende Termine, die du organisierst, werden abgesagt. Aus Teams und anderen kommenden Terminen scheidest du aus.</li>
        <li>In Sicherungen können deine Angaben noch rund 31 Tage stehen.</li>
      </ul>`:''}
      ${action==='freigeben'?'<label><input type="checkbox" required name="geprueft"> Ich habe die Identität unabhängig geprüft.</label>':''}
      ${remove?'<label><input type="checkbox" required name="geprueft"> Ich möchte mein Konto endgültig löschen.</label>':''}
      <label>E-Mail-Adresse<input readonly name="username" autocomplete="username" value="${text(profile().mail)}"></label>
      <label>Passwort<input type="password" name="password" required autocomplete="current-password"></label>
      <label>${remove?'App-Code':'Bisheriger App-Code'}<input name="code" required inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" data-1p-ignore></label>
      <div class="zeile"><button class="primaer" type="submit">${switchTo?'Neue App einrichten':remove?'Endgültig löschen':'Bestätigen'}</button>
        ${passkeyDevice.verfuegbar && $('#passkeyliste .geraet')?`<button class="sekundaer" type="submit" value="passkey" formnovalidate>${switchTo?'App mit Passkey ersetzen':remove?'Mit Passkey löschen':'Mit Passkey bestätigen'}</button>`:''}
        <button class="weiter" type="button">Abbrechen</button></div></form>`
    const form=target.querySelector('form')
    form.elements.password.focus()
    form.querySelector('button[type=button]').onclick=()=>{ target.replaceChildren(); button.focus() }
    form.onsubmit=async ev=>{
      ev.preventDefault()
      if (running) return
      const passkey=ev.submitter?.value==='passkey'
      if (passkey && switchTo && !form.elements.password.reportValidity()) return
      if (form.elements.geprueft && !form.elements.geprueft.reportValidity()) return
      running=true
      const info=statusMessage()
      info.textContent='Wird geprüft …'
      const data={aktion: action,antrag: application,geprueft:form.elements.geprueft?.checked}
      if (remove && form.elements.aufnahmenLoeschen?.checked) data.aufnahmenLoeschen=true
      for (const t of form.querySelectorAll('button')) t.disabled=true
      try {
        if (!passkey || switchTo) data.passwort=form.elements.password.value
        if (passkey) data.passkey=await passkeyDevice.verwenden(await load('/api/passkeys/pruefung',{}))
        else data.code=form.elements.code.value
        const reply=await load('/api/sicherheit',data)
        if (remove) return toHomePage(reply.ziel)
        if (reply.ziel) return location.assign('/zweiter-faktor')
        if (!box.isConnected) return
        if (reply.codes) {
          info.textContent=''
          draw({anzahl:8,anfragen:(await load('/api/sicherheit').catch(()=>({anfragen:[]}))).anfragen})
          const part=$('#nachweis')
          part.innerHTML=`<section><strong>Jetzt sicher aufbewahren</strong><p>Diese Codes siehst du nur jetzt. Jeder gilt einmal.</p>
            <pre>${reply.codes.map(text).join('\n')}</pre>
            <button type="button" class="primaer">Sicher abgelegt</button></section>`
          part.querySelector('button').onclick=()=>part.replaceChildren()
          part.scrollIntoView({block:'nearest'})
        } else {
          draw(reply)
          $('#sicherheitsinfo').textContent='Prüfung gespeichert.'
        }
      } catch (e) {
        if (remove && e.status===428 && !form.elements.aufnahmenLoeschen) {
          form.elements.geprueft.closest('label').insertAdjacentHTML('beforebegin',
            '<label><input type="checkbox" required name="aufnahmenLoeschen"> Ich möchte auch alle Aufnahmen, die nur ich noch löschen kann, für alle endgültig löschen. Heruntergeladene Kopien bleiben erhalten.</label>')
        }
        info.textContent=e.status===429?'Zu viele Versuche. Bitte warte zehn Minuten.':
          remove && e.status===423?'Dein Konto bleibt erhalten. Beende zuerst die Aufnahme, falls du sie gestartet hast. Warte, bis sie verarbeitet ist.':
          remove && e.status===428?'Dein Konto bleibt erhalten. Nur du kannst noch bestimmte Aufnahmen löschen. Prüfe die zusätzliche Bestätigung oben.':
          e.status===409?'Die Anfrage ist abgelaufen oder bereits erledigt. Lade die Seite neu.':
          e.status===403||e.status===401?'Prüfe deine Anmeldung und den aktuellen Code.':
          'Die Bestätigung konnte nicht abgeschlossen werden. Bitte prüfe deinen Kontozugang.'
      } finally {
        form.reset()
        if (remove && form.elements.aufnahmenLoeschen) form.elements.aufnahmenLoeschen.focus()
        running=false
        for (const t of form.querySelectorAll('button')) t.disabled=false
      }
    }
  }
  box.onclick=click
  const deleteArea=$('#kontoloeschung')
  if (deleteArea) deleteArea.onclick=click
}
