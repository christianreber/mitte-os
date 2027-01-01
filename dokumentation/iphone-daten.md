# iPhone-Datenzugriff und Rückfallprüfung

[OpenAPI-Vertrag](api/ios-v1.yaml) · [Zugang und Mindestversion](iphone-zugang.md) · [Datenzugriff](../apps/staging/mobil-daten.mjs) · [Prüfung mit drei Testkonten](../tests/mobil-daten.staging.mjs)

## Zugriff und sichtbare Inhalte

Alle folgenden Pfade beginnen mit `/api/v1/`. Jede Fachanfrage braucht eine gültige Gerätesitzung per Bearer-Token und `X-Mitte-Build`. Der Server prüft die Mindestversion vor dem Zugriff auf Inhalte. Bei `403 APP_UPDATE_REQUIRED` blendet die App die Inhalte aus. Bei `401` muss sie den Zugang erneuern oder zur Anmeldung zurückkehren. Die Gerätefreigabe erweitert weder lokale noch webbasierte MCP-Rechte.

- `me` liefert die eigene Kennung, den Namen, die Verwaltungsrolle und verfügbare Aktionen. Die Rollenprüfung erfolgt für jede Änderung auf dem Server. `home` zeigt eigene offene Aufgaben, den nächsten sichtbaren festen Termin, offene Abstimmungen, Hinweise und die Zahl ungelesener Nachrichten.
- `tasks`, `discussions`, `polls`, `projects`, `teams`, `decisions` und `documents` verwenden dieselben Einträge wie das Web. Die Aufgabenfilter `mine=1` und `hilfe=1` beschränken die Liste auf offene oder laufende Aufgaben. Die Dokumentation zeigt die letzte Fassung. `members` liefert aktive Mitglieder mit Kurzprofil, optionaler Foto-ID und dem Online-Status der aktuellen Dienstinstanz. E-Mail-Adressen und Kontaktfelder bleiben ausgeblendet.
- `messages`, `media/{id}` und `search` berücksichtigen die Sichtbarkeit über die Kontokennungen. Ein drittes Konto erhält keinen Einblick in einen privaten Chat, seine Anhänge oder Suchauszüge. Gelöschte Kommentare behalten ihre Position. Ihr früherer Inhalt fehlt auch in der Suche.
- `events` und `events/{id}/calendar` sind auf den Einladungskreis begrenzt. Der Kalenderexport enthält keine Teilnehmeradressen. `calls` und `calls/{id}` zeigen nur eigene Anrufe. Liste und Einzelansicht liefern keine Raumzugänge.
- Listen liefern `eintraege` und bei Bedarf einen `cursor`. Diesen beim nächsten Abruf mit denselben Filtern übergeben. Standard sind 30 Einträge, maximal 100. Bei einem ungültigen Cursor die Liste neu laden. Bei zeitlich sortierten Listen können neue Beiträge die Reihenfolge ändern.

