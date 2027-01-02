const people = [
  ['lea','Lea Wagner','Produktdesign'], ['jonas','Jonas Weber','Softwareentwicklung'],
  ['sara','Sara König','Forschung'], ['david','David Braun','Infrastruktur'], ['paul','Paul Berger','Produktentwicklung']
]
const alternatives = [
  ['JavaScript ohne Framework', 'React'],
  ['Cloudflare Workflows', 'eigene Warteschlange'],
  ['D1 und R2', 'PostgreSQL und Dateispeicher'],
  ['AI Gateway', 'eigene Anbindung je Anbieter']
]

// Fictional questions and votes for trying out the interface.
const examples = [
  [
    ['Oberfläche','maske','Hier stellen Mitglieder Fragen, vergleichen die Antworten der Modelle und prüfen die Quellen.',
      'Der Einstieg zeigt die offene Frage der Gruppe und den letzten eigenen Entwurf. Ein Klick öffnet den Vergleich mit dem bisherigen Stand.',
      'Findet eine neue Person ohne Einführung den Einwand, der zu einer Änderung geführt hat?',
      [
        ['Was sieht jemand beim ersten Besuch?',[
          [0,'Ich würde mit einer konkreten Frage starten. Erst wenn ich antworten möchte, brauche ich ein Konto.',4],
          [4,'Kann ich vorher sehen, wer an der Frage arbeitet und wer sie am Ende entscheidet?',2]
        ]],
        ['Wie unterscheiden wir einen privaten Entwurf von einem öffentlichen Vorschlag?',[
          [2,'Eine Vorschau vor dem Teilen sollte exakt zeigen, welche Beiträge, Quellen und Namen öffentlich werden.',2]
        ]]
      ]],
    ['Prüfregeln','liste','Vor dem Vergleich legt das Team fest, woran es eine gute Antwort erkennt und wann es den Versuch abbricht.',
      'Eine Person prüft die Antworten zuerst von Hand. Das Team wendet dann die bisherige und die vorgeschlagene Regel auf dieselben Antworten an. Welche Fehler erkennt nur eine der beiden Regeln?',
      'Eine neue Regel findet einen übersehenen Einwand, verliert aber eine wichtige Quelle. Wie machen wir diese Verschlechterung vor der Freigabe sichtbar?',
      [
        ['Wie schlagen wir eine neue Prüfregel vor?',[
          [1,'Wer einen Fehler findet, sollte eine neue Regel vorschlagen können. Über die Freigabe entscheidet das Team.',5],
          [0,'Können wir vor der Freigabe zeigen, was sich mit der neuen Regel an einem echten Beispiel ändert?',3],
          [2,'Ja, und bitte auch einen Fall zeigen, in dem die neue Regel schlechter abschneidet.',2]
        ]],
        ['Wer kann einen laufenden Versuch stoppen?',[
          [3,'Was passiert, wenn wir für dieselbe Anfrage mehrfach zahlen? Ich würde vor dem Start eine Kostengrenze festlegen.',3],
          [1,'Auch die Person, die den Versuch gestartet hat, sollte ihn jederzeit anhalten können.',2]
        ]]
      ]],
    ['KI-Modelle','modelle','Verschiedene Modelle bearbeiten dieselbe Aufgabe unabhängig voneinander. Abweichungen bleiben sichtbar.',
      'Ein gemeinsamer Zugang verbindet mehrere Anbieter. Zu jeder Antwort gehören Modell, Version, Eingaben und Quellen. Ein Wechsel des Modells startet einen eigenen Versuch.',
      'Zwei Modelle lesen dieselbe Quelle unterschiedlich. Kann eine dritte Person erkennen, welche Textstelle zu welcher Aussage geführt hat?',
      [['Wie gehen wir mit widersprüchlichen Antworten um?',[
        [2,'Zwei Modelle können sich auf denselben fehlerhaften Text stützen. Eine Mehrheit allein sagt wenig aus.',4],
        [0,'Ich würde beide Antworten mit den jeweiligen Originalstellen nebeneinander zeigen.',2]
      ]]]],
    ['Datenbasis','daten','Hier liegen die Quellen, die Versionen eines Entwurfs und die Begründungen für Entscheidungen.',
      'Jeder Versuch verweist auf eine feste Fassung der verwendeten Quellen. Persönliche Notizen bleiben von der öffentlichen Dokumentation getrennt.',
      'Lässt sich eine Entscheidung noch prüfen, wenn die ursprüngliche Quelle zwischenzeitlich geändert wurde?',
      [['Was müssen wir für jeden Versuch aufbewahren?',[
        [3,'Die Regelversion, verwendete Quellen und der Vergleich gehören für mich dazu. Bei privaten Gesprächen wäre ich vorsichtig.',2],
        [2,'Wie stellen wir sicher, dass ein privater Entwurf auch aus den Protokollen verschwindet?',1]
      ]]]]
  ],[
    ['Variantenvergleich','vergleich','Zwei Fassungen desselben Vorschlags stehen mit ihren Auswirkungen nebeneinander.',
      'Beide Fassungen erhalten dieselben Eingaben. Die Ansicht markiert ergänzte und verlorene Aussagen und verlinkt auf die Belege.',
      'Eine frühere Antwort übersah einen Widerspruch. Können Leser ihn nach der Änderung erkennen und den Quellen zuordnen?',
      [['Welche Unterschiede zeigen wir zuerst?',[[0,'Ich würde mit den Folgen für Betroffene beginnen. Die geänderte Regel kann man danach aufklappen.',3],[1,'Mir fehlt dabei ein Hinweis auf neue Fehler. Können wir die immer zeigen?',1]]]]],
    ['Testfall vorbereiten','stift','Ein Testfall enthält die Frage und die Quellen, die alle Modelle für ihre Antwort verwenden dürfen.',
      'Vor dem Start prüft ein Mitglied, welche Texte an die Anbieter gehen und was die Anfragen voraussichtlich kosten. Die eigene Antwort des Teams bleibt für die Modelle verborgen.',
      'Erkennt die Person vor dem Start, welche Inhalte an einen Modellanbieter gehen?',
      [['Wie genau muss die Testfrage formuliert sein?',[[4,'Ich würde die Frage vorab mit den ausgewählten Quellen zeigen. Dann können wir gemeinsam prüfen, ob sie sich damit beantworten lässt.',2],[0,'Was passiert, wenn ich noch keine Quellen ausgewählt habe?',0]]]]],
    ['Änderungen freigeben','schloss','Verantwortliche prüfen, ob eine vorgeschlagene Änderung für die ganze Gruppe gelten soll.',
      'Die Freigabe verweist auf die genaue Fassung, die Prüfergebnisse und die verbleibenden Bedenken. Bei einem Fehler kann die bisherige Regel wieder aktiviert werden.',
      'Ist nach einer Korrektur noch sichtbar, wer die ursprüngliche Fassung freigegeben hat und warum?',
      [['Wann brauchen wir ein zweites Paar Augen?',[[2,'Sobald eine Änderung für andere Menschen gilt, sollte eine zweite Person mitentscheiden.',4],[4,'Gilt das auch für die Korrektur eines Tippfehlers?',1]]]]],
    ['Verlauf','verlauf','Frühere Versuche und die Gründe für eine Änderung bleiben auffindbar.',
      'Der Verlauf verbindet jeden veröffentlichten Vorschlag mit der Diskussion und den zugehörigen Testfällen.',
      'Kann ein neues Teammitglied die abgelehnte Alternative und die offenen Einwände finden?',
      [['Wie machen wir verworfene Ideen wieder auffindbar?',[[0,'Wenn sich die Ausgangslage ändert, möchte ich sehen, warum wir eine Idee damals verworfen haben.',1]]]]]
  ],[
    ['Webanwendung','code','Die Plattform soll im Browser auf dem Desktop und auf dem Smartphone funktionieren.',
      'Zur Diskussion stehen eine schlanke Oberfläche mit HTML und JavaScript und eine Anwendung mit React und TypeScript. Beide müssten den Wechsel zwischen Modell, Diskussion und Entwurf flüssig halten.',
      'Wie aufwendig ist es in beiden Varianten, eine zusätzliche Ansicht mit denselben Daten zu bauen?',
      [['Brauchen wir für die erste Version schon React?',[[1,'Wenn mehrere Menschen gleichzeitig schreiben, müssen Modell und Diskussion denselben Stand zeigen. Dafür würde ich React einsetzen.',3],[3,'Ich würde zuerst die komplexeste Interaktion mit einfachem JavaScript testen. Wo spart uns React konkret Arbeit?',1]]]]],
    ['Ausführung','wolke','Die technische Umgebung führt längere Versuche auch dann aus, wenn alle das Fenster geschlossen haben.',
      'Als Kandidaten stehen Cloudflare Workflows und eine eigene Warteschlange mit unabhängigen Prozessen zur Diskussion. Das Team sollte die Prüfregeln auch lokal testen können.',
      'Eine Verbindung bricht nach dem Absenden ab. Kann das Team den Stand prüfen, ohne einen zweiten kostenpflichtigen Lauf zu starten?',
      [['Wie eng binden wir uns an Cloudflare?',[[3,'Ich würde die erste Version dort betreiben, aber die Regeln unabhängig vom Anbieter halten.',2],[1,'Können wir die gleichen Testfälle dann auch lokal ausführen?',2]]]]],
    ['Speicherung','daten','Die Plattform braucht einen gemeinsamen Stand für Beiträge und einen getrennten Ort für große Ergebnisse.',
      'Wir könnten mit D1 und R2 von Cloudflare starten. Die Alternative ist eine PostgreSQL-Datenbank mit separatem Dateispeicher.',
      'Wie schnell lassen sich gleichzeitig eingehende Beiträge korrekt zuordnen und als Verlauf laden?',
      [['Wann lohnt sich eine eigene PostgreSQL-Datenbank?',[[3,'Ich würde den Aufwand für Sicherungen und einen vollständigen Export als Erstes vergleichen.',2]]]]],
    ['Modellzugang','modelle','Über eine gemeinsame Schnittstelle kann das Team dieselbe Testfrage an verschiedene KI-Anbieter senden.',
      'Wir könnten ein fertiges AI Gateway nutzen oder je Anbieter eine kleine Übersetzungsschicht bauen. Zugangsschlüssel bleiben auf dem Server.',
      'Wird ein Ausfall klar angezeigt, auch wenn ein anderes Modell als Ersatz verfügbar wäre?',
      [['Wann darf ein Ersatzmodell einspringen?',[[2,'Für einen Vergleich würde ein stiller Wechsel das Ergebnis verfälschen.',3],[1,'Dann lieber den Lauf anhalten und den Wechsel als neuen Versuch starten.',2]]]]]
  ]
]

