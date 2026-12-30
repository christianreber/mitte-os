// Das eigene Konto kommt aus der Sitzung. Die übrigen Profile sind nur für die Zusammenarbeit sichtbar.
const {profil, teamnamen, mitgliedskonto, kontaktliste, kontoSeite, profilVerbinden, angemeldet, zugang, kontenLaden} = (() => {
  let ich
  const kontaktfelder = {
    instagram:'Instagram', x:'X', linkedin:'LinkedIn', crunchbase:'Crunchbase', github:'GitHub',
    telefon:'Telefon', kontaktmail:'E-Mail', webseite1:'Website', webseite2:'Weitere Website'
  }
  const stand = {
    angemeldet: null,
    team: personen.map(([kennung, name], i) => ({
      name, mail: `${kennung}@mitte.de`, verwaltung: i === 0, status: 'aktiv'
    })).concat(personen.length?{
      name: 'Anna Beispiel', mail: 'anna@mitte.de', status: 'offen',
      beitrag: 'Ich möchte testen, ob neue Mitglieder den Einstieg bei MITTE finden.'
    }:[]),
  }
  const angemeldet = () => stand.angemeldet !== null
  const {team} = stand
  // Auch bestehende Beispielprofile erhalten einen fiktiven Ort.
  const beispielorte = {lea:'Berlin', jonas:'Leipzig', sara:'Köln', david:'Hamburg', paul:'München'}
  for (const [kennung,name] of personen) {
    const person = team.find(p => p.name === name && p.mail === kennung+'@mitte.de')
    if (person) person.ort ??= beispielorte[kennung]
  }
  function kontenLaden(daten,konto=ich,mitglieder=[]) {
    daten.feedback??=[]
    ich=konto
    if (daten.konten && daten.konten!==team) team.splice(0,team.length,...daten.konten)
    if (!daten.konten) team.push(...mitglieder)
    daten.konten=team
    stand.angemeldet=team.findIndex(p=>p.konto===ich.id && p.name===ich.name)
    if (stand.angemeldet<0) throw new Error('Das angemeldete Profil fehlt.')
  }
  // Bots schreiben nur in Gesprächen. Für Aufgaben, Teams und Termine stehen sie nicht zur Wahl.
  const teamnamen = (mitBots = false) => team.filter(person => person.status === 'aktiv' && (mitBots || !person.bot)).map(person => person.name)
  const mitgliedskonto = name => team.find(p => p.status === 'aktiv' && p.name === name)
  function profil() {
    return ich || {name:'Gast',verwaltung:false}
  }
  const taste = (ziel, titel, wert = '', stil = 'sekundaer') =>
    `<button type="button" class="${stil}" data-aktion="konto-${ziel}" data-wert="${wert}">${titel}</button>`
  const punkt = (ziel, bild, titel, wert) => taste(ziel, `${icon(bild)} ${titel}`, wert, 'menuepunkt')
  const weiter = titel => `<button type="submit" class="primaer">${titel}</button>`
  const zurueck = ziel => taste(ziel, 'Zurück')
  const adresse = person => `<strong>${text(person.name)}</strong><br>${text(person.mail)}`

  // Nur ausgefüllte Angaben. Ein Link entsteht nur aus Webadressen, Telefonnummern und E-Mail-Adressen.
  function kontaktliste(kontakt={}) {
    return Object.entries(kontaktfelder).filter(([feld])=>kontakt?.[feld]).map(([feld,titel])=>{
      const wert=String(kontakt[feld])
      let ziel=''
      if (feld==='telefon') ziel='tel:'+wert.replace(/^(\+.*?)\(0\)/,'$1').replace(/[^\d+]/g,'')
      else if (feld==='kontaktmail') ziel='mailto:'+encodeURIComponent(wert).replace('%40','@')
      else if (/^https?:\/\//i.test(wert)) ziel=wert
      const anzeige=wert.replace(/^https?:\/\/(?:www\.)?/i,'').replace(/\/$/,'')
      return [titel,ziel?`<a class="textlink" href="${text(ziel)}" rel="noreferrer">${text(anzeige)}</a>`:text(wert)]
    })
  }
  function kontakteingabe(kontakt={}) {
    const eingabe=(feld,merkmale,grenze=200)=>`<label class="profilort">${kontaktfelder[feld]}
      <input name="${feld}" ${merkmale} data-grenze="${grenze}" value="${text(kontakt[feld]||'')}"></label>`
    const adresse='inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false"'
    return `<fieldset class="kontaktangaben" aria-describedby="kontakthilfe">
      <legend>Kontakt und Links (optional)</legend>
      <small id="kontakthilfe">Alle angemeldeten Mitglieder sehen, was du hier einträgst, auch Telefonnummer und E-Mail-Adresse.
        Leere Felder erscheinen nicht. Die Adresse, mit der du dich anmeldest, zeigen wir anderen Mitgliedern nicht.</small>
      <div class="kontaktfelder">
        ${eingabe('telefon','type="tel" autocomplete="tel" placeholder="+49 30 1234567"',30)}
        ${eingabe('kontaktmail','type="email" autocomplete="off" data-1p-ignore placeholder="name@beispiel.de"',254)}
        ${['instagram','x','linkedin','crunchbase','github'].map(feld=>eingabe(feld,adresse+' placeholder="@name oder Link"',2048)).join('')}
        ${eingabe('webseite1',adresse+' placeholder="https://beispiel.de"')}
        ${eingabe('webseite2',adresse+' placeholder="https://beispiel.de"')}
      </div>
    </fieldset>`
  }

  function kontoSeite(ziel,wert) {
    if (profil().staging && profil().verwaltung && ['mitglieder','pruefen','freigabe'].includes(ziel)) return verwaltung()
    const seiten={profil:meinProfil,sicherheit,benachrichtigungen,...(profil().verwaltung?{verwaltung,mitglieder,pruefen,freigabe}:{})}
    const nummer=Number(wert || 0)
    if (!Object.hasOwn(seiten,ziel) || !team[nummer]) return meinProfil()
    return seiten[ziel](nummer)
  }
  function benachrichtigungen() {
    const hinweise=(profil().hinweise||[]).slice(0,5)
    const zuletzt=hinweise.length?abschnitt('Zuletzt erhalten')+hinweisliste(hinweise):''
    if (profil().testbetrieb && !profil().terminversand) return kontoinhalt('Benachrichtigungen',`
      <p>Der Testdienst verschickt keine E-Mails. Beide Dienste nutzen dasselbe Konto.</p>
      <a class="textlink" href="https://mitte.de/os/konto/benachrichtigungen">E-Mail-Einstellungen auf mitte.de ändern →</a>
      ${systemhinweise.auswahlHtml()}
      ${zuletzt}`)
    return kontoinhalt('Benachrichtigungen',`
      <p class="leise">${profil().versand?'Wähle, welche Nachrichten du zusätzlich per E-Mail erhalten möchtest.':'E-Mail-Vorschau · Es werden keine E-Mails verschickt.'}</p>
      ${profil().testbetrieb?'<p class="leise">Deine Einstellungen gelten auch auf mitte.de.</p>':''}
      ${profil().terminTestpost?'<p><a class="textlink" href="/api/termine/testpost" target="_blank" rel="noopener">Lokales Testpostfach ↗</a></p>':''}
      ${mailauswahl()}
      ${profil().staging?`<div class="vorschauwahl">
        <label><input id="mailvorschau" type="checkbox" ${profil().mailvorschau?'checked':''} aria-describedby="vorschauhilfe">
          Text von Direkt- und Gruppennachrichten in E-Mails anzeigen</label>
        <small id="vorschauhilfe">Bis zu 500 Zeichen. Name und Profilbild bleiben auch ohne Text sichtbar.</small>
        <span role="status" id="vorschauinfo"></span>
      </div>`:''}
      ${systemhinweise.auswahlHtml()}
      ${zuletzt}`)
  }
  // Die Bestätigung ist ein eigenes Formular. Zugangsdaten gehören nie in die Profiländerung.
  function passkeybereich() {
    if (!profil().staging) return ''
    return `<section class="geraete" id="passkeybereich" aria-labelledby="passkeytitel">
        <div class="verteilt"><h2 id="passkeytitel">Passkeys (optional)</h2>
          ${profil().testbetrieb?'':`<div class="zeile">
            <button type="button" class="weiter" id="passkey-abbrechen" hidden>Abbrechen</button>
            <button type="button" class="sekundaer" id="passkey-neu" hidden>Passkey hinzufügen</button>
          </div>`}
        </div>
        <small>Melde dich mit Fingerabdruck, Gesichtserkennung oder Gerätesperre an. Dein Passwort und der Code aus der App bleiben gültig. Du brauchst sie, wenn dein Gerät verloren geht.</small>
        ${profil().testbetrieb?'<small>Passkeys verwaltest du auf <a class="textlink" href="https://mitte.de/os/konto/sicherheit">mitte.de</a>.</small>':''}
        <div id="passkeyliste"></div>
        <form id="passkey-bestaetigung" method="post" action="/api/passkeys/bestaetigen" aria-labelledby="bestaetigungstitel" hidden>
          <strong id="bestaetigungstitel">Bestätige, dass du es bist</strong>
          <div class="zeile" id="mit-passkey" hidden><button type="button" class="sekundaer">Mit Passkey bestätigen</button></div>
          <label>E-Mail-Adresse<input id="bestaetigung-mail" name="username" type="email" autocomplete="username" value="${text(profil().mail)}" readonly></label>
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

  function meinProfil() {
    const person=team[stand.angemeldet]
    return kontoinhalt('Mein Profil', `
      <div class="profilzeile">
        <label class="profilfoto" for="profilbild">${bild(person.name)}<img class="person" alt="Vorschau" hidden></label>
        <div class="profilname"><strong>${text(person.name)}</strong><span class="leise">${text(profil().mail)}</span></div>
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
      ${kontakteingabe(person.kontakt)}
      <div id="profilfehler" role="alert"></div>
      <div class="aktionen">
        <button type="reset" class="weiter" hidden>Abbrechen</button>
        <button type="submit" class="primaer" disabled>Speichern</button>
      </div>`,async felder=>{
      const form=$('#konto-formular')
      const speichern=form.querySelector('[type=submit]')
      if (speichern.disabled) return
      const ort=felder.get('ort').trim()
      if (ort===(person.ort||'')) felder.delete('ort')
      else felder.set('alterOrt',person.ort||'')
      if (form.elements.beitrag.value.trim()===(person.beitrag||'')) felder.delete('beitrag')
      else felder.set('alterBeitrag',person.beitrag||'')
      for (const feld of Object.keys(kontaktfelder)) {
        const bisher=person.kontakt?.[feld]||''
        if (felder.get(feld).trim()===bisher) felder.delete(feld)
        else felder.set('bisher-'+feld,bisher)
      }
      if (!form.elements.foto.files.length) felder.delete('foto')
      else felder.set('altesFoto',person.foto||'')
      for (const feld of form.elements) feld.disabled=true
      speichern.textContent='Wird gespeichert …'
      const fehler=await profilSpeichern(felder)
      if (!form.isConnected) {
        if (fehler) hinweis(fehler)
        else leiste()
        return
      }
      if (fehler) {
        for (const feld of form.elements) feld.disabled=false
        speichern.textContent='Speichern'
        $('#profilfehler').textContent=fehler
        return
      }
      zeichnen()
      hinweis('Profil gespeichert.')
    })
  }

  function sicherheit() {
    const zugang=profil().staging?'Zwei-Faktor-Anmeldung aktiv':'Lokales Testkonto ohne Zwei-Faktor-Anmeldung'
    return `<div class="kontosicherheit">
      ${kopf('Sicherheit')}
      <div class="kontozugang verteilt">
        <span class="zeile leise">${icon('schloss',16)}${zugang}</span>
        ${taste('abmelden','Abmelden')}
      </div>
      ${passkeybereich()}
      ${profil().staging && !profil().testbetrieb?'<section class="geraete" id="rueckweg"></section>':''}
      <section class="geraete" aria-labelledby="geraetetitel">
        <div class="verteilt"><h2 id="geraetetitel">Angemeldete Geräte</h2>
          <button type="button" class="weiter" id="geraete-laden">Aktualisieren</button>
        </div>
        <small>Jeder Browser hat eine eigene Sitzung${profil().testbetrieb?' auf Staging':''}. Die letzte Aktivität ist eine ungefähre Angabe.</small>
        <div id="sitzungen"></div>
        <div id="geraeteinfo" role="status"></div>
      </section>
      ${profil().sperren?`<section class="geraete"><h2>Datenschutz</h2>
        <a href="/teilnahme/" class="textlink" target="_blank" rel="noopener">Teilnahmeregeln</a>
        <div class="verteilt"><span>Politische Meinungen</span><button type="button" class="sekundaer" data-meinungen>Einwilligung verwalten</button></div></section>`:''}
      ${kontoloeschung()}
    </div>`
  }

  function kontoloeschung() {
    if (!profil().staging) return ''
    const inhalt=profil().testbetrieb?'<small>Dein Konto löschst du auf <a class="textlink" href="https://mitte.de/os/konto/sicherheit">mitte.de</a>.</small>':
      profil().verwaltung?'<small>Verwaltungskonten lassen sich hier nicht löschen. Zuerst muss der Betrieb das Verwaltungsrecht entziehen.</small>':
      `<small>Dein Profil und deine Zugänge werden entfernt. Deine Beiträge bleiben ohne deinen Namen erhalten.</small>
        <div class="zeile"><button class="sekundaer" type="button" data-weg="loeschen">Konto löschen</button></div>
        <div id="loeschnachweis"></div><div role="status" id="loeschinfo"></div>`
    return `<section class="geraete" id="kontoloeschung" aria-labelledby="loeschtitel"><h2 id="loeschtitel">Konto löschen</h2>${inhalt}</section>`
  }

  function passkeysVerbinden() {
    const bereich=$('#passkeybereich')
    if (!bereich) return
    const liste=$('#passkeyliste'),info=$('#passkeyinfo'),neu=$('#passkey-neu'),frage=$('#passkey-bestaetigung')
    const pw=$('#bestaetigung-passwort'),code=$('#bestaetigung-code'),mitPasskey=$('#mit-passkey'),abbrechen=$('#passkey-abbrechen')
    const fest=!!profil().testbetrieb
    const unterstuetzt=typeof passkeygeraet!=='undefined' && passkeygeraet.verfuegbar
    const headers={'Content-Type':'application/json','X-Mitte-Profil':String(profil().id)}
    const tag=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium'})
    let passkeys=[],danach=null,beschaeftigt=false,angebot,frist
    async function senden(weg,inhalt={}) {
      const r=await fetch('/api/passkeys/'+weg,{method:'PUT',headers,body:JSON.stringify(inhalt)})
      if (r.status===401) zurStartseite()
      if (!r.ok) throw Object.assign(new Error(),{status:r.status,weg,text:await r.text()})
      return r.status===204?null:r.json()
    }
    const zeile=p=>`<div class="geraet verteilt" data-nummer="${text(p.nummer)}">
      <div class="passkeyname"><strong>${text(p.name)}</strong>
        <small>Eingerichtet am ${tag.format(new Date(p.erstellt))} · ${p.benutzt?'zuletzt verwendet am '+tag.format(new Date(p.benutzt)):'noch nicht verwendet'}${p.synchron?' · kann auf mehreren Geräten gespeichert sein':''}</small>
      </div>
      ${fest?'':`<div class="zeile">
        <button type="button" class="weiter" data-tat="abbrechen" hidden>Abbrechen</button>
        <button type="button" class="weiter" data-tat="umbenennen" aria-label="${text(p.name)} umbenennen">Umbenennen</button>
        <button type="button" class="sekundaer" data-tat="entfernen" aria-label="${text(p.name)} entfernen">Entfernen</button>
      </div>`}
    </div>`
    async function anzeigen(meldung='') {
      try {
        const r=await fetch('/api/passkeys',{headers})
        if (r.status===401) return zurStartseite()
        if (!r.ok) throw new Error()
        passkeys=await r.json()
        liste.innerHTML=passkeys.map(zeile).join('')
        if (!meldung && (beschaeftigt || angebot || danach)) return
        info.textContent=meldung||(!unterstuetzt?'Hier sind keine Passkeys verfügbar. Du kannst dich mit Passwort und App-Code anmelden.':
          passkeys.length?'':'Du hast noch keinen Passkey.')
      } catch {
        info.textContent='Deine Passkeys konnten nicht geladen werden. Bitte lade die Seite neu.'
      }
    }
    function nachfragen(arbeit) {
      danach=arbeit
      neu.hidden=true
      frage.hidden=false
      mitPasskey.hidden=!unterstuetzt || !passkeys.length
      info.textContent=''
      ;(mitPasskey.hidden?pw:mitPasskey.querySelector('button')).focus()
    }
    function schliessen() {
      frage.hidden=true
      neu.hidden=!unterstuetzt
      frage.reset()
      pw.value=code.value=''
      eingabenPruefen(frage)
      danach=null
    }
    // Nur der erste Versuch darf eine Bestätigung verlangen. Danach Fehler direkt erklären.
    async function ausfuehren(arbeit,wiederholen=arbeit) {
      if (beschaeftigt || !bereich.isConnected) return
      beschaeftigt=true
      bereich.setAttribute('aria-busy','true')
      for (const knopf of bereich.querySelectorAll('button')) knopf.disabled=true
      let folge
      try { folge=await arbeit() } catch (e) {
        if (e.status===403 && wiederholen) folge=()=>nachfragen(wiederholen)
        else info.textContent=unterstuetzt && passkeygeraet.abgebrochen(e)?'Abgebrochen. Es wurde nichts geändert.':
          e.name==='InvalidStateError'?'Auf diesem Gerät ist bereits ein Passkey für dein Konto gespeichert.':
          e.status===403 && e.weg==='bestaetigen'?'Das hat nicht gepasst. Prüfe dein Passwort und den aktuellen Code.':
          e.status===403?'Die Bestätigung ist nicht mehr gültig. Starte den Vorgang erneut.':
          e.weg==='einrichten' && e.status===400?'Die Passkey-Anfrage ist ungültig oder abgelaufen. Bitte starte die Einrichtung erneut.':
          e.status===409?'Du kannst höchstens zehn Passkeys einrichten. Entferne zuerst einen anderen.':
          e.status===404?'Dieser Passkey ist nicht mehr vorhanden. Bitte lade die Seite neu.':
          e.status===429?e.text:'Das hat nicht geklappt. Bitte versuche es erneut.'
      } finally {
        beschaeftigt=false
        bereich.removeAttribute('aria-busy')
        for (const knopf of bereich.querySelectorAll('button')) knopf.disabled=false
      }
      folge?.()
    }
    function verwerfen() {
      clearTimeout(frist)
      angebot=null
      bereich.removeAttribute('data-bereit')
      abbrechen.hidden=true
      neu.className='sekundaer'
      neu.textContent='Passkey hinzufügen'
    }
    async function vorbereiten() {
      const optionen=await senden('vorbereiten')
      return ()=>{
        if (!bereich.isConnected) return
        angebot={optionen,bis:Date.now()+optionen.timeout}
        bereich.setAttribute('data-bereit','')
        abbrechen.hidden=false
        neu.className='primaer'
        neu.textContent='Passkey jetzt einrichten'
        info.textContent='Bestätigt. Du kannst den Passkey jetzt einrichten. Wähle im nächsten Schritt zum Beispiel 1Password oder den Schlüsselbund deines Geräts.'
        neu.focus()
        frist=setTimeout(abgelaufen,optionen.timeout)
      }
    }
    function abgelaufen() {
      verwerfen()
      info.textContent='Die Bestätigung ist abgelaufen. Bitte starte die Einrichtung erneut.'
    }
    async function hinzufuegen() {
      // Der Klick öffnet den Dialog unmittelbar. Dazwischen liegt kein Netzwerkaufruf.
      const timeout=angebot.bis-Date.now()
      if (timeout<=0) return abgelaufen()
      info.textContent='Folge den Anweisungen deines Geräts.'
      let antwort
      try { antwort=await passkeygeraet.einrichten({...angebot.optionen,timeout}) }
      catch (e) {
        if (!passkeygeraet.abgebrochen(e)) verwerfen()
        throw e
      }
      verwerfen()
      info.textContent='Passkey wird gespeichert …'
      await senden('einrichten',antwort)
      await anzeigen('Passkey eingerichtet. Du kannst dich ab jetzt damit anmelden.')
    }
    const entfernen=nummer=>async()=>{
      await senden(nummer+'/entfernen')
      await anzeigen('Passkey entfernt. Lösche ihn auch in der Passwortverwaltung deines Geräts.')
    }
    const bestaetigen=nachweis=>ausfuehren(async()=>{
      if (!danach) return
      info.textContent='Bestätigung wird geprüft …'
      await senden('bestaetigen',await nachweis())
      const arbeit=danach
      schliessen()
      info.textContent='Bestätigt. Einen Moment …'
      return ()=>ausfuehren(arbeit,null)
    },null)
    const mitPasswort=()=>bestaetigen(()=>({passwort:pw.value,code:code.value.replace(/\s/g,'')}))
    if (neu) {
      neu.hidden=!unterstuetzt
      neu.onclick=()=>angebot?ausfuehren(hinzufuegen,null):ausfuehren(vorbereiten)
      abbrechen.onclick=()=>{
        verwerfen()
        info.textContent='Einrichtung abgebrochen.'
        neu.focus()
      }
    }
    frage.onsubmit=e=>{
      e.preventDefault()
      void mitPasswort()
    }
    $('#bestaetigung-abbrechen').onclick=()=>{
      schliessen()
      info.textContent=''
      neu.focus()
    }
    mitPasskey.querySelector('button').onclick=()=>bestaetigen(async()=>
      ({passkey:await passkeygeraet.verwenden(await senden('pruefung'))}))
    liste.addEventListener('keydown',e=>{
      if (e.key!=='Enter' || e.target.tagName!=='INPUT') return
      e.preventDefault()
      e.target.closest('[data-nummer]').querySelector('[data-tat=umbenennen]').click()
    })
    liste.onclick=e=>{
      const knopf=e.target.closest('[data-tat]')
      if (!knopf) return
      const eintrag=knopf.closest('[data-nummer]'),nummer=eintrag.dataset.nummer
      const [abbruch,umbenennen,weg]=eintrag.querySelectorAll('[data-tat]')
      const name=eintrag.querySelector('strong'),feld=eintrag.querySelector('input')
      if (knopf===abbruch) return void anzeigen()
      if (knopf===weg) {
        if (abbruch.hidden) {
          abbruch.hidden=false
          umbenennen.hidden=true
          weg.textContent='Jetzt entfernen'
          return
        }
        return void ausfuehren(entfernen(nummer))
      }
      if (!feld) {
        const eingabe=document.createElement('input')
        eingabe.value=name.textContent
        eingabe.maxLength=60
        eingabe.autocomplete='off'
        eingabe.setAttribute('aria-label','Name des Passkeys')
        name.replaceWith(eingabe)
        abbruch.hidden=false
        weg.hidden=true
        umbenennen.textContent='Speichern'
        umbenennen.setAttribute('aria-label','Namen speichern')
        eingabe.select()
        return
      }
      if (!feld.value.trim()) return feld.focus()
      void ausfuehren(async()=>{
        await senden(nummer+'/benennen',{name:feld.value})
        await anzeigen('Name gespeichert.')
      },null)
    }
    void anzeigen()
  }

  function geraeteVerbinden() {
    const liste=$('#sitzungen'),info=$('#geraeteinfo'),laden=$('#geraete-laden')
    const headers={'X-Mitte-Profil':String(profil().id)}
    const zeit=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short'})
    async function anzeigen(meldung='') {
      laden.disabled=true
      info.textContent='Geräte werden geladen …'
      try {
        const r=await fetch('/api/sitzungen',{headers})
        if (r.status===401) return zurStartseite()
        if (!r.ok) throw new Error()
        const sitzungen=await r.json()
        liste.innerHTML=sitzungen.map(s=>`<div class="geraet verteilt">
          <div><strong>${text(s.geraet||'Unbekanntes Gerät')}</strong>
            <small>${s.aktuell?'Diese Sitzung':s.aktiv?'Zuletzt aktiv am '+zeit.format(new Date(s.aktiv))+' Uhr':'Frühere Anmeldung'}</small>
          </div>
          ${s.aktuell?'':`<div class="zeile">
            <button type="button" class="weiter" data-abbruch hidden>Abbrechen</button>
            <button type="button" class="sekundaer" data-beenden="${text(s.nummer)}">Abmelden</button>
          </div>`}
        </div>`).join('')
        info.textContent=meldung
      } catch {
        info.textContent='Die Liste konnte nicht geladen werden. Bitte aktualisiere sie.'
      } finally { laden.disabled=false }
    }
    laden.onclick=()=>anzeigen()
    liste.onclick=async e=>{
      const knopf=e.target.closest('button')
      if (!knopf || laden.disabled) return
      const ziel=knopf.parentElement.querySelector('[data-beenden]')
      const abbruch=knopf.parentElement.querySelector('[data-abbruch]')
      if (knopf===abbruch || abbruch.hidden) {
        abbruch.hidden=knopf===abbruch
        ziel.textContent=abbruch.hidden?'Abmelden':'Jetzt abmelden'
        return
      }
      laden.disabled=ziel.disabled=abbruch.disabled=true
      try {
        const r=await fetch('/api/sitzungen/'+ziel.dataset.beenden+'/beenden',{method:'PUT',headers})
        if (r.status===401) return zurStartseite()
        if (!r.ok && r.status!==404) throw new Error()
        await anzeigen(r.ok?'Sitzung beendet.':'Diese Sitzung ist nicht mehr verfügbar.')
      } catch {
        info.textContent='Abmelden fehlgeschlagen. Bitte versuche es erneut.'
        laden.disabled=ziel.disabled=abbruch.disabled=false
      }
    }
    void anzeigen()
  }
  function profilVerbinden() {
    systemhinweise.verbinden()
    const schalter=$('#mailvorschau')
    if (schalter) {
      schalter.onchange=async()=>{
        const info=$('#vorschauinfo')
        const aktiv=schalter.checked
        const konto=profil()
        schalter.disabled=true
        schalter.form.setAttribute('data-geaendert','')
        info.textContent='Wird gespeichert …'
        try {
          const antwort=await fetch('/api/mailvorschau',{method:'PUT',body:JSON.stringify({aktiv}),
            headers:{'Content-Type':'application/json','X-Mitte-Profil':String(konto.id)}})
          if (!antwort.ok || (await antwort.json()).aktiv!==aktiv) throw new Error()
          konto.mailvorschau=aktiv
          info.textContent='Gespeichert'
        } catch {
          schalter.checked=konto.mailvorschau
          info.textContent='Speichern fehlgeschlagen. Bitte versuche es erneut.'
        } finally {
          schalter.disabled=false
          schalter.form.removeAttribute('data-geaendert')
        }
      }
      return
    }
    if ($('.kontosicherheit')) {
      passkeysVerbinden()
      void sicherheitVerbinden()
      geraeteVerbinden()
      return
    }
    const foto=$('#konto-formular #profilbild')
    if (!foto) return
    const form=foto.form
    const ort=form.elements.ort
    const kontakt=Object.keys(kontaktfelder).map(feld=>form.elements[feld])
    const fehler=$('#profilfehler')
    const bisher=form.querySelector('.profilfoto .person')
    const vorschau=form.querySelector('.profilfoto img[hidden]')
    const speichern=form.querySelector('[type=submit]')
    const abbrechen=form.querySelector('[type=reset]')
    let laedt=false
    function pruefen() {
      const geaendert=!!foto.files.length || ort.value.trim()!==ort.defaultValue ||
        form.elements.beitrag.value.trim()!==form.elements.beitrag.defaultValue ||
        kontakt.some(feld=>feld.value.trim()!==feld.defaultValue)
      form.toggleAttribute('data-geaendert',geaendert)
      abbrechen.hidden=!geaendert
      speichern.disabled=!geaendert || laedt || !foto.validity.valid || !ort.validity.valid || (ort.required && !ort.value.trim())
    }
    form.onreset=()=>{
      zeichnen()
      aktualisieren()
    }
    for (const feld of [form.elements.beitrag,...kontakt]) feld.oninput=pruefen
    ort.oninput=()=>{
      if (foto.validity.valid) fehler.textContent=ort.required && !ort.value.trim()?'Gib deine Stadt oder Region an.':''
      pruefen()
    }
    foto.onchange=async()=>{
      const datei=foto.files[0]
      foto.setCustomValidity('')
      fehler.textContent=''
      bisher.hidden=false
      vorschau.hidden=true
      laedt=!!datei
      pruefen()
      if (!datei) return
      const quelle=URL.createObjectURL(datei)
      try {
        if (datei.size>10*1024*1024) fehler.textContent='Das Foto darf höchstens 10 MB groß sein.'
        else if (!['image/jpeg','image/png','image/webp'].includes(datei.type)) fehler.textContent='Bitte wähle ein JPEG-, PNG- oder WebP-Bild.'
        else {
          vorschau.src=quelle
          await vorschau.decode()
          if (foto.files[0]!==datei) return
          bisher.hidden=true
          vorschau.hidden=false
        }
      } catch {
        if (foto.files[0]===datei) fehler.textContent='Das Foto ist nicht lesbar. Bitte wähle ein anderes Bild.'
      } finally {
        URL.revokeObjectURL(quelle)
        if (foto.files[0]===datei) {
          foto.setCustomValidity(fehler.textContent)
          laedt=false
          pruefen()
        }
      }
    }
  }
  function verwaltung() {
    if (profil().testbetrieb) return kontoinhalt('Verwaltung','<a class="weiter" href="https://mitte.de/verwaltung">Zugänge auf mitte.de verwalten →</a>')
    if (profil().staging) return kontoinhalt('Verwaltung','<a class="weiter" href="/verwaltung">Einladungen und Zugänge verwalten →</a>')
    const anzahl = team.filter(person => person.status === 'offen').length
    return kontoinhalt('Verwaltung', `
      <div class="liste">
        ${punkt('mitglieder', 'team', 'Mitglieder' + (anzahl ? ` · ${anzahl} ${anzahl === 1 ? 'Anfrage' : 'Anfragen'}` : ''))}

      </div>
      <div class="aktionen">${zurueck('profil')}</div>`)
  }
  function mitglieder() {
    const anfragen = team.map((person, i) => person.status === 'offen'
      ? punkt('pruefen', 'person', `${text(person.name)} · Prüfen`, i) : '').join('')
    const aktiv = team.filter(person => ['aktiv', 'freigegeben'].includes(person.status))
    return kontoinhalt('Mitglieder', `
      <h3>Anfragen</h3>
      <div class="liste">${anfragen || '<p class="leise">Keine offenen Anfragen</p>'}</div>
      <h3>Team</h3>
      <div class="liste">${aktiv.map(person => `
        <div class="verteilt eintrag"><span>${text(person.name)}</span><span class="leise">${person.verwaltung ? 'Kernteam' : person.status === 'aktiv' ? 'Mitglied' : 'Freigegeben'}</span></div>`).join('')}</div>
      <div class="aktionen">${zurueck('verwaltung')}</div>`)
  }
  function pruefen(i) {
    const person = team[i]
    if (person.status !== 'offen') return mitglieder()
    return kontoinhalt('Anfrage prüfen', `
      <p>${adresse(person)}</p><p class="zeile">${icon('haken')} E-Mail bestätigt</p>
      <p>„${beitraege.mitLinks(person.beitrag)}“</p>
      <p class="leise">Die Freigabe gilt nur für die Mitarbeit. Eine @mitte.de-Adresse ist dafür weder erforderlich noch automatisch enthalten.</p>
      <div class="aktionen">${zurueck('mitglieder')}${taste('ablehnen', 'Ablehnen', i)}${weiter('Mitarbeit freigeben')}</div>`, () => {
      if (team[i] !== person) return ersetzeSeite('konto/mitglieder')
      person.status = 'freigegeben'
      sichern()
      ersetzeSeite('konto/freigabe/'+i)
    })
  }
  function freigabe(i) {
    if (team[i].status !== 'freigegeben') return mitglieder()
    return kontoinhalt('Mitarbeit freigegeben', `
      <p>Die Beispielanfrage von ${text(team[i].name)} ist freigegeben. Es wurde kein Zugang erstellt.</p>
      <div class="aktionen">${zurueck('mitglieder')}</div>`)
  }
  function ablehnen(i) {
    if (team[i].status !== 'offen') return
    team[i].status = 'abgelehnt'
    sichern()
    ersetzeSeite('konto/mitglieder')
  }
  function zugang(aktion, wert) {
    if (!aktion.startsWith('konto-')) return false
    const ziel=aktion.slice(6)
    if (ziel==='abmelden') abmelden()
    else if (ziel==='ablehnen' && profil().verwaltung && !profil().staging) ablehnen(Number(wert))
    else navigieren('konto/'+ziel+(wert!==''?'/'+wert:''))
    return true
  }
  return {profil, teamnamen, mitgliedskonto, kontaktliste, kontoSeite, profilVerbinden, angemeldet, zugang, kontenLaden}
})()
