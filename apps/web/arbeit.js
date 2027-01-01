// Eingänge, Navigation und projektübergreifende Ansichten von MITTE OS.
function vorbereiten() {
  gemeinsam.initialisieren()
  for (const p of projekte) {
    p.team ??= ({agenten:'technik',werkstatt:'produkt',zugang:'technik',finanzen:'forschung'})[p.id] || ''
  }
  if (!daten.fassung) {
    const ergaenzungen = [
      ['agenten','Quellen für den Modellvergleich prüfen',sara,'arbeit','hoch'],
      ['agenten','Abbruch bei Erreichen des Budgets testen',jonas,'offen','hoch'],
      ['agenten','Testfälle für widersprüchliche Antworten sammeln',paul,'fertig','normal'],
      ['werkstatt','Projektansicht für kleine Bildschirme gestalten',lea,'arbeit','hoch'],
      ['werkstatt','Zuständigkeiten im Team anzeigen',jonas,'fertig','normal'],
      ['werkstatt','Diskussionen mit Entscheidungen verknüpfen',jonas,'fertig','normal'],
      ['zugang','Ablauf bei Geräteverlust prüfen',david,'offen','normal'],
      ['finanzen','Monatliche Kosten der Infrastruktur schätzen',paul,'offen','niedrig']
    ]
    for (const [projekt,titel,person,status,prioritaet] of ergaenzungen) {
      aufgaben.push({id:neuId(),projekt,titel,person,status,prioritaet,fertig:status==='fertig'})
    }
    daten.fassung = 1
  }
  aufgaben.forEach((a,i)=>{
    a.nummer ??= i+1
    a.status ??= a.fertig?'fertig':'offen'
    a.prioritaet ??= 'normal'
    a.fertig = a.status==='fertig'
    a.kommentare ??= []
  })
  dokumentation.initialisieren()
}

