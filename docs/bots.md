# Bots

[Zur Architektur](../README.md) · [Rechte](permissions.md) · [Beta betreiben](staging.md)

Bots sind eigene Konten mit dem Zeichen **Bot**. Es steht an Nachrichten und Diskussionsbeiträgen, in der Mitgliederliste, im Profil und in der Suche nach @-Erwähnungen. Der erste Bot heißt **@mitgebaut** und bearbeitet Aufträge mit [Devin](https://docs.devin.ai).

## In Nachrichten und Diskussionen verwenden

1. Schreibe in einem Gruppengespräch oder in einer offenen Diskussion `@mitgebaut` und deinen Auftrag. Du kannst ihn auch schon im Titel oder Text einer neuen Diskussion erwähnen. Unter dem Eingabefeld steht vor dem Senden, welche Daten an Devin gehen.
2. Der Bot bestätigt den Auftrag und verlinkt die Sitzung bei Devin. Über dem Eingabefeld erscheinen sein Stand und Links zu Pull Requests.
3. Antwortet einfach im Gespräch oder in der Diskussion. Eine erneute Erwähnung ist nicht nötig.
4. `@mitgebaut stopp` beendet das Mitlesen. Mit v3 legt der Dienst die Sitzung bei Devin still. Eine spätere Erwähnung beginnt eine neue Sitzung.

**In Direktnachrichten arbeitet der Bot nicht.** Zwischen zwei Mitgliedern bleibt seine Erwähnung gewöhnlicher Text. Eine Nachricht nur an den Bot lehnt MITTE OS ab.

Eine Korrektur oder Stimme löst keinen Auftrag aus. Schließt jemand die Diskussion ab, endet das Mitlesen. In Aufgaben und der lokalen SQLite-Vorschau antwortet der Bot nicht.

## In welchen Apps?

| | Kennzeichen, Hinweis vor dem Senden und Stand |
| --- | --- |
| [Expo-App](../apps/expo/README.md) | In Gruppengesprächen und Diskussionen, im Web und auf Telefonen. Neue Gruppen mit dem Bot brauchen mindestens eine weitere Person. |
| Bisherige Weboberfläche und Desktop | Wie in der Expo-App |
| Bisherige iPhone-App | Kennzeichen und Hinweis, solange ein Bot mitliest |

Die Verwaltung der Bots liegt in jeder Oberfläche unter **Zugänge → Bots** auf der Seite `/verwaltung`.

## Welche Daten gehen an Devin?

Ohne Erwähnung des Bots geht nichts an Devin. Aus Direktnachrichten geht nie etwas an Devin. **Wer den Bot beauftragt, gibt das ganze Gespräch oder die ganze Diskussion weiter**, auch frühere Beiträge der anderen. Übertragen werden Texte, Namen, Zeitpunkte und Links zu Anhängen. E-Mail-Adressen, Dateien, gelöschte oder nach einer Meldung verdeckte Beiträge sowie andere Gespräche und Diskussionen gehören nicht dazu. Die Links zu Anhängen funktionieren nur mit einer Anmeldung bei MITTE OS.

| | Gruppengespräche | Diskussionen |
| --- | --- | --- |
| Wer liest mit und kann beauftragen? | Nur die Beteiligten | Alle Mitglieder |
| Wer sieht Antworten, Stand und Link zur Sitzung? | Nur die Beteiligten | Alle Mitglieder |
| Wessen Beiträge gehen an Devin? | Die der Beteiligten | Die aller Mitglieder, die dort schreiben |

Danach gehen neue Beiträge dort an Devin, bis jemand den Bot anhält oder die Sitzung bei Devin endet. Ein privates Gespräch endet auch, wenn eine beteiligte Person gesperrt wird. Eine Diskussion endet mit ihrem Abschluss. Solange der Bot mitliest, steht das über dem Eingabefeld. Die Verwaltung kann den Bot jederzeit sperren.

> [!WARNING]
> Die aktuelle [Einwilligung](../apps/staging/consent.mjs) schließt eine Weitergabe an externe KI-Anbieter aus. Vor dem Einsatz mit echten Gesprächen und Diskussionen müssen Einwilligung und Datenschutzhinweise geprüft und angepasst werden. Bis dahin `DEVIN_API_KEY` im Livebetrieb leer lassen.

Beim Löschen eines Kontos entfernt MITTE OS die Zuordnungen seiner privaten Gespräche. In Diskussionen enden Aufträge, die diese Person zuletzt angestoßen hat. Der Link zur Sitzung bleibt dort für die anderen erhalten. Bereits übertragene Daten müssen in Devin gesondert gelöscht werden.

## Devin einrichten

1. Unter **Settings → Service users** in Devin einen eigenen Dienstzugang anlegen. Er braucht `UseDevinSessions` und `ViewOrgSessions`. Für das Stilllegen nach „stopp“ kommt `ManageOrgSessions` hinzu.
2. Beim Hauptdienst diese Werte als geheime Umgebungsvariablen hinterlegen. Lokal reicht die von Git ignorierte Datei `.env.local` mit den Dateirechten `600`. Werte aus der Umgebung haben Vorrang.

| Variable | Bedeutung |
| --- | --- |
| `DEVIN_API_KEY` | Schlüssel des Dienstzugangs, beginnt mit `cog_`. Ohne ihn bleibt der Bot ausgeschaltet und sagt das an Ort und Stelle. |
| `DEVIN_ORG_ID` | Kennung der Organisation. Empfohlen. Fehlt sie, fragt der Dienst `GET /v3/self` ab. |
| `DEVIN_API_BASE_URL` | Optional. Vorgabe ist `https://api.devin.ai`. Andere Adressen brauchen `https`, ausgenommen dieser Rechner. |

3. [Erweiterung 014](../apps/staging/migrations/014_bots.sql) nach gesonderter Freigabe und mit aktueller Sicherung einspielen, danach [access-rights.sql](../apps/staging/access-rights.sql). Der nächste Start legt `@mitgebaut` an. Ohne die Erweiterung läuft MITTE OS ohne Bots weiter.
4. Unter **Zugänge → Bots** den Stand prüfen.

Schlüssel mit `cog_` verwenden immer v3. Ältere Schlüssel mit `apk_` verwenden v1, sofern keine Organisation gesetzt ist. In v1 gibt es kein Stilllegen. Der gemeinsame Testdienst mit `MITTE_BETRIEB=test` startet keinen Botdienst.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| [bots.mjs](../apps/staging/bots.mjs) | Verzeichnis der Bots, Anlegen, Erkennen von Aufträgen, Antworten in Gesprächen und Diskussionen |
| [bot-service.mjs](../apps/staging/bot-service.mjs) | Überträgt Nachrichten, fragt Antworten ab und wiederholt nach Störungen |
| [devin.mjs](../apps/api/devin.mjs) | Zugriff auf Devin v3 und v1 |
| [bot-history.mjs](../apps/api/bot-history.mjs) | Fasst den Verlauf für den Bot zusammen |

`mitte.bot_sitzung` ordnet jede Devin-Sitzung entweder einem Personenkreis (`kreis`) oder einer Diskussion (`diskussion`) zu. Je Bot und Ort ist nur eine Sitzung aktiv.

Das Speichern einer Nachricht oder eines Beitrags wartet nie auf Devin. Es hält den Auftrag in derselben Transaktion fest, der Botdienst überträgt ihn danach. Abfragen laufen alle 5 Sekunden, bei älteren Aufträgen alle 15 und schließlich alle 60 Sekunden. Wartet Devin auf eine Antwort oder ist fertig, ruhen sie bis zur nächsten Nachricht. Nach Störungen verlängert sich der Abstand, `Retry-After` wird beachtet. Jede Antwort wird anhand ihrer `event_id` nur einmal übernommen. Je Konto sind zehn neue Aufträge pro Stunde möglich.

Ein weiterer Anbieter braucht einen Adapter mit `isConfigured()`, `onMention()`, `onThreadMessage()`, `poll()`, `findAgain()` und `archive()` sowie einen Eintrag im Verzeichnis. Danach kann die Verwaltung Bots damit anlegen.

**Bots können sich nicht anmelden.** Der Zugang weist sie ab. Zusätzlich verhindert die Datenbank Sitzungen, Einmalcodes und Passkeys für Bot-Konten.

## Prüfen

`npm test`, `npm run test:staging`, `node tests/bots-browser.mjs` und für die Expo-App `node tests/expo-bots-browser.mjs` verwenden einen [nachgebauten Devin-Dienst](../tests/devin-mock.mjs) und erfundene Konten. Sie rufen Devin nicht auf.
