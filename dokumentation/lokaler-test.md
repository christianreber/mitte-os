# MITTE OS lokal testen

Starte im Projektordner `npm start` und öffne [die lokale Website](http://127.0.0.1:4322/). MITTE OS liest die öffentliche Website aus dem benachbarten Ordner `../mitte/website`. Mit der Umgebungsvariable `MITTE_WEBSITE` kannst du einen anderen lokalen Website-Ordner angeben. Ohne diese Dateien erscheint eine einfache Startseite mit den Kontofunktionen. Das Testen ändert die öffentliche Website nicht.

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

Mit ⌘ K oder Strg K öffnest du die Befehlspalette. Die Pfeiltasten wechseln den Treffer, die Eingabetaste öffnet ihn. Mit Escape kehrst du zur Eingabe zurück. Prüfe das während des Schreibens und suche anschließend nach „MIT-01“. Die Zurück-Taste des Browsers führt von der Aufgabe direkt zur vorherigen Seite.

1. **Rückweg prüfen.** Öffne [Diskussionen](http://127.0.0.1:4322/os/fragen) direkt und lade die Seite neu. Auch nach der Anmeldung bleibt das Ziel erhalten. Öffne [MIT-01 direkt](http://127.0.0.1:4322/os/aufgabe/a1). Oben führt „Aufgaben“ zur Liste. Gehe anschließend über „Modellvergleich“ in dieselbe Aufgabe. Jetzt führt der Projektname zurück zu den Aufgaben des Projekts. Wiederhole die Prüfung über „Meine Aufgaben“ mit einer selbst angelegten Aufgabe und lade die Detailseite neu. Der Filter bleibt im Rückweg erhalten.
2. **Ohne Projekt arbeiten.** Lege unter „Meine Aufgaben“ eine Aufgabe an. Dein Profil ist vorausgewählt und das Projekt bleibt frei. Die Zahl in der Seitenleiste und bei „Meine Aufgaben“ steigt um eins. Sie zählt deine offenen Aufgaben und die Aufgaben in Arbeit. Setzt du den Status auf „Erledigt“, sinken beide Zahlen wieder. Füge einen Kommentar mit `**Fettdruck**` und über das Plus ein Testbild hinzu.
3. **Eine Frage klären.** Erstelle unter „Diskussionen“ eine allgemeine Frage. Stimme mit dem Daumen oben rechts dem Ausgangsbeitrag zu und lade die Seite neu. Deine Zustimmung bleibt erhalten und lässt sich mit einem weiteren Klick zurücknehmen. Schließe die Frage ab und prüfe den Zähler und den Reiter „Abgeschlossen“. Die Zustimmung ist jetzt nur noch lesbar. Öffne die Frage wieder. Mit dem ersten Testkonto kannst du eine Entscheidung mit Begründung festhalten und daraus eine Aufgabe erstellen. Das ist ein Beispiel für einen möglichen Ablauf.
4. **Eine Fassung vergleichen.** Erstelle unter „Dokumentation“ einen Artikel mit Bild, ändere ihn und öffne über „Historie“ die erste Fassung.
5. **Zusammenarbeit testen.** Registriere in einem zweiten Browser oder privaten Fenster ein weiteres Testkonto. Änderungen werden in sichtbaren Tabs regelmäßig abgeglichen. Nutze für Nachrichten nur erfundene Inhalte.
6. **Feedback testen.** Erstelle unter „Feedback“ ein Ticket mit Bild oder Video. Antworte mit dem zweiten Testkonto. Schließe das Ticket und öffne es unter „Abgeschlossen“ erneut. Unter „Mitglieder → Einladen“ können beide Testkonten die Willkommensmail ansehen. Es wird keine E-Mail verschickt. [Bewerbungen](staging.md#bewerbungen) gibt es in der lokalen Version nicht. Ihren Ablauf prüft `npm run test:browser` mit einer eigenen Testdatenbank.
7. **Profil ergänzen.** Öffne „Mitglieder“ und wähle in deiner Zeile den Stift. Trage unter „Kontakt und Links“ einen erfundenen Namen bei GitHub und eine Website ein. Gib bei LinkedIn einen Link zu einer anderen Domain an. Der Dienst lehnt ihn ab, und deine Eingaben bleiben stehen. Leere das Feld und speichere. Öffne dein Profil anschließend mit dem zweiten Testkonto über deinen Namen in der Mitgliederliste. Es zeigt nur die ausgefüllten Felder.
8. **Mit @ verweisen.** Tippe in einem Kommentar `@` und die ersten Buchstaben eines Mitglieds. Wähle es mit den Pfeiltasten und der Eingabetaste aus. Verweise danach auf einen Artikel und wähle ihn per Klick. Sende den Kommentar, lade die Seite neu und öffne beide Links. Benenne den Artikel um: Der Verweis zeigt den neuen Titel. Schreibe zum Vergleich `kim@example.org`. Dabei öffnet sich keine Suche.
9. **Neustart prüfen.** Beende den Dienst mit Strg+C und starte ihn erneut. Gespeicherte Einträge und Bilder bleiben verfügbar. Ungespeicherte Eingaben bleiben beim Wechsel der Ansicht im Tab und gehen beim Neuladen verloren.

## Speicherung und Grenzen

Alle lokalen Konten teilen dieselben Arbeitsdaten. Auch Direktnachrichten sind im gemeinsamen Datenbestand enthalten. Nutze daher ausschließlich erfundene Inhalte. Die Datenbank liegt unter `daten/mitte.sqlite`. Git ignoriert diesen Ordner. Der Browser der früheren Designstudie behält seine eigenen Daten. Es findet kein Import statt. Zum Sichern kannst du bei gestopptem Dienst den Ordner `daten` kopieren.

Für den lokalen Test verwenden wir eine zentrale SQLite-Datei. So können mehrere Browser denselben Stand lesen und der Start benötigt keine zusätzliche Datenbankinstallation. Ein reiner Browserspeicher würde die Browser voneinander trennen. Ein externer Dienst würde Einrichtung und Betrieb erfordern.

Text und Verweise bilden eine gemeinsame Fassung. Bilder und Videos werden separat in derselben Datei abgelegt und zusammen mit dem Text gespeichert. Eine Datei darf höchstens 10 MB groß sein, pro Beitrag sind 20 MB neue Anhänge möglich. Die gesamte Übertragung ist auf 32 MB begrenzt.

Bei gleichzeitigen Änderungen kann auch die Bearbeitung verschiedener Aufgaben einen Versionskonflikt auslösen. Dann kannst du den ungespeicherten Stand als Datei herunterladen, neu laden und deine Änderungen anhand der Datei von Hand übertragen. Die Datei enthält den gesamten Textbestand und die noch ungespeicherten Bilder. Behandle sie als privat.

## Benachrichtigungen testen

Öffne zwei Browserprofile mit unterschiedlichen Testkonten. Weise dem zweiten Konto eine Aufgabe zu. Öffne dort unten links das Profil und wähle **Benachrichtigungen**. Der Hinweis führt zur Aufgabe. Prüfe danach eine Antwort und eine Direktnachricht. Lokal gibt es nur die Vorschau. Die getrennte [Staging-Umgebung](staging.md) prüft Zugriffsrechte auf dem Server und verwendet Amazon SES.