function hauptbereiche(konto) {
  return ['start',...(konto.konferenz?['termine']:[]),'abstimmungen','fragen','aufgaben','wissen','mitglieder']
}
const bereiche = {
  start:['Start','start'], neuigkeiten:['Changelog','verlauf'],
  projekte:['Projekte','projekte'], aufgaben:['Aufgaben','aufgaben'],
  abstimmungen:['Abstimmungen','vergleich'], termine:['Termine','kalender'],
  fragen:['Diskussionen','diskussion'], entscheidungen:['Entscheidungen','entscheidung'], nachrichten:['Nachrichten','post'], wissen:['Dokumentation','buch'],
  mitglieder:['Mitglieder','team'], feedback:['Feedback','chat'], teams:['Teams','teams']
}
const kuerzel = a=>'MIT-'+String(a.nummer).padStart(2,'0')
const teamVon = p=>daten.teams.find(t=>t.id===p?.team)
const phasentitel = ['In Arbeit','Als Nächstes','Später','Abgeschlossen','Geplant']
const geplant = 4
// Planungen ohne Priorisierung bleiben vor den abgeschlossenen Projekten sichtbar.
const reihenfolge = [0,1,2,geplant,3]
const sortierteProjekte = ()=>[...projekte].sort((a,b)=>reihenfolge.indexOf(a.phase)-reihenfolge.indexOf(b.phase))
function standSymbol(i) {
  return `<span class="zustand z${i}">${icon(i===3?'fertig':'kreis',15)}</span>`
}
function projektliste() {
  const reihe = sortierteProjekte()
  return `<section class="projekte">
     <div class="spalten"> <span>Projekt</span><span>Status</span><span>Team</span><span>Verantwortlich</span><span>Fortschritt</span> </div>
     ${reihe.map(p=>{
       const liste=aufgaben.filter(a=>a.projekt===p.id && a.status!=='abgelehnt')
       const fertig=liste.filter(a=>a.fertig).length
       const anteil=liste.length?Math.round(fertig/liste.length*100):0
       return `<a class="spalten" href="/os/projekt/${p.id}?aus=projekte">
         <span>${zeichen(p)}<strong class="kurz">${text(p.titel)}</strong></span>
         <span>${standSymbol(p.phase)}${phasentitel[p.phase]}</span>
         <span>${text(teamVon(p)?.name||'Noch offen')}</span>
         <span>${p.person?bild(p.person):''}${text(p.person||'Noch offen')}</span>
         <span class="fortschritt" title="${fertig} von ${liste.length} Aufgaben erledigt"><progress aria-hidden="true" value="${anteil}" max="100"></progress>${liste.length?anteil+' %':'–'}</span>
       </a>`
     }).join('')}
   </section>`
}
function projektuebersicht() {
  return kopf('Projekte',knopf('projekt',icon('plus',16)+' Neues Projekt','','primaer'))+projektliste()
}
const aufgabenStatus={offen:'Offen',arbeit:'In Arbeit',fertig:'Erledigt',abgelehnt:'Abgelehnt'}
const zuweisungNoetig=a=>a.status==='offen' && !mitgliedskonto(a.person)
const statusRang={arbeit:0,offen:1,fertig:2,abgelehnt:3}
function aufgabenSymbol(status) {
  return status==='abgelehnt'?'<span class="abgelehnt">'+icon('schliessen',14)+'</span>':standSymbol({offen:1,arbeit:0,fertig:3}[status])
}
const prioritaeten={hoch:'Hoch',normal:'Normal',niedrig:'Niedrig'}
function aufgabenliste(liste,plan) {
  const sortiert=[...liste].sort((a,b)=>statusRang[a.status]-statusRang[b.status])
  const naechster = {offen:'In Arbeit',arbeit:'Erledigt',fertig:'Offen',abgelehnt:'Offen'}
  const beschriftung = a=>zuweisungNoetig(a)?'Offen · Person auswählen und starten':`${aufgabenStatus[a.status]} · Auf „${naechster[a.status]}“ setzen`
  return `<div class="liste vorgaenge">${sortiert.map(a=>`<div class="vorgang">
    <button class="symbol" data-aktion="fertig" data-wert="${a.id}" data-fertig="${a.fertig}" ${zuweisungNoetig(a)?'aria-haspopup="dialog"':''} data-hilfe="${beschriftung(a)}" aria-label="${beschriftung(a)} · ${text(a.titel)}">${aufgabenSymbol(a.status)}</button>
    <a href="/os/${ausListe('aufgabe/'+a.id)}">
      <span class="nummer">${kuerzel(a)}</span>
      <span class="vorgangsinhalt">
        <strong>${text(a.titel)}</strong>
        ${a.release && !plan?releaseMarke(a):''}
        <span class="zuordnung">${seite==='projekt' || plan?aufgabenStatus[a.status]:a.projekt?projektname(a.projekt):'Ohne Projekt'}</span>
        <span title="Priorität ${prioritaeten[a.prioritaet]}" class="prioritaet ${a.prioritaet}">${icon(a.prioritaet==='hoch'?'dringend':a.prioritaet,17)}</span>
        <span title="${text(a.person||'Nicht zugewiesen')}">${a.person?bild(a.person):`<span class="person frei" aria-label="Nicht zugewiesen">${icon('person',14)}</span>`}</span>
      </span>
    </a>${plan?.length?releaseWechsel(a,plan):''}</div>`).join('') || '<p class="leer">Keine Aufgaben in dieser Ansicht.</p>'}</div>`
}
const aufgabenfilter = {roadmap:'Roadmap',alle:'Alle Aufgaben',meine:'Meine Aufgaben',mithelfen:'Mithelfen',...aufgabenStatus}
function meineAufgaben() {
  const name=profil().name
  return aufgaben.filter(a=>a.person===name && a.status!=='fertig' && a.status!=='abgelehnt')
}
function aufgabenHinweis(anzahl) {
  return anzahl===1?'1 unerledigte Aufgabe für dich':anzahl+' unerledigte Aufgaben für dich'
}
const startMarke=()=>'mitte.einstieg.v1.'+profil().id
let einstiegErledigt=false
function willkommensbereich() {
  if (einstiegErledigt || persoenlich().einstieg===false) return ''
  try { if (localStorage.getItem(startMarke())) return '' } catch {}
  const vorgestellt=fragen.some(f=>f.vorstellung && f.person===profil().name)
  return `<section class="einstieg" aria-labelledby="willkommen">
    <div class="verteilt"><h2 id="willkommen">Deine ersten Schritte</h2>
      <button type="button" class="weiter" data-aktion="einstieg-fertig">Ausblenden</button></div>
    <p>Wir entwickeln gemeinsam Ideen für eine moderne Demokratie. Was möchtest du beitragen?</p>
    <div class="startlinks"><a href="/os/${vorgestellt?'fragen/vorstellungen':'frage/neu/vorstellungen?aus=start'}">${icon('team',16)}${vorgestellt?'Mitglieder kennenlernen':'Stell dich vor'}</a>
      <a href="/os/fragen">${icon('diskussion',16)}Mitdiskutieren</a>
      <a href="/os/aufgaben/mithelfen">${icon('aufgaben',16)}Eine Aufgabe finden</a></div>
    <small>Deine Beiträge sind für alle Mitglieder sichtbar. Persönliche Nachrichten bleiben im jeweiligen Gespräch.</small>
  </section>`
}
function einstiegSchliessen() {
  einstiegErledigt=true
  void persoenlichSpeichern({art:'einstieg',aktiv:false})
  try { localStorage.setItem(startMarke(),'1') } catch {}
  zeichnen()
  hauptteil.focus({preventScroll:true})
}

