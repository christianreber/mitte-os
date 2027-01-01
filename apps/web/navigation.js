// The return path is in the link. New tabs and reloaded pages keep it too. The
// assignment to a project is independent of the entry point.
const projectAreas = {arbeit:'Aufgaben',fragen:'Fragen',entscheidungen:'Entscheidungen',ansicht:'Entwurf',entwuerfe:'Entwürfe'}
const route = () => location.pathname.slice('/os/'.length).replace(/\/$/,'')
function purgeAddress() {
  // Old bookmarks keep their target, without an extra step in the history.
  if (/^#[a-z][a-z-]*(?:[/?]|$)/.test(location.hash)) {
    history.replaceState(null,'','/os/'+location.hash.slice(1))
  } else if (location.pathname==='/os/index.html' || location.pathname.startsWith('/werkstatt/')) {
    history.replaceState(null,'','/os/'+location.search)
  }
  if (location.search==='?aus=suche') history.replaceState(null,'',location.pathname)
  if (['posteingang','posteingang/ungelesen'].includes(route())) history.replaceState(null,'','/os/start')
  if (route()==='konto/ort' || (route()==='konto/sicherheit' && location.search==='?aus=mitglieder')) {
    history.replaceState(null,'','/os/konto/profil'+location.search)
  }
  if (route()==='roadmap') history.replaceState(null,'','/os/aufgaben/roadmap')
  if (route()==='aufgaben/frei') history.replaceState(null,'','/os/aufgaben')
}
// When going back and forward, the reading place of this visit counts. It
// stays in the tab and gets neither into shared links nor to the server.
const readingPlaces=new Map()
let readPath
function switchReadingPlace(back) {
  const old=readPath
  readPath=location.pathname+location.search+(history.state?.antwort?'#von-'+history.state.antwort:'')
  // On a desktop update, the last reading place takes precedence over an older comment
  // link.
  if (!old && history.state?.nachAktualisierung) {
    const {nachAktualisierung: afterUpdate,...remainder}=history.state
    history.replaceState(remainder,'')
    return afterUpdate
  }
  const place=readingPosition()
  if (old && place) {
    readingPlaces.delete(old)
    readingPlaces.set(old,place)
    if (readingPlaces.size>50) readingPlaces.delete(readingPlaces.keys().next().value)
  }
  return back && readingPlaces.get(readPath)
}

