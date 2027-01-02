// Der Rückweg steht im Link. Auch neue Tabs und neu geladene Seiten behalten ihn.
// Die Zuordnung zu einem Projekt ist unabhängig vom Einstieg.
const projektbereiche = {arbeit:'Aufgaben',fragen:'Fragen',entscheidungen:'Entscheidungen',ansicht:'Entwurf',entwuerfe:'Entwürfe'}
const weg = () => location.pathname.slice('/os/'.length).replace(/\/$/,'')
function adresseBereinigen() {
  // Alte Lesezeichen behalten ihr Ziel, ohne einen zusätzlichen Schritt im Verlauf.
  if (/^#[a-z][a-z-]*(?:[/?]|$)/.test(location.hash)) {
    history.replaceState(null,'','/os/'+location.hash.slice(1))
  } else if (location.pathname==='/os/index.html' || location.pathname.startsWith('/werkstatt/')) {
    history.replaceState(null,'','/os/'+location.search)
  }
  if (location.search==='?aus=suche') history.replaceState(null,'',location.pathname)
  if (['posteingang','posteingang/ungelesen'].includes(weg())) history.replaceState(null,'','/os/start')
  if (weg()==='konto/ort' || (weg()==='konto/sicherheit' && location.search==='?aus=mitglieder')) {
    history.replaceState(null,'','/os/konto/profil'+location.search)
  }
  if (weg()==='roadmap') history.replaceState(null,'','/os/aufgaben/roadmap')
  if (weg()==='aufgaben/frei') history.replaceState(null,'','/os/aufgaben')
}
// Beim Zurück- und Vorwärtsgehen zählt die Lesestelle dieses Besuchs.
// Sie bleibt im Tab und gelangt weder in geteilte Links noch auf den Server.
const lesestellen=new Map()
let lesepfad, lesesprung=0
function kanonischerPfad(ziel) {
  const pfad=ziel.split('?')[0].replace(/\/$/,'')
  if (!pfad) return 'start'
  if (pfad==='aufgaben/alle') return 'aufgaben'
  if (/^projekt\/[^/]+\/arbeit$/.test(pfad)) return pfad.slice(0,-'/arbeit'.length)
  return pfad
}
function lesepfadFuer(ziel,suchtext='') {
  const pfad=kanonischerPfad(ziel)
  const parameter=new URLSearchParams(suchtext)
  parameter.delete('aus')
  const suche=parameter.toString()
  return pfad+(suche?'?'+suche:'')
}
function lesestelleWechseln(zurueck) {
  const alt=lesepfad
  const marke=history.state?.antwort?'#von-'+history.state.antwort:
    history.state?.sprung?'#sprung-'+history.state.sprung:''
  lesepfad=lesepfadFuer(weg(),location.search)+marke
  // Beim Desktop-Update hat die letzte Lesestelle Vorrang vor einem älteren Kommentarlink.
  if (!alt && history.state?.nachAktualisierung) {
    const {nachAktualisierung,...rest}=history.state
    history.replaceState(rest,'')
    return nachAktualisierung
  }
  const stelle=leseposition()
  if (alt && stelle) {
    lesestellen.delete(alt)
    lesestellen.set(alt,stelle)
    if (lesestellen.size>50) lesestellen.delete(lesestellen.keys().next().value)
  }
  return zurueck && lesestellen.get(lesepfad)
}

