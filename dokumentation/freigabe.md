# Freigabe für MITTE OS

## Vor einem Pull Request

- README, Benutzerhilfe in MITTE OS, Website und Changelog abgleichen. Nur bereits verfügbare Funktionen als veröffentlicht beschreiben.
- Hinweise aus [CONTRIBUTING.md](../CONTRIBUTING.md) abarbeiten. Die Webanmeldung und MCP getrennt prüfen. Für Schreibversuche, simulierte E-Mails und die Wiederherstellung nur eigene lokale Testdaten verwenden.
- Bei größeren Änderungen an Zugriffen oder Datenmengen zusätzlich in der [lokalen Testumgebung](lokaler-test.md) mit laufendem PostgreSQL und gesetztem `MITTE_TEST_SOCKET` den Befehl `node --test tests/lastprobe.mjs` ausführen. Die Probe vergleicht unter gleichen Bedingungen je 50 Abrufe mit 500 Mitgliedern und 1.000 Diskussionen. Je fünf laufen parallel. Ziel sind vollständige Daten ohne fremde Nachrichten und bei 95 Prozent weniger als eine Sekunde. Nach 60 Sekunden oder beim ersten falschen Ergebnis abbrechen. Die Messung schließt Browser, Netzwerk und Produktionsdienst aus.

## Staging und gemeinsamer Datenbestand