**Entwurf MIT-154.** Ohne [aktuelle Einwilligung](inhaltsschutz.md#teilnahme-und-widerruf) antwortet der Dienst beim Lesen und Schreiben im Arbeitsbereich mit `412 CONSENT_REQUIRED`. Die Geräteverwaltung bleibt erreichbar. Die Entscheidung erfolgt in MITTE OS im Web. Eine Gerätefreigabe oder die frühere Bestätigung für einen einzelnen Beitrag genügt dafür nicht.

## Schreibaktionen und Wiederholungen

Für Aufgaben, Diskussionen und Nachrichten je beabsichtigter Änderung einen UUID-Wert als `Idempotency-Key` erzeugen. Bei einem Verbindungsabbruch denselben Befehl mit demselben Schlüssel wiederholen. Die Antwort enthält `id` und `fassung`. Der Server speichert die Bestätigung in derselben Transaktion wie die Änderung. Auch zwei gleichzeitige Anfragen erzeugen nur einen Beitrag. Der Schlüssel gilt pro Konto. Eine andere Anfrage unter demselben Schlüssel ergibt `409`. Die Bestätigung enthält eine Prüfsumme, keine Kopie des Texts oder der Dateien. Nach sieben Tagen darf der Server sie beim nächsten Schreibvorgang bereinigen. Danach vor dem erneuten Senden den tatsächlichen Stand prüfen.

| Methode und Pfad | Verhalten |
| --- | --- |
| `PUT home/read` | Einen eigenen Hinweis mit seiner `id` als Zeichenkette bestätigen. Die Antwort ist auch bei Wiederholung `204`. Fremde oder fehlende Hinweise ergeben `404`. |
| `POST tasks`, `PUT tasks/{id}` | Aufgabe anlegen oder einzelne Felder ändern. Die Nummer vergibt der Server. Das Release muss zum Projekt gehören. |
| `PUT tasks/{id}/status`, `POST tasks/{id}/comments` | Status setzen oder kommentieren. Der Wechsel zu „In Arbeit“ erfordert ein aktives zuständiges Mitglied. |
| `POST discussions`, `POST discussions/{id}/replies` | Frage mit optionaler Umfrage erstellen oder antworten. `antwortAuf` zählt ab eins. Nach Abschluss bleiben Antworten gesperrt. |
| `PUT discussions/{id}/vote` | Eigene Stimme setzen oder entfernen. Nummer null bezeichnet den Ausgangsbeitrag. |
| `PUT discussions/{id}/preferences` | Persönlich merken, abonnieren oder Lesestand erhöhen. Die Beitragsfassung bleibt gleich. |
| `POST messages`, `PUT messages/{id}/read` | Nachricht an aktive Mitglieder senden oder eine eingegangene Nachricht lesen. Gruppenlesestände gelten pro Konto. |
| `PUT polls/{id}` | Eigene Auswahl mit der bisherigen Auswahl in `vorher` abgleichen. Die erste Option trägt die Nummer null. Nur namentliche Umfragen zeigen die Namen aktiver Abstimmender. Nach Frist oder Abschluss werden keine Stimmen angenommen. |
| `POST events` | Festen Termin oder Zeitvorschläge mit Gästen erstellen. Bei erneuter Übermittlung dieselbe `vorgang`-UUID verwenden. Änderungen des Plans unter derselben UUID und bereits abgesagte Termine ergeben `409`. Den gespeicherten Stand über `GET events/{vorgang}` abrufen. Der App-Aufruf löst keinen zusätzlichen Einladungsversand aus. |
| `PUT events/{id}` | Mit `antwort` Verfügbarkeit angeben, mit `teilnahme` verbindlich antworten. Die einladende Person darf den Termin mit `festlegen` bestätigen oder mit `absagen` für alle absagen. Der Server prüft Version, eigene vorige Antwort und bei Teilnahme die Terminfolge. |
| `POST events/{id}/join` | Kurzlebigen LiveKit-Zugang nur im zulässigen Zeitfenster und nach erforderlicher Zustimmung zu einer laufenden Aufnahme ausgeben. |
| `POST calls`, `POST calls/{id}/join`, `POST calls/{id}/end` | Direktanruf beginnen, als Beteiligter beitreten oder beenden. Nach Verbindungsabbruch zuerst den Stand abrufen. |

Änderungen an bestehenden Aufgaben, Fragen und Nachrichten verwenden die zuletzt gelesene `fassung`. Die persönlichen Diskussionseinstellungen sind davon unabhängig. Bei `409` neu laden und die gewünschte Änderung erneut bestätigen lassen. Für den geänderten Befehl einen neuen Schlüssel verwenden. Bei Abstimmungen und Terminen gilt der eigene Versionsabgleich der Fachlogik. Vor einem erneuten Beitritt oder Anruf den aktuellen Zustand prüfen.

Die Liste `GET polls` enthält Diskussionen mit Umfrage im Ausgangsbeitrag. Aufgaben, Kommentare, Antworten und Nachrichten können zusätzlich eine eigene Umfrage mit Titel tragen. Sie erscheint am jeweiligen Beitrag. Eine Umfrage lässt sich beim Anlegen mitsenden und bei einer Aufgabe einmalig nachtragen. Bestehende Vorgaben bleiben unverändert.

Bei `GET` und `PUT polls/{id}` wählt `bereich` zwischen `fragen` (Voreinstellung), `aufgaben` und `nachrichten`. `nr=0` bezeichnet den Haupteintrag. `nr=1` bezeichnet den ersten Kommentar oder die erste Antwort. Beispiel für den zweiten Kommentar einer Aufgabe ist `polls/{id}?bereich=aufgaben&nr=2`. Bei Nachrichten ist nur `nr=0` zulässig. Außerhalb des Gesprächs und nach dem Löschen eines Kommentars sind dessen Umfrage und Ergebnis nicht abrufbar.

Bilder und Dateien gehen zusammen mit dem Beitrag an den Server. Die vorhandenen Format-, Größen- und Virenprüfungen laufen vor der Speicherung. Eine abgelehnte Datei oder ausgefallene Prüfung hinterlässt weder einen Beitrag noch eine Empfangsbestätigung.

## Freigabe und Rückfall

Die additive Migration [011](../apps/staging/migrationen/011_mobil.sql) legt Gerätefreigaben an. [012](../apps/staging/migrationen/012_mobil_vorgaenge.sql) ergänzt Empfangsbestätigungen mit Zeilenschutz. Bestehende Facheinträge bleiben unverändert. Änderungen der gemeinsamen Datenbank brauchen [eine gesonderte Freigabe mit Sicherung und Wiederherstellungsweg](freigabe.md). Der gemeinsame Staging-Dienst enthält echte Daten und dient hier keinem iPhone-Test.

Bei einem Rückfall die App-Routen deaktivieren und den bisherigen Dienst mit dem erweiterten Schema betreiben. Die Tabellen erhalten. Nur auf einen Stand mit [aktivem Meldeschutz](inhaltsschutz.md#vor-einer-freigabe) zurückgehen. Die frühere Fachlogik kann die Einträge weiterhin lesen und ändern. Der bisherige Dienst stellt selbst keine iPhone-API bereit. Nach Wiederaktivierung Mindestversion und Gerätesitzungen erneut prüfen.

### Lokal nachprüfen

Die [isolierte PostgreSQL-Instanz aus CONTRIBUTING](../CONTRIBUTING.md#lokal-prüfen) verwenden. Der Test legt je Fall eine eigene Datenbank an. `umstellung.staging.mjs` prüft die Migration vom früheren Schema, Wiederholung und Prüfsummen.

Der [Rückfalltest](../tests/iphone-rueckfall.mjs) war mit der Datenlogik aus `origin/main` bei `53412e02d01e9949c1f96d55f8f9f227ea737def` erfolgreich. Die iPhone-API legte eine Testaufgabe an. Der bisherige Code setzte sie auf „In Arbeit“. Danach schloss der API-Client die Aufgabe ab und der bisherige Code las Fassung 3.

```sh
node --test tests/mobil-daten.staging.mjs tests/umstellung.staging.mjs tests/kontoloeschung.staging.mjs
ALT=$(mktemp -d)
git archive 53412e02d01e9949c1f96d55f8f9f227ea737def apps/api apps/staging apps/web apps/desktop/medien | tar -xf - -C "$ALT"
ln -s "$PWD/node_modules" "$ALT/node_modules"
node tests/iphone-rueckfall.mjs "$ALT"
```

Der [Browservergleich](../tests/iphone-browser.mjs) prüft den HTTP-Ablauf mit echter Weboberfläche. Für Video werden lokale Zugangsberechtigungen und die Ablehnung eines dritten Kontos geprüft. Bild, Ton und Unterbrechungen bleiben auf zwei echten Geräten zu testen.