function navigieren(ziel,antwort=0,zurueck=false) {
  const quelle=einstieg()
  const zurListe=zurueck || (!!quelle && kanonischerPfad(ziel)===kanonischerPfad(quelle)) ||
    (seite==='termine' && id && id!=='archiv' && kanonischerPfad(ziel)==='termine')
  const pfad='/os/'+ziel
  if (antwort || location.pathname+location.search!==pfad) {
    const [teil,suche='']=ziel.split('?')
    const zustand=antwort?{antwort}:!zurListe && lesepfadFuer(teil,suche)===lesepfad?{sprung:++lesesprung}:null
    history.pushState(zustand,'',pfad)
  }
  wechselSeite(zurListe)
}
function ersetzeSeite(ziel,zurueck=false) {
  history.replaceState(null,'','/os/'+ziel)
  wechselSeite(zurueck)
}
function internerLink(e) {
  if (e.defaultPrevented || e.button!==0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
  const link=e.target.closest('a[href^="/os/"]')
  if (!link || link.target || link.hasAttribute('download') || link.hash) return false
  e.preventDefault()
  if (link.pathname==='/os/mitglieder' && link.closest('#navigation')) gemeinsam.mitgliedersortierungZuruecksetzen()
  const antwort=Number(link.dataset.antwort)||0
  const zurueck=!!link.closest('header .pfad')
  navigieren(link.pathname.slice('/os/'.length)+link.search,antwort,zurueck)
  return true
}
adresseBereinigen()
window.addEventListener('popstate',()=>{
  adresseBereinigen()
  wechselSeite(true)
})

function einstieg() {
  const quelle=new URLSearchParams(location.search).get('aus') || ''
  if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+){0,2}$/.test(quelle)) return ''
  const [bereich,nummer,teil]=quelle.split('/')
  if (bereich==='projekt' && findeProjekt(nummer) && Object.hasOwn(projektbereiche,teil)) return quelle
  if (!profil().staging && bereich==='entwurf' && /^[012]$/.test(nummer) && /^[0-3]$/.test(teil)) return quelle
  if (bereich==='aufgaben' && nummer==='roadmap' && teil && findeProjekt(teil)) return quelle
  if (['fragen','aufgaben'].includes(bereich) && nummer==='erstellt' && gemeinsam.mitglied(teil)) return quelle
  if (teil) return ''
  if (bereich==='aufgaben' && Object.hasOwn(aufgabenfilter,nummer)) return quelle
  if (['fragen','abgeschlossen','entscheidungen','gespeichert'].includes(bereich) && (!nummer || nummer==='allgemein' || nummer==='vorstellungen' || findeProjekt(nummer))) return quelle
  if (bereich==='frage' && findeFrage(nummer)) return quelle
  if (bereich==='entscheidung' && findeFrage(nummer) && beschluss(findeFrage(nummer))) return quelle
  if (bereich==='teams' && daten.teams.some(t=>t.id===nummer)) return quelle
  if (quelle==='posteingang' || quelle==='posteingang/ungelesen') return 'start'
  return ['start','abstimmungen','projekte','teams','mitglieder'].includes(quelle)?quelle:''
}
function mitEinstieg(ziel,quelle=einstieg()) {
  return quelle?ziel+'?aus='+quelle:ziel
}
function ausListe(ziel) {
  let quelle=seite==='start'?'start':weg()
  if (seite==='projekt') quelle='projekt/'+id+'/'+(Object.hasOwn(projektbereiche,reiter)?reiter:'arbeit')
  if (seite==='frage' || seite==='entscheidung') quelle=seite+'/'+id
  return mitEinstieg(ziel,/^[a-z0-9/-]+$/.test(quelle) && quelle!=='aufgaben'?quelle:'')
}
function rueckweg(quelle) {
  const [bereich,nummer,teil]=quelle.split('/')
  if (bereich==='projekt') {
    const name=findeProjekt(nummer).titel
    // Der Aufgabenreiter ist bereits die Startseite des Projekts.
    if (teil==='arbeit') return [[name,quelle]]
    return [[name,'projekt/'+nummer],[projektbereiche[teil],quelle]]
  }
  if (bereich==='entwurf') return [['Entwürfe','projekt/agenten/entwuerfe'],[beispiele[nummer][teil][0],quelle]]
  if (bereich==='frage') return [['Diskussionen','fragen'],[findeFrage(nummer).titel,quelle]]
  if (bereich==='entscheidung') return [['Entscheidungen','entscheidungen'],[beschluss(findeFrage(nummer)).ergebnis,quelle]]
  if (nummer==='erstellt' && teil) return [[bereiche[bereich][0],bereich],[gemeinsam.mitglied(teil).name,quelle]]
  if (bereich==='aufgaben') return [[nummer==='alle'?'Aufgaben':aufgabenfilter[nummer],quelle]]
  if (quelle==='fragen/vorstellungen') return [['Diskussionen','fragen'],['Vorstellungen',quelle]]
  if (bereich==='gespeichert') return [['Diskussionen','fragen'+themenpfad(nummer)],['Gespeichert',quelle]]
  if (bereich==='abgeschlossen') return [['Diskussionen','fragen'+themenpfad(nummer)],['Abgeschlossen',quelle]]
  if (bereich==='teams' && nummer) return [[daten.teams.find(t=>t.id===nummer).name,quelle]]
  if (Object.hasOwn(bereiche,bereich)) return [[bereiche[bereich][0],quelle]]
  return []
}
function navigationspfad() {
  if (id==='erstellt' && ['fragen','aufgaben'].includes(seite)) return rueckweg(weg())
  if (seite==='feedback' && id && id!=='erledigt') {
    const ticket=daten.feedback.find(t=>t.id===id)
    const zurueck=einstieg()==='start'?['Start','start']:['Feedback',ticket?.erledigt?'feedback/erledigt':'feedback']
    return [zurueck,[id==='neu'?'Neues Ticket':ticket?.titel||'Ticket']]
  }
  if (seite==='mitglieder' && id==='einladen') return [['Mitglieder','mitglieder'],['Einladen']]
  if (seite==='mitglieder' && id==='bewerbungen') return [['Mitglieder','mitglieder'],
    ...(reiter?[['Bewerbungen','mitglieder/bewerbungen'],[bewerbungen.name(reiter)]]:[['Bewerbungen']])]
  if (seite==='mitglieder' && gemeinsam.mitglied(id)) return [['Mitglieder','mitglieder'],[gemeinsam.mitglied(id).name]]
  if (seite==='konto' && id==='profil' && einstieg()==='mitglieder') return [['Mitglieder','mitglieder'],['Mein Profil']]
  const artikel = seite==='wissen' && dokumentation.titel(id)
  const team = seite==='teams' && daten.teams.find(t=>t.id===id)
  const raum = seite==='nachrichten' && gemeinsam.gespraeche().find(g=>g.ziel===weg())
  const quelle=einstieg()
  const pfad=rueckweg(quelle)
  // Start ist der Rückweg. Der passende Menüpunkt führt direkt zur Liste.
  if (quelle==='start' && (seite==='aufgabe' || seite==='frage')) {
    const liste=menueZiel()
    pfad.push([bereiche[liste][0],liste])
  }
  const von=(titel,ziel)=>pfad.length?pfad:[[titel,ziel]]
  if (seite==='projekt') {
    if (id==='neu') return pfad.length?[...pfad,['Neues Projekt']]:[]
    if (reiter==='bearbeiten' && quelle.startsWith('projekt/'+id+'/')) return [...pfad,['Bearbeiten']]
    const teil = reiter==='bearbeiten'?'Bearbeiten':Object.hasOwn(projektbereiche,reiter)?projektbereiche[reiter]:''
    if (!pfad.length && (!teil || reiter==='arbeit')) return []
    return [...pfad,[projekt.titel,mitEinstieg('projekt/'+id)],...(teil && reiter!=='arbeit'?[[teil]]:[])]
  }
  if (seite==='aufgabe') {
    const a=aufgaben.find(a=>a.id===id)
    const basis=von('Aufgaben','aufgaben')
    if (!a) return [...basis,['Neue Aufgabe']]
    return [...basis,[kuerzel(a),mitEinstieg('aufgabe/'+id)],...(reiter==='bearbeiten'?[['Bearbeiten']]:[])]
  }
  if (seite==='entwurf') return [...(pfad.length?pfad:[[projekt.titel,'projekt/agenten'],['Entwürfe','projekt/agenten/entwuerfe']]),[beispiele[id][reiter][0]]]
  if (seite==='entscheidung') return [...von('Entscheidungen','entscheidungen'),[beschluss(frage).ergebnis]]
  if (seite==='frage' && id==='neu') return [...von('Diskussionen','fragen'),[reiter==='vorstellungen'?'Vorstellung':einstieg()==='abstimmungen'?'Neue Abstimmung':'Neue Frage']]
  if (seite==='frage' && reiter==='bearbeiten') return [...von('Diskussionen','fragen'),[frage.titel,mitEinstieg('frage/'+id)],['Bearbeiten']]
  if (seite==='beschluss') {
    const b=beschluss(frage)
    const basis=b?von('Entscheidungen','entscheidungen'):von('Diskussionen','fragen')
    return [...basis,[b?b.ergebnis:frage.titel,mitEinstieg((b?'entscheidung/':'frage/')+frage.id)],[b?'Wieder öffnen':'Entscheidung festhalten']]
  }
  if (frage) {
    const filter=themenpfad(reiter)
    const basis=pfad.length?pfad:rueckweg((istAbgeschlossen(frage)?'abgeschlossen':'fragen')+filter)
    return [...basis,[frage.titel]]
  }
  if (artikel && id) {
    const teil = {historie:'Historie',bearbeiten:'Bearbeiten'}[reiter]
    const pfad = [...von('Dokumentation','wissen'),[artikel,mitEinstieg('wissen/'+id)]]
    if (/^v\d+$/.test(reiter)) return [...pfad,['Historie',mitEinstieg('wissen/'+id+'/historie')],['Version '+reiter.slice(1)]]
    return teil?[...pfad,[teil]]:pfad
  }
  if (seite==='teams' && id==='neu') return pfad.length?[...pfad,['Neues Team']]:[]
  if (team && !pfad.length && reiter!=='bearbeiten') return []
  if (team) return [...pfad,[team.name,mitEinstieg('teams/'+id)],...(reiter==='bearbeiten'?[['Bearbeiten']]:[])]
  if (seite==='nachrichten' && id==='neu') return [['Nachrichten','nachrichten'],['Neue Nachricht']]
  if (seite==='konto' && id==='pruefen') return [['Mitglieder','mitglieder'],['Verwaltung','konto/mitglieder'],['Anfrage prüfen']]
  if (raum) return [['Nachrichten','nachrichten'],[raum.name]]
  return []
}