// Questions about drafts and open discussions have the same
// structure.
const names = people.map(p => p[1])
const [lea, jonas, sara, david, paul] = names
const phases = ['Jetzt', 'Als Nächstes', 'Später', 'Abgeschlossen']
const chapter = ['Architektur', 'Funktionen', 'Technologien']
function initialState() {
  const projects = [
    {id:'agenten', titel:'Modellvergleich', ziel:'Welche Fehler finden KI-Modelle im Vergleich zu einer Prüfung von Hand? Wie viel Zeit und Geld kostet jede Variante?', person:jonas, phase:0},
    {id:'werkstatt', titel:'Plattform', ziel:'Fragen besprechen, Entscheidungen begründen und gemeinsam an ihrer Umsetzung arbeiten.', person:lea, phase:0},
    {id:'zugang', titel:'Zugang und Sicherheit', ziel:'Die Mitarbeit freigeben und die Konten des Teams schützen.', person:david, phase:1},
    {id:'finanzen', titel:'Finanzierung', ziel:'Die Kosten für das erste Jahr schätzen und Möglichkeiten zur Finanzierung vergleichen.', person:paul, phase:2}
  ]
  const questions = []
  const now = Date.now()
  function question(id, title, project, person, reason, replies, before, draft='') {
    const time = now - before*60000
    const posts = replies.map(([who,content,count=0],i) =>
      ({person:names[who], inhalt: content, anzahl: count, zeit:time-(replies.length-1-i)*720000, zustimmung:[]}))
    const f = {id, titel: title, projekt: project, person, grund: reason, zeit: time, beitraege: posts, entwurf: draft, verlauf:[]}
    questions.push(f)
    return f
  }
  question('kosten','Wie finanzieren wir MITTE im ersten Jahr?', '', paul,
    'Welche Kosten fallen auch dann an, wenn wir alle ehrenamtlich arbeiten? Wie bewahren wir unsere Unabhängigkeit?',
    [[3,'Ich würde zunächst nur die laufenden Kosten für Server, Adressen und Werkzeuge erfassen.',3],
    [2,'Kleine regelmäßige Spenden könnten uns unabhängiger machen. Wie viel müssten wir dafür monatlich einnehmen?',4],
    [0,'Wir sollten auch zeigen, was ohne Spenden möglich wäre.',1]], 8)
  question('modelle','Welche KI-Modelle wollen wir einsetzen?', 'agenten', sara,
    'Wir könnten zwei Modelle dieselben Quellen prüfen lassen. Was vergleichen wir und wer bezahlt die Versuche?',
    [[1,'Ein einzelner Anbieter wäre leichter zu betreuen. Ein zweiter lohnt sich für mich nur, wenn er andere Fehler erkennt.',4],
    [3,'Wie wäre es mit höchstens 100 Euro für zehn öffentliche Testfälle? Sobald das Geld verbraucht ist, stoppen wir.',2],
    [0,'Ich möchte pro Antwort sehen, welche Quellen stimmen und wie viel die Prüfung gekostet hat.',3],
    [2,'Vergleichen wir die Ergebnisse auch mit einer Prüfung von Hand? Dann wissen wir, wie viel Zeit wir tatsächlich sparen.',2]], 26,'0/2')
  question('passwoerter','Wo verwalten wir unsere Passwörter?', 'zugang', david,
    'Wenn jemand das Team verlässt, müssen wir den Zugriff einzeln entziehen können. Bitte hier keine Zugangsdaten eintragen.',
    [[1,'Ein gemeinsamer Passwortmanager mit persönlichen Konten wäre mein Vorschlag.',3],[0,'Wer kann im Notfall den Zugang wiederherstellen?',1]], 84)
  question('form','Welche Gesellschaftsform passt zu uns?', '', lea,
    'Wer soll Verträge schließen, und wie sichern wir die Mitsprache der Mitglieder?',
    [[4,'Ich würde einen Verein und eine gemeinnützige GmbH vergleichen. Wer kann bei welchen Entscheidungen mitwirken?',2]], 182)
  question('kommentar','Wie kommentieren wir einzelne Entwürfe?', 'werkstatt', jonas,
    'Reicht ein Verweis auf die Ansicht oder brauchen wir eine Markierung direkt im Bild?',
    [[0,'Ich würde zunächst mit einer Frage pro Entwurf starten.',1]], 385)
  examples.forEach((group,g) => group.forEach((part,t) => part[5].forEach(([title,replies],i) =>
    question('skizze-'+g+t+i,title,'agenten',names[replies[0][0]],part[4],replies,1520+g*600+t*120+i*60,g+'/'+t))))
  function decided(id, title, project, person, result, reason, days) {
    const f = question(id,title,project,person,'',[],days*1440)
    f.verlauf.push({person, ergebnis: result, grund: reason, zeit:f.zeit})
  }
  decided('freigabe','Wer gibt Änderungen der Prüfregeln frei?', 'agenten', jonas,
    'Das Team prüft neue Regeln vor der Freigabe', 'An denselben Testfällen kann das Team erkennen, welche Fehler die neue Regel übersieht. Das kostet Zeit, macht die Entscheidung aber nachvollziehbar.',1)
  decided('konto','Wie sichern wir die Anmeldung ab?', 'zugang', david,
    'Zweiter Faktor für alle Mitglieder', 'Neben dem Passwort soll eine zweite Bestätigung nötig sein. Offen bleibt die Wiederherstellung bei Geräteverlust.',3)
  const introduction=question('neu-bei-mitte','Hallo, ich bin Sara', '', sara,
    'Ich recherchiere gerne und möchte herausfinden, wie wir die Quellen zu einem Vorschlag verständlich erklären können.',[],40)
  introduction.vorstellung=true
  const tasks = [
    {id:'a1',projekt:'agenten',titel:'Beispielquellen auswählen',person:sara,fertig:true},
    {id:'a2',projekt:'agenten',titel:'Ansicht für die Freigabe entwerfen',person:lea,frage:'freigabe',
      hilfe:{faehigkeiten:'Design',aufwand:'2 Stunden',kontakt:lea,einstieg:false,zeit:now-900000}},
    {id:'a3',projekt:'werkstatt',titel:'Ersten Besuch mit neuen Mitgliedern testen',person:lea,
      hilfe:{faehigkeiten:'Bedienung testen',aufwand:'20 Minuten',kontakt:lea,einstieg:true,zeit:now-600000}},
    {id:'a4',projekt:'zugang',titel:'Wiederherstellung des Zugangs skizzieren',person:david,frage:'konto'}
  ]
  return {projekte: projects, fragen: questions, aufgaben: tasks}
}
