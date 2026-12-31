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

## Karma für gemergte Pull Requests

Wird ein Pull Request gemergt, den Devin für `@mitgebaut` erstellt hat, erhält die Person hinter der Idee Karma.

| Herkunft | Wer erhält es? | Karma |
| --- | --- | --- |
| Gruppengespräch | Wer den Bot dort zuerst beauftragt hat | 10 |
| Diskussion | Wer die Diskussion begonnen hat, auch wenn jemand anderes den Bot erwähnt | 10 + 2 je Stimme dafür, Bonus höchstens 20 |

**Formel:** `10 + min(20, 2 × Stimmen dafür)`, also 10 bis 30 Karma je Pull Request. Gezählt werden die Stimmen dafür zum Ausgangsbeitrag beim Eintragen des Merges. Die eigene Stimme, Stimmen dagegen und Stimmen zu Antworten zählen nicht mit. Spätere Stimmen ändern die Gutschrift nicht. Die Punkte aus den Stimmen selbst zählen weiterhin zusätzlich.

- **Genau einmal je Pull Request.** Nennt eine weitere Sitzung denselben Link, gilt die erste. Mehrere Pull Requests aus derselben Diskussion zählen einzeln.
- **Kein Karma** gibt es für Bots, gesperrte oder gelöschte Konten und ohne Merge geschlossene Pull Requests.
- Der Bot schreibt „PR gemergt … +14 Karma für @Max“ an den Ausgangsort, auch nach `stopp`. In abgeschlossenen Diskussionen, bei gesperrtem Bot und in Gesprächen mit gesperrten Beteiligten bleibt nur die Gutschrift.
- Karma und die Anzahl gemergter Pull Requests stehen für alle Mitglieder im Profil. Links aus privaten Gesprächen sehen nur die Beteiligten.
- „Zuerst“ gilt je Auftrag. Er beginnt mit der Erwähnung und endet mit `stopp`. Läuft nur die Sitzung bei Devin ab, bleibt es bei derselben Person.

**Merge erkennen.** Der Abgleich mit Devin ruht, sobald Devin fertig ist, also meist vor dem Merge. Außerdem dokumentiert Devin die Werte von `pr_state` nicht, und v1 nennt gar keinen Stand. Deshalb liest ein eigener Lauf im Hauptdienst das Feld `merged` bei GitHub: am ersten Tag alle 10 Minuten, bis zum 14. Tag stündlich, danach täglich. Nach 90 Tagen endet die Suche. An GitHub geht nur die Adresse des Pull Requests.

## In welchen Apps?

| | Kennzeichen, Hinweis vor dem Senden und Stand |
| --- | --- |
| [Expo-App](../apps/expo/README.md) | In Gruppengesprächen und Diskussionen, im Web und auf Telefonen. Neue Gruppen mit dem Bot brauchen mindestens eine weitere Person. |
| Bisherige Weboberfläche und Desktop | Wie in der Expo-App |
| Bisherige iPhone-App | Kennzeichen und Hinweis, solange ein Bot mitliest |

Karma aus Pull Requests zeigen die Expo-App und die bisherige Weboberfläche in Mitgliederliste und Profil. In der bisherigen Weboberfläche lässt sich die Liste danach sortieren. Die bisherige iPhone-App zeigt kein Karma. Die Meldung des Bots erscheint in allen Apps.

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

Beim Löschen eines Kontos entfernt MITTE OS die Zuordnungen seiner privaten Gespräche. In Diskussionen enden Aufträge, die diese Person zuletzt angestoßen hat. Der Link zur Sitzung bleibt dort für die anderen erhalten. Offene Pull Requests des Kontos und seiner privaten Gespräche bringen kein Karma mehr. Bereits gemergte bleiben gespeichert, damit keiner doppelt zählt. Bereits übertragene Daten müssen in Devin gesondert gelöscht werden.

## Devin einrichten

1. Unter **Settings → Service users** in Devin einen eigenen Dienstzugang anlegen. Er braucht `UseDevinSessions` und `ViewOrgSessions`. Für das Stilllegen nach „stopp“ kommt `ManageOrgSessions` hinzu.
2. Beim Hauptdienst diese Werte als geheime Umgebungsvariablen hinterlegen. Lokal reicht die von Git ignorierte Datei `.env.local` mit den Dateirechten `600`. Werte aus der Umgebung haben Vorrang.