function profilOeffnen() {
  if (matchMedia('(max-width:760px)').matches) document.body.classList.add('offen')
  else document.body.classList.remove('schmal')
  $('#profilmenue').hidden=false
  $('#profilknopf').ariaExpanded='true'
  $('#profilmenue button').focus({preventScroll:true})
}
function profilSchliessen() {
  if (!$('#profilmenue')) return
  $('#profilmenue').hidden=true
  $('#profilknopf').ariaExpanded='false'
}

const inDesktopApp=()=>navigator.userAgent.includes('Electron/') || !!$('#mac-verlauf')
// Frühere Desktop-Apps geben weder Kamera noch Mikrofon frei.
const videoMoeglich=()=>!inDesktopApp() || 'video' in document.documentElement.dataset
function appLaden() {
  const bisher=$('#app-laden')
  if (bisher?.open) return
  bisher?.remove()
  const link=(datei,titel)=>`<a href="/os/download/${datei}" target="_blank" rel="noopener noreferrer">${titel}${icon('herunterladen',18)}</a>`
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
  const abfrage=new AbortController()
  dialog.addEventListener('close',()=>{abfrage.abort();dialog.remove()},{once:true})
  const zurueck=$('#profilknopf').offsetWidth ? $('#profilknopf') : $('header [data-aktion=menue]')
  zurueck?.focus({preventScroll:true})
  dialog.showModal()
  // Auch ohne Versionsanzeige lösen die vier festen Links beim Aufruf die aktuelle Fassung auf.
  fetch('/os/download/stand',{credentials:'omit',signal:abfrage.signal}).then(r=>r.ok?r.json():null).then(stand=>{
    if (!stand || !dialog.open) return
    if (stand.mac) dialog.querySelector('#mac-version').prepend('Version '+stand.mac+' · ')
    if (!stand.windows) return
    const {version,beta}=stand.windows
    dialog.querySelector('#windows-version').prepend('Version '+version+' · ')
    const hinweis=dialog.querySelector('#windows-hinweis')
    if (beta) {
      dialog.querySelector('#windows-titel').textContent='Windows · Beta'
      hinweis.textContent='Diese Beta ist unsigniert. Windows kann vor einem unbekannten Herausgeber warnen.'
    } else {
      hinweis.textContent='Der Installer wählt die passende Version für deinen PC.'
      hinweis.insertAdjacentHTML('afterend',link('windows','Windows automatisch erkennen'))
    }
  }).catch(()=>{ /* Der Dialog bleibt ohne Versionsangaben bedienbar. */ })
}