function navigate(target,reply=0) {
  const toList=page==='frage' && target===onboarding()
  const path='/os/'+target
  if (reply || location.pathname+location.search!==path) history.pushState(reply?{antwort: reply}:null,'',path)
  changePage(toList)
}
function replacePage(target) {
  history.replaceState(null,'','/os/'+target)
  changePage()
}
function internalLink(e) {
  if (e.defaultPrevented || e.button!==0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
  const link=e.target.closest('a[href^="/os/"]')
  if (!link || link.target || link.hasAttribute('download') || link.hash) return false
  // Let the service select the UI again on Dev when leaving a classic tool.
  // Installed clients keep their own router for calls and badge state.
  if (location.hostname==='dev.mitte.de' && !navigator.userAgent.includes('Electron/') &&
      (!navigator.userAgent.includes('AppleWebKit/') || / (?:Safari|Chrome|CriOS|FxiOS|Mobile)\//.test(navigator.userAgent))) return false
  e.preventDefault()
  if (link.pathname==='/os/mitglieder' && link.closest('#navigation')) shared.resetMemberSorting()
  const reply=Number(link.dataset.antwort)||0
  navigate(link.pathname.slice('/os/'.length)+link.search,reply)
  return true
}
purgeAddress()
window.addEventListener('popstate',()=>{
  purgeAddress()
  changePage(true)
})

function onboarding() {
  const source=new URLSearchParams(location.search).get('aus') || ''
  if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+){0,2}$/.test(source)) return ''
  const [area,number,part]=source.split('/')
  if (area==='projekt' && findProject(number) && Object.hasOwn(projectAreas,part)) return source
  if (!profile().staging && area==='entwurf' && /^[012]$/.test(number) && /^[0-3]$/.test(part)) return source
  if (area==='aufgaben' && number==='roadmap' && part && findProject(part)) return source
  if (['fragen','aufgaben'].includes(area) && number==='erstellt' && shared.mitglied(part)) return source
  if (part) return ''
  if (area==='aufgaben' && Object.hasOwn(taskFilter,number)) return source
  if (['fragen','abgeschlossen','entscheidungen','gespeichert'].includes(area) && (!number || number==='allgemein' || number==='vorstellungen' || findProject(number))) return source
  if (area==='frage' && findQuestion(number)) return source
  if (area==='entscheidung' && findQuestion(number) && resolution(findQuestion(number))) return source
  if (area==='teams' && data.teams.some(t=>t.id===number)) return source
  if (source==='posteingang' || source==='posteingang/ungelesen') return 'start'
  return ['start','abstimmungen','projekte','teams','mitglieder'].includes(source)?source:''
}
function withOnboarding(target,source=onboarding()) {
  return source?target+'?aus='+source:target
}
function fromList(target) {
  let source=page==='start'?'start':route()
  if (page==='projekt') source='projekt/'+id+'/'+(Object.hasOwn(projectAreas,tabBar)?tabBar:'arbeit')
  if (page==='frage' || page==='entscheidung') source=page+'/'+id
  return withOnboarding(target,/^[a-z0-9/-]+$/.test(source) && source!=='aufgaben'?source:'')
}
function returnPath(source) {
  const [area,number,part]=source.split('/')
  if (area==='projekt') {
    const name=findProject(number).titel
    // The tasks tab is already the project's home page.
    if (part==='arbeit') return [[name,source]]
    return [[name,'projekt/'+number],[projectAreas[part],source]]
  }
  if (area==='entwurf') return [['Entwürfe','projekt/agenten/entwuerfe'],[examples[number][part][0],source]]
  if (area==='frage') return [['Diskussionen','fragen'],[findQuestion(number).titel,source]]
  if (area==='entscheidung') return [['Entscheidungen','entscheidungen'],[resolution(findQuestion(number)).ergebnis,source]]
  if (number==='erstellt' && part) return [[areas[area][0],area],[shared.mitglied(part).name,source]]
  if (area==='aufgaben') return [[number==='alle'?'Aufgaben':taskFilter[number],source]]
  if (source==='fragen/vorstellungen') return [['Diskussionen','fragen'],['Vorstellungen',source]]
  if (area==='gespeichert') return [['Diskussionen','fragen'+topicPath(number)],['Gespeichert',source]]
  if (area==='abgeschlossen') return [['Diskussionen','fragen'+topicPath(number)],['Abgeschlossen',source]]
  if (area==='teams' && number) return [[data.teams.find(t=>t.id===number).name,source]]
  if (Object.hasOwn(areas,area)) return [[areas[area][0],source]]
  return []
}
function navigationPath() {
  if (id==='erstellt' && ['fragen','aufgaben'].includes(page)) return returnPath(route())
  if (page==='feedback' && id && id!=='erledigt') {
    const ticket=data.feedback.find(t=>t.id===id)
    const back=onboarding()==='start'?['Start','start']:['Feedback',ticket?.erledigt?'feedback/erledigt':'feedback']
    return [back,[id==='neu'?'Neues Ticket':ticket?.titel||'Ticket']]
  }
  if (page==='mitglieder' && id==='einladen') return [['Mitglieder','mitglieder'],['Einladen']]
  if (page==='mitglieder' && id==='bewerbungen') return [['Mitglieder','mitglieder'],
    ...(tabBar?[['Bewerbungen','mitglieder/bewerbungen'],[applications.name(tabBar)]]:[['Bewerbungen']])]
  if (page==='mitglieder' && shared.mitglied(id)) return [['Mitglieder','mitglieder'],[shared.mitglied(id).name]]
  if (page==='konto' && id==='profil' && onboarding()==='mitglieder') return [['Mitglieder','mitglieder'],['Mein Profil']]
  const article = page==='wissen' && documentation.titel(id)
  const team = page==='teams' && data.teams.find(t=>t.id===id)
  const room = page==='nachrichten' && shared.gespraeche().find(g=>g.ziel===route())
  const source=onboarding()
  const path=returnPath(source)
  // Start is the way back. The matching menu item leads directly to the
  // list.
  if (source==='start' && (page==='aufgabe' || page==='frage')) {
    const list=menuTarget()
    path.push([areas[list][0],list])
  }
  const from=(title,target)=>path.length?path:[[title,target]]
  if (page==='projekt') {
    if (id==='neu') return path.length?[...path,['Neues Projekt']]:[]
    if (tabBar==='bearbeiten' && source.startsWith('projekt/'+id+'/')) return [...path,['Bearbeiten']]
    const part = tabBar==='bearbeiten'?'Bearbeiten':Object.hasOwn(projectAreas,tabBar)?projectAreas[tabBar]:''
    if (!path.length && (!part || tabBar==='arbeit')) return []
    return [...path,[project.titel,withOnboarding('projekt/'+id)],...(part && tabBar!=='arbeit'?[[part]]:[])]
  }
  if (page==='aufgabe') {
    const a=tasks.find(a=>a.id===id)
    const base=from('Aufgaben','aufgaben')
    if (!a) return [...base,['Neue Aufgabe']]
    return [...base,[shortcut(a),withOnboarding('aufgabe/'+id)],...(tabBar==='bearbeiten'?[['Bearbeiten']]:[])]
  }
  if (page==='entwurf') return [...(path.length?path:[[project.titel,'projekt/agenten'],['Entwürfe','projekt/agenten/entwuerfe']]),[examples[id][tabBar][0]]]
  if (page==='entscheidung') return [...from('Entscheidungen','entscheidungen'),[resolution(question).ergebnis]]
  if (page==='frage' && id==='neu') return [...from('Diskussionen','fragen'),[tabBar==='vorstellungen'?'Vorstellung':onboarding()==='abstimmungen'?'Neue Abstimmung':'Neue Frage']]
  if (page==='frage' && tabBar==='bearbeiten') return [...from('Diskussionen','fragen'),[question.titel,withOnboarding('frage/'+id)],['Bearbeiten']]
  if (page==='beschluss') {
    const b=resolution(question)
    const base=b?from('Entscheidungen','entscheidungen'):from('Diskussionen','fragen')
    return [...base,[b?b.ergebnis:question.titel,withOnboarding((b?'entscheidung/':'frage/')+question.id)],[b?'Wieder öffnen':'Entscheidung festhalten']]
  }
  if (question) {
    const filter=topicPath(tabBar)
    const base=path.length?path:returnPath((isCompleted(question)?'abgeschlossen':'fragen')+filter)
    return [...base,[question.titel]]
  }
  if (article && id) {
    const part = {historie:'Historie',bearbeiten:'Bearbeiten'}[tabBar]
    const path = [...from('Dokumentation','wissen'),[article,withOnboarding('wissen/'+id)]]
    if (/^v\d+$/.test(tabBar)) return [...path,['Historie',withOnboarding('wissen/'+id+'/historie')],['Version '+tabBar.slice(1)]]
    return part?[...path,[part]]:path
  }
  if (page==='teams' && id==='neu') return path.length?[...path,['Neues Team']]:[]
  if (team && !path.length && tabBar!=='bearbeiten') return []
  if (team) return [...path,[team.name,withOnboarding('teams/'+id)],...(tabBar==='bearbeiten'?[['Bearbeiten']]:[])]
  if (page==='nachrichten' && id==='neu') return [['Nachrichten','nachrichten'],['Neue Nachricht']]
  if (page==='konto' && id==='pruefen') return [['Mitglieder','mitglieder'],['Verwaltung','konto/mitglieder'],['Anfrage prüfen']]
  if (room) return [['Nachrichten','nachrichten'],[room.name]]
  return []
}

function openProfile() {
  if (matchMedia('(max-width:760px)').matches) document.body.classList.add('offen')
  else document.body.classList.remove('schmal')
  $('#profilmenue').hidden=false
  $('#profilknopf').ariaExpanded='true'
  $('#profilmenue button').focus({preventScroll:true})
}
function closeProfile() {
  if (!$('#profilmenue')) return
  $('#profilmenue').hidden=true
  $('#profilknopf').ariaExpanded='false'
}

const inDesktopApp=()=>navigator.userAgent.includes('Electron/') || !!$('#mac-verlauf')
// Earlier desktop apps grant neither camera nor microphone.
const videoPossible=()=>!inDesktopApp() || 'video' in document.documentElement.dataset
function loadApp() {
  const previous=$('#app-laden')
  if (previous?.open) return
  previous?.remove()
  const link=(file,title)=>`<a href="/os/download/${file}" target="_blank" rel="noopener noreferrer">${title}${icon('herunterladen',18)}</a>`
  const dialog=document.createElement('dialog')
  dialog.id='app-laden'
  dialog.setAttribute('aria-labelledby','app-titel')
  dialog.innerHTML=`<div class="verteilt">
    <h2 id="app-titel">Mitte App laden</h2>
    <button class="symbol" type="button" aria-label="Schließen">${icon('schliessen',16)}</button>
  </div>
  <h3 id="windows-titel">Windows</h3>
  <p id="windows-hinweis">Bei einer unsignierten Beta kann Windows vor einem unbekannten Herausgeber warnen.</p>
  ${link('windows-x64','Windows mit Intel oder AMD')}
  ${link('windows-arm64','Windows mit ARM64')}
  <small id="windows-version">Den Systemtyp findest du unter „Einstellungen → System → Info“.</small>
  <h3>Mac</h3>
  <p>Unter „Über diesen Mac“ im Apple-Menü siehst du, welchen Chip dein Mac hat.</p>
  ${link('mac-arm64','Mac mit Apple-Chip')}
  ${link('mac-x64','Mac mit Intel-Prozessor')}
  <small id="mac-version">Ab macOS 13</small>`
  document.body.append(dialog)
  dialog.addEventListener('click',e=>{
    if (e.target.closest('button,a')) dialog.close()
  })
  const query=new AbortController()
  dialog.addEventListener('close',()=>{query.abort();dialog.remove()},{once:true})
  const back=$('#profilknopf').offsetWidth ? $('#profilknopf') : $('header [data-aktion=menue]')
  back?.focus({preventScroll:true})
  dialog.showModal()
  // Even without a version display, the four fixed links resolve the current revision when
  // opened.
  fetch('/os/download/stand',{credentials:'omit',signal:query.signal}).then(r=>r.ok?r.json():null).then(state=>{
    if (!state || !dialog.open) return
    if (state.mac) dialog.querySelector('#mac-version').prepend('Version '+state.mac+' · ')
    if (!state.windows) return
    const {version,beta}=state.windows
    dialog.querySelector('#windows-version').prepend('Version '+version+' · ')
    const notice=dialog.querySelector('#windows-hinweis')
    if (beta) {
      dialog.querySelector('#windows-titel').textContent='Windows · Beta'
      notice.textContent='Diese Beta ist unsigniert. Windows kann vor einem unbekannten Herausgeber warnen.'
    } else {
      notice.textContent='Der Installer wählt die passende Version für deinen PC.'
      notice.insertAdjacentHTML('afterend',link('windows','Windows automatisch erkennen'))
    }
  }).catch(()=>{ /* The dialog remains usable without version details. */ })
}

function profileMenu(account) {
  const point = (action,symbolIcon,title)=>buttonElement(action,icon(symbolIcon,16)+title,'','menuepunkt')
  return `<div class="personenwahl">
    <button id="profilknopf" data-aktion="profil" aria-label="${text(account.name)} · Kontomenü" aria-expanded="false" aria-controls="profilmenue">
      ${image(account.name)}<span class="kurz">${text(account.name)}</span>${icon('obenunten',16)}
    </button>
    <div id="profilmenue" aria-label="Profil" hidden>
      ${point('konto-profil','person','Mein Profil')}
      ${account.staging?`<a class="menuepunkt" target="_self" href="/os/verbindungen">${icon('link',16)}MCP-Verbindungen</a>`:''}
      ${toastRegion.zugang(account)}
      ${point('konto-sicherheit','schloss','Sicherheit')}
      ${point('konto-benachrichtigungen','post','Benachrichtigungen')}
      ${account.verwaltung && !account.testbetrieb?point('konto-verwaltung','einstellungen','Verwaltung'):''}
      ${inDesktopApp() ? '' :
        `<button type="button" class="menuepunkt" data-aktion="app-laden" aria-haspopup="dialog">${icon('herunterladen',16)}Mitte App laden</button>`}
      ${point('info','info','Über MITTE OS')}
      ${point('konto-abmelden','aus','Abmelden')}
    </div>
  </div>`
}
// Opened sections stay open per profile, also across page changes.
const openCategories = new Set()
function categoryKey(target) {
  return JSON.stringify([profile().name,target])
}
function category(target,action,title) {
  const name=areas[target][0]
  const isOpen=openCategories.has(categoryKey(target))
  return `<div class="rubrik">
    <button class="aufklappen" data-aktion="rubrik" aria-expanded="${isOpen}" aria-controls="liste-${target}" data-wert="${target}">${name}${icon('rechts',14)}</button>
    <a class="symbol" href="/os/${target}" aria-label="Alle ${name}" title="Alle ${name}">${icon('liste',16)}</a>
    ${button(action,'plus',title)}
  </div>
  <nav id="liste-${target}" aria-label="${name}" ${isOpen?'':'hidden'}></nav>`
}
function toggleCategory(button) {
  const key=categoryKey(button.dataset.wert)
  const list=document.getElementById(button.getAttribute('aria-controls'))
  list.hidden=!list.hidden
  button.setAttribute('aria-expanded',String(!list.hidden))
  if (list.hidden) openCategories.delete(key)
  else openCategories.add(key)
  try { sessionStorage.setItem('mitte-navigation-offen',JSON.stringify([...openCategories])) } catch {}
}
try {
  for (const key of JSON.parse(sessionStorage.getItem('mitte-navigation-offen') || '[]')) openCategories.add(key)
} catch {}

function menuTarget() {
  const [source,number]=onboarding().split('/')
  if (page==='projekt') return 'projekt/'+id
  if (page==='entwurf' || source==='entwurf') return 'projekt/agenten'
  if (source==='projekt') return 'projekt/'+number
  if (page==='teams' && id) return 'teams/'+id
  if (page==='entscheidungen' || page==='entscheidung' || source==='entscheidung' || source==='abstimmungen' || question?.umfrage?.zentral) return 'abstimmungen'
  if (source==='frage') return 'fragen'
  const area = {
    beschluss:question && resolution(question)?'entscheidungen':'fragen',frage:'fragen',
    gespeichert:'fragen',abgeschlossen:'fragen',entscheidung:'entscheidungen',aufgabe:'aufgaben'
  }
  return area[page] || page
}

const sidebarsTarget=target=>target==='aufgaben'?'aufgaben/roadmap':target
function buildBar(navigation,account) {
  function entry(target,title) {
    const [name,symbolIcon]=areas[target]
    const counter=['aufgaben','fragen','nachrichten'].includes(target)
    return `<a href="/os/${sidebarsTarget(target)}" ${counter && target!=='nachrichten'?`aria-label="${name}"`:''}>${icon(symbolIcon,18)} ${title||name}${target==='neuigkeiten'?'<span class="neu-punkt" aria-hidden="true"></span>':''}
      ${counter?`<span class="zahl ${target}" hidden></span>`:''}</a>`
  }
  navigation.innerHTML=`<div class="marke">
    <a href="/#anfang" aria-label="Mitte, Startseite"><img src="/os/media/logo.webp" alt="">Mitte</a>
    <button class="suche" data-aktion="suche" aria-haspopup="dialog" aria-keyshortcuts="Meta+k Control+k" title="Suchen und Befehle" aria-label="Suchen und Befehle · ⌘ K">${icon('suche',16)} <kbd>⌘ K</kbd></button>
    ${button('menue','seite','Seitenleiste schließen')}</div>
    <div class="gruppen">
      <nav aria-label="Arbeitsbereich">${mainAreas(account).map(target=>entry(target)).join('')}</nav>
      ${category('projekte','projekt','Neues Projekt')}
      ${category('teams','team-neu','Team erstellen')}
    </div>
    <nav aria-label="Persönlich">${entry('neuigkeiten','Neu in MITTE OS')}${entry('nachrichten')}</nav>
    ${profileMenu(account)}`
}

// A page change must not reload the links and their external SVG icons.
function syncList(list,entries,path,motif) {
  const matches=(entry,i)=>list.children[i].getAttribute('href')==='/os/'+path+entry.id
  if (list.children.length===entries.length && entries.every(matches)) {
    entries.forEach((entry,i)=>{
      const link=list.children[i]
      const icon=link.firstElementChild?.dataset.projektsymbol
      if (icon && icon!==projectMotif(entry)) link.firstElementChild.outerHTML=motif(entry)
      const name=entry.titel ?? entry.name
      if (link.title!==name) {
        link.title=name
        link.querySelector('.kurz').textContent=name
      }
    })
    return
  }
  list.innerHTML=entries.map(entry=>{
    const name=text(entry.titel ?? entry.name)
    return `<a href="/os/${path}${entry.id}" title="${name}">${motif(entry)}<span class="kurz">${name}</span></a>`
  }).join('')
}

function markMenu(navigation,target) {
  const previous=navigation.querySelector('a[aria-current]')
  if (previous?.getAttribute('href')==='/os/'+target) return
  previous?.removeAttribute('aria-current')
  const link=Array.from(navigation.querySelectorAll('a[href]')).find(a=>a.getAttribute('href')==='/os/'+target)
  link?.setAttribute('aria-current','page')
}

function refreshCounter(field,count) {
  const value=count>0?String(count):''
  if (field.textContent===value) return
  field.textContent=value
  field.hidden=!value
  if (field.hidden) {
    field.parentElement.removeAttribute('aria-description')
    return
  }
  if (field.classList.contains('aufgaben')) {
    field.parentElement.setAttribute('aria-description',taskNotice(count))
  } else if (field.classList.contains('fragen')) {
    field.parentElement.setAttribute('aria-description',count===1?'1 offene Diskussion':`${count} offene Diskussionen`)
  }
}

let barProfile, barPhoto
function bar() {
  const account=profile()
  const navigation=$('#navigation')
  const photo=data.konten.find(k=>k.konto===account.id)?.foto
  if (!navigation.firstElementChild || barProfile?.name!==account.name || barProfile?.verwaltung!==account.verwaltung) {
    buildBar(navigation,account)
    barProfile=account
  } else if (barPhoto!==photo) {
    $('#profilknopf .person').outerHTML=image(account.name)
  }
  barPhoto=photo
  syncList($('#liste-projekte'),sortedProjects(),'projekt/',sign)
  syncList($('#liste-teams'),data.teams,'teams/',teamImage)
  markMenu(navigation,sidebarsTarget(menuTarget()))
  refreshCounter($('#navigation .zahl.aufgaben'),myTasks().length)
  refreshCounter($('.zahl.fragen'),openItems().filter(f=>!f.vorstellung).length)
  navigation.querySelector('a[href="/os/neuigkeiten"]').hidden=personal().neuigkeiten===currentVersion
  refreshCounter($('.zahl.nachrichten'),shared.ungelesen())
  const path = navigationPath()
  const bellFocus=bell.focused()
  $('header').innerHTML=`<div class="zeile pfad" role="navigation" aria-label="Seitenpfad">
    ${button('menue','seite','Seitenleiste öffnen')}
    ${path.map(([title,target],i)=>i<path.length-1?`<a class="kurz" href="/os/${text(target)}">${text(title)}</a>`:`<span class="kurz" aria-current="page">${text(title)}</span>`).join(icon('rechts',13))}
  </div>
  <div class="zeile oben">
    <button type="button" id="anwesend" aria-haspopup="dialog" hidden></button>
    ${profile().testbetrieb?'<span class="markierung testbetrieb" title="Änderungen sind auch auf mitte.de sichtbar und können E-Mails auslösen.">Staging · Echte Daten</span>':''}
    ${button('suche','suche','Suchen')}</div>`
  bell.aktualisieren(bellFocus)
  presence.aktualisieren()
  calls.aktualisieren()
}
