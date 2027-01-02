// Inboxes, navigation, and cross-project views of MITTE OS.
function prepare() {
  shared.initialize()
  for (const p of projects) {
    p.team ??= ({agenten:'technik',werkstatt:'produkt',zugang:'technik',finanzen:'forschung'})[p.id] || ''
  }
  if (!data.fassung) {
    const supplements = [
      ['agenten','Quellen für den Modellvergleich prüfen',sara,'arbeit','hoch'],
      ['agenten','Abbruch bei Erreichen des Budgets testen',jonas,'offen','hoch'],
      ['agenten','Testfälle für widersprüchliche Antworten sammeln',paul,'fertig','normal'],
      ['werkstatt','Projektansicht für kleine Bildschirme gestalten',lea,'arbeit','hoch'],
      ['werkstatt','Zuständigkeiten im Team anzeigen',jonas,'fertig','normal'],
      ['werkstatt','Diskussionen mit Entscheidungen verknüpfen',jonas,'fertig','normal'],
      ['zugang','Ablauf bei Geräteverlust prüfen',david,'offen','normal'],
      ['finanzen','Monatliche Kosten der Infrastruktur schätzen',paul,'offen','niedrig']
    ]
    for (const [project,title,person,status,priority] of supplements) {
      tasks.push({id:newId(),projekt: project,titel: title,person,status,prioritaet: priority,fertig:status==='fertig'})
    }
    data.fassung = 1
  }
  tasks.forEach((a,i)=>{
    a.nummer ??= i+1
    a.status ??= a.fertig?'fertig':'offen'
    a.prioritaet ??= 'normal'
    a.fertig = a.status==='fertig'
    a.kommentare ??= []
  })
  documentation.initialize()
}