function mithelfenHinweis() {
  return `<details class="mithelfenhinweis" open>
    <summary>${icon('info',16)} So kannst du mithelfen ${icon('unten',14)}</summary>
    <p>MITTE steht noch ganz am Anfang. Wir brauchen deine Hilfe, ob für einen kurzen Test oder ein ganzes Projekt. Such dir eine Aufgabe aus und schreib im Kommentar, was du übernehmen möchtest.</p>
    <p>Dir fehlt etwas? <a class="textlink" href="/os/${ausListe('aufgabe/neu')}">Lege eine Aufgabe an</a> und beschreibe, wobei du Unterstützung suchst.</p>
    <p>Du möchtest Code beitragen? Erstelle auf <a class="textlink" href="https://github.com/christianreber/mitte-os" target="_blank" rel="noopener noreferrer">GitHub</a> eine eigene Kopie von MITTE OS (Fork). Teste deine Änderung und schlage sie als Pull Request mit der Aufgabennummer vor.</p>
  </details>`
}

function aufgabenSeite() {
  const meine=meineAufgaben()
  const aktiv=id || 'alle'
  const titel=kopf('Aufgaben',knopf('aufgabe',icon('plus',16)+' Neue Aufgabe','','primaer'))
  const person=aktiv==='erstellt'?gemeinsam.mitglied(reiter):null
  function inhalt() {
    if (person) return aufgabenliste(aufgaben.filter(a=>a.erstelltVon===person.name))
    if (aktiv==='roadmap') return roadmap()
    if (aktiv==='mithelfen') return mithelfenHinweis()+hilfegesuche(mitmachen())
    if (aktiv==='meine') return aufgabenliste(meine)
    return aufgabenliste(aufgaben.filter(a=>aktiv==='alle'?a.status!=='abgelehnt':a.status===aktiv))
  }
  const tabs=Object.entries(aufgabenfilter).map(([ziel,titel])=>{
    const aktuell=aktiv===ziel?'aria-current="page"':''
    const link=ziel==='meine' && meine.length>0
      ?`<a href="/os/aufgaben/meine" ${aktuell} aria-label="${titel}" aria-description="${aufgabenHinweis(meine.length)}">${titel}<span class="zahl aufgaben">${meine.length}</span></a>`
      :`<a href="/os/aufgaben/${ziel}" ${aktuell}>${titel}</a>`
    return ziel==='meine'?link+erstelltFilter('aufgaben',person):link
  })
  return titel+`<div class="reiter listenfilter">${tabs.join('')}</div>`+inhalt()
}

