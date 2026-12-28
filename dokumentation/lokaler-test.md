# MITTE OS lokal testen

Starte im Projektordner `npm start` und öffne [die lokale Website](http://127.0.0.1:4322/). MITTE OS liest die öffentliche Website aus dem benachbarten Ordner `../mitte/website`. Mit der Umgebungsvariable `MITTE_WEBSITE` kannst du einen anderen lokalen Website-Ordner angeben. Ohne diese Dateien erscheint eine einfache Startseite mit den Kontofunktionen. Das Testen ändert die öffentliche Website nicht.

## Profile, Texte und Bewerbungen

Starte mit der [isolierten PostgreSQL-Testinstanz](staging.md#qualitätssicherung) und gesetztem `MITTE_TEST_SOCKET` den Befehl `node tests/zusammenarbeit-vorschau.mjs 4328` und öffne die [gemeinsame Vorschau für v0.4](http://127.0.0.1:4328/os/). Sie enthält auch die Roadmap, Abstimmungen, Umfragen und Termine. Die erfundenen Testkonten `kim@example.org` (Verwaltung), `max@example.org`, `lea@example.org` und `jonas@example.org` verwenden das lokale Testpasswort `Mitte-Roadmap-2026!` und den App-Code `123456`. E-Mails bleiben im Arbeitsspeicher. Beim Beenden mit Strg+C wird die Prüfdatenbank entfernt.

- Unter [Neue Nachricht](http://127.0.0.1:4328/os/nachrichten/neu) kannst du im Feld **An** nach Vor- und Nachnamen suchen. Probiere die Pfeiltasten und bestätige mit der Eingabetaste. Mit Escape leerst du die Suche. Wähle eine zweite Person für einen Gruppenchat.
- Öffne die [Diskussion](http://127.0.0.1:4328/os/frage/04abcde0-1234-41bc-beef-001122334456), beginne eine Antwort und wähle ein Profilbild. Schließe die Vorschau mit Escape. Bearbeite als Kim den eigenen Beitrag mit Liste, Link und Erwähnung. Über **Markdown** kannst du den gespeicherten Text kontrollieren.
- Melde dich in zwei Browsern als Kim und Max an. Öffne als Kim die Aufgaben und als Max die Nachrichten. Über **Online** oben rechts kannst du auf jeder Seite des Arbeitsbereichs das andere Profil oder eine Direktnachricht öffnen. In schmalen Fenstern genügt ein Klick auf die Zahl neben dem grünen Punkt. Nach fünf Minuten ohne Eingabe verschwindet das Profil beim nächsten Abgleich. Der App-Download steht im Kontomenü.
- Öffne in beiden Listen **Von mir erstellt**. Vergleiche die Treffer mit den Links im Profil. Unterscheide bei Aufgaben zwischen Ersteller und zuständiger Person.
- Füge in eine Diskussion ein mehrseitiges PDF und ein kurzes Video ein. Blättere mit den Pfeiltasten, lade das PDF herunter und spiele das Video im Text ab. Prüfe beides nach „Entwurf sichern“, „Entwurf öffnen“ und nach dem Absenden mit einem zweiten Konto.
- Tippe eine Antwort, füge ein Bild und direkt danach ein PDF ein. Gehe von der Leerzeile darunter mit ↑ vor das PDF und drücke Enter. Nur das PDF rückt nach unten. Lösche den Umbruch mit Rückschritt. Prüfe auch den Klick links neben dem PDF, die Auswahl mit Umschalt + →, Ausschneiden, Einfügen und Rückgängig in Chrome und Safari.
- Markiere auf einem schmalen Bildschirm einen Satz in einer Antwort und wähle **Zitieren**. Mit der Tastatur geht das per Tab und Eingabe. Ändere das Original, prüfe den erhaltenen Wortlaut und folge dem Namen zur Quelle.
- Erstelle mit Kim eine allgemeine Diskussion mit mehreren Absätzen und Bildern. Prüfe, dass jedes Bild nur im Text erscheint. Öffne ein Bild per Klick und schließe die Vorschau mit Escape. Entferne ein Bild über das × und hole es mit ⌘ Z oder Strg Z zurück. Nach dem Absenden kann Max unter **Mein Profil → Benachrichtigungen → Lokales Testpostfach** die E-Mail öffnen. Schalte bei Max die Sofortmails für neue Diskussionen aus. Ein weiteres Thema ohne Erwähnung erscheint für Max nur im Posteingang und gegebenenfalls im Rückblick.
- Als Kim siehst du in den [Bewerbungen](http://127.0.0.1:4328/os/mitglieder/bewerbungen) je einen Entwurf für Rückfrage, Zusage und Absage. Bestätige oder verwirf einen davon. Die Entwürfe sind ab dem Start 30 Minuten lang gültig. Als Max darfst du sie nicht sehen. Für weitere Entwürfe kannst du [MCP](../apps/mcp/README.md#bewerbungen) mit der lokalen Adresse verwenden.

## Virenprüfung im Editor ausprobieren

Die gemeinsame PostgreSQL-Vorschau simuliert die Antwort von GuardDuty im Arbeitsspeicher. Es findet kein echter Virenscan statt. Neue Dateien bleiben auf dem Rechner. Erzeuge zwei harmlose Beispieldateien im Projektordner mit freien Dateinamen.

```sh
node --input-type=module -e "import {writeFileSync} from 'node:fs'; import {freigabe,ablehnung} from './tests/pruefkopien.mjs'; writeFileSync('Freigabe.pdf',freigabe,{flag:'wx'}); writeFileSync('Ablehnung.pdf',ablehnung,{flag:'wx'})"
```

Lege eine Diskussion mit Titel und Text an. Füge `Ablehnung.pdf` ein und sende ab. Der Editor bleibt mit dem vollständigen Entwurf geöffnet. Das zweite Konto sieht keinen Beitrag. Ersetze die Datei durch `Freigabe.pdf` und sende erneut. Jetzt kann das zweite Konto den Beitrag samt PDF öffnen. Nur die exakten Testdaten der roten PDF-Seite lösen die simulierte Ablehnung aus. Eine Umbenennung hat keinen Einfluss.

## Abstimmungen, Terminfindung und Video lokal testen

In der gemeinsamen Vorschau kannst du direkt mit den folgenden Schritten beginnen. Für Video müssen beim Start die unten genannten LiveKit-Variablen für einen lokalen Server gesetzt sein. Ohne ihn enthalten die Testtermine Beispiellinks.

Für einen separaten Test ohne PostgreSQL starte `node tests/roadmap-vorschau.mjs 4319 --termine` und öffne die [Startseite](http://127.0.0.1:4319/os/). Die Testkonten `kim@example.org`, `max@example.org`, `lea@example.org` und `jonas@example.org` verwenden das lokale Testpasswort `Mitte-Roadmap-2026!`. Die Vorschau läuft nur auf diesem Computer. Beim Beenden entfallen alle Testdaten.

1. Vergleiche unter **Abstimmungen** das zentrale Meinungsbild mit der kurzen Umfrage zum Wochenrückblick in **Diskussionen**. Die zentrale Abstimmung braucht eine Frist. Die Ergebnisse sind unverbindlich. Ein Beschluss bleibt ein eigener Schritt.
2. Wähle unter **Termine** zwischen **Fester Termin** und **Termin finden**. Ein fester Termin bietet sofort eine Kalenderdatei an. Eine Terminfindung wartet auch bei nur einem Vorschlag auf die Bestätigung. Suche nach Namen oder wähle ein Team aus. Ein Team ohne weitere aktive Mitglieder bleibt sichtbar. Prüfe die Namen vor dem Start. Das Schloss und **Privat** kennzeichnen Termine beim Anlegen, in der Liste und in der Detailansicht. Ändere Gäste über **Termin ändern**. Bei einer offenen Terminfindung kannst du dort mit **Weitere Zeit** einen Vorschlag ergänzen. Verschiebe oder entferne eine Zeit mit Antworten und prüfe vor dem Speichern die angezeigte Anzahl entfallender Antworten. Antworte bei geöffnetem Dialog als Max. Deine Eingaben bleiben erhalten. Entfallen dadurch weitere Antworten, fragt MITTE vor dem Speichern noch einmal nach.
   Über **+ → Termin planen** in einer Diskussion, einem Aufgaben- oder Artikelkommentar oder einem bestehenden Chat erscheint die Einladung als eigener Beitrag im Verlauf. Nur Eingeladene sehen die Karte. Eine Bestätigung, Änderung oder Absage aktualisiert die Karte an derselben Stelle. Dein Text bleibt als Entwurf erhalten. Bei Chats sind nur die Beteiligten wählbar.
3. Antworte als Max in einem privaten Browserfenster auf einen einzelnen Vorschlag und lade die Seite neu. Die Auswahl bleibt erhalten, andere Zeiten können offen bleiben. Ergänze als Kim eine frühere Zeit. Max sieht die Terminfindung wieder auf der Startseite. Vorhandene Antworten stehen weiter bei der ursprünglichen Uhrzeit. In den Termindetails siehst du die Namen und E-Mail-Adressen der Runde. Vergleiche die Ansicht von Jonas, der zur Beispielrunde nicht eingeladen ist. Lege als Kim die Uhrzeit fest. Lade die Kalenderdatei als Gast mit **Termin herunterladen** und nach der Absage mit **Absage herunterladen**. Als Kim kannst du über **In Kalender eintragen** einen privaten Kalendereintrag ohne neue Einladungen importieren. Es wird keine Mail versendet. Im Kalender wird nichts automatisch eingetragen.
4. Ein LiveKit-Server ist nur für Video nötig. Ohne Zugangsdaten sind Adresse und eigener HTTPS-Link wählbar. Für LiveKit Cloud braucht ausschließlich der lokale Server die Umgebungsvariablen `LIVEKIT_URL` (Projektadresse mit `wss://`), `LIVEKIT_API_KEY` und `LIVEKIT_API_SECRET`. Werte außerhalb des Repositories halten. Der Beitritt zur Cloud erzeugt echte Nutzung. Für den vollständig lokalen Test eine eigene LiveKit-Instanz mit zufälligem Schlüssel, ausschließlich lokaler Netzwerkschnittstelle und `ws://127.0.0.1:7880` verwenden.
5. Öffne **Videoanruf heute Abend**. In den Termindetails zeigt die ausgegraute Schaltfläche die Einlasszeit. Öffne **Videoraum ausprobieren** als Kim und Max in getrennten Browserprofilen. Mikrofon und Kamera sind zunächst aus. Schalte sie in der Vorschau einzeln ein und wähle bei mehreren Geräten über den Pfeil das gewünschte aus. Erst mit **Beitreten** werden die eingeschalteten Geräte im Gespräch freigegeben. Der Einlass beginnt 15 Minuten vor dem Termin und schließt zum geplanten Ende. Laufende Anrufe können noch 15 Minuten auslaufen. Sage den Termin während des Anrufs ab und prüfe, dass er für beide sofort endet. Prüfe unter **Vergangen & abgesagt**, dass **Aus meiner Liste entfernen** nur deine Übersicht ändert und keine Mail versendet. Prüfe den direkten Beitritt auf der Startseite und die Kalenderdatei in der Detailansicht.
   Kopiere im Gespräch den Anruflink. Öffne ihn als Lea in einem zweiten Browserprofil. Sie sieht weder Termindetails noch Gästeliste. Frage Einlass an und lass Lea als Max ein. Prüfe den Chat in beide Richtungen. Lea darf selbst niemanden einlassen. Entferne anschließend als Kim den eingeladenen Max aus dem Termin. Sein Zugang zum Termin endet und die Verbindung zum Anruf wird getrennt.
6. Öffne im Gespräch **Geräteeinstellungen**. Wechsle Mikrofon, Kamera und, falls der Browser es unterstützt, den Lautsprecher. Die Geräteerkennung greift kurz auf das gewählte Gerät zu, ohne Bild oder Ton zu übertragen. Mikrofon und Kamera schaltest du auch mit Strg + Umschalt + A bzw. V um. Auf dem Mac verwende ⌘ anstelle von Strg.
7. Sprich abwechselnd als Kim und Max. Das große Bild folgt der sprechenden Person. Scrolle bei einer größeren Runde links durch die Miniaturen, im Hochformat unter dem großen Bild. Klicke eine Person zum Anheften an. Löse die Stecknadel wieder und wechsle zur **Galerie**. Teile einen Bildschirm und prüfe, ob er groß erscheint. Öffne eine andere Kamera im Vollbild und kehre mit der Escape-Taste zurück. Auch auf einem schmalen Bildschirm müssen Kamera, Mikrofon und Auflegen ohne Scrollen erreichbar bleiben.
8. Sende als Kim über **Chat** eine Nachricht an alle Anwesenden. Max sieht am Chatsymbol die Zahl der ungelesenen Nachrichten. Die Eingabetaste sendet, Umschalt + Eingabetaste ergänzt eine Zeile. Lege als Max über den roten Hörer auf und tritt erneut bei. Der Chat muss leer sein. Andere Anwesende behalten ihren eigenen Verlauf bis zum Verlassen. Prüfe den Rückweg zum Termin und bei einem Termin aus einer Diskussion auch den direkten Link zur Diskussion. In der Desktop-App den Link im Browser öffnen.

Die Tests `node --test tests/termine.test.mjs` und `node tests/termine-browser.mjs` prüfen die Regeln und das Zusammenspiel dreier Browserfenster ohne Cloud-Zugang. Die Terminverwaltung verwendet die lokale Datenbank. Die gemeinsame Datenbank und der Versanddienst bleiben unverändert.

### Aufnahmen ohne Cloud-Zugang prüfen

**Das eigene Gespräch aufnehmen.** Starte mit lokalem LiveKit, der lokalen Prüfdatenbank und installiertem Chrome die gemeinsame Vorschau mit `node tests/zusammenarbeit-vorschau.mjs 4328 --aufnahme`. Öffne **Videoraum ausprobieren**, tritt bei und starte die Aufnahme. Schalte Kamera und Mikrofon ein und sprich einige Sekunden. Stoppe die Aufnahme oder verlasse den Raum als letzte Person. Im Termin erscheint das neueste Video zuerst. Eine bereits geöffnete Terminseite aktualisiert sich automatisch.

Chrome empfängt die im Raum gesendeten Bild- und Tonspuren und mischt sie lokal zu einer MP4-Datei. Der Chat bleibt außen vor. Nutze kurze Tests mit den erfundenen Konten. Alle zum Termin eingeladenen Testkonten können das Video abspielen und herunterladen. Beim Beenden der Vorschau gehen die Aufnahmen im Arbeitsspeicher verloren. Heruntergeladene Kopien bleiben erhalten.

**Automatisch prüfen.** `node tests/aufnahme-browser.mjs --aufnahme` schaltet Kamera und Mikrofon nach dem Aufnahmestart ein und teilt zweimal einen künstlichen Bildschirm. Mit der zusätzlichen Option `--standbild` bleibt der Hintergrund zwischen den Impulsen fast unbewegt. Beim Abspielen der MP4 vergleicht der Test je drei Tonimpulse pro Freigabe mit gleichzeitigen Farbwechseln in Kamera und Freigabe. Bei fehlenden Impulsen oder mindestens 200 Millisekunden Versatz schlägt er fehl. Prüfe für längere Gespräche auch einen geteilten Browser-Tab und das Aus- und Einschalten des Mikrofons.

**Cloud-Aufnahme getrennt prüfen.** LiveKit Cloud mischt die Spuren selbst. Verwende nach Freigabe einen eigenen Testraum, künstliche Medien und einen privaten Prüfspeicher. Lass die Geräte einmal vor und einmal nach dem Aufnahmestart anlaufen. Vergleiche dieselben unregelmäßig verteilten Impulse an der Quelle, in einem zweiten Browser und anhand der Zeitstempel in der heruntergeladenen MP4. Zähle fehlende Impulse als Fehler. Ziel für die MP4 sind jeweils mindestens 95 Prozent der Kamera- und Freigabesignale mit höchstens 100 Millisekunden Abstand zum Ton. Ein erfolgreicher lokaler Test belegt dieses Ziel für die Cloud nicht. Entferne anschließend die Testräume, Dateien und temporären Zugänge.

`node --test tests/aufnahme.test.mjs tests/aufnahme.staging.mjs` prüft Beitritt, gleichzeitige Starts, Stopp, Zugriffsrechte, die Verfügbarkeit einer zehn Jahre alten Aufnahme und die Löschung bei Speicherausfall mit PostgreSQL. `node tests/aufnahme-browser.mjs` prüft in drei Browserfenstern das Ausblenden, den Aufnahmestart durch eine eingeladene Person, die Stopptaste, den späteren Beitritt und das Löschen. Der Test vergleicht die heruntergeladene MP4-Datei byteweise mit der Testdatei. Mit `LIVEKIT_URL=ws://127.0.0.1:7880` und den Zugangsdaten eines lokalen LiveKit-Servers verwendet der Test echte Verbindungen und überträgt eine künstliche Bildschirmfreigabe. Ohne `--aufnahme` simuliert der Browsertest die Aufzeichnung und den Speicher. Mit `MITTE_TESTVIDEO` kann eine lokale MP4-Testdatei für die Wiedergabe angegeben werden.

### Kalendereinladungen und Antworten

1. Öffne in der gemeinsamen Vorschau unter **Termine** das **Testpostfach**. Kim organisiert die beiden festen Beispieltermine. Kim und Max erhalten jeweils eine eigene Mail. Du kannst sie im Browser öffnen oder im Originalformat `.eml` herunterladen. Die Adressen unter `example.org` sind erfunden. Prüfe in der Kalendermail, dass kein Bild anhängt. Der Raumlink steht einmal im Ort, der beschriftete Terminlink einmal in der Notiz. Nur Kims Kalenderdatei enthält beide Personen.
2. Wähle im Testpostfach von Max eine Kalenderantwort. Die Vorschau erzeugt eine Antwortmail und verarbeitet sie lokal wie eine eingegangene Kalenderantwort mit simulierten Zustellprüfungen. In Kims geöffnetem Termin erscheint das Ergebnis innerhalb von etwa 15 Sekunden. Vergleiche es mit der direkten Antwort von Max über **Zu- oder absagen** in der Mail. Der bloße Aufruf des Links ändert nichts. Öffne Kims Testpostfach nach 30 bis 60 Sekunden erneut. Prüfe, dass nur Kim eine Aktualisierung mit derselben Terminkennung und dem neuen Antwortstatus erhält.
3. Ändere als Kim die Uhrzeit. Max muss wieder als **Offen** erscheinen. Frühere Kalendereinladungen dürfen keine neue Antwort mehr auslösen. Bei einer reinen Ortsänderung bleibt der Status erhalten. Nach einer Absage bekommen beide eine Kalenderabsage. Prüfe auch das Abschalten der Terminmails unter **Benachrichtigungen**. Aus der Vorschau wird keine Nachricht ins Internet verschickt.

### LiveKit Cloud mit zwei Browserfenstern ausprobieren

Lege für den Test ein eigenes [LiveKit-Projekt](https://cloud.livekit.io/projects/new) an. Falls angeboten, wähle für die Projektdaten beim Anlegen **European Union (Frankfurt)**. Hinterlege die drei Werte aus dem Projekt in einer lokalen Datei außerhalb des Repositories, die nur dein Benutzerkonto lesen darf. Verwende pro Zeile einen Namen, ein Gleichheitszeichen und den Wert. Teile die Datei und das API-Geheimnis mit niemandem.

Starte aus dem Projektordner eine zweite Vorschau mit `node --env-file="$HOME/.config/mitte-os/livekit-test.env" tests/roadmap-vorschau.mjs 4320 --termine`. Öffne [Termine](http://127.0.0.1:4320/os/termine) in zwei getrennten Browserprofilen und nutze **Videoraum ausprobieren**. Erst nach dem Beitritt sollte „Verbunden · LiveKit Cloud“ erscheinen. Prüfe danach, ob beide den jeweils anderen sehen und hören. Bei der Meldung „Lokaler Test“ läuft der Anruf noch auf dem lokalen Videodienst.

Die Vorschau nimmt ausschließlich Verbindungen vom eigenen Rechner an. Für Personen auf anderen Geräten ist eine gemeinsame, zugangsgeschützte Testumgebung nötig. Die lokale Vorschau mit ihren bekannten Testpasswörtern darf nicht öffentlich erreichbar sein.

## Umfragen in Diskussionen, Aufgaben und Chats testen

Starte `node tests/roadmap-vorschau.mjs 4318 --umfragen` und öffne die [Beispielumfrage](http://127.0.0.1:4318/os/frage/04abcde0-1234-41bc-beef-001122334456). Die erfundenen Testkonten `kim@example.org` und `max@example.org` verwenden ausschließlich hier das Passwort `Mitte-Roadmap-2026!`. Max, Lea und Jonas haben schon abgestimmt. Klicke auf **Ergebnis ansehen** und öffne eines der Profile. Öffne das zweite Konto in einem privaten Fenster. Beim Beenden der Vorschau gehen alle Eingaben verloren.

1. Wähle als Kim ein Thema und stimme ab. Prüfe mit **Auswahl ändern** eine Änderung und das Zurückziehen. Bei Mehrfachauswahl bezieht sich jeder Prozentwert auf die Zahl der Teilnehmenden.
2. Erstelle über **Diskussionen → Neue Frage → Umfrage** eine eigene Frage. Setze eine Frist und blende die Namen aus. Vergleiche beide Ergebnisse. Ohne Namensanzeige sehen Mitglieder neben der eigenen Auswahl nur die Summen. Der Dienst speichert die Auswahl pro Konto.
3. Schließe die Diskussion ab. Beide Konten können das Ergebnis weiter ansehen. Beim Wiederöffnen ist eine Teilnahme nur vor Ablauf der Frist möglich.
4. Wähle im Eingabefeld einer Antwort, einer Aufgabe, eines Aufgabenkommentars oder eines Chats **+ → Umfrage hinzufügen**. Gib eine eigene Frage ein. Bearbeite die Umfrage vor dem Abschicken und prüfe sie mit dem zweiten Konto. Für den Gruppenchat kannst du Lea oder Jonas hinzufügen.

### Dieselbe Vorschau per MCP testen

Lass die Vorschau auf Port 4318 laufen. Melde dich im Projektordner über `node apps/mcp/start.mjs anmelden http://127.0.0.1:4318` mit einem der Testkonten an. Verwende für die [lokale Verbindung](../apps/mcp/README.md#mit-testdaten-ausprobieren) einen eigenen Servernamen und die Beispieladresse mit **4318**. Bei Codex kannst du dafür folgenden Abschnitt nutzen. Ersetze den Pfad durch den tatsächlichen Projektordner.

```toml
[mcp_servers.mitte-vorschau]
command = "node"
args = ["/pfad/zu/mitte-os/apps/mcp/start.mjs"]
env = { MITTE_ADRESSE = "http://127.0.0.1:4318", MITTE_UMFRAGEN = "1" }
default_tools_approval_mode = "writes"
```

- Frage „Welche Aufgaben sind in v0.4 offen?“ und „Wer hat bei der Beispielumfrage welche Antwort gewählt?“ Vergleiche die Links mit der Vorschau.
- Um Schreibvorgänge zu testen, ergänze im selben `env` die Werte `MITTE_SCHREIBEN = "1"` und `MITTE_RELEASES = "1"`. Plane als Kim eine neue Version. Max darf sie lesen und Aufgaben zuordnen. Das Ändern der Version muss für Max scheitern.
- Erstelle als Kim eine Umfrage ohne Namen und stimme im Browser ab. Die KI erhält nur die Stimmenzahlen. Erst mit `MITTE_PRIVATE_UMFRAGEN = "1"` kann sie Umfragen in deinen Chats auf gesonderte Anfrage lesen. Starte die Verbindung nach jeder Änderung der Optionen neu.

## Registrierung und Anmeldung

1. Wähle **Registrieren**. Wähle ein Testbild, gib einen Ort an und ergänze auf Wunsch, wo du mithelfen möchtest. Nutze einen freien Anzeigenamen, eine erfundene E-Mail-Adresse und ein eigenes Testpasswort mit mindestens zwölf Zeichen. Eine Adresse von MITTE ist nicht erforderlich.
2. Nach der Registrierung öffnet sich [der Arbeitsbereich](http://127.0.0.1:4322/os/). Die erste registrierte Person kann lokal auch die Verwaltung ausprobieren. Weitere Testkonten starten als Mitglieder. Das ist eine Testeinstellung. Sie vergibt keine Rechte bei MITTE.
3. Das Mitte-Logo führt zur Website. Oben rechts führt **Dashboard** zurück in den Arbeitsbereich. Mit **Abmelden** kehrst du zur Ansicht mit **Anmelden** und **Registrieren** zurück. Im Arbeitsbereich findest du denselben Befehl unten links im Profil. Alle Tabs desselben Browserprofils teilen diese Anmeldung.
4. Öffne den Arbeitsbereich erneut. Du wirst zur Anmeldung geführt. Prüfe ein falsches Passwort und melde dich anschließend mit den richtigen Daten an. Eine Bestätigung per E-Mail und einen zweiten Faktor gibt es lokal noch nicht.

## Wege durch die Anwendung

Mit ⌘K oder Strg+K öffnest du die Befehlspalette. Die Pfeiltasten wechseln den Treffer. Mit der Eingabetaste öffnest du ihn. Mit Escape kehrst du zur Eingabe zurück. Prüfe das während des Schreibens.

- Suche nach „jahr finanzieren“, „koenig“ und „passwort“. Die Suche findet auch die umgekehrte Wortfolge, „König“ und „Passwörter“.
- „KI Modelle“ sucht beide Wörter im Eintrag. „KI-Modelle“ hält sie zusammen. „Email“ und „E Mail“ finden auch „E-Mail“.
- Bei „quelle prüfen“ siehst du unter mehreren Titeln die passende Textstelle. Beim Scrollen erscheinen weitere Auszüge.
- In den unveränderten Beispieldaten liefert „MIT 100“ keine Treffer. Die Eingabetaste lässt die Suche offen. „MIT 01“ und „MIT-01“ führen zur gleichen Aufgabe. Öffne sie mit der Eingabetaste. Mit der Zurück-Taste des Browsers gelangst du zur vorherigen Seite.

1. **Rückweg prüfen.** Öffne [Diskussionen](http://127.0.0.1:4322/os/fragen) direkt und lade die Seite neu. Auch nach der Anmeldung bleibt das Ziel erhalten. Öffne [MIT-01 direkt](http://127.0.0.1:4322/os/aufgabe/a1). Oben führt „Aufgaben“ zur Liste. Gehe anschließend über „Modellvergleich“ in dieselbe Aufgabe. Jetzt führt der Projektname zurück zu den Aufgaben des Projekts. Wiederhole die Prüfung über „Meine Aufgaben“ mit einer selbst angelegten Aufgabe und lade die Detailseite neu. Der Filter bleibt im Rückweg erhalten.
2. **Ohne Projekt arbeiten.** Lege unter „Meine Aufgaben“ eine Aufgabe an. Dein Profil ist vorausgewählt und das Projekt bleibt frei. Die Zahl in der Seitenleiste und bei „Meine Aufgaben“ steigt um eins. Sie zählt deine offenen Aufgaben und die Aufgaben in Arbeit. Setzt du den Status auf „Erledigt“, sinken beide Zahlen wieder. Füge einen Kommentar mit `**Fettdruck**` und über das Plus ein Testbild hinzu.
3. **Eine Frage klären.** Erstelle unter „Diskussionen“ eine allgemeine Frage. Stimme mit dem Daumen oben rechts dem Ausgangsbeitrag zu und lade die Seite neu. Deine Zustimmung bleibt erhalten und lässt sich mit einem weiteren Klick zurücknehmen. Schließe die Frage ab und prüfe den Zähler und den Reiter „Abgeschlossen“. Die Zustimmung ist jetzt nur noch lesbar. Öffne die Frage wieder. Mit dem ersten Testkonto kannst du eine Entscheidung mit Begründung festhalten und daraus eine Aufgabe erstellen. Das ist ein Beispiel für einen möglichen Ablauf.
4. **Eine Fassung vergleichen.** Erstelle unter „Dokumentation“ einen Artikel mit Bild, ändere ihn und öffne über „Historie“ die erste Fassung.
5. **Zusammenarbeit testen.** Registriere in einem zweiten Browser oder privaten Fenster ein weiteres Testkonto. Änderungen werden in sichtbaren Tabs regelmäßig abgeglichen. Nutze für Nachrichten nur erfundene Inhalte.
6. **Feedback testen.** Erstelle unter „Feedback“ ein Ticket mit Bild oder Video. Antworte mit dem zweiten Testkonto. Schließe das Ticket und öffne es unter „Abgeschlossen“ erneut. Unter „Mitglieder → Einladen“ können beide Testkonten die Willkommensmail ansehen. Es wird keine E-Mail verschickt. [Bewerbungen](staging.md#bewerbungen) gibt es in der lokalen Version nicht. Ihren Ablauf prüft `npm run test:browser` mit einer eigenen Testdatenbank.
7. **Profil ergänzen.** Öffne „Mitglieder“ und wähle in deiner Zeile den Stift. Trage unter „Kontakt und Links“ einen erfundenen Namen bei GitHub und eine Website ein. Gib bei LinkedIn einen Link zu einer anderen Domain an. Der Dienst lehnt ihn ab, und deine Eingaben bleiben stehen. Leere das Feld und speichere. Öffne dein Profil anschließend mit dem zweiten Testkonto über deinen Namen in der Mitgliederliste. Es zeigt nur die ausgefüllten Felder.
8. **Mit @ verweisen.** Tippe in einem Kommentar `@` und die ersten Buchstaben eines Mitglieds. Wähle es mit den Pfeiltasten und der Eingabetaste aus. Verweise danach auf einen Artikel und wähle ihn per Klick. Sende den Kommentar, lade die Seite neu und öffne beide Links. Benenne den Artikel um: Der Verweis zeigt den neuen Titel. Schreibe zum Vergleich `kim@example.org`. Dabei öffnet sich keine Suche.
9. **Entwurf prüfen.** Schreibe eine neue Frage mit Bild. Wähle „Entwurf sichern“, brich ab und lade die Seite neu. Öffne die Datei über „Entwurf öffnen“ in einer neuen Frage. Prüfe Titel, Text und Bild. Sende die Frage ab und ändere den Titel über den Stift. Am Startbeitrag steht jetzt „bearbeitet“. Antworte mit einem zweiten Konto und prüfe, ob die Kennzeichnung erhalten bleibt. Nach dem Abschließen verschwindet der Stift.
10. **Neustart prüfen.** Beende den Dienst mit Strg+C und starte ihn erneut. Gespeicherte Einträge und Bilder bleiben verfügbar. Ungespeicherte Eingaben bleiben beim Wechsel der Ansicht im Tab und gehen beim Neuladen verloren.

## Speicherung und Grenzen

Alle lokalen Konten teilen dieselben Arbeitsdaten. Auch Direktnachrichten sind im gemeinsamen Datenbestand enthalten. Nutze daher ausschließlich erfundene Inhalte. Die Datenbank liegt unter `daten/mitte.sqlite`. Git ignoriert diesen Ordner. Der Browser der früheren Designstudie behält seine eigenen Daten. Es findet kein Import statt. Zum Sichern kannst du bei gestopptem Dienst den Ordner `daten` kopieren.

Für den lokalen Test verwenden wir eine zentrale SQLite-Datei. So können mehrere Browser denselben Stand lesen und der Start benötigt keine zusätzliche Datenbankinstallation. Ein reiner Browserspeicher würde die Browser voneinander trennen. Ein externer Dienst würde Einrichtung und Betrieb erfordern.

Text und Verweise bilden eine gemeinsame Fassung. Bilder und Videos werden separat in derselben Datei abgelegt und zusammen mit dem Text gespeichert. Eine Datei darf höchstens 10 MB groß sein, pro Beitrag sind 25 MB neue Anhänge möglich. Die gesamte Übertragung ist auf 40 MB begrenzt.

Bei gleichzeitigen Änderungen kann auch die Bearbeitung verschiedener Aufgaben einen Versionskonflikt auslösen. Dann kannst du den ungespeicherten Stand als Datei herunterladen, neu laden und deine Änderungen anhand der Datei von Hand übertragen. Die Datei enthält den gesamten Textbestand und die noch ungespeicherten Bilder. Behandle sie als privat.

## Benachrichtigungen testen

Öffne zwei Browserprofile mit unterschiedlichen Testkonten. Weise dem zweiten Konto eine Aufgabe zu. Öffne dort unten links das Profil und wähle **Benachrichtigungen**. Der Hinweis führt zur Aufgabe. Prüfe danach eine Antwort und eine Direktnachricht. Lokal gibt es nur die Vorschau. Die getrennte [Staging-Umgebung](staging.md) prüft Zugriffsrechte auf dem Server und verwendet Amazon SES.