| Variable | Bedeutung |
| --- | --- |
| `DEVIN_API_KEY` | Schlüssel des Dienstzugangs, beginnt mit `cog_`. Ohne ihn bleibt der Bot ausgeschaltet und sagt das an Ort und Stelle. |
| `DEVIN_ORG_ID` | Kennung der Organisation. Empfohlen. Fehlt sie, fragt der Dienst `GET /v3/self` ab. |
| `DEVIN_API_BASE_URL` | Optional. Vorgabe ist `https://api.devin.ai`. Andere Adressen brauchen `https`, ausgenommen dieser Rechner. |
| `GITHUB_TOKEN` | Optional, nur für Karma. Öffentliche Repositories brauchen keinen Schlüssel, dann gelten 60 Abfragen pro Stunde. Für private Repositories einen Schlüssel mit reinem Lesezugriff auf Pull Requests hinterlegen. Nur als Umgebungsvariable, nicht in `.env.local`. |

3. [Erweiterung 014](../apps/staging/migrations/014_bots.sql) nach gesonderter Freigabe und mit aktueller Sicherung einspielen, danach [access-rights.sql](../apps/staging/access-rights.sql). Der nächste Start legt `@mitgebaut` an. Ohne die Erweiterung läuft MITTE OS ohne Bots weiter.
4. Für Karma zusätzlich [Erweiterung 015](../apps/staging/migrations/015_karma.sql) auf demselben Weg freigeben und einspielen. Sie kann gemeinsam mit 014 oder später folgen. Ohne sie arbeiten Bots ohne Karma. Aufträge aus Gruppengesprächen, die vor 015 begonnen haben, bringen kein Karma, weil die erste Person nicht gespeichert ist.
5. Unter **Zugänge → Bots** den Stand prüfen.

Schlüssel mit `cog_` verwenden immer v3. Ältere Schlüssel mit `apk_` verwenden v1, sofern keine Organisation gesetzt ist. In v1 gibt es kein Stilllegen. Der gemeinsame Testdienst mit `MITTE_BETRIEB=test` startet keinen Botdienst.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| [bots.mjs](../apps/staging/bots.mjs) | Verzeichnis der Bots, Anlegen, Erkennen von Aufträgen, Antworten in Gesprächen und Diskussionen |
| [bot-service.mjs](../apps/staging/bot-service.mjs) | Überträgt Nachrichten, fragt Antworten ab und wiederholt nach Störungen |
| [devin.mjs](../apps/api/devin.mjs) | Zugriff auf Devin v3 und v1 |
| [karma.mjs](../apps/staging/karma.mjs) | Merkt Pull Requests vor, prüft den Merge und schreibt Karma gut |
| [github.mjs](../apps/api/github.mjs) | Liest den Stand eines Pull Requests |
| [bot-history.mjs](../apps/api/bot-history.mjs) | Fasst den Verlauf für den Bot zusammen |

`mitte.bot_sitzung` ordnet jede Devin-Sitzung entweder einem Personenkreis (`kreis`) oder einer Diskussion (`diskussion`) zu. Je Bot und Ort ist nur eine Sitzung aktiv. `mitte.bot_pr` enthält jeden Pull Request einmal, mit Konto, Stand und gutgeschriebenen Punkten. Die vereinheitlichte Adresse ist der Schlüssel.

Das Speichern einer Nachricht oder eines Beitrags wartet nie auf Devin. Es hält den Auftrag in derselben Transaktion fest, der Botdienst überträgt ihn danach. Abfragen laufen alle 5 Sekunden, bei älteren Aufträgen alle 15 und schließlich alle 60 Sekunden. Wartet Devin auf eine Antwort oder ist fertig, ruhen sie bis zur nächsten Nachricht. Nach Störungen verlängert sich der Abstand, `Retry-After` wird beachtet. Jede Antwort wird anhand ihrer `event_id` nur einmal übernommen. Je Konto sind zehn neue Aufträge pro Stunde möglich.

Ein weiterer Anbieter braucht einen Adapter mit `isConfigured()`, `onMention()`, `onThreadMessage()`, `poll()`, `findAgain()` und `archive()` sowie einen Eintrag im Verzeichnis. Danach kann die Verwaltung Bots damit anlegen.

**Bots können sich nicht anmelden.** Der Zugang weist sie ab. Zusätzlich verhindert die Datenbank Sitzungen, Einmalcodes und Passkeys für Bot-Konten.

## Prüfen

`npm test`, `npm run test:staging`, `node tests/bots-browser.mjs` und für die Expo-App `node tests/expo-bots-browser.mjs` verwenden einen [nachgebauten Devin-Dienst](../tests/devin-mock.mjs) und erfundene Konten. Sie rufen weder Devin noch GitHub auf.
