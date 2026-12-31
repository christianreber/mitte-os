// Teams and personal conversations in MITTE OS.
const shared = (() => {
  const teamDrafts = new Map()
  const messageDrafts = new Map()
  const accessKey = target => JSON.stringify([profile().name,target])
  const {direkt: direct} = messageRules
  const mayEdit = team => profile().verwaltung || team.mitglieder.includes(profile().name)
  const projectList = team => data.projekte.filter(p => p.team === team.id)

  function initialize() {
    const [lea, jonas, sara, david, paul] = people.map(p => p[1])
    data.teams ??= [
      {id:'produkt', name:'Produkt', mitglieder:[lea, paul, jonas]},
      {id:'technik', name:'Technik', mitglieder:[jonas, david, lea]},
      {id:'forschung', name:'Forschung', mitglieder:[sara, paul, lea]}
    ]
    data.nachrichten ??= []
  }

  function teamEditor(team) {
    const template = teamDrafts.get(accessKey(team?.id || 'neu')) || team
    const selection = template?.mitglieder || [profile().name]
    return `<form id="team-editor" class="objekt-editor" data-id="${team?.id || 'neu'}" aria-label="${team ? 'Team bearbeiten' : 'Neues Team'}">
      <input class="objekttitel" name="titel" aria-label="Teamname" placeholder="Teamname" required data-grenze="48" autocomplete="off" value="${text(template?.name || '')}">
      <fieldset class="teamwahl"><legend>Mitglieder</legend>
        ${teamNames().map(name => `<label><input type="checkbox" name="mitglied" value="${text(name)}" ${selection.includes(name)?'checked':''}>${image(name)}${text(name)}</label>`).join('')}
      </fieldset>
      <div class="aktionen">
        ${buttonElement('team-abbrechen','Abbrechen',team?.id || 'neu','weiter')}
        <button type="submit" class="primaer">${team ? 'Speichern' : 'Team erstellen'}</button>
      </div>
    </form>`
  }

  function teamInput(form) {
    const id = form.dataset.id
    const key = accessKey(id)
    const team = data.teams.find(t => t.id === id)
    const state = teamDrafts.get(key)?.stand || JSON.stringify(team)
    const title = form.elements.titel
    const values = () => ({
      name:title.value, mitglieder:new FormData(form).getAll('mitglied'), stand: state
    })
    form.oninput = () => teamDrafts.set(key, values())
    form.onkeydown = e => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key.toLowerCase() === 's') && !e.isComposing) {
        e.preventDefault()
        form.requestSubmit()
      }
    }
    form.onsubmit = e => {
      e.preventDefault()
      e.stopPropagation()
      if (key !== accessKey(id)) return
      if (team && !mayEdit(team)) return notice('Du kannst dieses Team nicht mehr bearbeiten.')
      if (JSON.stringify(team) !== state) return notice('Das Team wurde geändert. Verwirf den Entwurf über „Abbrechen“ und öffne das Team erneut.')
      const name = title.value.trim()
      if (!name) return title.focus()
      const members = values().mitglieder.filter(n => teamNames().includes(n))
      if (!members.length) return notice('Bitte wähle mindestens ein Mitglied aus.')
      if (data.teams.some(t => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) {
        title.focus()
        return notice('Diesen Teamnamen gibt es schon.')
      }
      if (!profile().verwaltung && !team && !members.includes(profile().name)) {
        return notice('Wähle auch dich selbst aus, damit du das neue Team verwalten kannst.')
      }
      const current = team || {id:newId()}
      Object.assign(current, {name, mitglieder: members})
      if (!team) data.teams.push(current)
      teamDrafts.delete(key)
      backUp()
      replacePage(withOnboarding('teams/' + current.id))
    }
    focusOnOnboarding(title)
  }

  const member = number => data.konten.find(k => k.status === 'aktiv' && k.konto && String(k.konto) === number)
  const editProfile = (content, style) => `<a class="${style}" href="/os/konto/profil?aus=mitglieder" aria-label="Mein Profil bearbeiten" title="Mein Profil bearbeiten">${content}</a>`
  const teamlinks = name => data.teams.filter(t => t.mitglieder.includes(name))
    .map(t => `<a href="/os/teams/${text(t.id)}?aus=mitglieder">${text(t.name)}</a>`).join(' · ')

  const karmaDisplay = number => `<span class="karma" title="Punkte aus Stimmen anderer Mitglieder für Diskussionen und Antworten sowie aus gemergten Pull Requests">${icon('hoch',15)}${score(number)}</span>`
  const prShare = ({prKarma: pr}) => pr ? ` <span class="leise">davon ${pr.punkte} aus ${pr.anzahl===1?'einem gemergten Pull Request':pr.anzahl+' gemergten Pull Requests'}</span>` : ''

  function profilePreview(e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
    const link=e.target.closest('.urheber a.profilverweis, .beitragskopf a.profilverweis, .nachricht a.profilverweis')
    const account=link && member(link.pathname.split('/').pop())
    if (!account) return false
    e.preventDefault()
    const view=document.createElement('dialog')
    view.className='profilvorschau'
    view.setAttribute('aria-labelledby','profilname')
    view.innerHTML=`<button type="button" aria-label="Profilvorschau schließen" autofocus>${icon('schliessen',18)}</button>
      <h2 class="zeile mitgliedsname" id="profilname">${image(account.name)}<span>${text(account.name)}</span>${botMark(account.name)}</h2>
      <p>${(account.bot?['Automatisches Konto']:[account.verwaltung?'Admin':'Mitglied',text(account.ort||''),karmaDisplay(karma(account.name))]).filter(Boolean).join(' · ')}</p>
      ${account.beitrag?`<p class="unterstuetzung">${text(account.beitrag)}</p>`:''}
      <a class="textlink" href="${text(link.pathname)}">Vollständiges Profil öffnen →</a>`
    view.onclick=event=>{
      const r=view.getBoundingClientRect()
      const outside=event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom
      if (event.target.closest('button, a') || outside) view.close()
    }
    view.onclose=()=>view.remove()
    document.body.append(view)
    view.showModal()
    return true
  }

  const botReady = account => profile().botsBereit?.includes(account) ?? true
  function botProfile(account) {
    const details = [['Rolle','Bot'],['Aufgabe',account.beitrag ? posts.withLinks(account.beitrag) : ''],
      ['Daten','In Gruppengesprächen und Diskussionen: Sobald jemand den Bot erwähnt, gehen der gesamte Verlauf dieses Gesprächs oder dieser Diskussion und alle neuen Beiträge darin an Devin. Andere Gespräche und Diskussionen gehören nicht dazu.'],
      ['Stand',botReady(account.konto) ? 'Eingerichtet' : 'Noch nicht eingerichtet']].filter(([,value]) => value)
    return header(`<span class="zeile mitgliedsname">${image(account.name)}<span>${text(account.name)}</span>${botBadge}</span>`) +
      `<dl class="profilangaben">${details.map(([title,value]) => `<div><dt>${title}</dt><dd>${value}</dd></div>`).join('')}</dl>`
  }

  // A session belongs to exactly this set of people. The status arrives with the normal sync.
  const botStatus = {wartet:'Wird gestartet …',arbeitet:'Arbeitet …',rueckfrage:'Wartet auf eure Antwort',pausiert:'Pausiert',
    fertig:'Fertig',fehler:'Fehler',beendet:'Liest nicht mehr mit'}
  function botSessions(g) {
    const circle = [profile().name,...g.an].map(name=>data.konten.find(k=>k.name===name)?.konto).sort((a,b)=>a-b).join()
    return (profile().botsitzungen||[]).filter(s=>s.kreis?.join()===circle)
  }
  const botBar = g => botBars(botSessions(g),'Nachrichten')
  const discussionBots = id => botBars((profile().botsitzungen||[]).filter(s=>s.diskussion===id),'Beiträge')
  function botBars(sessions,kind) {
    return sessions.map(s=>{
      const account = data.konten.find(k=>k.konto===s.bot)
      if (!account) return ''
      const running = s.aktiv && ['wartet','arbeitet'].includes(s.status)
      const reference = (address,title) => /^https:\/\//.test(address) ? `<a class="textlink" href="${text(address)}" target="_blank" rel="noopener noreferrer">${title}</a>` : ''
      const links = [reference(s.adresse,'Devin-Sitzung'),...(s.links||[]).map((l,i)=>reference(l,'Pull Request'+(s.links.length>1?' '+(i+1):'')))].filter(Boolean)
      return `<div class="botleiste" role="status" data-status="${text(s.status)}">
        <span class="zeile"><strong>${text(account.name)}</strong>${botBadge}<span class="botstatus">${running?'<span class="botpuls" aria-hidden="true"><i></i><i></i><i></i></span>':''}${text(botStatus[s.status]||'')}</span></span>
        ${links.length?`<span class="zeile">${links.join('')}</span>`:''}
        ${s.aktiv?`<small>Neue ${kind} hier gehen auch an Devin. „@${text(account.name)} stopp“ beendet das.</small>`:''}
      </div>`
    }).join('')
  }
  const onlyBot = names => names.length===1 && !!memberAccount(names[0])?.bot
  // The mention search does not offer bots in direct messages.
  const botsPossible = () => page!=='nachrichten' || !conversations().some(g=>g.ziel===route() && !g.start)
  // Before sending it is clear who receives the text. Also for references and names typed by hand.
  function botNotice(content,names,discussion=false) {
    const bots = data.konten.filter(k=>k.bot && k.status==='aktiv')
    const lower = content.toLowerCase()
    const meant = bots.filter(k=>names.length===1 && names[0]===k.name || lower.includes('@'+k.name.toLowerCase()))
    if (!meant.length) return ''
    const name = meant.map(k=>k.name).join(' und ')
    if (!discussion && names.length<2) return (onlyBot(names)?'Füge mindestens eine weitere Person hinzu. ':'')+name+' arbeitet nur in Gruppengesprächen und Diskussionen. Es geht nichts an Devin.'
    if (meant.every(k=>!botReady(k.konto))) return name+' ist noch nicht eingerichtet. Es wird nichts an Devin übertragen.'
    if (discussion) return 'Beim Senden gehen die ganze Diskussion mit allen Namen und alle neuen Beiträge an Devin, einen externen KI-Dienst. Die Antworten und den Link zur Sitzung sehen alle Mitglieder.'
    return 'Beim Senden gehen der gesamte bisherige Verlauf dieses Gesprächs mit allen Namen und alle neuen Nachrichten an Devin, einen externen KI-Dienst.'
  }
  function showBotNotice(form,content) {
    const line = form.querySelector('.bothinweis'), fresh = botNotice(content,[],true)
    if (line && line.textContent!==fresh) line.textContent = fresh
  }

  function memberProfile(account) {
    if (account.bot) return botProfile(account)
    const details = [['Rolle', account.verwaltung ? 'Admin' : 'Mitglied'], ['Karma', karmaDisplay(karma(account.name)) + prShare(account)], ['Ort', text(account.ort || '')],
      ['Teams', teamlinks(account.name)], ['Unterstützung', account.beitrag ? posts.withLinks(account.beitrag) : '']].filter(([,value]) => value)
    const list = entries => `<dl class="profilangaben">${entries.map(([title,value]) => `<div><dt>${title}</dt><dd>${value}</dd></div>`).join('')}</dl>`
    const introduction=questions.filter(f=>f.vorstellung && f.person===account.name).sort((a,b)=>b.zeit-a.zeit)[0]
    if (introduction) details.push(['Vorstellung',`<a class="textlink" href="/os/frage/${introduction.id}/vorstellungen">${text(introduction.titel)}</a>`])
    details.push(['Erstellt',`<a class="textlink" href="/os/fragen/erstellt/${account.konto}">Diskussionen</a> · <a class="textlink" href="/os/aufgaben/erstellt/${account.konto}">Aufgaben</a>`])
    const contact = contactList(account.kontakt)
    const [profileId,profileRevision]=profile().meldeprofile?.[account.konto]??[]
    const action = account.konto === profile().id
      ? editProfile(icon('stift',16) + 'Mein Profil bearbeiten', 'zeile sekundaer')
      : `<div class="zeile">${toastRegion.flag('profil',profileId,account.name,0,profileRevision)}${calls.taste(account.konto,account.name)}<a class="zeile sekundaer" href="/os/${direct(account.name)}">${icon('post',16)}Nachricht schreiben</a></div>`
    return header(`<span class="zeile mitgliedsname">${image(account.name)}<span>${text(account.name)}</span></span>`, action) +
      list(details) + (contact.length ? section('Kontakt und Links') + list(contact) : '')
  }

  const alphabet=new Intl.Collator('de',{sensitivity:'accent',numeric:true})
  const defaultSorting={spalte:'Name',richtung:1}
  let view
  function resetMemberSorting() {
    if (view) Object.assign(view,defaultSorting)
  }

  function columnHeader(title) {
    return `<th scope="col"><button type="button" data-sortieren="${title}" title="Nach ${title} sortieren">${title}${icon('hoch',15)}</button></th>`
  }

  function personList(names, association) {
    const columns = ['Rolle', 'Karma', 'Ort']
    const state = karmaState()
    if (association) columns.push('Teams', 'Unterstützung (optional)')
    const accounts = new Map(data.konten.filter(k=>k.status==='aktiv').map(k=>[k.name,k]))
    const withMail = names.some(name => (association || name !== profile().name) && accounts.has(name))
    const lines = names.map(name => {
      const me = name === profile().name
      const account = accounts.get(name)
      const role = account?.bot ? 'Bot' : account?.verwaltung ? 'Admin' : 'Mitglied'
      const points = state.get(name) || 0
      const fields = [role, account?.bot ? '–' : karmaDisplay(points), text(account?.ort || '–')]
      if (association) {
        fields.push(account?.bot ? '–' : teamlinks(name) || '<span class="leise">Kein Team</span>', account?.beitrag ? posts.withLinks(account.beitrag) : '–')
      }
      const display = text(name) + (me ? ' <span class="leise">(du)</span>' : '')
      const write = !account || account.bot ? '' : me ? (association ? editProfile(icon('stift',16),'schreiben') : '') : `<a class="schreiben" href="/os/${direct(name)}" aria-label="Nachricht an ${text(name)}" title="Nachricht an ${text(name)}">${icon('post',16)}</a>`
      const values = association ? ` data-leseziel="${text(name)}" data-ort="${text(account?.ort||'')}" data-rolle="${role}" data-karma="${points}"` : ''
      return `<tr class="personenreihe"${values}>
        <th scope="row"><div class="zeile">${profileReference(name,display,account)}
          <button type="button" class="angaben" aria-label="Alle Angaben zu ${text(name)}" title="Alle Angaben zu ${text(name)}" aria-expanded="false" hidden>${icon('unten',16)}</button>
        </div></th>
        ${fields.map((value,i) => `<td><span class="feldname" aria-hidden="true">${columns[i]}</span><div>${value}</div></td>`).join('')}
        ${withMail ? `<td class="postspalte">${write}</td>` : ''}
      </tr>`
    }).join('')
    return `<table class="mitgliederliste${association ? ' mit-teams' : ''}" aria-label="Mitglieder">
      <thead><tr>${['Name',...columns].map((title,i) => association && i<4 ? columnHeader(title) : `<th scope="col">${title}</th>`).join('')}
        ${withMail ? `<th scope="col" class="postspalte"><span class="nur-vorlesen">${association ? 'Aktion' : 'Nachricht'}</span></th>` : ''}
      </tr></thead>
      <tbody>${lines}</tbody>
    </table>`
  }

  function invite() {
    if (profile().testbetrieb && !profile().terminversand) return accountContent('Mitglied einladen',
      '<p>Die Testversion versendet keine E-Mails. <a class="quelle" href="https://mitte.de/os/mitglieder/einladen">Auf mitte.de einladen</a></p>')
    const preview='<a class="quelle" href="/api/einladung" target="_blank" rel="noopener">Vorschau der E-Mail</a>'
    if (!profile().staging) return accountContent('Mitglied einladen',`
      <p>In der lokalen Version kannst du die Einladung ansehen. Der Versand ist deaktiviert.</p>${preview}`)
    const perMail=`<section class="einladebereich">
      <div class="verteilt"><h2>Per E-Mail einladen</h2>${preview}</div>
      <div class="einladezeile">
        <input type="email" name="mail" aria-label="E-Mail-Adresse" placeholder="name@beispiel.de" required data-grenze="254" autocomplete="off" data-1p-ignore>
        <button type="submit" class="sekundaer">Einladung senden</button>
      </div>
      <small>Bitte lade nur Personen ein, die darum gebeten haben.</small>
      <div role="status" id="versandmeldung"></div>
    </section>`
    return accountContent('Mitglied einladen',`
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
        ${profile().produktiverVersand?'':'<p>Zurzeit können nur freigegebene Testadressen Bestätigungscodes empfangen.</p>'}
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
        <h2>${profile().verwaltung?'Wer hat wen eingeladen?':'Von dir eingeladen'}</h2>
        <div id="eingeladene" aria-live="polite"></div>
      </section>
      <a class="weiter" href="/os/mitglieder">Zurück zu den Mitgliedern</a>`,async fields=>{
      const form=$('#konto-formular')
      const button=form.querySelector('button[type=submit]')
      if (button.disabled) return
      const status=$('#versandmeldung')
      const mail=fields.get('mail').trim()
      button.disabled=form.elements.mail.disabled=true
      status.textContent='Einladung wird gesendet …'
      try {
        const reply=await fetch('/api/einladung',{method:'POST',headers:{'X-Mitte-Profil':String(profile().id)},body:new URLSearchParams({mail})})
        if (reply.status===401) return toHomePage()
        if (reply.status===204) {
          status.textContent=profile().verwaltung?'Einladung an '+mail+' verschickt.':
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
        })[reply.status] || 'Versand fehlgeschlagen. Bitte versuche es später erneut.'
      } catch {
        status.textContent='Der Versand konnte nicht bestätigt werden. Bitte prüfe deine Verbindung.'
      } finally {
        button.disabled=form.elements.mail.disabled=false
      }
    })
  }

  function connectLink(area) {
    const field=area.querySelector('input')
    const copy=$('#kopieren'), renew=$('#erneuern'), confirm=$('#bestaetigen')
    const change=$('#linkwechsel'), load=$('#linkladen'), statusMessage=$('#linkmeldung')
    const list=$('#eingeladene')
    const account=profile()
    function confirmation(show) {
      change.hidden=!show
      renew.setAttribute('aria-expanded',String(show))
      if (show) $('#behalten').focus()
      else renew.focus()
    }
    async function retrieve(replace=false) {
      const body=new URLSearchParams()
      if (replace) body.set('ersetzen',new URL(field.value).hash.slice(1))
      load.hidden=copy.disabled=renew.disabled=true
      statusMessage.textContent=replace?'Link wird erneuert …':''
      field.value=''
      try {
        const reply=await fetch('/api/einladungslink',{method:'POST',headers:{'X-Mitte-Profil':String(account.id)},body})
        if (!area.isConnected) return
        if (reply.status===401) return toHomePage()
        if (!reply.ok) throw new Error()
        const {link,einladungen: invitations}=await reply.json()
        field.value=link
        copy.disabled=renew.disabled=false
        list.innerHTML=invitations.length?`<ul>${invitations.map(e=>`<li>
          <span class="zeile">${image(e.name)}${text(e.name)}</span>
          ${account.verwaltung?`<span class="leise">Eingeladen von ${e.von===account.name?'dir':text(e.von)}</span>`:''}
        </li>`).join('')}</ul>`:'<p class="leise">Noch niemand beigetreten.</p>'
        if (replace) {
          statusMessage.textContent='Dein neuer Link ist bereit. Der alte ist ungültig.'
          copy.focus()
        }
      } catch {
        field.placeholder='Link nicht verfügbar'
        statusMessage.textContent='Der aktuelle Link konnte nicht geladen werden.'
        load.hidden=false
      }
    }
    field.onclick=()=>field.select()
    copy.onclick=async()=>{
      try {
        await navigator.clipboard.writeText(field.value)
        statusMessage.textContent='Link kopiert.'
      } catch {
        field.focus()
        field.select()
        statusMessage.textContent='Bitte kopiere den markierten Link manuell.'
      }
    }
    renew.onclick=()=>confirmation(change.hidden)
    $('#behalten').onclick=()=>confirmation(false)
    confirm.onclick=()=>{confirmation(false); void retrieve(true)}
    load.onclick=()=>retrieve()
    void retrieve()
  }

  function members() {
    if (id==='einladen') return invite()
    if (id==='bewerbungen') return applications.seite(tabBar)
    if (member(id)) return memberProfile(member(id))
    const actions = `<div class="zeile">
      ${profile().verwaltung && !profile().testbetrieb?button('konto-mitglieder','einstellungen','Mitglieder verwalten'):''}
      ${applications.verfuegbar()?'<a class="zeile sekundaer" href="/os/mitglieder/bewerbungen">Bewerbungen</a>':''}
      <a class="zeile primaer" href="/os/mitglieder/einladen">${icon('plus',16)}Einladen</a>
    </div>`
    if (!view || view.konto!==profile().id) view={konto:profile().id,suche:'',...defaultSorting}
    const search=`<form id="mitgliedersuche" role="search" aria-label="Mitglieder">
      <div>${icon('suche',17)}<input type="search" name="begriff" aria-label="Name oder Ort" placeholder="Name oder Ort suchen …"
        autocomplete="off" spellcheck="false" value="${text(view.suche)}"></div>
      <span role="status" class="leise"></span>
    </form>`
    return header('Mitglieder', actions) + search + personList(teamNames(true), true) +
      '<p class="leer" id="keine-mitglieder" hidden>Keine Mitglieder gefunden. Versuche einen anderen Namen oder Ort.</p>'
  }

  function teams(id, tabBar) {
    const team = data.teams.find(t => t.id === id)
    if (id === 'neu' || (team && tabBar === 'bearbeiten' && mayEdit(team))) return teamEditor(team)
    if (!team) {
      return header('Teams', buttonElement('team-neu', icon('plus',16) + ' Neues Team', '', 'primaer')) +
        `<div class="liste">${data.teams.map(t => {
          const count = projectList(t).length
          const images = t.mitglieder.slice(0,5).map(image).join('')
          return `<a class="reihe" href="/os/teams/${t.id}?aus=teams">
            ${teamImage(t)}
            <span class="beschreibung"><strong>${text(t.name)}</strong>
              <small>${t.mitglieder.length} ${t.mitglieder.length === 1 ? 'Mitglied' : 'Mitglieder'} · ${count} ${count === 1 ? 'Projekt' : 'Projekte'}</small>
            </span>
            <span class="teamfotos">${images}</span>${icon('rechts',16)}
          </a>`
        }).join('')}</div>`
    }
    const edit = mayEdit(team) ? button('team-bearbeiten','stift','Team bearbeiten',team.id) : ''
    const projects = projectList(team).map(p => `<a class="reihe" href="/os/projekt/${p.id}?aus=teams/${team.id}">
      ${sign(p)}<span class="beschreibung">${text(p.titel)}</span><span class="zeile leise">${stateIcon(p.phase)}${phaseTitle[p.phase]}</span>${icon('rechts',16)}
    </a>`).join('')
    return header(text(team.name), toastRegion.gruppe(edit,toastRegion.flag('teams',team.id))) +
      section('Mitglieder') + personList(team.mitglieder, false) +
      section('Projekte') + `<div class="liste">${projects || '<p class="leer">Noch keine Projekte zugeordnet.</p>'}</div>`
  }

  function conversations() {
    return messageRules.gespraeche(profile(), data.nachrichten, teamNames(true), route())
  }
  function openTopic() {
    if (document.hidden || typeof page !== 'string') return
    if (!['aufgabe','frage','entscheidung','projekt','wissen','feedback'].includes(page) || !id || id==='neu') return
    if (tabBar==='bearbeiten' || (page==='wissen' && tabBar && tabBar!=='kommentare')) return
    return page + '/' + id
  }
  function readState() {
    return messageRules.lesestand(profile(), conversations(), document.hidden ? undefined : route(), profile().hinweise, openTopic())
  }
  function unread() {
    return readState().post.length
  }

  function mailbox(list) {
    const lastTime = g => g.verlauf.at(-1).zeit
    const rows = list.filter(g => g.verlauf.length)
      .sort((a,b) => lastTime(b) - lastTime(a))
      .map(g => {
        const m = g.verlauf.at(-1)
        const from = m.anruf ? '' : m.von === profile().name ? 'Du · ' : g.start ? m.von+' · ' : ''
        const images = g.start ? `<span class="teamfotos" role="img" aria-label="Gruppenchat">${g.an.slice(0,2).map(image).join('')}</span>` : image(g.name)
        const short = m.anruf ? callText(m) : posts.kurz(m.inhalt)
        return `<a class="reihe gespraech" href="/os/${g.ziel}">
          ${images}
          <span class="beschreibung"><strong>${text(g.name)}${g.start?'':botMark(g.name)}</strong>
            <small>${text(from + (short.length > 180 ? short.slice(0,180) + '…' : short))}</small>
          </span>
          ${g.neu.length ? `<span class="ungelesen" aria-label="${g.neu.length} ungelesen">${g.neu.length}</span>` : ''}
          <time class="leise">${distance(m.zeit)}</time>
        </a>`
      }).join('')
    return header('Nachrichten', `<a href="/os/nachrichten/neu" class="primaer schreiben-neu">${icon('stift',15)} Neue Nachricht</a>`) +
      `<div class="liste">${rows || '<p class="leer">Du hast noch keine Nachrichten.</p>'}</div>`
  }

  const callText = m => m.von === profile().name ? 'Anruf nicht angenommen' : 'Verpasster Anruf'
  const callback = name => calls.taste(memberAccount(name)?.konto,name).replace('Anrufen</button>','Zurückrufen</button>')
  function message(m) {
    const time = new Date(m.zeit)
    const day = time.toDateString() === new Date().toDateString() ? '' : date(m.zeit) + ' · '
    const clock = time.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})
    return `<div class="nachricht" data-verlauf-zeit="${Number(m.zeit)}" data-nachricht="${text(m.id||'')}">
      <div>
        ${profileReference(m.von,m.von === profile().name ? 'Du' : text(m.von))}${m.bot && !botMark(m.von)?botBadge:''} <time datetime="${time.toISOString()}">${day}${clock}</time>${m.anruf?'':toastRegion.flag('nachrichten',m.id,m.von)}
        ${m.anruf ? `<p class="anrufvermerk">${icon('telefon',15)}${callText(m)}</p>${m.von===profile().name?'':callback(m.von)}` :
          toastRegion.gesperrt('nachrichten',m.id)?toastRegion.stelle('nachrichten',m.id):
          m.umfrage && m.inhalt===m.umfrage.titel?'':posts.lesen(m.inhalt)}
        ${polls.rahmen(m,'nachrichten/'+m.id)}
      </div>
    </div>`
  }

  function showGroup(g) {
    const names = [profile().name,...g.an]
    return `<details class="gruppenmitglieder">
      <summary>${icon('team',16)} Gruppenchat · ${names.length} Mitglieder ${icon('unten',13)}</summary>
      <div>${names.map(name=>{
        const account=memberAccount(name)?.konto
        const person=image(name)+text(name)+botMark(name)+(name===profile().name?' (du)':'')
        return account?`<a href="/os/mitglieder/${account}">${person}</a>`:`<span>${person}</span>`
      }).join('')}</div>
    </details>`
  }

  function messages(id) {
    const list = id==='neu'?[]:conversations()
    const target = 'nachrichten/' + id
    const g = list.find(room => room.ziel === target)
    if (!g && id !== 'neu') return mailbox(list)
    const input = messageDrafts.get(accessKey(target)) || {}
    if (!g && !teamNames(true).some(n=>n!==profile().name)) return header('Neue Nachricht')+'<p class="leer">Sobald ein weiteres Mitglied dabei ist, kannst du ihm hier schreiben.</p>'
    const to = g ? '' : `<div class="empfaenger">
      <label for="empfang">An</label>
      <div class="empfangswahl">
        <div class="ausgewaehlt" aria-live="polite"></div>
        <div class="empfangssuche">
          ${icon('suche',16)}
          <input id="empfang" name="an" type="search" role="combobox" autocomplete="off" spellcheck="false"
            autocapitalize="off" data-1p-ignore aria-autocomplete="list" aria-expanded="false"
            aria-controls="empfangsliste" value="${text(input.suche||'')}">
          <div id="empfangsliste" role="listbox" aria-label="Passende Mitglieder" popover="manual" hidden></div>
        </div>
        <span class="empfangshinweis">Wähle einen Namen aus oder leere das Suchfeld.</span>
      </div>
    </div><div class="gruppenhinweis" hidden>Im Gruppenchat sehen alle ausgewählten Personen die Antworten.</div>`
    const send = `<button type="submit" class="primaer" aria-label="Senden" title="Senden (⌘ oder Strg + Eingabe)" ${input.inhalt?.trim() && (g || input.an?.length && !input.suche?.trim())?'':'disabled'}>${icon('hoch',17)}</button>`
    return header(g ? text(g.name)+(g.start?'':botMark(g.name)) : 'Neue Nachricht', g ? (g.start ? '' : calls.taste(memberAccount(g.name)?.konto,g.name)) : buttonElement('nachricht-abbrechen','Abbrechen','','weiter')) +
      `<div class="unterhaltung">
        ${g?.start ? showGroup(g) : ''}
        ${g ? `<div id="nachrichtenverlauf" role="log" aria-label="Verlauf" tabindex="0">${g.verlauf.map(message).join('') || '<p class="leer">Schreibe die erste Nachricht.</p>'}${events.verlauf('chat',g.verlauf.find(m=>m.id)?.id)}</div>` : ''}
        ${g ? botBar(g) : ''}
        <form id="direktnachricht" data-ziel="${target}">
          ${to}${posts.editor({bezeichnung:g ? 'Nachricht an '+g.name : 'Nachricht',platzhalter:'Nachricht schreiben …',wert:input.inhalt,pflicht:true,senden: send})}
          <small class="bothinweis" role="status"></small>
        </form>
        <small>${profile().testbetrieb && !profile().terminversand?'Die Beteiligten sehen die Nachricht auch auf mitte.de. Es wird keine E-Mail verschickt.':profile().staging?'Die Beteiligten können eine E-Mail mit Textvorschau erhalten.':'Lokaler Test'} Bitte keine vertraulichen Inhalte senden.</small>
      </div>`
  }

  function read() {
    if (document.hidden || !$('#nachrichtenverlauf')) return
    const g = conversations().find(g=>g.ziel===route())
    if (!g?.neu.length) return
    if (g.start) {
      void savePersonal({art:'gruppe',start:g.start,anzahl:g.eingang})
      return
    }
    g.neu.forEach(m => m.gelesen.push(profile().name))
    backUp()
    bar()
  }
  document.addEventListener('visibilitychange', read)

  function focusOnOnboarding(field) {
    queueMicrotask(() => {
      if (field.isConnected && [document.body,mainPart].includes(document.activeElement)) writingView.focus(field,{preventScroll:true})
    })
  }

  // Search works only with the visible names and places. Profiles and photos are preserved when sorting.
  function connectDirectory(list,adjust) {
    const form=$('#mitgliedersuche')
    const field=form.elements.begriff
    const status=form.querySelector('[role=status]')
    const heads=list.querySelectorAll('[data-sortieren]')
    const body=list.tBodies[0]
    const people=[...body.rows].map(line=>{
      const {leseziel:name,ort: place,rolle: role,karma}=line.dataset
      return {zeile: line,name,ort: place,rolle: role,karma:Number(karma),woerter:searchWords(name+' '+place)}
    })
    function search() {
      view.suche=field.value
      const parts=searchForm(field.value).split(/[\s-]+/).filter(Boolean)
      const match=parts.length?people.filter(p=>parts.every(t=>p.woerter.some(w=>w.includes(t)))):people
      body.replaceChildren(...match.map(p=>p.zeile))
      status.textContent=parts.length?`${match.length} von ${people.length}`:
        people.length===1?'1 Mitglied':people.length+' Mitglieder'
      $('#keine-mitglieder').hidden=match.length>0
      adjust()
    }
    function listStart() {
      // With a fixed search, show the first match directly below the columns.
      const offset=list.getBoundingClientRect().top-form.getBoundingClientRect().bottom
      if (offset<0) mainPart.scrollTop+=offset
    }
    function sort() {
      const {spalte: column,richtung: direction}=view
      for (const button of heads) {
        const header=button.closest('th')
        if (button.dataset.sortieren===column) header.setAttribute('aria-sort',direction===1?'ascending':'descending')
        else header.removeAttribute('aria-sort')
      }
      people.sort((a,b)=>{
        const name=alphabet.compare(a.name,b.name)
        if (column==='Name') return direction*name
        if (column==='Ort' && (!a.ort || !b.ort)) return Number(!a.ort)-Number(!b.ort) || name
        if (column==='Karma') return direction*(a.karma-b.karma) || name
        if (column==='Rolle') return direction*alphabet.compare(a.rolle,b.rolle) || name
        return direction*alphabet.compare(a.ort,b.ort) || name
      })
      search()
    }
    for (const button of heads) button.onclick=()=>{
      const column=button.dataset.sortieren
      view.richtung=view.spalte===column?-view.richtung:column==='Karma'?-1:1
      view.spalte=column
      listStart()
      sort()
    }
    function input() {
      listStart()
      search()
    }
    field.oninput=input
    field.onkeydown=e=>{
      if (e.key!=='Escape' || e.isComposing || !field.value) return
      e.preventDefault()
      field.value=''
      input()
    }
    sort()
  }

  // Offer a toggle for the full row only when space is short.
  let listObserver
  function connectMembers(list) {
    const lines = [...list.tBodies[0].rows].map(line => {
      const toggle = line.querySelector('.angaben')
      toggle.onclick = () => { toggle.ariaExpanded = String(toggle.ariaExpanded !== 'true') }
      return {zeile: line,schalter: toggle, felder:[...line.querySelectorAll('.anzeigename, td>div')]}
    })
    function adjust() {
      const width = list.clientWidth
      const fresh=lines.filter(z=>z.zeile.isConnected && z.breite!==width)
      if (!fresh.length) return
      list.classList.add('messen')
      const long = fresh.map(({felder: fields}) => fields.some(field => field.scrollWidth > field.clientWidth))
      list.classList.remove('messen')
      fresh.forEach((z,i) => {
        z.breite=width
        const {schalter: toggle}=z
        toggle.hidden = !long[i]
        if (!long[i]) toggle.ariaExpanded = 'false'
      })
    }
    if (list.classList.contains('mit-teams')) connectDirectory(list,adjust)
    else adjust()
    listObserver = new ResizeObserver(adjust)
    listObserver.observe(list)
  }

  let closeReceiver
  function afterwards() {
    closeReceiver?.()
    closeReceiver=null
    listObserver?.disconnect()
    listObserver = null
    const invitation=$('#einladungslink')
    if (invitation) return connectLink(invitation)
    if (page==='mitglieder' && id==='bewerbungen') return applications.nachher()
    const list = $('.mitgliederliste')
    if (list) return connectMembers(list)
    const team = $('#team-editor')
    if (team) return teamInput(team)
    const form = $('#direktnachricht')
    if (!form) return
    const target = form.dataset.ziel
    const key = accessKey(target)
    const {an: to,inhalt: content} = form.elements
    const history = $('#nachrichtenverlauf')
    if (history) {
      // Lazily loaded images shift the end. Someone who has scrolled up keeps reading
      // undisturbed.
      let end = 0
      function showEnd() {
        if (history.scrollTop < end - 1) return
        history.scrollTop = history.scrollHeight
        end = history.scrollTop
      }
      showEnd()
      history.addEventListener('load', showEnd, true)
      history.addEventListener('umfragengroesse',showEnd)
      read()
    }
    const selection = new Set(messageDrafts.get(key)?.an || [])
    const botLine = form.querySelector('.bothinweis')
    const receivers = () => to ? [...selection] : conversations().find(g=>g.ziel===target)?.an || []
    function showNotice() {
      const fresh = botNotice(content.value, receivers())
      if (botLine.textContent!==fresh) botLine.textContent = fresh
    }
    function remember() {
      showNotice()
      messageDrafts.set(key, {an:[...selection],inhalt:content.value,suche:to?.value})
      form.querySelector('[type=submit]').disabled = (!content.value.trim() && !pollAttachments.holen(form)) || (to && (!selection.size || !!to.value.trim())) || onlyBot(receivers())
    }
    if (to) {
      const line = form.querySelector('.ausgewaehlt')
      function render() {
        form.querySelector('.gruppenhinweis').hidden=selection.size<2
        line.innerHTML = [...selection].map(name=>`<button type="button" data-name="${text(name)}" aria-label="${text(name)} entfernen">
          ${image(name)}<span>${text(name)}</span>${botMark(name)}${icon('schliessen',13)}</button>`).join('')
        to.placeholder=selection.size?'Person hinzufügen':'Mitglied suchen'
        to.setAttribute('aria-label',to.placeholder)
        to.parentElement.hidden=!teamNames(true).some(name=>name!==profile().name && !selection.has(name))
      }
      closeReceiver=connectReceiver(to,selection,name=>{
        selection.add(name)
        render()
        remember()
        if (to.parentElement.hidden) writingView.focus(content)
      },remember)
      line.onclick=e=>{
        const button=e.target.closest('button')
        if (!button) return
        selection.delete(button.dataset.name)
        render()
        remember()
        to.focus()
      }
      render()
      if (selection.size && !to.value) focusOnOnboarding(content)
    }
    showNotice()
    form.oninput = e => {
      if (e.target===content || e.target===to) remember()
    }
    content.onkeydown = e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
        e.preventDefault()
        form.requestSubmit()
      }
    }
    form.onsubmit = e => {
      e.preventDefault()
      e.stopPropagation()
      const poll=pollAttachments.holen(form)
      if (key !== accessKey(target) || onlyBot(receivers()) || (!content.value.trim() && !poll) || !pollAttachments.pruefen(form)) return
      if (to?.value.trim()) {
        to.focus()
        return notice('Wähle einen Namen aus oder leere das Suchfeld.')
      }
      const names = to ? [...selection] : conversations().find(g=>g.ziel===target)?.an
      if (!names?.length) return notice('Bitte wähle mindestens ein Mitglied aus.')
      if (!names.every(memberAccount)) return notice('Eine Person ist nicht mehr aktiv. Bitte prüfe die Auswahl.')
      const m = {id:newId(),von:profile().name,an:names.length===1?names[0]:names,
        inhalt:content.value.trimEnd() || poll.titel,zeit:Date.now(),gelesen:[],...poll && {umfrage: poll}}
      pollAttachments.entfernen(form)
      data.nachrichten.push(m)
      messageDrafts.delete(key)
      backUp()
      if (to) replacePage(conversations().find(g=>g.verlauf.includes(m)).ziel)
      else draw()
      writingView.focus($('#direktnachricht textarea'))
    }
  }

  function action(name,value) {
    switch (name) {
      case 'team-neu': navigate(page==='teams' && !id?'teams/neu?aus=teams':'teams/neu'); break
      case 'team-bearbeiten': navigate(withOnboarding('teams/' + value + '/bearbeiten')); break
      case 'team-abbrechen':
        teamDrafts.delete(accessKey(value))
        replacePage(value === 'neu' ? onboarding() || 'teams' : withOnboarding('teams/' + value))
        break
      case 'nachricht-abbrechen':
        pollAttachments.entfernen($('#direktnachricht'))
        messageDrafts.delete(accessKey('nachrichten/neu'))
        replacePage('nachrichten')
        break
      default: return false
    }
    return true
  }
  const hasDraft=()=>teamDrafts.size>0 || [...messageDrafts.values()].some(e=>e.an.length || e.inhalt || e.suche)
  return {hasDraft,initialize,gelesen: read,teams,mitglieder: members,resetMemberSorting,nachrichten: messages,aktion: action,ungelesen: unread,lesestand: readState,nachher: afterwards,direkt: direct,gespraeche: conversations,mitglied: member,profilvorschau: profilePreview,discussionBots,botNotice,showBotNotice,botsPossible}
})()