function profilmenue(konto) {
  const punkt = (aktion,symbol,titel)=>knopf(aktion,icon(symbol,16)+titel,'','menuepunkt')
  return `<div class="personenwahl">
    <button id="profilknopf" data-aktion="profil" aria-label="${text(konto.name)} · Kontomenü" aria-expanded="false" aria-controls="profilmenue">
      ${bild(konto.name)}<span class="kurz">${text(konto.name)}</span>${icon('obenunten',16)}
    </button>
    <div id="profilmenue" aria-label="Profil" hidden>
      ${punkt('konto-profil','person','Mein Profil')}
      ${konto.staging?`<a class="menuepunkt" target="_self" href="/os/verbindungen">${icon('link',16)}MCP-Verbindungen</a>`:''}
      ${meldestelle.zugang(konto)}
      ${punkt('konto-sicherheit','schloss','Sicherheit')}
      ${punkt('konto-benachrichtigungen','post','Benachrichtigungen')}
      ${konto.verwaltung && !konto.testbetrieb?punkt('konto-verwaltung','einstellungen','Verwaltung'):''}
      ${inDesktopApp() ? '' :
        `<button type="button" class="menuepunkt" data-aktion="app-laden" aria-haspopup="dialog">${icon('herunterladen',16)}Mitte App laden</button>`}
      ${punkt('info','info','Über MITTE OS')}
      ${punkt('konto-abmelden','aus','Abmelden')}
    </div>
  </div>`
}
// Geöffnete Bereiche bleiben pro Profil auch beim Seitenwechsel geöffnet.
const offeneRubriken = new Set()
function rubrikSchluessel(ziel) {
  return JSON.stringify([profil().name,ziel])
}
function rubrik(ziel,aktion,titel) {
  const name=bereiche[ziel][0]
  const offen=offeneRubriken.has(rubrikSchluessel(ziel))
  return `<div class="rubrik">
    <button class="aufklappen" data-aktion="rubrik" aria-expanded="${offen}" aria-controls="liste-${ziel}" data-wert="${ziel}">${name}${icon('rechts',14)}</button>
    <a class="symbol" href="/os/${ziel}" aria-label="Alle ${name}" title="Alle ${name}">${icon('liste',16)}</a>
    ${taste(aktion,'plus',titel)}
  </div>
  <nav id="liste-${ziel}" aria-label="${name}" ${offen?'':'hidden'}></nav>`
}
function rubrikUmschalten(knopf) {
  const key=rubrikSchluessel(knopf.dataset.wert)
  const liste=document.getElementById(knopf.getAttribute('aria-controls'))
  liste.hidden=!liste.hidden
  knopf.setAttribute('aria-expanded',String(!liste.hidden))
  if (liste.hidden) offeneRubriken.delete(key)
  else offeneRubriken.add(key)
  try { sessionStorage.setItem('mitte-navigation-offen',JSON.stringify([...offeneRubriken])) } catch {}
}
try {
  for (const key of JSON.parse(sessionStorage.getItem('mitte-navigation-offen') || '[]')) offeneRubriken.add(key)
} catch {}

