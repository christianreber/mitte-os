# Bots

[Zur Architektur](../README.md) · [Rechte](rechte.md) · [Beta betreiben](staging.md)

Bots sind eigene Konten mit dem Zeichen **Bot**. Es steht an Nachrichten, in der Mitgliederliste, im Profil und in der Suche nach @-Erwähnungen. Der erste Bot heißt **@mitgebaut** und bearbeitet Aufträge mit [Devin](https://docs.devin.ai).

## In einem Gespräch verwenden

1. Schreibe in einem Direkt- oder Gruppengespräch `@mitgebaut` und deinen Auftrag. Du kannst dem Bot auch direkt schreiben. Unter dem Eingabefeld steht vor dem Senden, welche Daten an Devin gehen.
2. Der Bot bestätigt den Auftrag und verlinkt die Sitzung bei Devin. Über dem Eingabefeld erscheinen sein Stand und Links zu Pull Requests.
3. Antwortet einfach im Gespräch. Eine erneute Erwähnung ist nicht nötig.
4. `@mitgebaut stopp` beendet das Mitlesen. Mit v3 legt der Dienst die Sitzung bei Devin still. Eine spätere Erwähnung beginnt eine neue Sitzung.

In Diskussionen, Aufgaben und der lokalen SQLite-Vorschau antwortet der Bot nicht.

## Welche Daten gehen an Devin?

Ohne Erwähnung oder direkte Nachricht an den Bot geht nichts an Devin. **Wer den Bot beauftragt, gibt das ganze Gespräch weiter**, auch frühere Nachrichten der anderen Beteiligten. Übertragen werden Texte, Namen, Zeitpunkte und Links zu Anhängen. E-Mail-Adressen, Dateien und andere Gespräche gehören nicht dazu. Die Links zu Anhängen funktionieren nur mit einer Anmeldung bei MITTE OS.

Danach gehen neue Nachrichten in diesem Gespräch an Devin, bis jemand den Bot anhält, die Sitzung bei Devin endet oder eine beteiligte Person gesperrt wird. Die Verwaltung kann den Bot jederzeit sperren.

> [!WARNING]
> Die aktuelle [Einwilligung](../apps/staging/einwilligung.mjs) schließt eine Weitergabe an externe KI-Anbieter aus. Vor dem Einsatz mit echten Gesprächen müssen Einwilligung und Datenschutzhinweise geprüft und angepasst werden. Bis dahin `DEVIN_API_KEY` im Livebetrieb leer lassen.

Beim Löschen eines Kontos entfernt MITTE OS die Zuordnungen seiner Gespräche. Bereits übertragene Daten müssen in Devin gesondert gelöscht werden.

## Devin einrichten

1. Unter **Settings → Service users** in Devin einen eigenen Dienstzugang anlegen. Er braucht `UseDevinSessions` und `ViewOrgSessions`. Für das Stilllegen nach „stopp“ kommt `ManageOrgSessions` hinzu.
2. Beim Hauptdienst diese Werte als geheime Umgebungsvariablen hinterlegen. Lokal reicht die von Git ignorierte Datei `.env.local` mit den Dateirechten `600`. Werte aus der Umgebung haben Vorrang.

| Variable | Bedeutung |
| --- | --- |
| `DEVIN_API_KEY` | Schlüssel des Dienstzugangs, beginnt mit `cog_`. Ohne ihn bleibt der Bot ausgeschaltet und sagt das im Gespräch. |
| `DEVIN_ORG_ID` | Kennung der Organisation. Empfohlen. Fehlt sie, fragt der Dienst `GET /v3/self` ab. |
| `DEVIN_API_BASE_URL` | Optional. Vorgabe ist `https://api.devin.ai`. Andere Adressen brauchen `https`, ausgenommen dieser Rechner. |

3. [Erweiterung 013](../apps/staging/migrationen/013_bots.sql) nach gesonderter Freigabe und mit aktueller Sicherung einspielen, danach [zugriffsrechte.sql](../apps/staging/zugriffsrechte.sql). Der nächste Start legt `@mitgebaut` an. Ohne die Erweiterung läuft MITTE OS ohne Bots weiter.
4. Unter **Zugänge → Bots** den Stand prüfen.

Schlüssel mit `cog_` verwenden immer v3. Ältere Schlüssel mit `apk_` verwenden v1, sofern keine Organisation gesetzt ist. In v1 gibt es kein Stilllegen. Der gemeinsame Testdienst mit `MITTE_BETRIEB=test` startet keinen Botdienst.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| [bots.mjs](../apps/staging/bots.mjs) | Verzeichnis der Bots, Anlegen, Erkennen von Aufträgen und Antworten im Gespräch |
| [botdienst.mjs](../apps/staging/botdienst.mjs) | Überträgt Nachrichten, fragt Antworten ab und wiederholt nach Störungen |
| [devin.mjs](../apps/api/devin.mjs) | Zugriff auf Devin v3 und v1 |
| [botverlauf.mjs](../apps/api/botverlauf.mjs) | Fasst den Gesprächsverlauf für den Bot zusammen |

Das Speichern einer Nachricht wartet nie auf Devin. Es hält den Auftrag in derselben Transaktion fest, der Botdienst überträgt ihn danach. Abfragen laufen alle 5 Sekunden, bei älteren Aufträgen alle 15 und schließlich alle 60 Sekunden. Wartet Devin auf eine Antwort oder ist fertig, ruhen sie bis zur nächsten Nachricht. Nach Störungen verlängert sich der Abstand, `Retry-After` wird beachtet. Jede Antwort wird anhand ihrer `event_id` nur einmal übernommen. Je Konto sind zehn neue Aufträge pro Stunde möglich.

Ein weiterer Anbieter braucht einen Adapter mit `isConfigured()`, `onMention()`, `onThreadMessage()`, `abfragen()`, `wiederfinden()` und `archivieren()` sowie einen Eintrag im Verzeichnis. Danach kann die Verwaltung Bots damit anlegen.

**Bots können sich nicht anmelden.** Der Zugang weist sie ab. Zusätzlich verhindert die Datenbank Sitzungen, Einmalcodes und Passkeys für Bot-Konten.

## Prüfen

`npm test`, `npm run test:staging` und `node tests/bots-browser.mjs` verwenden einen [nachgebauten Devin-Dienst](../tests/devin-nachbau.mjs) und erfundene Konten. Sie rufen Devin nicht auf.