function mainAreas(account) {
  return ['start',...(account.konferenz?['termine']:[]),'abstimmungen','fragen','aufgaben','wissen','mitglieder']
}
const areas = {
  start:['Start','start'], neuigkeiten:['Changelog','verlauf'],
  projekte:['Projekte','projekte'], aufgaben:['Aufgaben','aufgaben'],
  abstimmungen:['Abstimmungen','vergleich'], termine:['Termine','kalender'],
  fragen:['Diskussionen','diskussion'], entscheidungen:['Entscheidungen','entscheidung'], nachrichten:['Nachrichten','post'], wissen:['Dokumentation','buch'],
  mitglieder:['Mitglieder','team'], feedback:['Feedback','chat'], teams:['Teams','teams']
}
const shortcut = a=>'MIT-'+String(a.nummer).padStart(2,'0')
const teamOf = p=>data.teams.find(t=>t.id===p?.team)
const phaseTitle = ['In Arbeit','Als Nächstes','Später','Abgeschlossen','Geplant']
const planned = 4
// Plans without prioritization stay visible above the completed projects.
const order = [0,1,2,planned,3]
const sortedProjects = ()=>[...projects].sort((a,b)=>order.indexOf(a.phase)-order.indexOf(b.phase))
function stateIcon(i) {
  return `<span class="zustand z${i}">${icon(i===3?'fertig':'kreis',15)}</span>`
}
function projectList() {
  const row = sortedProjects()
  return `<section class="projekte">
     <div class="spalten"> <span>Projekt</span><span>Status</span><span>Team</span><span>Verantwortlich</span><span>Fortschritt</span> </div>
     ${row.map(p=>{
       const list=tasks.filter(a=>a.projekt===p.id && a.status!=='abgelehnt')
       const done=list.filter(a=>a.fertig).length
       const share=list.length?Math.round(done/list.length*100):0
       return `<a class="spalten" href="/os/projekt/${p.id}?aus=projekte">
         <span>${sign(p)}<strong class="kurz">${text(p.titel)}</strong></span>
         <span>${stateIcon(p.phase)}${phaseTitle[p.phase]}</span>
         <span>${text(teamOf(p)?.name||'Noch offen')}</span>
         <span>${p.person?image(p.person):''}${text(p.person||'Noch offen')}</span>
         <span class="fortschritt" title="${done} von ${list.length} Aufgaben erledigt"><progress aria-hidden="true" value="${share}" max="100"></progress>${list.length?share+' %':'–'}</span>
       </a>`
     }).join('')}
   </section>`
}
function projectOverview() {
  return header('Projekte',buttonElement('projekt',icon('plus',16)+' Neues Projekt','','primaer'))+projectList()
}
const taskStatus={offen:'Offen',arbeit:'In Arbeit',fertig:'Erledigt',abgelehnt:'Abgelehnt'}
const assignmentNeeded=a=>a.status==='offen' && !memberAccount(a.person)
const statusRank={arbeit:0,offen:1,fertig:2,abgelehnt:3}
function taskIcon(status) {
  return status==='abgelehnt'?'<span class="abgelehnt">'+icon('schliessen',14)+'</span>':stateIcon({offen:1,arbeit:0,fertig:3}[status])
}
const priorities={hoch:'Hoch',normal:'Normal',niedrig:'Niedrig'}
function taskList(list,plan) {
  const sorted=[...list].sort((a,b)=>statusRank[a.status]-statusRank[b.status])
  const next = {offen:'In Arbeit',arbeit:'Erledigt',fertig:'Offen',abgelehnt:'Offen'}
  const label = a=>assignmentNeeded(a)?'Offen · Person auswählen und starten':`${taskStatus[a.status]} · Auf „${next[a.status]}“ setzen`
  return `<div class="liste vorgaenge">${sorted.map(a=>`<div class="vorgang">
    <button class="symbol" data-aktion="fertig" data-wert="${a.id}" data-fertig="${a.fertig}" ${assignmentNeeded(a)?'aria-haspopup="dialog"':''} data-hilfe="${label(a)}" aria-label="${label(a)} · ${text(a.titel)}">${taskIcon(a.status)}</button>
    <a href="/os/${fromList('aufgabe/'+a.id)}">
      <span class="nummer">${shortcut(a)}</span>
      <span class="vorgangsinhalt">
        <strong>${text(a.titel)}</strong>
        ${a.release && !plan?releaseMarker(a):''}
        <span class="zuordnung">${page==='projekt' || plan?taskStatus[a.status]:a.projekt?projectName(a.projekt):'Ohne Projekt'}</span>
        <span title="Priorität ${priorities[a.prioritaet]}" class="prioritaet ${a.prioritaet}">${icon(a.prioritaet==='hoch'?'dringend':a.prioritaet,17)}</span>
        <span title="${text(a.person||'Nicht zugewiesen')}">${a.person?image(a.person):`<span class="person frei" aria-label="Nicht zugewiesen">${icon('person',14)}</span>`}</span>
      </span>
    </a>${plan?.length?releaseChange(a,plan):''}</div>`).join('') || '<p class="leer">Keine Aufgaben in dieser Ansicht.</p>'}</div>`
}
const taskFilter = {roadmap:'Roadmap',alle:'Alle Aufgaben',meine:'Meine Aufgaben',mithelfen:'Mithelfen',...taskStatus}
function myTasks() {
  const name=profile().name
  return tasks.filter(a=>a.person===name && a.status!=='fertig' && a.status!=='abgelehnt')
}
function taskNotice(count) {
  return count===1?'1 unerledigte Aufgabe für dich':count+' unerledigte Aufgaben für dich'
}
const startMarker=()=>'mitte.einstieg.v1.'+profile().id
let onboardingDone=false
function welcomeArea() {
  if (onboardingDone || personal().einstieg===false) return ''
  try { if (localStorage.getItem(startMarker())) return '' } catch {}
  const introduced=questions.some(f=>f.vorstellung && f.person===profile().name)
  return `<section class="einstieg" aria-labelledby="willkommen">
    <div class="verteilt"><h2 id="willkommen">Deine ersten Schritte</h2>
      <button type="button" class="weiter" data-aktion="einstieg-fertig">Ausblenden</button></div>
    <p>Wir entwickeln gemeinsam Ideen für eine moderne Demokratie. Was möchtest du beitragen?</p>
    <div class="startlinks"><a href="/os/${introduced?'fragen/vorstellungen':'frage/neu/vorstellungen?aus=start'}">${icon('team',16)}${introduced?'Mitglieder kennenlernen':'Stell dich vor'}</a>
      <a href="/os/fragen">${icon('diskussion',16)}Mitdiskutieren</a>
      <a href="/os/aufgaben/mithelfen">${icon('aufgaben',16)}Eine Aufgabe finden</a></div>
    <small>Deine Beiträge sind für alle Mitglieder sichtbar. Persönliche Nachrichten bleiben im jeweiligen Gespräch.</small>
  </section>`
}
function closeOnboarding() {
  onboardingDone=true
  void savePersonal({art:'einstieg',aktiv:false})
  try { localStorage.setItem(startMarker(),'1') } catch {}
  draw()
  mainPart.focus({preventScroll:true})
}

