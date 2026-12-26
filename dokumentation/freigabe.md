# Freigabe für MITTE OS

## Vor einem Pull Request

- README, Benutzerhilfe in MITTE OS, Website und Changelog abgleichen. Nur bereits verfügbare Funktionen als veröffentlicht beschreiben.
- Hinweise aus [CONTRIBUTING.md](../CONTRIBUTING.md) abarbeiten. Die Webanmeldung und MCP getrennt prüfen. Für Schreibversuche, simulierte E-Mails und die Wiederherstellung nur eigene lokale Testdaten verwenden.
- Bei größeren Änderungen an Zugriffen oder Datenmengen zusätzlich in der [lokalen Testumgebung](lokaler-test.md) mit laufendem PostgreSQL und gesetztem `MITTE_TEST_SOCKET` den Befehl `node --test tests/lastprobe.mjs` ausführen. Die Probe vergleicht unter gleichen Bedingungen je 50 Abrufe mit 500 Mitgliedern und 1.000 Diskussionen. Je fünf laufen parallel. Ziel sind vollständige Daten ohne fremde Nachrichten und bei 95 Prozent weniger als eine Sekunde. Nach 60 Sekunden oder beim ersten falschen Ergebnis abbrechen. Die Messung schließt Browser, Netzwerk und Produktionsdienst aus.

## Staging und gemeinsamer Datenbestand

1. Testzweig und Produktivzweig nehmen Änderungen nur per Pull Request mit erfolgreichen Pflichtprüfungen an. Auf Staging sind Konten, Dateien und Projekte echt. Dort ausschließlich die freigegebenen Abläufe prüfen. Der Testdienst verschickt keine Nachrichten.
2. [Migrationen](../apps/staging/migrationen/) sind nummerierte Änderungen des Datenbankschemas. Der lokale Test prüft leere und bestehende Daten, Wiederholung, Reihenfolge und Prüfsummen. Kein Start des Dienstes wendet sie automatisch an.
3. Der Wartungsprozess benötigt einen gesonderten, befristeten Datenbankzugang über `MITTE_WARTUNG_DATENBANK` und die Projektkennung `MITTE_STAGING_PROJEKT`. Die optionale Einstellung für die Zertifizierungsstelle entspricht der des Dienstes. Mit `node apps/staging/wartung.mjs` ausstehende Dateinamen prüfen. Zugangsdaten nie als Argumente übergeben.
4. Eine [aktuelle Sicherung](datensicherung.md) mit den Daten des Anmeldedienstes und dem privaten Dateispeicher abgleichen. Vor jeder Änderung der gemeinsamen Datenbank ausdrücklich die konkrete Liste und den Rückweg freigeben lassen. Erst danach die Dateinamen in Reihenfolge mit Komma getrennt als `MITTE_FREIGABE` und den geprüften Sicherungstag als `MITTE_SICHERUNG_TAG` übergeben. `node apps/staging/wartung.mjs --anwenden` führt alle Schritte in einer Transaktion aus. Bei Fehlern bleiben keine Teilschritte bestehen.
5. Die erste Erweiterung ergänzt bestehende Verweise auf Mitglieder um Kontonummern. Die zweite plant die Zustellung von E-Mails. Vorher bleiben die bisherigen Funktionen aktiv. Nachher Nachrichtenzugriff, Teamzuordnung, Erwähnungen, Stimmen und Postausgang kontrollieren. Die frühere Anwendung kann weiter auf ihre Felder zugreifen. Bei einem Fehler zunächst die kompatible Version wieder aktivieren. Neue Spalten erhalten.
6. [Die dritte Erweiterung](../apps/staging/migrationen/003_namenswechsel.sql) schützt Zuordnungen bei erneut vergebenen Namen. Sie erhöht die Versionsnummer betroffener Einträge, damit ältere Fenster vor dem Speichern neu laden müssen. Sie ändert keine Texte oder bisherigen Zuweisungen. Erst zusammen mit dem aktualisierten Dienst funktionieren neue Zuweisungen an den wieder vergebenen Namen. Bis beide Dienste aktualisiert sind oder bei einer Rückkehr zur vorherigen Version solche Zuweisungen vermeiden.

Für MIT-62 nur mit [lokalen Testdaten](../tests/umstellung.staging.mjs) prüfen, dass nach einem Namenswechsel alte Kommentare bei der ursprünglichen Person bleiben und sich die Aufgabe der neuen Person zuweisen lässt. Auch die [Wiederherstellung](../tests/sicherung.staging.mjs) muss die ursprüngliche Zuordnung erhalten. Die Freigaben für KI-Apps bleiben unverändert.

## Veröffentlichung

Vor jedem offiziellen Release in [GitHub Actions](https://github.com/christianreber/mitte-os/actions/workflows/pruefen.yml) „Run workflow“ für `main` starten. Erst nach dem vollständigen Erfolg im aktuellen, sauberen Arbeitsverzeichnis mit allen Versionsmarkierungen `node .github/pruefumfang.mjs --freigabe` ausführen. Dafür muss die GitHub-Kommandozeile angemeldet sein. Den ausgegebenen Link zum Prüflauf festhalten. Nur diesen Stand innerhalb von 24 Stunden freigeben. Bei Fehlern oder einem neuen Stand die Freigabe zurückstellen und erneut prüfen.

- Die [Website](https://github.com/christianreber/mitte.de) zuerst aktualisieren. Sie reicht den Nachweis der E-Mail-Bestätigung beim Bewerbungsfoto weiter. Nach der Umstellung müssen HTML und das zugehörige Skript aus derselben Fassung kommen.
- Für jede Umgebung einen eigenen zufälligen Wert für `MITTE_WEITERLEITUNG` mit mindestens 32 Zeichen erzeugen. Zuerst bei Cloudflare als Geheimnis speichern, anschließend beim zugehörigen Render-Dienst aktivieren. Nur die knappe Bereitschaft unter `/gesundheit` bleibt für die Plattform direkt erreichbar. Über beide Domains jeweils Anmeldung, MCP-Erkennung und geschützte Seiten prüfen. Niemals den Wert protokollieren.
- Bei Fehlern hilft die Referenznummer der Antwort. Bei einer Rückkehr zur vorherigen Version zuerst die empfangende Anwendung zurücksetzen, dann die Weiterleitung.
- Erst nach Freigabe für den Produktivbetrieb den Pull Request für main übernehmen. Änderungen am Render-Bauplan getrennt prüfen. Vor einer Umbenennung bestehende Dienstkennungen und Routen kontrollieren. Einen Plan, der Dienste ersetzt, abbrechen.