function aufgabenseite() {
  if (id==='neu' || reiter==='bearbeiten') return aufgabenEditor()
  const a=aufgaben.find(a=>a.id===id)
  const ursprung=findeFrage(a.frage)
  const autor=a.erstelltVon
    ? `<div class="autor">${profilverweis(a.erstelltVon,`Erstellt von <strong>${text(a.erstelltVon)}</strong>`)}</div>`
    : ''
  return kopf(text(a.titel),meldestelle.gruppe(taste('aufgabe','stift','Aufgabe bearbeiten',a.id),meldestelle.flagge('aufgaben',a.id,a.erstelltVon)))+
    autor+
    `<div class="metadaten eigenschaften">${aufgabenFelder(a)}</div>
    ${a.hilfe?`<section class="hilfeangabe" ${a.fertig || a.status==='abgelehnt'?'hidden':''}><strong>Hier wird Unterstützung gesucht</strong><small>${kontaktdaten(a.hilfe)}</small></section>`:''}
    ${meldestelle.stelle('aufgaben',a.id)}
    ${meldestelle.gesperrt('aufgaben',a.id)?'':a.inhalt?beitraege.lesen(a.inhalt):knopf('aufgabe','Beschreibung hinzufügen',a.id,'weiter')}
    ${umfragen.rahmen(a,'aufgaben/'+a.id)}
    ${ursprung?`<a class="weiter ursprung" href="/os/${beschluss(ursprung)?'entscheidung':'frage'}/${ursprung.id}">Zur Begründung ${icon('rechts',16)}</a>`:''}
    ${diskussionsverlauf(a.kommentare)}`
}

const handbuch = [
  ['aufgaben','Aufgaben erstellen und kommentieren','aufgaben',
    'Wähle „Neue Aufgabe“ und gib der Aufgabe einen Titel. Eine kurze Beschreibung hilft anderen, das Ziel zu verstehen. Ein Projekt ist optional. Ein Klick auf „Aufgaben“ in der Seitenleiste öffnet die Roadmap. Unter „Alle Aufgaben“ findest du die bisherige Aufgabenliste. Der Reiter „Von mir erstellt“ zeigt in Aufgaben und Diskussionen deine eigenen Einträge. Im Profil eines Mitglieds findest du die entsprechenden Listen dieser Person. „Meine Aufgaben“ zeigt und zählt deine offenen Aufgaben und die Aufgaben, die du gerade bearbeitest. Unter „Roadmap“ siehst du die geplanten Versionen eines Projekts. Wähle in einer Aufgabe zuerst das Projekt und dann das Release. „Abgelehnt“ nimmt sie aus der Planung. Unter „Abgelehnt“ kannst du sie wieder öffnen. Die Kommentare bleiben erhalten.',
    'Mit @mitte am Anfang eines Kommentars kannst du in einem eingerichteten Arbeitsbereich die Aufgabe an Claude Code, Codex oder Pi übergeben. Ohne weitere Angabe übernimmt Claude Code, mit „@mitte codex“ wählst du einen anderen Agenten. Boat und der Modellanbieter erhalten Titel, Beschreibung und deine Anweisung, bei weiteren Aufträgen auch das letzte Ergebnis. VM und Modell laufen auf deine Kosten. Das Ergebnis siehst du an der Aufgabe. Den Status änderst du selbst. Wenn du Hilfe brauchst, markiere die Aufgabe beim Bearbeiten mit „Hier wird Unterstützung gesucht“. Sie erscheint unter „Mithelfen“, bis du das Häkchen entfernst, die Aufgabe erledigst oder sie ablehnst. Das Symbol vor einer Aufgabe zeigt ihren Status. Ein Klick wechselt von „Offen“ zu „In Arbeit“, dann zu „Erledigt“ und wieder zu „Offen“. In der Aufgabe kannst du jederzeit Projekt, Priorität und Zuständigkeit ändern.','/os/aufgaben','Zu den Aufgaben'],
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
