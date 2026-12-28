// Jede sicherheitsrelevante Aktion braucht eine eigene Bestätigung.
async function sicherheitVerbinden() {
  const box=$('#rueckweg')
  if (!box) return
  const headers={'Content-Type':'application/json','X-Mitte-Profil':String(profil().id)}
  async function laden(weg,daten) {
    const antwort=await fetch(weg,daten?{method:'PUT',headers,body:JSON.stringify(daten)}:{headers})
    if (!antwort.ok) throw Object.assign(new Error(),{status:antwort.status})
    return antwort.json()
  }
  function zeichnen({anzahl,anfragen}) {
    box.innerHTML=`<h2>Kontozugang</h2>
      <small>Bewahre Wiederherstellungscodes getrennt von deinem Handy auf. Jeder Code gilt einmal und nur zusammen mit deinem Passwort.${profil().verwaltung?' Ohne Code braucht dein Verwaltungskonto zwei andere Admins für die Freigabe.':''}</small>
      <div class="geraet verteilt"><span>${anzahl?anzahl+' von 8 Codes verfügbar':'Noch keine Wiederherstellungscodes'}</span>
        <button class="sekundaer" type="button" data-weg="codes">${anzahl?'Codes ersetzen':'Codes erstellen'}</button></div>
      <div class="geraet verteilt"><span>Authenticator-App</span>
        <button class="sekundaer" type="button" data-weg="wechsel">App wechseln</button></div>
      <a class="textlink" href="/passwort">Passwort zurücksetzen</a>
      ${anfragen.length?'<h2>Anfragen zum Kontozugang</h2>':''}
      ${anfragen.map(a=>`<div class="geraet" data-antrag="${text(a.antrag)}">
        <strong>${text(a.name)}</strong> · ${text(a.mail)}
        <small>${datum(a.angefragt)} · ${a.verwaltung?'Verwaltung · Zwei unabhängige Freigaben erforderlich':'Mitglied'}</small>
        ${a.geprueft?'<p>Du hast bereits geprüft. Die zweite Freigabe steht aus.</p>':`<div class="zeile">
          <button type="button" class="sekundaer" data-weg="ablehnen">Ablehnen</button>
          <button type="button" class="sekundaer" data-weg="freigeben">${a.verwaltung&&!a.zweite?'Erste Prüfung':'Freigabe prüfen'}</button>
        </div>`}</div>`).join('')}
      <div id="nachweis"></div><div role="status" id="sicherheitsinfo"></div>`
  }
  try { zeichnen(await laden('/api/sicherheit')) }
  catch { box.textContent='Kontosicherheit konnte nicht geladen werden. Lade die Seite erneut.'; return }
  let laeuft=false
  const klick=e=>{
    const taste=e.target.closest('button[data-weg]')
    if (!taste || laeuft) return
    const aktion=taste.dataset.weg,antrag=taste.closest('[data-antrag]')?.dataset.antrag
    const loeschen=aktion==='loeschen'
    const ziel=$(loeschen?'#loeschnachweis':'#nachweis')
    const meldung=()=>$(loeschen?'#loeschinfo':'#sicherheitsinfo')
    const wechseln=aktion==='wechsel'
    const frage={
      codes:'Neue Codes ersetzen alle bisherigen Codes. Du siehst sie nur einmal.',
      wechsel:'Gib dein Passwort und den bisherigen App-Code ein. Die alte App bleibt bis zur Bestätigung aktiv. Bei Verlust kannst du stattdessen dein Passwort und einen Passkey verwenden. Das startet sofort die Ersatzeinrichtung und beendet deine Sitzungen.',
      freigeben:'Bestätige die Identität über einen bereits bekannten Kontaktweg. Nach der letzten Freigabe erhält das Mitglied einen einmaligen Code an seine bisherige Adresse.',
      ablehnen:'Wir informieren das Mitglied per E-Mail. Der Zugang bleibt unverändert.',
      loeschen:'Das lässt sich nicht rückgängig machen.'
    }
    const person=taste.closest('[data-antrag]')?.querySelector('strong')?.textContent
    meldung().textContent=''
    ziel.innerHTML=`<form method="post" action="/api/sicherheit">
      ${loeschen?'':`<strong>${text(taste.textContent)}${person?' · '+text(person):''}</strong>`}
      <p>${frage[aktion]}</p>
      ${loeschen?`<ul>
        <li>Name, E-Mail-Adresse, Profil, Foto, Einstellungen und deine Bewerbung werden gelöscht. Alle Geräte und KI-Apps werden abgemeldet.</li>
        <li>Beiträge, Kommentare, Artikel, Abstimmungen und gesendete Nachrichten bleiben. Statt deines Namens steht dort „Ehemaliges Mitglied“ mit einer Nummer. Was du selbst in Texte geschrieben hast, ändern wir nicht. Kommentare kannst du vorher einzeln löschen.</li>
        <li>Kommende Termine, die du organisierst, werden abgesagt. Aus Teams und anderen kommenden Terminen scheidest du aus.</li>
        <li>In Sicherungen können deine Angaben noch rund 31 Tage stehen.</li>
      </ul>`:''}
      ${aktion==='freigeben'?'<label><input type="checkbox" required name="geprueft"> Ich habe die Identität unabhängig geprüft.</label>':''}
      ${loeschen?'<label><input type="checkbox" required name="geprueft"> Ich möchte mein Konto endgültig löschen.</label>':''}
      <label>E-Mail-Adresse<input readonly name="username" autocomplete="username" value="${text(profil().mail)}"></label>
      <label>Passwort<input type="password" name="password" required autocomplete="current-password"></label>
      <label>${loeschen?'App-Code':'Bisheriger App-Code'}<input name="code" required inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" data-1p-ignore></label>
      <div class="zeile"><button class="primaer" type="submit">${wechseln?'Neue App einrichten':loeschen?'Endgültig löschen':'Bestätigen'}</button>
        ${passkeygeraet.verfuegbar && $('#passkeyliste .geraet')?`<button class="sekundaer" type="submit" value="passkey" formnovalidate>${wechseln?'App mit Passkey ersetzen':loeschen?'Mit Passkey löschen':'Mit Passkey bestätigen'}</button>`:''}
        <button class="weiter" type="button">Abbrechen</button></div></form>`
    const form=ziel.querySelector('form')
    form.elements.password.focus()
    form.querySelector('button[type=button]').onclick=()=>{ ziel.replaceChildren(); taste.focus() }
    form.onsubmit=async ev=>{
      ev.preventDefault()
      if (laeuft) return
      const passkey=ev.submitter?.value==='passkey'
      if (passkey && wechseln && !form.elements.password.reportValidity()) return
      if (form.elements.geprueft && !form.elements.geprueft.reportValidity()) return
      laeuft=true
      const info=meldung()
      info.textContent='Wird geprüft …'
      const daten={aktion,antrag,geprueft:form.elements.geprueft?.checked}
      if (loeschen && form.elements.aufnahmenLoeschen?.checked) daten.aufnahmenLoeschen=true
      for (const t of form.querySelectorAll('button')) t.disabled=true
      try {
        if (!passkey || wechseln) daten.passwort=form.elements.password.value
        if (passkey) daten.passkey=await passkeygeraet.verwenden(await laden('/api/passkeys/pruefung',{}))
        else daten.code=form.elements.code.value
        const antwort=await laden('/api/sicherheit',daten)
        if (loeschen) return zurStartseite(antwort.ziel)
        if (antwort.ziel) return location.assign('/zweiter-faktor')
        if (!box.isConnected) return
        if (antwort.codes) {
          info.textContent=''
          zeichnen({anzahl:8,anfragen:(await laden('/api/sicherheit').catch(()=>({anfragen:[]}))).anfragen})
          const teil=$('#nachweis')
          teil.innerHTML=`<section><strong>Jetzt sicher aufbewahren</strong><p>Diese Codes siehst du nur jetzt. Jeder gilt einmal.</p>
            <pre>${antwort.codes.map(text).join('\n')}</pre>
            <button type="button" class="primaer">Sicher abgelegt</button></section>`
          teil.querySelector('button').onclick=()=>teil.replaceChildren()
          teil.scrollIntoView({block:'nearest'})
        } else {
          zeichnen(antwort)
          $('#sicherheitsinfo').textContent='Prüfung gespeichert.'
        }
      } catch (e) {
        if (loeschen && e.status===428 && !form.elements.aufnahmenLoeschen) {
          form.elements.geprueft.closest('label').insertAdjacentHTML('beforebegin',
            '<label><input type="checkbox" required name="aufnahmenLoeschen"> Ich möchte auch alle Aufnahmen, die nur ich noch löschen kann, für alle endgültig löschen. Heruntergeladene Kopien bleiben erhalten.</label>')
        }
        info.textContent=e.status===429?'Zu viele Versuche. Bitte warte zehn Minuten.':
          loeschen && e.status===423?'Dein Konto bleibt erhalten. Beende zuerst die Aufnahme, falls du sie gestartet hast. Warte, bis sie verarbeitet ist.':
          loeschen && e.status===428?'Dein Konto bleibt erhalten. Nur du kannst noch bestimmte Aufnahmen löschen. Prüfe die zusätzliche Bestätigung oben.':
          e.status===409?'Die Anfrage ist abgelaufen oder bereits erledigt. Lade die Seite neu.':
          e.status===403||e.status===401?'Prüfe deine Anmeldung und den aktuellen Code.':
          'Die Bestätigung konnte nicht abgeschlossen werden. Bitte prüfe deinen Kontozugang.'
      } finally {
        form.reset()
        if (loeschen && form.elements.aufnahmenLoeschen) form.elements.aufnahmenLoeschen.focus()
        laeuft=false
        for (const t of form.querySelectorAll('button')) t.disabled=false
      }
    }
  }
  box.onclick=klick
  const loeschbereich=$('#kontoloeschung')
  if (loeschbereich) loeschbereich.onclick=klick
}