function menueZiel() {
  const [quelle,nummer]=einstieg().split('/')
  if (seite==='projekt') return 'projekt/'+id
  if (seite==='entwurf' || quelle==='entwurf') return 'projekt/agenten'
  if (quelle==='projekt') return 'projekt/'+nummer
  if (seite==='teams' && id) return 'teams/'+id
  if (seite==='entscheidungen' || seite==='entscheidung' || quelle==='entscheidung' || quelle==='abstimmungen' || frage?.umfrage?.zentral) return 'abstimmungen'
  if (quelle==='frage') return 'fragen'
  const bereich = {
    beschluss:frage && beschluss(frage)?'entscheidungen':'fragen',frage:'fragen',
    gespeichert:'fragen',abgeschlossen:'fragen',entscheidung:'entscheidungen',aufgabe:'aufgaben'
  }
  return bereich[seite] || seite
}

const seitenleistenZiel=ziel=>ziel==='aufgaben'?'aufgaben/roadmap':ziel
function leisteAufbauen(navigation,konto) {
  function eintrag(ziel,titel) {
    const [name,symbol]=bereiche[ziel]
    const zaehler=['aufgaben','fragen','nachrichten'].includes(ziel)
    return `<a href="/os/${seitenleistenZiel(ziel)}" ${zaehler && ziel!=='nachrichten'?`aria-label="${name}"`:''}>${icon(symbol,18)} ${titel||name}${ziel==='neuigkeiten'?'<span class="neu-punkt" aria-hidden="true"></span>':''}
      ${zaehler?`<span class="zahl ${ziel}" hidden></span>`:''}</a>`
  }
  navigation.innerHTML=`<div class="marke">
    <a href="/#anfang" aria-label="Mitte, Startseite"><img src="/os/medien/zeichen.webp" alt="">Mitte</a>
    <button class="suche" data-aktion="suche" aria-haspopup="dialog" aria-keyshortcuts="Meta+k Control+k" title="Suchen und Befehle" aria-label="Suchen und Befehle · ⌘ K">${icon('suche',16)} <kbd>⌘ K</kbd></button>
    ${taste('menue','seite','Seitenleiste schließen')}</div>
    <div class="gruppen">
      <nav aria-label="Arbeitsbereich">${hauptbereiche(konto).map(ziel=>eintrag(ziel)).join('')}</nav>
      ${rubrik('projekte','projekt','Neues Projekt')}
      ${rubrik('teams','team-neu','Team erstellen')}
    </div>
    <nav aria-label="Persönlich">${eintrag('neuigkeiten','Neu in MITTE OS')}${eintrag('nachrichten')}</nav>
    ${profilmenue(konto)}`
}

