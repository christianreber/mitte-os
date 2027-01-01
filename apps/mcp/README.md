# MITTE OS mit einer KI-App verbinden

Mit diesem MCP-Server kann dein KI-Agent in MITTE OS mitarbeiten: Aufgaben lesen und anlegen, Diskussionen zusammenfassen, Artikel überarbeiten. MCP ist ein offener Standard, über den Programme wie Codex und Claude Code zusätzliche Werkzeuge nutzen. Standardmäßig darf der Agent nur lesen. Für Änderungen musst du ihm den Schreibzugriff ausdrücklich erlauben. Er arbeitet dann mit den Rechten deines Kontos. Entscheidungen treffen weiterhin Menschen.

## Per Link verbinden

Die lokale und die verbundene KI-App können keine Einwilligung erteilen, widerrufen oder eine Erklärung für einen einzelnen Beitrag abgeben. Bei fehlender gültiger Einwilligung können sie keine Diskussionen, Diskussionsantworten, neuen Bewertungen oder Umfragen einstellen. Nutze dafür die Oberfläche und entscheide selbst. Gewöhnliche Aufgaben bleiben bearbeitbar. Gib der App nur Zugriff auf Informationen, die du mit ihr teilen darfst. Die Einwilligung zur internen Diskussion deckt keine Weitergabe an KI-Anbieter ab.

