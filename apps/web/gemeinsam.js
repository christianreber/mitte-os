// Teams und persönliche Gespräche in MITTE OS.
const gemeinsam = (() => {
  const teamentwuerfe = new Map()
  const nachrichtentwuerfe = new Map()
  const schluessel = ziel => JSON.stringify([profil().name,ziel])
  const {direkt} = nachrichtenregeln
  const darfBearbeiten = team => profil().verwaltung || team.mitglieder.includes(profil().name)
  const projektliste = team => daten.projekte.filter(p => p.team === team.id)

  function initialisieren() {
    const [lea, jonas, sara, david, paul] = personen.map(p => p[1])
    daten.teams ??= [
      {id:'produkt', name:'Produkt', mitglieder:[lea, paul, jonas]},
      {id:'technik', name:'Technik', mitglieder:[jonas, david, lea]},
      {id:'forschung', name:'Forschung', mitglieder:[sara, paul, lea]}
    ]
    daten.nachrichten ??= []
  }

  function teamEditor(team) {
    const vorlage = teamentwuerfe.get(schluessel(team?.id || 'neu')) || team
    const auswahl = vorlage?.mitglieder || [profil().name]
    return `<form id="team-editor" class="objekt-editor" data-id="${team?.id || 'neu'}" aria-label="${team ? 'Team bearbeiten' : 'Neues Team'}">
      <input class="objekttitel" name="titel" aria-label="Teamname" placeholder="Teamname" required data-grenze="48" autocomplete="off" value="${text(vorlage?.name || '')}">
      <fieldset class="teamwahl"><legend>Mitglieder</legend>
        ${teamnamen().map(name => `<label><input type="checkbox" name="mitglied" value="${text(name)}" ${auswahl.includes(name)?'checked':''}>${bild(name)}${text(name)}</label>`).join('')}
      </fieldset>
      <div class="aktionen">
        ${knopf('team-abbrechen','Abbrechen',team?.id || 'neu','weiter')}
        <button type="submit" class="primaer">${team ? 'Speichern' : 'Team erstellen'}</button>
      </div>
    </form>`
  }

  function teamEingabe(formular) {
    const id = formular.dataset.id
    const key = schluessel(id)
    const team = daten.teams.find(t => t.id === id)
    const stand = teamentwuerfe.get(key)?.stand || JSON.stringify(team)
    const titel = formular.elements.titel
    const werte = () => ({
      name:titel.value, mitglieder:new FormData(formular).getAll('mitglied'), stand
    })
    formular.oninput = () => teamentwuerfe.set(key, werte())
    formular.onkeydown = e => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key.toLowerCase() === 's') && !e.isComposing) {
        e.preventDefault()
        formular.requestSubmit()
      }
    }
    formular.onsubmit = e => {
      e.preventDefault()
      e.stopPropagation()
      if (key !== schluessel(id)) return
      if (team && !darfBearbeiten(team)) return hinweis('Du kannst dieses Team nicht mehr bearbeiten.')
      if (JSON.stringify(team) !== stand) return hinweis('Das Team wurde geändert. Verwirf den Entwurf über „Abbrechen“ und öffne das Team erneut.')
      const name = titel.value.trim()
      if (!name) return titel.focus()
      const mitglieder = werte().mitglieder.filter(n => teamnamen().includes(n))
      if (!mitglieder.length) return hinweis('Bitte wähle mindestens ein Mitglied aus.')
      if (daten.teams.some(t => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) {
        titel.focus()
        return hinweis('Diesen Teamnamen gibt es schon.')
      }
      if (!profil().verwaltung && !team && !mitglieder.includes(profil().name)) {
        return hinweis('Wähle auch dich selbst aus, damit du das neue Team verwalten kannst.')
      }
      const aktuell = team || {id:neuId()}
      Object.assign(aktuell, {name, mitglieder})
      if (!team) daten.teams.push(aktuell)
      teamentwuerfe.delete(key)
      sichern()
      ersetzeSeite(mitEinstieg('teams/' + aktuell.id))
    }
    fokusBeiEinstieg(titel)
  }

  const mitglied = nummer => daten.konten.find(k => k.status === 'aktiv' && k.konto && String(k.konto) === nummer)
  const profilBearbeiten = (inhalt, stil) => `<a class="${stil}" href="/os/konto/profil?aus=mitglieder" aria-label="Mein Profil bearbeiten" title="Mein Profil bearbeiten">${inhalt}</a>`
  const teamlinks = name => daten.teams.filter(t => t.mitglieder.includes(name))
    .map(t => `<a href="/os/teams/${text(t.id)}?aus=mitglieder">${text(t.name)}</a>`).join(' · ')

  const karmaAnzeige = zahl => `<span class="karma" title="Punkte aus Stimmen anderer Mitglieder für Diskussionen und Antworten sowie aus gemergten Pull Requests">${icon('hoch',15)}${punktzahl(zahl)}</span>`
  const prAngabe = ({prKarma:pr}) => pr ? ` <span class="leise">davon ${pr.punkte} aus ${pr.anzahl===1?'einem gemergten Pull Request':pr.anzahl+' gemergten Pull Requests'}</span>` : ''

  function profilvorschau(e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
    const link=e.target.closest('.urheber a.profilverweis, .beitragskopf a.profilverweis, .nachricht a.profilverweis')
    const konto=link && mitglied(link.pathname.split('/').pop())
    if (!konto) return false
    e.preventDefault()
    const fenster=document.createElement('dialog')
    fenster.className='profilvorschau'
    fenster.setAttribute('aria-labelledby','profilname')
    fenster.innerHTML=`<button type="button" aria-label="Profilvorschau schließen" autofocus>${icon('schliessen',18)}</button>
      <h2 class="zeile mitgliedsname" id="profilname">${bild(konto.name)}<span>${text(konto.name)}</span>${botmarke(konto.name)}</h2>
      <p>${(konto.bot?['Automatisches Konto']:[konto.verwaltung?'Admin':'Mitglied',text(konto.ort||''),karmaAnzeige(karma(konto.name))]).filter(Boolean).join(' · ')}</p>
      ${konto.beitrag?`<p class="unterstuetzung">${text(konto.beitrag)}</p>`:''}
      <a class="textlink" href="${text(link.pathname)}">Vollständiges Profil öffnen →</a>`
    fenster.onclick=ereignis=>{
      const r=fenster.getBoundingClientRect()
      const aussen=ereignis.clientX<r.left || ereignis.clientX>r.right || ereignis.clientY<r.top || ereignis.clientY>r.bottom
      if (ereignis.target.closest('button, a') || aussen) fenster.close()
    }
    fenster.onclose=()=>fenster.remove()
    document.body.append(fenster)
    fenster.showModal()
    return true
  }

  const botBereit = konto => profil().botsBereit?.includes(konto) ?? true
  function botprofil(konto) {
    const angaben = [['Rolle','Bot'],['Aufgabe',konto.beitrag ? beitraege.mitLinks(konto.beitrag) : ''],
      ['Daten','In Gruppengesprächen und Diskussionen: Sobald jemand den Bot erwähnt, gehen der gesamte Verlauf dieses Gesprächs oder dieser Diskussion und alle neuen Beiträge darin an Devin. Andere Gespräche und Diskussionen gehören nicht dazu.'],
      ['Stand',botBereit(konto.konto) ? 'Eingerichtet' : 'Noch nicht eingerichtet']].filter(([,wert]) => wert)
    return kopf(`<span class="zeile mitgliedsname">${bild(konto.name)}<span>${text(konto.name)}</span>${botzeichen}</span>`) +
      `<dl class="profilangaben">${angaben.map(([titel,wert]) => `<div><dt>${titel}</dt><dd>${wert}</dd></div>`).join('')}</dl>`
  }

  // Ein Vorgang gehört zu genau diesem Personenkreis. Der Status kommt mit dem normalen Abgleich.
  const botstatus = {wartet:'Wird gestartet …',arbeitet:'Arbeitet …',rueckfrage:'Wartet auf eure Antwort',pausiert:'Pausiert',
    fertig:'Fertig',fehler:'Fehler',beendet:'Liest nicht mehr mit'}
  function botvorgaenge(g) {
    const kreis = [profil().name,...g.an].map(name=>daten.konten.find(k=>k.name===name)?.konto).sort((a,b)=>a-b).join()
    return (profil().botsitzungen||[]).filter(s=>s.kreis?.join()===kreis)
  }
  const botleiste = g => botleisten(botvorgaenge(g),'Nachrichten')
  const diskussionsbots = id => botleisten((profil().botsitzungen||[]).filter(s=>s.diskussion===id),'Beiträge')
  function botleisten(vorgaenge,art) {
    return vorgaenge.map(s=>{
      const konto = daten.konten.find(k=>k.konto===s.bot)
      if (!konto) return ''
      const laeuft = s.aktiv && ['wartet','arbeitet'].includes(s.status)
      const verweis = (adresse,titel) => /^https:\/\//.test(adresse) ? `<a class="textlink" href="${text(adresse)}" target="_blank" rel="noopener noreferrer">${titel}</a>` : ''
      const links = [verweis(s.adresse,'Devin-Sitzung'),...(s.links||[]).map((l,i)=>verweis(l,'Pull Request'+(s.links.length>1?' '+(i+1):'')))].filter(Boolean)
      return `<div class="botleiste" role="status" data-status="${text(s.status)}">
        <span class="zeile"><strong>${text(konto.name)}</strong>${botzeichen}<span class="botstatus">${laeuft?'<span class="botpuls" aria-hidden="true"><i></i><i></i><i></i></span>':''}${text(botstatus[s.status]||'')}</span></span>
        ${links.length?`<span class="zeile">${links.join('')}</span>`:''}
        ${s.aktiv?`<small>Neue ${art} hier gehen auch an Devin. „@${text(konto.name)} stopp“ beendet das.</small>`:''}
      </div>`
    }).join('')
  }
  const nurBot = namen => namen.length===1 && !!mitgliedskonto(namen[0])?.bot
  // Die Suche nach Erwähnungen bietet Bots in Direktnachrichten nicht an.
  const botsMoeglich = () => seite!=='nachrichten' || !gespraeche().some(g=>g.ziel===weg() && !g.start)
  // Vor dem Senden steht fest, wer den Text erhält. Auch für Verweise und von Hand geschriebene Namen.
  function bothinweis(inhalt,namen,diskussion=false) {
    const bots = daten.konten.filter(k=>k.bot && k.status==='aktiv')
    const kleiner = inhalt.toLowerCase()
    const gemeint = bots.filter(k=>namen.length===1 && namen[0]===k.name || kleiner.includes('@'+k.name.toLowerCase()))
    if (!gemeint.length) return ''
    const name = gemeint.map(k=>k.name).join(' und ')
    if (!diskussion && namen.length<2) return (nurBot(namen)?'Füge mindestens eine weitere Person hinzu. ':'')+name+' arbeitet nur in Gruppengesprächen und Diskussionen. Es geht nichts an Devin.'
    if (gemeint.every(k=>!botBereit(k.konto))) return name+' ist noch nicht eingerichtet. Es wird nichts an Devin übertragen.'
    if (diskussion) return 'Beim Senden gehen die ganze Diskussion mit allen Namen und alle neuen Beiträge an Devin, einen externen KI-Dienst. Die Antworten und den Link zur Sitzung sehen alle Mitglieder.'
    return 'Beim Senden gehen der gesamte bisherige Verlauf dieses Gesprächs mit allen Namen und alle neuen Nachrichten an Devin, einen externen KI-Dienst.'
  }

  function bothinweisZeigen(formular,inhalt) {
    const zeile = formular.querySelector('.bothinweis'), neu = bothinweis(inhalt,[],true)
    if (zeile && zeile.textContent!==neu) zeile.textContent = neu
  }

  function mitgliedsprofil(konto) {
    if (konto.bot) return botprofil(konto)
    const angaben = [['Rolle', konto.verwaltung ? 'Admin' : 'Mitglied'], ['Karma', karmaAnzeige(karma(konto.name)) + prAngabe(konto)], ['Ort', text(konto.ort || '')],
      ['Teams', teamlinks(konto.name)], ['Unterstützung', konto.beitrag ? beitraege.mitLinks(konto.beitrag) : '']].filter(([,wert]) => wert)
    const liste = eintraege => `<dl class="profilangaben">${eintraege.map(([titel,wert]) => `<div><dt>${titel}</dt><dd>${wert}</dd></div>`).join('')}</dl>`
    const vorstellung=fragen.filter(f=>f.vorstellung && f.person===konto.name).sort((a,b)=>b.zeit-a.zeit)[0]
    if (vorstellung) angaben.push(['Vorstellung',`<a class="textlink" href="/os/frage/${vorstellung.id}/vorstellungen">${text(vorstellung.titel)}</a>`])
    angaben.push(['Erstellt',`<a class="textlink" href="/os/fragen/erstellt/${konto.konto}">Diskussionen</a> · <a class="textlink" href="/os/aufgaben/erstellt/${konto.konto}">Aufgaben</a>`])
    const kontakt = kontaktliste(konto.kontakt)
    const [profilId,profilFassung]=profil().meldeprofile?.[konto.konto]??[]
    const aktion = konto.konto === profil().id
      ? profilBearbeiten(icon('stift',16) + 'Mein Profil bearbeiten', 'zeile sekundaer')
      : `<div class="zeile">${meldestelle.flagge('profil',profilId,konto.name,0,profilFassung)}${anrufe.taste(konto.konto,konto.name)}<a class="zeile sekundaer" href="/os/${direkt(konto.name)}">${icon('post',16)}Nachricht schreiben</a></div>`
    return kopf(`<span class="zeile mitgliedsname">${bild(konto.name)}<span>${text(konto.name)}</span></span>`, aktion) +
      liste(angaben) + (kontakt.length ? abschnitt('Kontakt und Links') + liste(kontakt) : '')
  }

  const alphabet=new Intl.Collator('de',{sensitivity:'accent',numeric:true})
  const standardsortierung={spalte:'Name',richtung:1}
  let ansicht
  function mitgliedersortierungZuruecksetzen() {
    if (ansicht) Object.assign(ansicht,standardsortierung)
  }

  function spaltenkopf(titel) {
    return `<th scope="col"><button type="button" data-sortieren="${titel}" title="Nach ${titel} sortieren">${titel}${icon('hoch',15)}</button></th>`
  }

  function personenliste(namen, zuordnung) {
    const spalten = ['Rolle', 'Karma', 'Ort']
    const stand = karmastand()
    if (zuordnung) spalten.push('Teams', 'Unterstützung (optional)')
    const konten = new Map(daten.konten.filter(k=>k.status==='aktiv').map(k=>[k.name,k]))
    const mitPost = namen.some(name => (zuordnung || name !== profil().name) && konten.has(name))
    const zeilen = namen.map(name => {
      const ich = name === profil().name
      const konto = konten.get(name)
      const rolle = konto?.bot ? 'Bot' : konto?.verwaltung ? 'Admin' : 'Mitglied'
      const punkte = stand.get(name) || 0
      const felder = [rolle, konto?.bot ? '–' : karmaAnzeige(punkte), text(konto?.ort || '–')]
      if (zuordnung) {
        felder.push(konto?.bot ? '–' : teamlinks(name) || '<span class="leise">Kein Team</span>', konto?.beitrag ? beitraege.mitLinks(konto.beitrag) : '–')
      }
      const anzeige = text(name) + (ich ? ' <span class="leise">(du)</span>' : '')
      const schreiben = !konto || konto.bot ? '' : ich ? (zuordnung ? profilBearbeiten(icon('stift',16),'schreiben') : '') : `<a class="schreiben" href="/os/${direkt(name)}" aria-label="Nachricht an ${text(name)}" title="Nachricht an ${text(name)}">${icon('post',16)}</a>`
      const werte = zuordnung ? ` data-leseziel="${text(name)}" data-ort="${text(konto?.ort||'')}" data-rolle="${rolle}" data-karma="${punkte}"` : ''
      return `<tr class="personenreihe"${werte}>
        <th scope="row"><div class="zeile">${profilverweis(name,anzeige,konto)}
          <button type="button" class="angaben" aria-label="Alle Angaben zu ${text(name)}" title="Alle Angaben zu ${text(name)}" aria-expanded="false" hidden>${icon('unten',16)}</button>
        </div></th>
        ${felder.map((wert,i) => `<td><span class="feldname" aria-hidden="true">${spalten[i]}</span><div>${wert}</div></td>`).join('')}
        ${mitPost ? `<td class="postspalte">${schreiben}</td>` : ''}
      </tr>`
    }).join('')
    return `<table class="mitgliederliste${zuordnung ? ' mit-teams' : ''}" aria-label="Mitglieder">
      <thead><tr>${['Name',...spalten].map((titel,i) => zuordnung && i<4 ? spaltenkopf(titel) : `<th scope="col">${titel}</th>`).join('')}
        ${mitPost ? `<th scope="col" class="postspalte"><span class="nur-vorlesen">${zuordnung ? 'Aktion' : 'Nachricht'}</span></th>` : ''}
      </tr></thead>
      <tbody>${zeilen}</tbody>
    </table>`
  }

  function einladen() {
    if (profil().testbetrieb && !profil().terminversand) return kontoinhalt('Mitglied einladen',
      '<p>Die Testversion versendet keine E-Mails. <a class="quelle" href="https://mitte.de/os/mitglieder/einladen">Auf mitte.de einladen</a></p>')
    const vorschau='<a class="quelle" href="/api/einladung" target="_blank" rel="noopener">Vorschau der E-Mail</a>'
    if (!profil().staging) return kontoinhalt('Mitglied einladen',`
      <p>In der lokalen Version kannst du die Einladung ansehen. Der Versand ist deaktiviert.</p>${vorschau}`)
    const perMail=`<section class="einladebereich">
      <div class="verteilt"><h2>Per E-Mail einladen</h2>${vorschau}</div>
      <div class="einladezeile">
        <input type="email" name="mail" aria-label="E-Mail-Adresse" placeholder="name@beispiel.de" required data-grenze="254" autocomplete="off" data-1p-ignore>
        <button type="submit" class="sekundaer">Einladung senden</button>
      </div>
      <small>Bitte lade nur Personen ein, die darum gebeten haben.</small>
      <div role="status" id="versandmeldung"></div>
    </section>`
    return kontoinhalt('Mitglied einladen',`
      <section id="einladungslink" class="einladebereich">
        <div class="verteilt">
          <h2>Dein persönlicher Link</h2>
          <button type="button" class="weiter" id="erneuern" aria-expanded="false" aria-controls="linkwechsel" disabled>Link erneuern</button>
        </div>
        <div class="einladezeile">
          <input readonly aria-label="Dein persönlicher Einladungslink" placeholder="Link wird geladen …" autocomplete="off" data-1p-ignore>
          <button type="button" id="kopieren" class="primaer" disabled>${icon('link',16)}Link kopieren</button>
        </div>
        <small>Du kannst den Link mehrmals verwenden. Alle mit diesem Link können beitreten. Teile ihn nur persönlich.</small>
        ${profil().produktiverVersand?'':'<p>Zurzeit können nur freigegebene Testadressen Bestätigungscodes empfangen.</p>'}
        <div id="linkwechsel" hidden>
          <p>Der bisherige Link und laufende Registrierungen darüber werden ungültig. Bestehende Konten bleiben erhalten.</p>
          <div class="zeile"><button type="button" class="sekundaer" id="bestaetigen">Neuen Link erstellen</button>
          <button type="button" class="weiter" id="behalten">Abbrechen</button></div>
        </div>
        <div role="status" id="linkmeldung"></div>
        <button type="button" class="weiter" id="linkladen" hidden>Erneut laden</button>
      </section>
      ${perMail}
      <section class="einladebereich">
        <h2>${profil().verwaltung?'Wer hat wen eingeladen?':'Von dir eingeladen'}</h2>
        <div id="eingeladene" aria-live="polite"></div>
      </section>
      <a class="weiter" href="/os/mitglieder">Zurück zu den Mitgliedern</a>`,async felder=>{
      const form=$('#konto-formular')
      const taste=form.querySelector('button[type=submit]')
      if (taste.disabled) return
      const status=$('#versandmeldung')
      const mail=felder.get('mail').trim()
      taste.disabled=form.elements.mail.disabled=true
      status.textContent='Einladung wird gesendet …'
      try {
        const antwort=await fetch('/api/einladung',{method:'POST',headers:{'X-Mitte-Profil':String(profil().id)},body:new URLSearchParams({mail})})
        if (antwort.status===401) return zurStartseite()
        if (antwort.status===204) {
          status.textContent=profil().verwaltung?'Einladung an '+mail+' verschickt.':
            'Einladung für '+mail+' angefordert. Neue Adressen erhalten eine E-Mail. Deine eigene Einladung kannst du nach einer Minute erneut senden.'
          form.elements.mail.value=''
          return
        }
        status.textContent=({
          400:'Bitte überprüfe die E-Mail-Adresse.',
          403:'Bitte lade die Seite neu und versuche es noch einmal.',
          409:'Für diese Adresse besteht bereits ein Konto oder eine Sperre.',
          422:'Diese Adresse ist für den Versandtest noch nicht freigegeben.',
          429:'Bitte warte einen Moment, bevor du erneut einlädst.'
        })[antwort.status] || 'Versand fehlgeschlagen. Bitte versuche es später erneut.'
      } catch {
        status.textContent='Der Versand konnte nicht bestätigt werden. Bitte prüfe deine Verbindung.'
      } finally {
        taste.disabled=form.elements.mail.disabled=false
      }
    })
  }

  function linkVerbinden(bereich) {
    const feld=bereich.querySelector('input')
    const kopieren=$('#kopieren'), erneuern=$('#erneuern'), bestaetigen=$('#bestaetigen')
    const wechsel=$('#linkwechsel'), laden=$('#linkladen'), meldung=$('#linkmeldung')
    const liste=$('#eingeladene')
    const konto=profil()
    function bestaetigung(zeigen) {
      wechsel.hidden=!zeigen
      erneuern.setAttribute('aria-expanded',String(zeigen))
      if (zeigen) $('#behalten').focus()
      else erneuern.focus()
    }
    async function abrufen(ersetzen=false) {
      const body=new URLSearchParams()
      if (ersetzen) body.set('ersetzen',new URL(feld.value).hash.slice(1))
      laden.hidden=kopieren.disabled=erneuern.disabled=true
      meldung.textContent=ersetzen?'Link wird erneuert …':''
      feld.value=''
      try {
        const antwort=await fetch('/api/einladungslink',{method:'POST',headers:{'X-Mitte-Profil':String(konto.id)},body})
        if (!bereich.isConnected) return
        if (antwort.status===401) return zurStartseite()
        if (!antwort.ok) throw new Error()
        const {link,einladungen}=await antwort.json()
        feld.value=link
        kopieren.disabled=erneuern.disabled=false
        liste.innerHTML=einladungen.length?`<ul>${einladungen.map(e=>`<li>
          <span class="zeile">${bild(e.name)}${text(e.name)}</span>
          ${konto.verwaltung?`<span class="leise">Eingeladen von ${e.von===konto.name?'dir':text(e.von)}</span>`:''}
        </li>`).join('')}</ul>`:'<p class="leise">Noch niemand beigetreten.</p>'
        if (ersetzen) {
          meldung.textContent='Dein neuer Link ist bereit. Der alte ist ungültig.'
          kopieren.focus()
        }
      } catch {
        feld.placeholder='Link nicht verfügbar'
        meldung.textContent='Der aktuelle Link konnte nicht geladen werden.'
        laden.hidden=false
      }
    }
    feld.onclick=()=>feld.select()
    kopieren.onclick=async()=>{
      try {
        await navigator.clipboard.writeText(feld.value)
        meldung.textContent='Link kopiert.'
      } catch {
        feld.focus()
        feld.select()
        meldung.textContent='Bitte kopiere den markierten Link manuell.'
      }
    }
    erneuern.onclick=()=>bestaetigung(wechsel.hidden)
    $('#behalten').onclick=()=>bestaetigung(false)
    bestaetigen.onclick=()=>{bestaetigung(false); void abrufen(true)}
    laden.onclick=()=>abrufen()
    void abrufen()
  }

  function mitglieder() {
    if (id==='einladen') return einladen()
    if (id==='bewerbungen') return bewerbungen.seite(reiter)
    if (mitglied(id)) return mitgliedsprofil(mitglied(id))
    const aktionen = `<div class="zeile">
      ${profil().verwaltung && !profil().testbetrieb?taste('konto-mitglieder','einstellungen','Mitglieder verwalten'):''}
      ${bewerbungen.verfuegbar()?'<a class="zeile sekundaer" href="/os/mitglieder/bewerbungen">Bewerbungen</a>':''}
      <a class="zeile primaer" href="/os/mitglieder/einladen">${icon('plus',16)}Einladen</a>
    </div>`
    if (!ansicht || ansicht.konto!==profil().id) ansicht={konto:profil().id,suche:'',...standardsortierung}
    const suche=`<form id="mitgliedersuche" role="search" aria-label="Mitglieder">
      <div>${icon('suche',17)}<input type="search" name="begriff" aria-label="Name oder Ort" placeholder="Name oder Ort suchen …"
        autocomplete="off" spellcheck="false" value="${text(ansicht.suche)}"></div>
      <span role="status" class="leise"></span>
    </form>`
    return kopf('Mitglieder', aktionen) + suche + personenliste(teamnamen(true), true) +
      '<p class="leer" id="keine-mitglieder" hidden>Keine Mitglieder gefunden. Versuche einen anderen Namen oder Ort.</p>'
  }

  function teams(id, reiter) {
    const team = daten.teams.find(t => t.id === id)
    if (id === 'neu' || (team && reiter === 'bearbeiten' && darfBearbeiten(team))) return teamEditor(team)
    if (!team) {
      return kopf('Teams', knopf('team-neu', icon('plus',16) + ' Neues Team', '', 'primaer')) +
        `<div class="liste">${daten.teams.map(t => {
          const anzahl = projektliste(t).length
          const bilder = t.mitglieder.slice(0,5).map(bild).join('')
          return `<a class="reihe" href="/os/teams/${t.id}?aus=teams">
            ${teambild(t)}
            <span class="beschreibung"><strong>${text(t.name)}</strong>
              <small>${t.mitglieder.length} ${t.mitglieder.length === 1 ? 'Mitglied' : 'Mitglieder'} · ${anzahl} ${anzahl === 1 ? 'Projekt' : 'Projekte'}</small>
            </span>
            <span class="teamfotos">${bilder}</span>${icon('rechts',16)}
          </a>`
        }).join('')}</div>`
    }
    const bearbeiten = darfBearbeiten(team) ? taste('team-bearbeiten','stift','Team bearbeiten',team.id) : ''
    const projekte = projektliste(team).map(p => `<a class="reihe" href="/os/projekt/${p.id}?aus=teams/${team.id}">
      ${zeichen(p)}<span class="beschreibung">${text(p.titel)}</span><span class="zeile leise">${standSymbol(p.phase)}${phasentitel[p.phase]}</span>${icon('rechts',16)}
    </a>`).join('')
    return kopf(text(team.name), meldestelle.gruppe(bearbeiten,meldestelle.flagge('teams',team.id))) +
      abschnitt('Mitglieder') + personenliste(team.mitglieder, false) +
      abschnitt('Projekte') + `<div class="liste">${projekte || '<p class="leer">Noch keine Projekte zugeordnet.</p>'}</div>`
  }

  function gespraeche() {
    return nachrichtenregeln.gespraeche(profil(), daten.nachrichten, teamnamen(true), weg())
  }
  function offenesThema() {
    if (document.hidden || typeof seite !== 'string') return
    if (!['aufgabe','frage','entscheidung','projekt','wissen','feedback'].includes(seite) || !id || id==='neu') return
    if (reiter==='bearbeiten' || (seite==='wissen' && reiter && reiter!=='kommentare')) return
    return seite + '/' + id
  }
  function lesestand() {
    return nachrichtenregeln.lesestand(profil(), gespraeche(), document.hidden ? undefined : weg(), profil().hinweise, offenesThema())
  }
  function ungelesen() {
    return lesestand().post.length
  }

  function postfach(liste) {
    const letzteZeit = g => g.verlauf.at(-1).zeit
    const reihen = liste.filter(g => g.verlauf.length)
      .sort((a,b) => letzteZeit(b) - letzteZeit(a))
      .map(g => {
        const m = g.verlauf.at(-1)
        const von = m.anruf ? '' : m.von === profil().name ? 'Du · ' : g.start ? m.von+' · ' : ''
        const bilder = g.start ? `<span class="teamfotos" role="img" aria-label="Gruppenchat">${g.an.slice(0,2).map(bild).join('')}</span>` : bild(g.name)
        const kurz = m.anruf ? anruftext(m) : beitraege.kurz(m.inhalt)
        return `<a class="reihe gespraech" href="/os/${g.ziel}">
          ${bilder}
          <span class="beschreibung"><strong>${text(g.name)}${g.start?'':botmarke(g.name)}</strong>
            <small>${text(von + (kurz.length > 180 ? kurz.slice(0,180) + '…' : kurz))}</small>
          </span>
          ${g.neu.length ? `<span class="ungelesen" aria-label="${g.neu.length} ungelesen">${g.neu.length}</span>` : ''}
          <time class="leise">${abstand(m.zeit)}</time>
        </a>`
      }).join('')
    return kopf('Nachrichten', `<a href="/os/nachrichten/neu" class="primaer schreiben-neu">${icon('stift',15)} Neue Nachricht</a>`) +
      `<div class="liste">${reihen || '<p class="leer">Du hast noch keine Nachrichten.</p>'}</div>`
  }

  const anruftext = m => m.von === profil().name ? 'Anruf nicht angenommen' : 'Verpasster Anruf'
  const rueckruf = name => anrufe.taste(mitgliedskonto(name)?.konto,name).replace('Anrufen</button>','Zurückrufen</button>')
  function nachricht(m) {
    const zeit = new Date(m.zeit)
    const tag = zeit.toDateString() === new Date().toDateString() ? '' : datum(m.zeit) + ' · '
    const uhr = zeit.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})
    return `<div class="nachricht" data-verlauf-zeit="${Number(m.zeit)}" data-nachricht="${text(m.id||'')}">
      <div>
        ${profilverweis(m.von,m.von === profil().name ? 'Du' : text(m.von))}${m.bot && !botmarke(m.von)?botzeichen:''} <time datetime="${zeit.toISOString()}">${tag}${uhr}</time>${m.anruf?'':meldestelle.flagge('nachrichten',m.id,m.von)}
        ${m.anruf ? `<p class="anrufvermerk">${icon('telefon',15)}${anruftext(m)}</p>${m.von===profil().name?'':rueckruf(m.von)}` :
          meldestelle.gesperrt('nachrichten',m.id)?meldestelle.stelle('nachrichten',m.id):
          m.umfrage && m.inhalt===m.umfrage.titel?'':beitraege.lesen(m.inhalt)}
        ${umfragen.rahmen(m,'nachrichten/'+m.id)}
      </div>
    </div>`
  }

  function gruppeZeigen(g) {
    const namen = [profil().name,...g.an]
    return `<details class="gruppenmitglieder">
      <summary>${icon('team',16)} Gruppenchat · ${namen.length} Mitglieder ${icon('unten',13)}</summary>
      <div>${namen.map(name=>{
        const konto=mitgliedskonto(name)?.konto
        const person=bild(name)+text(name)+botmarke(name)+(name===profil().name?' (du)':'')
        return konto?`<a href="/os/mitglieder/${konto}">${person}</a>`:`<span>${person}</span>`
      }).join('')}</div>
    </details>`
  }

  function nachrichten(id) {
    const liste = id==='neu'?[]:gespraeche()
    const ziel = 'nachrichten/' + id
    const g = liste.find(raum => raum.ziel === ziel)
    if (!g && id !== 'neu') return postfach(liste)
    const eingabe = nachrichtentwuerfe.get(schluessel(ziel)) || {}
    if (!g && !teamnamen(true).some(n=>n!==profil().name)) return kopf('Neue Nachricht')+'<p class="leer">Sobald ein weiteres Mitglied dabei ist, kannst du ihm hier schreiben.</p>'
    const an = g ? '' : `<div class="empfaenger">
      <label for="empfang">An</label>
      <div class="empfangswahl">
        <div class="ausgewaehlt" aria-live="polite"></div>
        <div class="empfangssuche">
          ${icon('suche',16)}
          <input id="empfang" name="an" type="search" role="combobox" autocomplete="off" spellcheck="false"
            autocapitalize="off" data-1p-ignore aria-autocomplete="list" aria-expanded="false"
            aria-controls="empfangsliste" value="${text(eingabe.suche||'')}">
          <div id="empfangsliste" role="listbox" aria-label="Passende Mitglieder" popover="manual" hidden></div>
        </div>
        <span class="empfangshinweis">Wähle einen Namen aus oder leere das Suchfeld.</span>
      </div>
    </div><div class="gruppenhinweis" hidden>Im Gruppenchat sehen alle ausgewählten Personen die Antworten.</div>`
    const senden = `<button type="submit" class="primaer" aria-label="Senden" title="Senden (⌘ oder Strg + Eingabe)" ${eingabe.inhalt?.trim() && (g || eingabe.an?.length && !eingabe.suche?.trim())?'':'disabled'}>${icon('hoch',17)}</button>`
    return kopf(g ? text(g.name)+(g.start?'':botmarke(g.name)) : 'Neue Nachricht', g ? (g.start ? '' : anrufe.taste(mitgliedskonto(g.name)?.konto,g.name)) : knopf('nachricht-abbrechen','Abbrechen','','weiter')) +
      `<div class="unterhaltung">
        ${g?.start ? gruppeZeigen(g) : ''}
        ${g ? `<div id="nachrichtenverlauf" role="log" aria-label="Verlauf" tabindex="0">${g.verlauf.map(nachricht).join('') || '<p class="leer">Schreibe die erste Nachricht.</p>'}${termine.verlauf('chat',g.verlauf.find(m=>m.id)?.id)}</div>` : ''}
        ${g ? botleiste(g) : ''}
        <form id="direktnachricht" data-ziel="${ziel}">
          ${an}${beitraege.editor({bezeichnung:g ? 'Nachricht an '+g.name : 'Nachricht',platzhalter:'Nachricht schreiben …',wert:eingabe.inhalt,pflicht:true,senden})}
          <small class="bothinweis" role="status"></small>
        </form>
        <small>${profil().testbetrieb && !profil().terminversand?'Die Beteiligten sehen die Nachricht auch auf mitte.de. Es wird keine E-Mail verschickt.':profil().staging?'Die Beteiligten können eine E-Mail mit Textvorschau erhalten.':'Lokaler Test'} Bitte keine vertraulichen Inhalte senden.</small>
      </div>`
  }

  function gelesen() {
    if (document.hidden || !$('#nachrichtenverlauf')) return
    const g = gespraeche().find(g=>g.ziel===weg())
    if (!g?.neu.length) return
    if (g.start) {
      void persoenlichSpeichern({art:'gruppe',start:g.start,anzahl:g.eingang})
      return
    }
    g.neu.forEach(m => m.gelesen.push(profil().name))
    sichern()
    leiste()
  }
  document.addEventListener('visibilitychange', gelesen)

  function fokusBeiEinstieg(feld) {
    queueMicrotask(() => {
      if (feld.isConnected && [document.body,hauptteil].includes(document.activeElement)) schreibansicht.fokussieren(feld,{preventScroll:true})
    })
  }

  // Die Suche arbeitet nur mit den sichtbaren Namen und Orten. Profile und Fotos bleiben beim Sortieren erhalten.
  function verzeichnisVerbinden(liste,anpassen) {
    const formular=$('#mitgliedersuche')
    const feld=formular.elements.begriff
    const status=formular.querySelector('[role=status]')
    const koepfe=liste.querySelectorAll('[data-sortieren]')
    const rumpf=liste.tBodies[0]
    const personen=[...rumpf.rows].map(zeile=>{
      const {leseziel:name,ort,rolle,karma}=zeile.dataset
      return {zeile,name,ort,rolle,karma:Number(karma),woerter:suchwoerter(name+' '+ort)}
    })
    function suchen() {
      ansicht.suche=feld.value
      const teile=suchform(feld.value).split(/[\s-]+/).filter(Boolean)
      const treffer=teile.length?personen.filter(p=>teile.every(t=>p.woerter.some(w=>w.includes(t)))):personen
      rumpf.replaceChildren(...treffer.map(p=>p.zeile))
      status.textContent=teile.length?`${treffer.length} von ${personen.length}`:
        personen.length===1?'1 Mitglied':personen.length+' Mitglieder'
      $('#keine-mitglieder').hidden=treffer.length>0
      anpassen()
    }
    function listenanfang() {
      // Bei feststehender Suche den ersten Treffer direkt unter den Spalten zeigen.
      const versatz=liste.getBoundingClientRect().top-formular.getBoundingClientRect().bottom
      if (versatz<0) hauptteil.scrollTop+=versatz
    }
    function sortieren() {
      const {spalte,richtung}=ansicht
      for (const knopf of koepfe) {
        const kopf=knopf.closest('th')
        if (knopf.dataset.sortieren===spalte) kopf.setAttribute('aria-sort',richtung===1?'ascending':'descending')
        else kopf.removeAttribute('aria-sort')
      }
      personen.sort((a,b)=>{
        const name=alphabet.compare(a.name,b.name)
        if (spalte==='Name') return richtung*name
        if (spalte==='Ort' && (!a.ort || !b.ort)) return Number(!a.ort)-Number(!b.ort) || name
        if (spalte==='Karma') return richtung*(a.karma-b.karma) || name
        if (spalte==='Rolle') return richtung*alphabet.compare(a.rolle,b.rolle) || name
        return richtung*alphabet.compare(a.ort,b.ort) || name
      })
      suchen()
    }
    for (const knopf of koepfe) knopf.onclick=()=>{
      const spalte=knopf.dataset.sortieren
      ansicht.richtung=ansicht.spalte===spalte?-ansicht.richtung:spalte==='Karma'?-1:1
      ansicht.spalte=spalte
      listenanfang()
      sortieren()
    }
    function eingabe() {
      listenanfang()
      suchen()
    }
    feld.oninput=eingabe
    feld.onkeydown=e=>{
      if (e.key!=='Escape' || e.isComposing || !feld.value) return
      e.preventDefault()
      feld.value=''
      eingabe()
    }
    sortieren()
  }

  // Nur bei Platzmangel einen Schalter für die vollständige Zeile anbieten.
  let listenbeobachter
  function mitgliederVerbinden(liste) {
    const zeilen = [...liste.tBodies[0].rows].map(zeile => {
      const schalter = zeile.querySelector('.angaben')
      schalter.onclick = () => { schalter.ariaExpanded = String(schalter.ariaExpanded !== 'true') }
      return {zeile,schalter, felder:[...zeile.querySelectorAll('.anzeigename, td>div')]}
    })
    function anpassen() {
      const breite = liste.clientWidth
      const neu=zeilen.filter(z=>z.zeile.isConnected && z.breite!==breite)
      if (!neu.length) return
      liste.classList.add('messen')
      const lang = neu.map(({felder}) => felder.some(feld => feld.scrollWidth > feld.clientWidth))
      liste.classList.remove('messen')
      neu.forEach((z,i) => {
        z.breite=breite
        const {schalter}=z
        schalter.hidden = !lang[i]
        if (!lang[i]) schalter.ariaExpanded = 'false'
      })
    }
    if (liste.classList.contains('mit-teams')) verzeichnisVerbinden(liste,anpassen)
    else anpassen()
    listenbeobachter = new ResizeObserver(anpassen)
    listenbeobachter.observe(liste)
  }

  let empfangSchliessen
  function nachher() {
    empfangSchliessen?.()
    empfangSchliessen=null
    listenbeobachter?.disconnect()
    listenbeobachter = null
    const einladung=$('#einladungslink')
    if (einladung) return linkVerbinden(einladung)
    if (seite==='mitglieder' && id==='bewerbungen') return bewerbungen.nachher()
    const liste = $('.mitgliederliste')
    if (liste) return mitgliederVerbinden(liste)
    const team = $('#team-editor')
    if (team) return teamEingabe(team)
    const formular = $('#direktnachricht')
    if (!formular) return
    const ziel = formular.dataset.ziel
    const key = schluessel(ziel)
    const {an,inhalt} = formular.elements
    const verlauf = $('#nachrichtenverlauf')
    if (verlauf) {
      // Nachgeladene Bilder verschieben das Ende. Wer hochgescrollt hat, liest ungestört weiter.
      let ende = 0
      function zeigeEnde() {
        if (verlauf.scrollTop < ende - 1) return
        verlauf.scrollTop = verlauf.scrollHeight
        ende = verlauf.scrollTop
      }
      zeigeEnde()
      verlauf.addEventListener('load', zeigeEnde, true)
      verlauf.addEventListener('umfragengroesse',zeigeEnde)
      gelesen()
    }
    const auswahl = new Set(nachrichtentwuerfe.get(key)?.an || [])
    const botzeile = formular.querySelector('.bothinweis')
    const empfangende = () => an ? [...auswahl] : gespraeche().find(g=>g.ziel===ziel)?.an || []
    function empfangZeigen() {
      const neu = bothinweis(inhalt.value, empfangende())
      if (botzeile.textContent!==neu) botzeile.textContent = neu
    }
    function merken() {
      empfangZeigen()
      nachrichtentwuerfe.set(key, {an:[...auswahl],inhalt:inhalt.value,suche:an?.value})
      formular.querySelector('[type=submit]').disabled = (!inhalt.value.trim() && !umfrageanhaenge.holen(formular)) || (an && (!auswahl.size || !!an.value.trim())) || nurBot(empfangende())
    }
    if (an) {
      const zeile = formular.querySelector('.ausgewaehlt')
      function darstellen() {
        formular.querySelector('.gruppenhinweis').hidden=auswahl.size<2
        zeile.innerHTML = [...auswahl].map(name=>`<button type="button" data-name="${text(name)}" aria-label="${text(name)} entfernen">
          ${bild(name)}<span>${text(name)}</span>${botmarke(name)}${icon('schliessen',13)}</button>`).join('')
        an.placeholder=auswahl.size?'Person hinzufügen':'Mitglied suchen'
        an.setAttribute('aria-label',an.placeholder)
        an.parentElement.hidden=!teamnamen(true).some(name=>name!==profil().name && !auswahl.has(name))
      }
      empfangSchliessen=empfangVerbinden(an,auswahl,name=>{
        auswahl.add(name)
        darstellen()
        merken()
        if (an.parentElement.hidden) schreibansicht.fokussieren(inhalt)
      },merken)
      zeile.onclick=e=>{
        const taste=e.target.closest('button')
        if (!taste) return
        auswahl.delete(taste.dataset.name)
        darstellen()
        merken()
        an.focus()
      }
      darstellen()
      if (auswahl.size && !an.value) fokusBeiEinstieg(inhalt)
    }
    empfangZeigen()
    formular.oninput = e => {
      if (e.target===inhalt || e.target===an) merken()
    }
    inhalt.onkeydown = e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
        e.preventDefault()
        formular.requestSubmit()
      }
    }
    formular.onsubmit = e => {
      e.preventDefault()
      e.stopPropagation()
      const umfrage=umfrageanhaenge.holen(formular)
      if (key !== schluessel(ziel) || nurBot(empfangende()) || (!inhalt.value.trim() && !umfrage) || !umfrageanhaenge.pruefen(formular)) return
      if (an?.value.trim()) {
        an.focus()
        return hinweis('Wähle einen Namen aus oder leere das Suchfeld.')
      }
      const namen = an ? [...auswahl] : gespraeche().find(g=>g.ziel===ziel)?.an
      if (!namen?.length) return hinweis('Bitte wähle mindestens ein Mitglied aus.')
      if (!namen.every(mitgliedskonto)) return hinweis('Eine Person ist nicht mehr aktiv. Bitte prüfe die Auswahl.')
      const m = {id:neuId(),von:profil().name,an:namen.length===1?namen[0]:namen,
        inhalt:inhalt.value.trimEnd() || umfrage.titel,zeit:Date.now(),gelesen:[],...umfrage && {umfrage}}
      umfrageanhaenge.entfernen(formular)
      daten.nachrichten.push(m)
      nachrichtentwuerfe.delete(key)
      sichern()
      if (an) ersetzeSeite(gespraeche().find(g=>g.verlauf.includes(m)).ziel)
      else zeichnen()
      schreibansicht.fokussieren($('#direktnachricht textarea'))
    }
  }

  function aktion(name,wert) {
    switch (name) {
      case 'team-neu': navigieren(seite==='teams' && !id?'teams/neu?aus=teams':'teams/neu'); break
      case 'team-bearbeiten': navigieren(mitEinstieg('teams/' + wert + '/bearbeiten')); break
      case 'team-abbrechen':
        teamentwuerfe.delete(schluessel(wert))
        ersetzeSeite(wert === 'neu' ? einstieg() || 'teams' : mitEinstieg('teams/' + wert))
        break
      case 'nachricht-abbrechen':
        umfrageanhaenge.entfernen($('#direktnachricht'))
        nachrichtentwuerfe.delete(schluessel('nachrichten/neu'))
        ersetzeSeite('nachrichten')
        break
      default: return false
    }
    return true
  }
  const hatEntwurf=()=>teamentwuerfe.size>0 || [...nachrichtentwuerfe.values()].some(e=>e.an.length || e.inhalt || e.suche)
  return {hatEntwurf,initialisieren,gelesen,teams,mitglieder,mitgliedersortierungZuruecksetzen,nachrichten,aktion,ungelesen,lesestand,nachher,direkt,gespraeche,mitglied,profilvorschau,diskussionsbots,bothinweis,bothinweisZeigen,botsMoeglich}
})()