// Ein Seitenwechsel darf die Links und ihre externen SVG-Symbole nicht neu laden.
function listeAbgleichen(liste,eintraege,pfad,motiv) {
  const passt=(eintrag,i)=>liste.children[i].getAttribute('href')==='/os/'+pfad+eintrag.id
  if (liste.children.length===eintraege.length && eintraege.every(passt)) {
    eintraege.forEach((eintrag,i)=>{
      const link=liste.children[i]
      const symbol=link.firstElementChild?.dataset.projektsymbol
      if (symbol && symbol!==projektmotiv(eintrag)) link.firstElementChild.outerHTML=motiv(eintrag)
      const name=eintrag.titel ?? eintrag.name
      if (link.title!==name) {
        link.title=name
        link.querySelector('.kurz').textContent=name
      }
    })
    return
  }
  liste.innerHTML=eintraege.map(eintrag=>{
    const name=text(eintrag.titel ?? eintrag.name)
    return `<a href="/os/${pfad}${eintrag.id}" title="${name}">${motiv(eintrag)}<span class="kurz">${name}</span></a>`
  }).join('')
}

function markiereMenue(navigation,ziel) {
  const bisher=navigation.querySelector('a[aria-current]')
  if (bisher?.getAttribute('href')==='/os/'+ziel) return
  bisher?.removeAttribute('aria-current')
  const link=Array.from(navigation.querySelectorAll('a[href]')).find(a=>a.getAttribute('href')==='/os/'+ziel)
  link?.setAttribute('aria-current','page')
}