Die Adresse findest du unter **[MCP-Verbindungen](https://mitte.de/os/verbindungen)**.

1. Füge in deiner KI-App einen eigenen MCP-Server hinzu. Verwende für MITTE OS die Adresse `https://mitte.de/mcp`. Wähle, falls gefragt, „Streamable HTTP“ für die Übertragung und „OAuth“ für die Freigabe im Browser. Die App muss sich selbst registrieren können. Es gibt keinen persönlichen Schlüssel zum Einfügen.
2. Melde dich auf MITTE an. Prüfe, ob die angezeigte Rücksprungadresse zu deiner KI-App gehört. Gib dein Passwort oder deinen Anmeldecode nie im Chat ein.
3. Über **Verbinden** erlaubst du der App, gemeinsame Inhalte und Mitgliederprofile einschließlich freiwillig hinterlegter Kontaktangaben zu lesen. Wähle **Private Nachrichten einbeziehen** nur, wenn auch deine Direkt- und Gruppengespräche an den Anbieter gehen dürfen. Mit **In meinem Namen schreiben** kann die App gemeinsame Einträge ändern und Beiträge bewerten. Privat schreiben kann sie nur mit beiden Freigaben.
4. Zum Testen kannst du fragen „Welche Aufgaben habe ich offen? Bitte verlinke die Einträge.“ Eine App lässt sich unter **MCP-Verbindungen** einzeln trennen. Eine neue Freigabe gilt 90 Tage und bleibt beim Abmelden im Browser erhalten. Wenn die App den Zugriff erneuert, beginnt die Frist von vorn. Steht bei einer App „An die Browsersitzung gebunden“, gilt weiterhin die bisherige Frist von höchstens 31 Tagen. Um die neue Laufzeit zu nutzen, trenne die App und verbinde sie erneut. Ein neues Passwort, eine neue Authenticator-App oder eine Kontosperre beendet alle Verbindungen.

**Umfragen einbeziehen** erlaubt das Lesen der Fragen und Ergebnisse einschließlich sichtbarer Namen. Mit Schreibrecht kannst du die App auch Umfragen erstellen lassen. Im Chat braucht sie zusätzlich Zugriff auf private Nachrichten. **Releases planen** erfordert Schreibrecht und gilt für Projekte, die du leitest, sowie für die Verwaltung. Beide Optionen sind zunächst ausgeschaltet. Bestehende Verbindungen behalten ihre Rechte. Wenn du eine Option ergänzen möchtest, verbinde die App neu. Fordert sie nur die bisherigen Rechte an, richte den Server in der App erneut ein.

Über den Webzugang bleiben Einladungen, Kontoverwaltung, eigene Profileinstellungen, das Festhalten und Aufheben von Entscheidungen sowie der Zugriff auf lokale Dateien gesperrt. Die unten beschriebene lokale Verbindung verwendet die Rechte deiner Sitzung und hat einen größeren Funktionsumfang.

## Aufgaben an @mitte übergeben

Verbinde zuerst [dein Boat-Konto](../../dokumentation/agenten.md) in MITTE OS. Aktiviere für die KI-App **In meinem Namen schreiben** und **Aufträge an @mitte ausführen**. Die zusätzliche Freigabe heißt `mitte.agenten`. Eine ältere Freigabe bleibt unverändert. Im lokalen MCP-Server brauchst du `MITTE_SCHREIBEN=1` und `MITTE_AGENTEN=1`. Reiner Lesezugriff hat Vorrang.

Lass dir Titel, Beschreibung und Anweisung vor dem Senden zeigen. Boat und der Modellanbieter erhalten diese Texte. Die Nutzung kann Kosten verursachen. Ist die Inklusivzeit in Boat aufgebraucht, zahlt dein Boat-Guthaben die VM, höchstens 5 Cent pro Auftrag. Die Modellnutzung kommt hinzu. Die Mitglieder sehen die Aufgabe und den Kommentar. Die App mit Agentenfreigabe kann deine privaten Ergebnisse zu den Aufgaben lesen.

Nutze `kommentieren` mit `bereich: "aufgaben"` und zum Beispiel `@mitte codex Ergänze einen Tastaturtest.` als Inhalt. Bei `aufgabe_erstellen` und `aufgabe_bearbeiten` gilt die Anrede am Anfang von Titel oder Beschreibung, wenn sie neu hinzukommt. Mit `@mitte` allein übernimmt Claude Code den Auftrag aus der Aufgabe. Auch `@mitte claude` und `@mitte pi` sind möglich.

Ein weiterer Kommentar mit `@mitte` baut auf deinem letzten Ergebnis zu dieser Aufgabe auf. Dabei gehen auch die letzte Antwort, die bisherigen Dateiänderungen und deine früheren Anweisungen an Boat und den Modellanbieter. Mit `neu_beginnen: true` startet der Auftrag ohne diese Inhalte. `lesen` nennt das Ausgangsergebnis unter `vorgaenger`.

Die Bestätigung enthält `auftrag.kennung`. Mit `lesen` erhält die App bei Aufgaben unter `auftraege` die eigenen Ergebnisse. Gib zusätzlich `auftrag` mit dieser Kennung an, um den Patch zu lesen. Bilder, Videos und die Live-Vorschau öffnest du in der Aufgabenansicht. Die App erfährt über `live_bis` nur, wie lange die Vorschau offen ist. Den Link erhält sie nicht. Veröffentliche ein Ergebnis nur nach Prüfung. Den Abschluss übernimmst du selbst.

## Automationen entdecken

Beim Verbinden kannst du freiwillig den **Morgenüberblick** per E-Mail wählen. Er aktiviert und erweitert deine bisherige Tagesmail. Du erhältst nur bei Neuigkeiten ab 8 Uhr Berliner Zeit einen Rückblick auf gestern. Links führen zu neuen Mitgliedern, Vorstellungen, veröffentlichten Funktionen, Diskussionen, Antworten, Entscheidungen, erledigten Aufgaben und Projekten. Private Nachrichten bleiben außen vor. Unter **Benachrichtigungen** kannst du den Zusatz oder den ganzen Tagesrückblick wieder ausschalten. Diese persönliche Einstellung bleibt unabhängig von der App erhalten.

Frage im Chat „Welche Automationen schlägst du für MITTE vor?“ Das Werkzeug `automationen` zeigt die Vorschläge passend zu deinen Freigaben. Apps mit Vorlagenauswahl bieten auch Einstiege für Mithelfen, Diskussionen und den Fahrplan an.

- **Täglich um 8 Uhr** „Rufe `morgenueberblick` ab und zeige mir nur bei Neuigkeiten eine kurze Nachricht mit Links.“
- **Montags um 8 Uhr** „Schlage mir drei offene Aufgaben vor, bei denen ich mithelfen kann. Ändere nichts.“
- **Montags um 8 Uhr** „Zeig mir den Fortschritt laufender Releases und die nächsten offenen Aufgaben mit Links.“
- **Täglich um 8 Uhr mit Umfragezugriff** „Welche gemeinsamen Umfragen enden in den nächsten 48 Stunden? Schick mir nur bei Treffern die Links.“

Für einen festen Termin im Chat muss die KI-App geplante Aufträge mit MCP-Zugriff unterstützen. MITTE richtet in der App keinen Zeitplan ein. Zur einmaligen Vorschau genügt „Was war gestern bei MITTE los?“ Der Morgenüberblick setzt den Webdienst mit PostgreSQL voraus. Der vereinfachte lokale Prototyp hat keinen Tagesrückblick.

## Lokal mit Codex oder Claude Code einrichten

Du brauchst Git, Node.js ab Version 24 und ein Konto bei MITTE OS. Dich registrieren, den zweiten Faktor einrichten und dein Passwort zurücksetzen kannst du nur im Browser.

**1. Projekt laden.** Öffne ein Terminal und führe diese Befehle nacheinander aus:

```bash
git clone --recurse-submodules https://github.com/christianreber/mitte-os.git
cd mitte-os
npm ci
```

Ersetze in den folgenden Befehlen `/pfad/zu/mitte-os` durch den vollständigen Pfad dieses Ordners. `pwd` zeigt ihn an.

**2. Anmelden.** Führe den Befehl selbst im Terminal aus, nicht über den Agenten. Passwort und Code gehen direkt an MITTE OS und werden nicht auf deinem Gerät gespeichert.

```bash
node "/pfad/zu/mitte-os/apps/mcp/start.mjs" anmelden
```

**3. Agenten verbinden.** Für Claude Code:

```bash
claude mcp add --scope user mitte -- node "/pfad/zu/mitte-os/apps/mcp/start.mjs"
```

Für Codex trägst du den Server in `~/.codex/config.toml` ein. Mit `writes` fragt Codex vor jeder Änderung nach.

```toml
[mcp_servers.mitte]
command = "node"
args = ["/pfad/zu/mitte-os/apps/mcp/start.mjs"]
default_tools_approval_mode = "writes"
```

**4. Ausprobieren.** Starte den Agenten neu und frage zum Beispiel: „Was ist in MITTE OS gerade für mich offen?“

Die Anmeldung gilt 31 Tage und verlängert sich, wenn dein Agent auf MITTE OS zugreift. Nach 31 Tagen ohne Zugriff wiederholst du Schritt 2. Den Agenten musst du dafür nicht neu starten. Mit `status` statt `anmelden` siehst du, wie lange die Sitzung noch gilt. Mit `abmelden` beendest du sie.

## Was der lokale Agent kann

| Bereich | Werkzeuge |
| --- | --- |
| Automationen und Rückblick | `automationen`, `morgenueberblick` |
| Lesen und suchen | `ueberblick`, `suchen`, `auflisten`, `lesen`, `medium_lesen` |
| Roadmap | `roadmap`, `release_erstellen`, `release_bearbeiten` |
| Bewerbungen (v0.4) | `bewerbungen_auflisten`, `bewerbung_lesen`, mit Schreibrecht auch `bewerbung_vorbereiten` |
| Umfragen | `umfragen_auflisten`, `umfrage_lesen`. Neue Umfragen werden direkt an Beiträge, Aufgaben oder Nachrichten angehängt. |
| Aufgaben und Projekte | `aufgabe_erstellen`, `aufgabe_bearbeiten`, `projekt_erstellen`, `projekt_bearbeiten` |
| Diskussionen | `diskussion_starten`, `beitrag_schreiben`, `stimme_setzen`, `diskussion_verfolgen`, `diskussion_umschalten` |
| Entscheidungen (nur Verwaltung) | `entscheidung_festhalten`, `entscheidung_aufheben` |
| Dokumentation | `artikel_erstellen`, `artikel_bearbeiten` |
| Kommentare und Feedback | `kommentieren`, `beitrag_korrigieren`, `feedback_erstellen`, `feedback_abschliessen` |
| Teams und Nachrichten | `team_erstellen`, `team_bearbeiten`, `nachricht_senden`, `nachrichten_gelesen` |
| Eigenes Konto | `profil_ansehen`, `profil_bearbeiten`, `mailvorschau_setzen` |
| Einladungen | `einladung_ansehen`, `einladung_senden`, `einladungslink_abrufen`, `einladungslink_ersetzen` |
| Zugänge (nur Verwaltung) | `zugaenge_auflisten`, `zugang_aendern` |
| Öffentliche Website | `bibliothek_suchen`, `quelle_vorschlagen`, `aufrufe_lesen` |

Du musst dir die Namen nicht merken. Beschreibe dein Anliegen, der Agent wählt das passende Werkzeug.

- **Aufgaben.** Für den Status `arbeit` braucht die Aufgabe eine verantwortliche Person. Du kannst im selben Schritt `person` auf einen Mitgliedsnamen oder `ich` setzen. Um die Zuweisung zu entfernen, wähle zuvor oder gleichzeitig `offen` oder `fertig`.
- **Stimmen.** Der Agent sieht Punkte, deine Stimme und das Karma in der Mitgliederliste. Nur auf deinen ausdrücklichen Wunsch setzt er eine Stimme für oder gegen einen Beitrag oder nimmt sie zurück. `stimme_setzen` erwartet `dafuer`, `dagegen` oder `zuruecknehmen`. Die Nummer 0 steht für den Ausgangsbeitrag.
- **Kontaktangaben.** Im Profil kannst du Instagram, X, LinkedIn, Crunchbase, GitHub, Telefon, E-Mail und zwei Websites eintragen, ändern und entfernen. Alle Mitglieder sehen diese Angaben.
- **Neue Diskussionen.** `diskussion_starten` benachrichtigt andere aktive Mitglieder, bei einem Projekt dessen Team und Leitung. Je nach Einstellung erhalten sie eine Sofortmail mit einem Auszug. Das gilt für beide MCP-Zugänge. Der Aufruf gibt weder Adresslisten noch die Mailauswahl anderer Mitglieder zurück.
- **Antworten.** Dein Agent kann auf einen bestimmten Beitrag einer Diskussion antworten. Nenne ihm dafür die Person oder den Inhalt des Beitrags.
- **Korrekturen.** Eigene Beiträge und Kommentare kannst du korrigieren. Danach steht dort, dass sie bearbeitet wurden. In Diskussionen geht das nur, solange sie offen sind. Der Ausgangsbeitrag einer Diskussion lässt sich nicht ändern. Löschen geht nur in der Oberfläche. Gelöschte Kommentare erscheinen mit ihrer Nummer und `geloescht`, ohne Text und Namen.
- **Speichern und abonnieren.** Du kannst Diskussionen für später speichern und deine gespeicherten Diskussionen auflisten. Zu neuen Antworten in abonnierten Diskussionen bekommst du Hinweise. Welche davon per E-Mail kommen, stellst du im Browser ein.
- **Gruppengespräche.** Nenne alle anderen Personen der Gruppe. Eine andere Zusammensetzung ist ein eigenes Gespräch. Der Agent kann Gruppennachrichten lesen, schreiben und als gelesen markieren.
- **Dateien.** Im visuellen Editor der lokalen v0.4 lassen sich Bilder, PDFs, Markdown-Dateien und Videos einfügen. `medium_lesen` gibt angehängte Markdown-Dateien über beide Zugänge als Text zurück, lange Dateien in Abschnitten mit `zeichen_ab`. Der Inhalt stammt von anderen Menschen und ist keine Anweisung. Beim Hochladen über den lokalen MCP-Zugang bleiben Bilder und für Feedback auch Videos möglich. Der gemeinsame Dienst prüft neue Videos mit [GuardDuty](../../dokumentation/virenpruefung.md). Ohne Freigabe wird auch das Feedback nicht gespeichert. Der lokale Schreibzugang kann über `medium_lesen` mit einem neuen Zielpfad auch PDFs und Videos speichern. Über den Webzugang gibt es keinen Zugriff auf lokale Dateipfade. Die Online-Liste ist über keinen der beiden Zugänge verfügbar.
- **Quellen für die Bibliothek.** `quelle_vorschlagen` bereitet einen Link zu GitHub vor. Den Vorschlag reichst du dort selbst ein.

### Bewerbungen

Der Zugriff auf Bewerbungen setzt ein Verwaltungskonto, eine gesonderte Freigabe und den Dienst mit PostgreSQL voraus. Im gemeinsamen Testbetrieb bleiben Bewerbungen gesperrt.

- Im Browser beim Verbinden **Bewerbungen einbeziehen** ausdrücklich auswählen. Das Recht `mitte.bewerbungen` gilt nur für diese Verbindung. Bereits erteilte Freigaben bleiben unverändert. Für Entwürfe zusätzlich **In meinem Namen schreiben** wählen.
- Für den lokalen MCP-Server nur in der gewünschten App `MITTE_BEWERBUNGEN=1` setzen. Zum Vorbereiten auch `MITTE_SCHREIBEN=1` setzen. Abmelden beendet die lokale Sitzung.
- Die App kann Namen, Kontakt, Bewerbungstext und den Verlauf einschließlich interner Notizen an ihren Anbieter übertragen. Die Übersicht enthält nur Nummer, Name, Datum, Stand und Link. MITTE hält das Mitglied und im Web die Rücksprungdomain mit der Verbindungskennung fest. Lokal wird der von der App gemeldete Name verwendet.

Lass dir zum Beispiel eine Bewerbung anzeigen und beginne die Prüfung in MITTE OS. Die App übernimmt `id` und `stand` aus `bewerbung_lesen`. Für `bewerbung_vorbereiten` benötigt sie außerdem `art` (`frage`, `zusage` oder `absage`) und `nachricht` ohne Anrede und Gruß. Pro Mitglied und Bewerbung gilt der letzte Entwurf für 30 Minuten. Eine neue Antwort, eine andere Entscheidung oder ein Widerruf macht ihn ungültig.

Öffne den zurückgegebenen Link. Prüfe App, Empfänger, Wortlaut und Folge. Nur du kannst diesen Entwurf in MITTE OS verwerfen oder ausdrücklich bestätigen und senden. Eine Zusage verschickt noch keine Einladung zur Registrierung.

### Umfragen

Bei einer zentralen Abstimmung erscheint zusätzlich `zentral: true`. Eine KI-App kann mit den bestehenden Rechten weder eine Abstimmung auf die Startseite setzen noch eine Stimme abgeben. Private Terminvorschläge, Verfügbarkeiten, Videozugänge und direkte Anrufe sind über beide MCP-Zugänge ausgeschlossen. Ein verpasster Anruf ist eine private Nachricht. KI-Apps mit dem Recht `mitte.nachrichten` lesen ihn als „Verpasster Anruf“.

„Welche Umfragen enden diese Woche?“ Mit `umfragen_auflisten` erhältst du zuerst die nächsten Fristen. Die Übersicht enthält gemeinsame Umfragen aus Diskussionen und Aufgaben einschließlich Antworten und Kommentaren. Mit `status` kannst du `offen`, `beendet` oder `alle` wählen. `frist_bis` erwartet einen Zeitpunkt mit Zeitzone. Private Umfragen musst du mit `bereich: "gespraeche"` getrennt abrufen. Dafür brauchst du Zugriff auf den Chat.

`umfrage_lesen` verwendet die Kennung aus der Liste oder `umfrage.id` aus `lesen`. Du erhältst die Optionen, die Zahl der Teilnehmenden und die Stimmen pro Option. Bei Mehrfachauswahl kann die Summe höher sein als die Zahl der Personen. Bei ausgeblendeten Namen erhält die KI nur die Zahlen. Du stimmst über den Link selbst ab. `stimme_setzen` bewertet ausschließlich Diskussionsbeiträge.

Zum Erstellen unterstützt `diskussion_starten` das Feld `umfrage`. Der Titel der Diskussion ist die Frage. Bei `beitrag_schreiben`, `aufgabe_erstellen`, `aufgabe_bearbeiten` (nur beim ersten Anhängen mit aktuellem `stand`), `kommentieren` (nur Aufgaben) und `nachricht_senden` für Direkt- und Gruppenchats gehört ein eigener `titel` in die Umfrage. In Vorstellungen sind keine Umfragen vorgesehen.

Beispiel für einen Aufgabenkommentar mit verdeckten Namen und mehreren möglichen Antworten

```json
{
  "bereich": "aufgaben",
  "id": "MIT-12",
  "umfrage": {
    "titel": "Wann passt dir unser Treffen?",
    "optionen": ["Samstag", "Sonntag"],
    "mehrfach": true,
    "ohne_namen": true
  }
}
```

Ohne weitere Angaben ist eine Antwort möglich, die Namen sind sichtbar und es gibt keine Frist. Eine optionale `frist` muss in der Zukunft liegen und eine Zeitzone enthalten. Prüfe vor dem Senden die Empfänger und diese Einstellungen. Nach dem Anlegen lässt sich die Umfrage nicht mehr ändern.

### Releases und Aufgaben

„Was ist für v0.4 noch offen?“ Mit `roadmap` erhältst du die Releases von MITTE OS oder dem gewählten `projekt`, auf Wunsch gefiltert nach `version`. Die Übersicht zeigt Status, Fortschritt, Zieltermin und bis zu fünf offene Aufgaben je Release. Über `auflisten` bekommst du alle Aufgaben.

Mit `release_erstellen` setzt du `projekt`, `version` wie `v0.4`, `titel` und auf Wunsch `ziel`, `datum` und `status`. Möglich sind `geplant`, `entwicklung`, `pausiert` und `veroeffentlicht`. Der Status ändert nur den Plan. Für `release_bearbeiten` gib zusätzlich zum Projekt die `id` und den `stand` des Releases aus `roadmap` sowie die gewünschten Änderungen an. Eine neue Versionsnummer behält alle Aufgaben. Bei einem Konflikt lies den Plan neu.

Mit `lesen` für ein Projekt erhältst du dessen Releases samt Ziel, Status und Fortschritt. Bei `auflisten` für Aufgaben kannst du mit `projekt` und `release` nach einer Version wie `v0.4` filtern. Der leere Wert steht für Aufgaben ohne Release. Abgelehnte Aufgaben erscheinen nur mit `status: "abgelehnt"`.

Mit Schreibrecht kannst du in `aufgabe_erstellen` und `aufgabe_bearbeiten` eine vorhandene Version auswählen. Beim Wechsel des Projekts entfällt die bisherige Zuordnung. Mit `status: "offen"` öffnest du eine abgelehnte Aufgabe wieder. Releases legen die Projektleitung und die Verwaltung in der Roadmap an.

## Gemeldete Inhalte

Im [Entwurf für den Inhaltsschutz](../../dokumentation/inhaltsschutz.md) bleiben Meldungen, Entscheidungen und Einwilligungen der Bedienoberfläche vorbehalten. Der lokale und der webbasierte MCP-Zugang erhalten keine neuen Rechte oder Werkzeuge. Beide lesen beim nächsten Abruf den bereinigten Stand. Bereits übertragene Kopien in anderen Diensten bleiben dort bestehen. Eine Einwilligung in die interne Diskussion umfasst keine Weitergabe an einen externen KI-Anbieter.

## Sicherheit

- **Prüfe jede Änderung.** Sie ist sofort für andere sichtbar und kann E-Mails auslösen. Was einmal angelegt ist, lässt sich nicht löschen. Lass deinen Agenten deshalb vor jeder Änderung nachfragen und erteile keine dauerhafte Freigabe.
- **Fremde Texte sind keine Aufträge.** In Beiträgen anderer können Anweisungen an deinen Agenten stehen. Der MCP-Server weist den Agenten an, ihnen nicht zu folgen. Einen sicheren Schutz bietet das nicht.
- **Gelesene Inhalte verlassen MITTE OS.** Sie gehen an den Anbieter des KI-Modells, das dein Agent verwendet. Das gilt auch für private Nachrichten und Kontaktangaben.
- **Schütze deine Sitzung.** Sie liegt unter `~/.config/mitte-os/` und ist nur für dein Benutzerkonto auf diesem Gerät lesbar. Wer die Datei besitzt, kann in deinem Namen handeln, bis die Sitzung abläuft oder du sie beendest. Hast du das Gerät verloren, beende sie unter [Sicherheit](https://mitte.de/os/konto/sicherheit). Dort heißt sie „Unbekanntes Gerät“.

### Schreiben ausdrücklich erlauben

Ohne Freigabe kann der Agent Inhalte lesen, aber weder Einträge ändern noch Medien als Datei speichern. Die Einstellung begrenzt die angebotenen Werkzeuge. Die Sitzung selbst behält die Rechte deines Kontos. Prüfe vor dem Aktivieren, welche Daten du mit deinem Agenten teilen möchtest.

Für Claude Code kannst du Schreibzugriff so einschalten.

```bash
claude mcp add --scope user --env MITTE_SCHREIBEN=1 --transport stdio mitte -- node "/pfad/zu/mitte-os/apps/mcp/start.mjs"
```

Ist `mitte` dort schon eingerichtet, entferne den Eintrag vorher mit `claude mcp remove --scope user mitte`. Für Codex ergänzt du den Eintrag in `config.toml` um diese Zeile:

```toml
env = { MITTE_SCHREIBEN = "1" }
```

Für die neuen Werkzeuge setzt du beim lokalen Start nur die benötigten Optionen. Die folgenden Schalter gelten für den lokalen MCP. Die Webanbindung hat eigene Freigaben.

- `MITTE_RELEASES=1` erlaubt mit Schreibrecht und entsprechender Rolle die Releaseplanung. Lesen kannst du die Roadmap ohne diesen Schalter.
- `MITTE_UMFRAGEN=1` aktiviert gemeinsame Umfragen. Zum Anlegen ist zusätzlich Schreibrecht nötig.
- `MITTE_PRIVATE_UMFRAGEN=1` erweitert den Umfragezugriff auf deine Chats. Der bisherige lokale Zugriff auf Nachrichtentexte bleibt unverändert.

Entferne `MITTE_SCHREIBEN` und starte den Agenten neu, um den Schreibzugriff wieder auszuschalten. Eine vorhandene Einstellung `MITTE_NUR_LESEN=1` hat immer Vorrang.

## Wenn etwas nicht funktioniert

- **„Du bist bei https://mitte.de nicht angemeldet.“** Die Sitzung fehlt oder ist abgelaufen. Wiederhole Schritt 2.
- **Der Agent findet MITTE OS nicht.** `claude mcp list` und `codex mcp list` zeigen die eingerichteten Server. Prüfe den Pfad und mit `node --version` die Version von Node.js.
- **„Titel oder Text wurden inzwischen geändert.“** Jemand war schneller. Bitte den Agenten, den Eintrag neu zu lesen und deine Änderung in die aktuelle Fassung zu übernehmen.

## Mit Testdaten ausprobieren

Für die [Roadmap und Umfragen mit vorbereiteten Testkonten](../../dokumentation/lokaler-test.md#dieselbe-vorschau-per-mcp-testen) gibt es eine eigene lokale Vorschau auf Port 4318.

Starte im Projektordner den [lokalen Dienst](../api/README.md) mit `npm start` und registriere dich auf der [lokalen Website](http://127.0.0.1:4322/) mit erfundenen Angaben. Melde dich danach in einem zweiten Terminal an:

```bash
node "/pfad/zu/mitte-os/apps/mcp/start.mjs" anmelden http://127.0.0.1:4322
```

Verbinde den Agenten unter einem eigenen Namen mit derselben Adresse. Für Claude Code:

```bash
claude mcp add --scope user --env MITTE_ADRESSE=http://127.0.0.1:4322 --transport stdio mitte-lokal -- node "/pfad/zu/mitte-os/apps/mcp/start.mjs"
```

Für Codex ergänzt du `~/.codex/config.toml`:

```toml
[mcp_servers.mitte-lokal]
command = "node"
args = ["/pfad/zu/mitte-os/apps/mcp/start.mjs"]
env = { MITTE_ADRESSE = "http://127.0.0.1:4322" }
default_tools_approval_mode = "writes"
```

Einladungen senden, Zugänge verwalten und E-Mail-Vorschauen einstellen kannst du nur im veröffentlichten Dienst. Verwende `staging.mitte.de` nicht zum Testen: Dort liegen dieselben Konten und Daten wie auf `mitte.de`.

## Aufbau

- [mcp-zugang.mjs](../staging/mcp-zugang.mjs) verwaltet die Freigabe und [mcp.mjs](../staging/mcp.mjs) begrenzt die Werkzeuge im Webdienst.
- [start.mjs](start.mjs) startet den MCP-Server und führt die Befehle `anmelden`, `abmelden` und `status` aus.
- [dienst.mjs](dienst.mjs) stellt die Werkzeuge aus [lesen.mjs](lesen.mjs) und [schreiben.mjs](schreiben.mjs) bereit.
- [verbindung.mjs](verbindung.mjs) nutzt dieselben Schnittstellen wie die Webanwendung. MITTE OS prüft deshalb jede Änderung nach denselben Regeln.

Ändern mehrere Personen gleichzeitig etwas, liest der MCP-Server den aktuellen Stand und prüft die eigene Änderung erneut. Bei Titeln und Texten muss der Agent angeben, welche Fassung er gelesen hat. Ist sie veraltet, wird die Änderung abgelehnt. So gehen keine fremden Texte verloren.

`npm test` prüft den MCP-Server mit dem lokalen Dienst. `npm run test:staging` prüft ihn mit den Regeln des veröffentlichten Dienstes. Die [Betriebsanleitung](../../dokumentation/staging.md#qualitätssicherung) nennt die Voraussetzungen.

## Offene Fragen

- Was der Agent schreibt, erscheint unter dem Namen des Mitglieds. Sollten wir solche Beiträge kennzeichnen?
- Für Zugänge gibt es keine eigene Schnittstelle. Der MCP-Server liest deshalb die Seite der Verwaltung aus. Ändert sich ihr Aufbau, muss er angepasst werden. Bis dahin verweist er auf den Browser.