function helpOutNotice() {
  return `<details class="mithelfenhinweis" open>
    <summary>${icon('info',16)} So kannst du mithelfen ${icon('unten',14)}</summary>
    <p>MITTE steht noch ganz am Anfang. Wir brauchen deine Hilfe, ob für einen kurzen Test oder ein ganzes Projekt. Such dir eine Aufgabe aus und schreib im Kommentar, was du übernehmen möchtest.</p>
    <p>Dir fehlt etwas? <a class="textlink" href="/os/${fromList('aufgabe/neu')}">Lege eine Aufgabe an</a> und beschreibe, wobei du Unterstützung suchst.</p>
    <p>Du möchtest Code beitragen? Erstelle auf <a class="textlink" href="https://github.com/christianreber/mitte-os" target="_blank" rel="noopener noreferrer">GitHub</a> eine eigene Kopie von MITTE OS (Fork). Teste deine Änderung und schlage sie als Pull Request mit der Aufgabennummer vor.</p>
  </details>`
}

function taskListPage() {
  const my=myTasks()
  const active=id || 'alle'
  const title=header('Aufgaben',buttonElement('aufgabe',icon('plus',16)+' Neue Aufgabe','','primaer'))
  const person=active==='erstellt'?shared.mitglied(tabBar):null
  function content() {
    if (person) return taskList(tasks.filter(a=>a.erstelltVon===person.name))
    if (active==='roadmap') return roadmap()
    if (active==='mithelfen') return helpOutNotice()+helpRequests(joinIn())
    if (active==='meine') return taskList(my)
    return taskList(tasks.filter(a=>active==='alle'?a.status!=='abgelehnt':a.status===active))
  }
  const tabs=Object.entries(taskFilter).map(([target,title])=>{
    const current=active===target?'aria-current="page"':''
    const link=target==='meine' && my.length>0
      ?`<a href="/os/aufgaben/meine" ${current} aria-label="${title}" aria-description="${taskNotice(my.length)}">${title}<span class="zahl aufgaben">${my.length}</span></a>`
      :`<a href="/os/aufgaben/${target}" ${current}>${title}</a>`
    return target==='meine'?link+createdFilter('aufgaben',person):link
  })
  return title+`<div class="reiter listenfilter">${tabs.join('')}</div>`+content()
}

function taskPage() {
  if (id==='neu' || tabBar==='bearbeiten') return taskEditor()
  const a=tasks.find(a=>a.id===id)
  const origin=findQuestion(a.frage)
  const author=a.erstelltVon
    ? `<div class="autor">${profileReference(a.erstelltVon,`Erstellt von <strong>${text(a.erstelltVon)}</strong>`)}</div>`
    : ''
  return header(text(a.titel),toastRegion.gruppe(button('aufgabe','stift','Aufgabe bearbeiten',a.id),toastRegion.flag('aufgaben',a.id,a.erstelltVon)))+
    author+
    `<div class="metadaten eigenschaften">${taskFields(a)}</div>
    ${a.hilfe?`<section class="hilfeangabe" ${a.fertig || a.status==='abgelehnt'?'hidden':''}><strong>Hier wird Unterstützung gesucht</strong><small>${contactDetails(a.hilfe)}</small></section>`:''}
    ${toastRegion.stelle('aufgaben',a.id)}
    ${toastRegion.gesperrt('aufgaben',a.id)?'':a.inhalt?posts.lesen(a.inhalt):buttonElement('aufgabe','Beschreibung hinzufügen',a.id,'weiter')}
    ${polls.rahmen(a,'aufgaben/'+a.id)}
    ${origin?`<a class="weiter ursprung" href="/os/${resolution(origin)?'entscheidung':'frage'}/${origin.id}">Zur Begründung ${icon('rechts',16)}</a>`:''}
    ${discussionHistory(a.kommentare)}`
}