function zaehlerAktualisieren(feld,anzahl) {
  const wert=anzahl>0?String(anzahl):''
  if (feld.textContent===wert) return
  feld.textContent=wert
  feld.hidden=!wert
  if (feld.hidden) {
    feld.parentElement.removeAttribute('aria-description')
    return
  }
  if (feld.classList.contains('aufgaben')) {
    feld.parentElement.setAttribute('aria-description',aufgabenHinweis(anzahl))
  } else if (feld.classList.contains('fragen')) {
    feld.parentElement.setAttribute('aria-description',anzahl===1?'1 offene Diskussion':`${anzahl} offene Diskussionen`)
  }
}

let leistenProfil, leistenFoto
function leiste() {
  const konto=profil()
  const navigation=$('#navigation')
  const foto=daten.konten.find(k=>k.konto===konto.id)?.foto
  if (!navigation.firstElementChild || leistenProfil?.name!==konto.name || leistenProfil?.verwaltung!==konto.verwaltung) {
    leisteAufbauen(navigation,konto)
    leistenProfil=konto
  } else if (leistenFoto!==foto) {
    $('#profilknopf .person').outerHTML=bild(konto.name)
  }
  leistenFoto=foto
  listeAbgleichen($('#liste-projekte'),sortierteProjekte(),'projekt/',zeichen)
  listeAbgleichen($('#liste-teams'),daten.teams,'teams/',teambild)
  markiereMenue(navigation,seitenleistenZiel(menueZiel()))
  zaehlerAktualisieren($('#navigation .zahl.aufgaben'),meineAufgaben().length)
  zaehlerAktualisieren($('.zahl.fragen'),offene().filter(f=>!f.vorstellung).length)
  navigation.querySelector('a[href="/os/neuigkeiten"]').hidden=persoenlich().neuigkeiten===aktuelleVersion
  zaehlerAktualisieren($('.zahl.nachrichten'),gemeinsam.ungelesen())
  const pfad = navigationspfad()
  const glockenfokus=glocke.fokussiert()
  $('header').innerHTML=`<div class="zeile pfad" role="navigation" aria-label="Seitenpfad">
    ${taste('menue','seite','Seitenleiste öffnen')}
    ${pfad.map(([titel,ziel],i)=>i<pfad.length-1?`<a class="kurz" href="/os/${text(ziel)}">${text(titel)}</a>`:`<span class="kurz" aria-current="page">${text(titel)}</span>`).join(icon('rechts',13))}
  </div>
  <div class="zeile oben">
    <button type="button" id="anwesend" aria-haspopup="dialog" hidden></button>
    ${profil().testbetrieb?'<span class="markierung testbetrieb" title="Änderungen sind auch auf mitte.de sichtbar und können E-Mails auslösen.">Staging · Echte Daten</span>':''}
    ${taste('suche','suche','Suchen')}</div>`
  glocke.aktualisieren(glockenfokus)
  anwesenheit.aktualisieren()
  anrufe.aktualisieren()
}