1. Testzweig und Produktivzweig nehmen Änderungen nur per Pull Request mit erfolgreichen Pflichtprüfungen an. Auf Staging sind Konten, Dateien und Projekte echt. Dort ausschließlich die freigegebenen Abläufe prüfen. Auf Staging können echte E-Mails an alle Mitglieder gehen. Den [Versandstatus](staging.md#echter-mailversand-auf-staging) vor und nach der Freigabe ohne Versand prüfen.
2. [Migrationen](../apps/staging/migrationen/) sind nummerierte Änderungen des Datenbankschemas. Der lokale Test prüft leere und bestehende Daten, Wiederholung, Reihenfolge und Prüfsummen. Kein Start des Dienstes wendet sie automatisch an.
3. Der Wartungsprozess benötigt einen gesonderten, befristeten Datenbankzugang über `MITTE_WARTUNG_DATENBANK` und die Projektkennung `MITTE_STAGING_PROJEKT`. Die optionale Einstellung für die Zertifizierungsstelle entspricht der des Dienstes. Mit `node apps/staging/wartung.mjs` ausstehende Dateinamen prüfen. Zugangsdaten nie als Argumente übergeben.
4. Eine [aktuelle Sicherung](datensicherung.md) mit den Daten des Anmeldedienstes und dem privaten Dateispeicher abgleichen. Vor jeder Änderung der gemeinsamen Datenbank ausdrücklich die konkrete Liste und den Rückweg freigeben lassen. Erst danach die Dateinamen in Reihenfolge mit Komma getrennt als `MITTE_FREIGABE` und den geprüften Sicherungstag als `MITTE_SICHERUNG_TAG` übergeben. `node apps/staging/wartung.mjs --anwenden` führt alle Schritte in einer Transaktion aus. Bei Fehlern bleiben keine Teilschritte bestehen.
5. Die erste Erweiterung ergänzt bestehende Verweise auf Mitglieder um Kontonummern. Die zweite plant die Zustellung von E-Mails. Vorher bleiben die bisherigen Funktionen aktiv. Nachher Nachrichtenzugriff, Teamzuordnung, Erwähnungen, Stimmen und Postausgang kontrollieren. Die frühere Anwendung kann weiter auf ihre Felder zugreifen. Bei einem Fehler zunächst die kompatible Version wieder aktivieren. Neue Spalten erhalten.
6. [Die dritte Erweiterung](../apps/staging/migrationen/003_namenswechsel.sql) schützt Zuordnungen bei erneut vergebenen Namen. Sie erhöht die Versionsnummer betroffener Einträge, damit ältere Fenster vor dem Speichern neu laden müssen. Sie ändert keine Texte oder bisherigen Zuweisungen. Erst zusammen mit dem aktualisierten Dienst funktionieren neue Zuweisungen an den wieder vergebenen Namen. Bis beide Dienste aktualisiert sind oder bei einer Rückkehr zur vorherigen Version solche Zuweisungen vermeiden.
7. [Die vierte Erweiterung](../apps/staging/migrationen/004_umfragen.sql) ergänzt ein optionales Feld für Umfragen. Vor dem Aktivieren die separate Freigabe und eine aktuelle Sicherung prüfen. Anschließend die [gleichzeitige Teilnahme](../tests/umfragen.staging.mjs) und die [Wiederherstellung](../tests/sicherung.staging.mjs) mit Testdaten prüfen. Bei einer Rückkehr zur vorherigen Anwendung das Feld behalten. Die frühere Anwendung zeigt Beiträge, Aufgaben und Nachrichten ohne Umfragen an und lässt die Stimmen unverändert. Prüfe bei Chats, dass nur Beteiligte die Umfrage abrufen und daran teilnehmen können. Prüfe [MCP-Freigaben](../tests/mcp-zugang.staging.mjs) mit alten und neuen Verbindungen. Nur neu gewählte Rechte erlauben Umfragen oder die Bearbeitung von Releases. Private Umfragen erfordern zusätzlich den Nachrichtenzugriff. Prüfe, dass keine KI-App an Umfragen teilnehmen kann.
8. [Die fünfte Erweiterung](../apps/staging/migrationen/005_termine.sql) speichert private Termine separat. Nur der Dienst erhält Zugriff. Die bisherige App ignoriert die Tabelle. Bei einer Rückkehr die Tabelle behalten und den vorherigen Dienst aktivieren. Die Teilnahme an festen Terminen und die Versionsnummern der persönlichen Kalenderdateien liegen ebenfalls im privaten Termindatensatz. Für die nächste Freigabe einen Gastwechsel mit Einladung und persönlicher Absage sowie den Einlass über den Anruflink [lokal prüfen](lokaler-test.md#abstimmungen-terminfindung-und-video-lokal-testen). Bei Änderungen der Gästeliste oder Antworten auch prüfen, dass nur die Organisation die vollständige Gästeliste per Kalenderpost erhält. Für Antworten aus Kalenderprogrammen den [gesonderten Empfang](staging.md#kalenderantworten-vor-der-freigabe-prüfen) prüfen. Vor Freigabe die [Terminprüfung](../tests/termine.staging.mjs) und die [Wiederherstellung](../tests/sicherung.staging.mjs) mit Testdaten ausführen. Die Termintabelle wird in der täglichen Sicherung erst berücksichtigt, wenn der neue Sicherungsdienst auf `main` läuft.
9. [Die siebte Erweiterung](../apps/staging/migrationen/007_geloeschte_kommentare.sql) ergänzt ein optionales Feld für die Nummern gelöschter Kommentare. Bestehende Daten ändert sie nicht. Nach separater Freigabe und Sicherung vor dem aktualisierten Dienst anwenden. Ohne das Feld schlägt nur das Löschen von Kommentaren fehl. Bei einer Rückkehr zur vorherigen Anwendung das Feld behalten. Sie zeigt an der Stelle weiter den Hinweistext an.
10. [Die achte Erweiterung](../apps/staging/migrationen/008_mcp_konto.sql) ordnet Verbindungen von KI-Apps dem Konto statt der Browsersitzung zu. Nach separater Freigabe und Sicherung **vor** der Übernahme auf Staging anwenden. Ohne sie startet der aktualisierte Dienst nicht. Die vorherige Anwendung läuft mit der Erweiterung unverändert weiter. Bestehende Verbindungen behalten ihre Rechte, ihre bisherige Frist und die Bindung an die Browsersitzung. Erst mit erneuter Zustimmung gilt die neue Laufzeit. Bei einer Rückkehr zur vorherigen Anwendung die Felder behalten. Für Apps mit einer neuen Kontofreigabe müssen die Mitglieder dann den Zugang erneut einrichten. [Alten und neuen Stand](../tests/mcp-zugang.staging.mjs) mit Testdaten prüfen.

Für MIT-62 nur mit [lokalen Testdaten](../tests/umstellung.staging.mjs) prüfen, dass nach einem Namenswechsel alte Kommentare bei der ursprünglichen Person bleiben und sich die Aufgabe der neuen Person zuweisen lässt. Auch die [Wiederherstellung](../tests/sicherung.staging.mjs) muss die ursprüngliche Zuordnung erhalten. Die Freigaben für KI-Apps bleiben unverändert.

Vor dem Livebetrieb die [Termindienste](staging.md#termine-und-video-im-testbetrieb) getrennt prüfen. Der Website-Worker muss die Freigabe von Kamera, Mikrofon und Bildschirm ausschließlich auf der ausgelieferten Raumseite übernehmen. Für das Ausblenden und die Trennung der Termine genügt der bestehende private Datensatz.

## Migration über GitHub freigeben

Der [Ablauf „Migration nach Freigabe anwenden“](../.github/workflows/migration.yml) ersetzt den lokalen Aufruf von `wartung.mjs`. Er startet nur von Hand und nur auf `main`. Die Schritte 2 bis 4 oben gelten weiter.

**Einmalig einrichten.** In GitHub unter „Settings → Environments“ die Umgebung `datenbank` anlegen. Bei „Deployment branches and tags“ nur `main` zulassen, bei „Required reviewers“ die verantwortliche Person eintragen und „Allow administrators to bypass configured protection rules“ ausschalten. Ohne Reviewer wendet der Ablauf Migrationen sofort an. In der Umgebung hinterlegen:

| Geheimnis | Inhalt |
| --- | --- |
| `MITTE_WARTUNG_DATENBANK` | Verbindung des Datenbankbesitzers über den Session Pooler von Supabase (Port 5432, ohne Zusätze hinter `/postgres`). Die direkte Adresse ist in der Regel nur über IPv6 erreichbar, das den Prüfmaschinen fehlt. |
| `MITTE_STAGING_PROJEKT` | Projektkennung |
| `MITTE_STAGING_CA` | Stammzertifikat wie beim Dienst, falls dort gesetzt |

Die Tabellen gehören der Rolle `postgres`. Der Zugang hat deshalb volle Rechte an der gemeinsamen Datenbank. Er gehört ausschließlich in diese Umgebung, nicht in die allgemeinen Geheimnisse des Repositorys.

**Anwenden.**

1. In [GitHub Actions](https://github.com/christianreber/mitte-os/actions/workflows/migration.yml) den vollständigen Commit und alle ausstehenden Dateinamen in Reihenfolge angeben, zum Beispiel `009_beispiel.sql,010_beispiel.sql`. Der Commit muss auf einem Zweig dieses Repositorys liegen und die Datenbankprüfung bestanden haben. Er darf noch auf dem Arbeitszweig liegen, wenn die Migration vor der Übernahme auf Staging nötig ist.
2. Der erste Auftrag zeigt das SQL in der Zusammenfassung. Er hat keinen Datenbankzugang. Aus dem Commit stammt nur das SQL der genannten Dateien, das Werkzeug kommt von `main`.
3. SQL, Commit und Rückweg prüfen, dann über „Review deployments“ freigeben.
4. Der zweite Auftrag verlangt die abgeschlossene Sicherung des aktuellen Berliner Kalendertags und bricht ab, wenn die Liste vom Datenbankstand abweicht. Alle Schritte laufen in einer Transaktion. Steht am Ende „Verbleibende Migrationen []“, ist die Datenbank aktuell. Kurz nach Mitternacht kann die Sicherung noch fehlen. Dann den Auftrag später erneut starten.

**Grenze der Freigabe.** GitHub unterscheidet Konten, nicht Menschen und Programme. Ein Programm, das mit dem Konto der freigebenden Person arbeitet, könnte die Freigabe technisch selbst erteilen oder mit Verwaltungsrechten die Umgebung ändern. Für eine echte Trennung braucht es ein zweites GitHub-Konto als Reviewer und „Prevent self-review“. KI-Apps erteilen diese Freigabe nie selbst.

## Dateien und Anwesenheit vor v0.4 prüfen

Die lokale Vorschau benötigt keine neue Datenbanktabelle. Vor der Freigabe den privaten Speicher für `application/pdf` prüfen. Bei deaktivierter automatischer Einrichtung muss das Format vor dem Start freigeschaltet sein. Die [Virenprüfung](virenpruefung.md) für beide Dienste getrennt einrichten und mit erfundenen Daten nachweisen. Den Datenschutzhinweis zu AWS ohne Opt-out und zur standardmäßig sichtbaren Anwesenheit prüfen. Die Online-Liste gilt pro Serverprozess.

## Weblinks für die Desktop-Apps

Für MIT-133 in v0.5 brauchen die [Mac-App](../apps/macos/README.md) und die [Windows-App](../apps/windows/README.md) neue signierte Pakete und die Zuordnung der Domain. Die lokale Prüfung in `apps/desktop` mit `npm test`, `npm run test:app` und `node tests/videotermine.cjs` simuliert die Betriebssystemereignisse. Sie verändert die öffentliche Zuordnung nicht.

Prüfe dabei drei Fälle mit erfundenen Daten.

- Nach Ablauf der Sitzung führt der Kalenderlink über die Anmeldung zum ursprünglichen Videoraum. Nur bei ausdrücklicher Browserwahl oder bestätigtem Ladefehler öffnet sich ein Browser.
- Links zur Versionshistorie und zu einzelnen Fassungen öffnen den zugehörigen Wissensartikel in der App.
- Die Bewerbungsübersicht und einzelne Bewerbungen bleiben im Browser. Das gilt auch für Bestätigungslinks aus beiden MCP-Zugängen. Prüfe, dass Apple die Ausnahmen vor den Mitgliedsprofilen auswertet und Windows sie unter `excludePaths` erhält.

Für die Freigabe gelten folgende Schritte.

1. Zuerst den Webdienst mit dem festen Browserweg für Video prüfen. `/os/im-browser/konferenz/<id>` führt ausschließlich zum gleichnamigen Raum. Der Dienst prüft dort wie bisher Anmeldung und Einlass. Das eigene Anruffenster braucht zusätzlich MIT-132.
2. Beide Pakete separat prüfen. Beim Freigeben den [Cloudflare Worker](../apps/macos/zuordnung.mjs) mit der [Liste der Inhaltsseiten](../apps/desktop/webziele.mjs) bündeln. Nur die genauen Routen `mitte.de/.well-known/apple-app-site-association` und `mitte.de/.well-known/windows-app-web-link` zuordnen. Die öffentliche Apple-Kennung und die Passkeys erhalten. Für Windows die geprüfte Paketfamilie aus dem Testkonto als `MITTE_WINDOWS_PAKETFAMILIE` eintragen. Beide Antworten müssen ohne Weiterleitung und ohne Sitzung als JSON erreichbar sein.
3. Nach Aktualisierung der Systemzwischenspeicher auf beiden Plattformen bei geschlossener und laufender App testen. Aus Mail einen Diskussionskommentar und aus dem Kalender einen Termin und einen Videoraum öffnen. Anmeldung mit zweitem Faktor, fehlende Rechte, Browserwahl und Deinstallation prüfen. Je nach Quellprogramm und Systemeinstellung kann der Link im Browser bleiben. Ein Test durch Eingabe in die Adresszeile reicht nicht aus.
4. Bei Problemen die bisherigen Zuordnungen wiederherstellen und die App-Auslieferung anhalten. Die Apple-Zuordnung für Passkeys und den Browserweg für bereits installierte Apps erhalten. Erst nach Prüfung der ausgelieferten Pakete den Artikel „Infrastruktur von MITTE“ und die öffentliche Anleitung aktualisieren.

## Veröffentlichung

Vor jedem offiziellen Release in [GitHub Actions](https://github.com/christianreber/mitte-os/actions/workflows/pruefen.yml) „Run workflow“ für `main` starten. Erst nach dem vollständigen Erfolg im aktuellen, sauberen Arbeitsverzeichnis mit allen Versionsmarkierungen `node .github/pruefumfang.mjs --freigabe` ausführen. Dafür muss die GitHub-Kommandozeile angemeldet sein. Den ausgegebenen Link zum Prüflauf festhalten. Nur diesen Stand innerhalb von 24 Stunden freigeben. Bei Fehlern oder einem neuen Stand die Freigabe zurückstellen und erneut prüfen.

- Die [Website](https://github.com/christianreber/mitte.de) zuerst aktualisieren. Sie reicht den Nachweis der E-Mail-Bestätigung beim Bewerbungsfoto weiter. Nach der Umstellung müssen HTML und das zugehörige Skript aus derselben Fassung kommen.
- Für jede Umgebung einen eigenen zufälligen Wert für `MITTE_WEITERLEITUNG` mit mindestens 32 Zeichen erzeugen. Zuerst bei Cloudflare als Geheimnis speichern, anschließend beim zugehörigen Render-Dienst aktivieren. Nur die knappe Bereitschaft unter `/gesundheit` bleibt für die Plattform direkt erreichbar. Über beide Domains jeweils Anmeldung, MCP-Erkennung und geschützte Seiten prüfen. Niemals den Wert protokollieren.
- Bei Fehlern hilft die Referenznummer der Antwort. Bei einer Rückkehr zur vorherigen Version zuerst die empfangende Anwendung zurücksetzen, dann die Weiterleitung.
- Erst nach Freigabe für den Produktivbetrieb den Pull Request für main übernehmen. Änderungen am Render-Bauplan getrennt prüfen. Vor einer Umbenennung bestehende Dienstkennungen und Routen kontrollieren. Einen Plan, der Dienste ersetzt, abbrechen.