const manual = [
  ['aufgaben','Aufgaben erstellen und kommentieren','aufgaben',
    'Wähle „Neue Aufgabe“ und gib der Aufgabe einen Titel. Eine kurze Beschreibung hilft anderen, das Ziel zu verstehen. Ein Projekt ist optional. Ein Klick auf „Aufgaben“ in der Seitenleiste öffnet die Roadmap. Unter „Alle Aufgaben“ findest du die bisherige Aufgabenliste. Der Reiter „Von mir erstellt“ zeigt in Aufgaben und Diskussionen deine eigenen Einträge. Im Profil eines Mitglieds findest du die entsprechenden Listen dieser Person. „Meine Aufgaben“ zeigt und zählt deine offenen Aufgaben und die Aufgaben, die du gerade bearbeitest. Unter „Roadmap“ siehst du die geplanten Versionen eines Projekts. Wähle in einer Aufgabe zuerst das Projekt und dann das Release. „Abgelehnt“ nimmt sie aus der Planung. Unter „Abgelehnt“ kannst du sie wieder öffnen. Die Kommentare bleiben erhalten.',
    'Wenn du Hilfe brauchst, markiere die Aufgabe beim Bearbeiten mit „Hier wird Unterstützung gesucht“. Sie erscheint unter „Mithelfen“, bis du das Häkchen entfernst, die Aufgabe erledigst oder sie ablehnst. Das Symbol vor einer Aufgabe zeigt ihren Status. Ein Klick wechselt von „Offen“ zu „In Arbeit“, dann zu „Erledigt“ und wieder zu „Offen“. In der Aufgabe kannst du jederzeit Projekt, Priorität und Zuständigkeit ändern.','/os/aufgaben','Zu den Aufgaben'],
  ['schreiben','Texte formatieren und Bilder einfügen','stift',
    'Beim Schreiben siehst du Bilder, Überschriften, Zitate, Fettschrift, Listen und Links direkt im Text. Klicke auf ein Bild, um es zu vergrößern. Öffne ein PDF, um zu blättern oder die Datei herunterzuladen. Videos kannst du direkt im Text abspielen. Mit Escape schließt du die Vorschau. Das × entfernt die Datei. Mit ⌘ Z oder Strg Z holst du es zurück. Über „Markdown“ kannst du den Quelltext einblenden und bearbeiten. Die Vorschau zeigt auch Tabellen. Mit `**wichtig**` schreibst du **wichtig**, mit `*Hinweis*` schreibst du *Hinweis*. Eine Zeile mit `- ` beginnt eine Liste. Eine Leerzeile trennt zwei Absätze.\n\nMit `@` verweist du auf ein Mitglied oder eine Seite. Tippe einen Teil des Namens oder Titels und wähle den Eintrag aus. Der Name oder Seitentitel steht sofort im Text. Erwähnte Mitglieder werden benachrichtigt.',
    'Über das Plus fügst du Bilder, PDFs und Videos ein. Möglich sind bis zu 10 MB pro Datei und 25 MB zusammen. Beim Absenden prüft der gemeinsame Dienst neue PDFs und Videos mit Amazon GuardDuty in Frankfurt. Fehlt die Freigabe für eine Datei, wird der Beitrag nicht gespeichert. In der lokalen Testversion wird die Antwort nur simuliert. „Aa“ öffnet die Formatierung und die Vorschau. In Artikeln und Beschreibungen gibt es dafür eine Werkzeugleiste. Du kannst die Dateien auch ins Textfeld ziehen. Markiere in einer Diskussion eine Textstelle und wähle „Zitieren“, um sie mit einem Link zur Quelle in deine Antwort zu übernehmen. Mit „Entwurf sichern“ speicherst du deine Diskussion samt neuen Dateien und Umfrageoptionen als Datei. Wähle im leeren Editor „Entwurf öffnen“, um weiterzuschreiben. Über den Stift kannst du eigene Kommentare und in offenen Diskussionen ohne Umfrage auch deinen Startbeitrag bearbeiten. Mit dem Papierkorb löschst du eigene Kommentare für alle. Die Verwaltung kann alle Kommentare löschen. Bei abgeschlossenen Diskussionen bleibt der Verlauf sonst unverändert. Im Markdown-Quelltext kannst du den Text zwischen den eckigen Klammern durch eine Bildbeschreibung ersetzen. Die Eingabetaste beginnt eine neue Zeile. Mit ⌘ und Eingabe oder Strg und Eingabe sendest du einen Kommentar.','/os/wissen/neu','Artikel erstellen'],
  ['projekte','Projekt und Aufgabe','projekte',
    'Klicke neben „Projekte“ auf das Plus. Gib einen Namen ein und bestätige mit der Eingabetaste. Das Ziel kannst du später ergänzen. Im Projekt siehst du, welches Team und welche Person zuständig sind. „In Arbeit“, „Als Nächstes“ und „Später“ zeigen die Reihenfolge. Der Fortschritt berechnet sich aus dem Anteil erledigter Aufgaben.',
    'Wählst du in einem Projekt „Neue Aufgabe“, ist dieses Projekt vorausgewählt. Du kannst die Zuordnung vor oder nach dem Erstellen ändern.','/os/projekte','Zu den Projekten'],
  ['fragen','Von der Frage zur Entscheidung','diskussion',
    'Unter „Vorstellungen“ kannst du dich der Gruppe vorstellen. Für Fragen zu mehreren Projekten wähle „Allgemein“. Bei neuen allgemeinen Diskussionen erhalten die anderen Mitglieder eine E-Mail, bei Projektfragen das Team und die Projektleitung. Unter „Mein Profil → Benachrichtigungen“ kannst du diese Mails abbestellen. Sobald die Frage geklärt ist, kannst du sie abschließen. Unter „Abgeschlossen“ findest du die Beiträge und kannst die Diskussion bei Bedarf wieder öffnen.',
    'Ein Abschluss allein ist noch kein Beschluss. Die Verwaltung kann mit „Entscheidung festhalten“ das Ergebnis und die Begründung dokumentieren. Unter „Entscheidungen“ lässt sich daraus eine Aufgabe oder ein Projekt anlegen. Öffnet die Verwaltung die Frage wieder, bleibt die frühere Entscheidung im Verlauf erhalten.','/os/fragen','Zu den Diskussionen'],
  ['teams','Teams, Nachrichten und Zugang','team',
    'Unter „Nachrichten“ kannst du eine oder mehrere Personen auswählen. Alle in der Gruppe sehen die Antworten. Unter „Mitglieder“ suchst du nach Namen oder Orten. Beides lässt sich kombinieren, etwa „Lena Hamburg“. Die Liste ist nach Anzeigenamen sortiert. Wähle Name, Rolle, Karma oder Ort, um die Reihenfolge zu ändern. Ein zweiter Klick kehrt sie um. Über „Mitglieder“ in der Seitenleiste sortierst du wieder von A bis Z. Deine Suche bleibt erhalten. Über das Briefsymbol schreibst du der Person direkt. Ein Klick auf den Namen öffnet das Profil. Dein eigenes bearbeitest du mit dem Stift in deiner Zeile oder unter „Mein Profil“. Dort kannst du auch Links und Kontaktdaten ergänzen. Ein Team bündelt Mitglieder und Projekte. Wer dazugehört, kann seine Zusammensetzung bearbeiten.',
    'Im Profil unten links siehst du dein Konto und kannst dich abmelden. Unter „Sicherheit“ kannst du dein Konto löschen. Beende vorher deine laufenden Aufnahmen. Wenn nur noch du eine Aufnahme löschen kannst, fragt MITTE dafür gesondert nach. Deine Beiträge bleiben unter „Ehemaliges Mitglied“ erhalten. Alle Mitglieder sehen die gemeinsamen Inhalte, auch frühere Dokumentfassungen und Feedback mit Anhängen. Persönliche Nachrichten sehen nur die Beteiligten.','/os/teams','Zu den Teams']
]
