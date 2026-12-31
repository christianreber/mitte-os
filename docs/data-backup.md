# Datensicherung und Wiederherstellung

**Stand 28. Dezember 2026 · MITTE OS v0.4**

[mitte.de und Staging](../README.md#architektur-der-geschlossenen-beta) teilen sich Konten, Datenbank und Dateispeicher. Ein Fehler kann beide Dienste betreffen. Der Hauptdienst schreibt täglich einen gemeinsamen Stand in einen privaten Speicher bei Amazon S3 in Frankfurt. Dieser Speicher ist unabhängig von Supabase und getrennt von den Speichern für Kalenderpost und Dateiprüfung.

**Der Export enthält private Termine, Direktnachrichten und Bewerbungen.** Nur die für die Wiederherstellung zuständige Verwaltung darf ihn lesen. Keine Kopien in Git, öffentliche Dateien oder Chats übernehmen.

## Was wird gesichert?

| Inhalt | Umfang des Tagesstands |
| --- | --- |
| Konten und Arbeitsbereich | Kontozuordnungen, Profile samt freiwilligen Kontaktangaben, Projekte, Teams, Aufgaben, Diskussionen mit Umfragen und Stimmen, Entscheidungen, Nachrichten, Feedback und Dokumente mit ihren Fassungen. |
| Dateien | Bilder, PDFs, Markdown-Dateien und Videos aus dem privaten Speicher einschließlich des jeweils aktuellen Profilbilds. Eine [Datenbanksicherung von Supabase](https://supabase.com/docs/guides/platform/backups) allein erfasst die Dateien nicht. |
| Termine | Die Tabelle `mitte.termin` enthält die privaten Termine beider Dienste mit Eingeladenen, Vorschlägen, Antworten, Zu- und Absagen und gegebenenfalls offenen Versandaufträgen. Das Feld `live` trennt die Termine von mitte.de (`true`) und Staging (`false` oder fehlend). |
| Meldungen und Teilnahme ab Erweiterung 010 | Fälle in `mitte.meldung`, vorläufig gesperrte Originale einschließlich gemeldeter Profilfotos sowie Nachweise und offene Widerrufe in `konto.teilnahme`. Die Ausnahme für Terminaufnahmen gilt weiterhin. |
| Chat ab Erweiterung 013 | Reaktionen in `mitte.reaktion` und der Bezug von Antworten in `eintrag.antwort_auf`. |
| Bots ab Erweiterung 014 | Bot-Konten und in `mitte.bot_sitzung` die Zuordnung von Gruppengesprächen und Diskussionen zu Devin-Sitzungen. Nach der Wiederherstellung ruhen alle Zuordnungen. Eine neue Erwähnung beginnt eine neue Sitzung. Die Liste bereits übernommener Antworten in `mitte.bot_ereignis` fehlt im Export. |
| Karma aus Pull Requests ab Erweiterung 015 | `mitte.bot_pr` mit Adresse, Konto, Stand und Punkten. Nach der Wiederherstellung bleibt gutgeschriebenes Karma erhalten. Offene Pull Requests fragt der Dienst nicht mehr ab. |
| Bewerbungen | Bewerbungen und ihr Verlauf. Gelöschte Bewerbungen bleiben in älteren Tagesständen, bis diese ablaufen. |
| Benachrichtigungen | Der Import sperrt offene Aufträge in `mitte.hinweis`. Für Kalenderpost gilt eine [eigene Prüfung vor dem Wiederanlauf](#kalenderpost-vor-dem-wiederanlauf-prüfen). |

Ab Erweiterung 010 entfernt die nächste erfolgreiche Tagessicherung abgeschlossene Fälle, deren Entscheidung mehr als sechs Monate zurückliegt, aus der Datenbank. Ältere Sicherungen bleiben bis zu ihrem Ablauf geschützt. Vor dem Wiederanlauf spätere Meldungen, Entscheidungen und Widerrufe abgleichen. Ein Stand vor Erweiterung 010 enthält keine Fälle oder Einwilligungen. Bei unklarer Zuordnung die betroffenen Inhalte gesperrt lassen und die [Verwaltung hinzuziehen](content-protection.md).

### Was fehlt nach einer Wiederherstellung?

- **Anmeldung und Freigaben.** Passwörter, zweite Faktoren, Passkeys, Einmalcodes, Sitzungen, Einladungslinks und MCP-Verbindungen fehlen im Export. Die Kontodaten enthalten die Zuordnung zum bisherigen Anmeldedienst. Geht auch dieser verloren, müssen Mitglieder nach Identitätsprüfung einen neuen Zugang und einen neuen zweiten Faktor erhalten. [Passkeys](passkeys.md) und Verbindungen zu KI-Apps neu einrichten.
- **Vorübergehende Daten.** Online-Anzeige, Schreibanzeige im Chat, Einlassanfragen, direkte Anrufe, Ton, Bild und Chat aus Videoanrufen, befristete Bewerbungsentwürfe aus KI-Apps, eingegangene Originalmails mit Kalenderantworten und [Prüfkopien von Uploads](virus-scan.md) sind vom Export ausgenommen. Verpasste Anrufe stehen als private Nachricht in der Datenbank. Bereits verarbeitete Kalenderantworten bleiben im Termin erhalten.
- **Aufnahmen von Terminen.** Videos und Angaben zur Aufnahme aus `mitte.aufnahme` sind bewusst ausgenommen. Fertige Videos bleiben bis zur Löschung im [privaten Aufnahmespeicher](staging.md#aufnahmen-von-terminen). Die tägliche Sicherung enthält keine Kopie. Nach einer Wiederherstellung fehlen daher die Zuordnungen zu den Terminen. Den Zugriff auf den Speicher gesperrt lassen, den Bestand der Dateien mit den noch verfügbaren Einträgen abgleichen und die Entfernung verwaister Dateien nach Freigabe prüfen. Bereits heruntergeladene Kopien liegen außerhalb von MITTE.
- **Betrieb.** Betriebsprotokolle, E-Mail-Postfächer und die öffentliche Aufrufstatistik sind nicht enthalten. Konfiguration und Zugangsdaten gesondert im freigegebenen Passwortmanager verwalten. Der Quellcode liegt in den beiden Git-Repositories.

## Ablauf und Kontrolle

1. Der [Sicherungslauf](../apps/staging/backup.mjs) prüft beim Start und alle 30 Minuten, ob für den Berliner Kalendertag bereits ein erfolgreicher Stand vorliegt. Zusätzlich zur Datenbanksperre reserviert er den Tag vor dem ersten Upload. Erst nach vollständiger Übertragung wird dieser Eintrag sichtbar. Bei einem Fehler gibt die Datenbank den Tag wieder frei. So kann auch bei zwei zeitgleichen Starts nur ein Lauf den Stand hochladen.
2. Er schreibt Dateien einzeln, dann die komprimierte Datei `stand.json.gz` in einen eigenen Ordner unter `mitte/JJJJ-MM-TT/`. S3 bestätigt die SHA-256-Prüfsumme jeder Übertragung. Erst anschließend wird der Eintrag in `mitte.sicherung` für andere sichtbar. Fehlt ein Anhang, schreibt der Dienst die übrigen Daten mit der Kennzeichnung `unvollstaendig.json.gz`. Das zählt als Fehler. Bei einem Abbruch ignorieren wir den Teilstand und starten beim nächsten Lauf neu.
3. [GitHub prüft zweimal pro Tag](../.github/workflows/backup.yml) um 03:17 und 09:17 Uhr Weltzeit über die Weiterleitung von mitte.de den [Tagesstand](https://mitte.de/gesundheit/sicherung). Der Aufruf weckt bei Bedarf den Dienst. Die Antwort enthält keine Daten. Bei einer fehlgeschlagenen Prüfung die Meldung in GitHub Actions beachten, die Render-Protokolle auf „Datensicherung fehlgeschlagen“ prüfen, Datenbankzugriff, Dateispeicher und Schreibrechte kontrollieren und den Lauf durch Neustart erneut anstoßen. Danach den Tagesstand nochmals prüfen. Benachrichtigungen für fehlgeschlagene Läufe in GitHub aktivieren.
4. Ziel ist ein Stand je Tag. Änderungen seit dem letzten erfolgreichen Lauf können verloren gehen. Zeitpläne können sich verzögern. Vor kritischen Umbauten einen gesonderten bestätigten Stand einplanen.

## Einrichtung

S3 in Frankfurt mit gesperrtem öffentlichem Zugriff, verschlüsselter Übertragung, serverseitiger Verschlüsselung, Versionierung und Ablauf nach 30 Tagen einrichten. Alte Versionen nach einem weiteren Tag entfernen. Die tatsächliche Löschung erfolgt asynchron. Unvollständige Übertragungen nach einem Tag abbrechen. Der Dienst darf unter `mitte/*` nur neue Objekte [mit Schreibbedingung](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes-enforce.html) anlegen. Er hat weder Lese- noch Löschzugriff. Den getrennten Lesezugriff für den Notfall regelmäßig prüfen.

Bei Render `MITTE_SICHERUNG_SPEICHER`, `MITTE_SICHERUNG_ID` und `MITTE_SICHERUNG_SCHLUESSEL` hinterlegen. Schema und Rollen sind in [schema.sql](../apps/staging/schema.sql) und [access-rights.sql](../apps/staging/access-rights.sql) beschrieben. Ohne diese Einstellungen bleibt die Tagesprüfung ohne Erfolg.

## Probe und Ernstfall

1. Bei Datenverlust Schreibzugriffe und Mailversand vor der Rückkehr in den Betrieb stoppen. Den letzten intakten Stand vor dem Fehler auswählen. Den aktuellen Stand für eine spätere Klärung erhalten.
2. Mit einem getrennten Lesezugang den vollständigen Tagesordner einschließlich `dateien/` und `stand.json.gz` auf einen verschlüsselten Rechner kopieren. Für die Probe eine isolierte lokale PostgreSQL-Instanz ohne Netzwerkzugriff starten. Nur die Verwaltung darf die Kopie lesen.
3. Nach `npm ci` im Projektordner mit dem lokalen Socket der Testinstanz ausführen.

```sh
MITTE_TEST_SOCKET=/pfad/zum/socket MITTE_TEST_PORT=5432 npm run sicherung:pruefen -- /pfad/zum/tagesordner
```

Die [Probe](../apps/staging/restore.mjs) legt eine leere Datenbank mit Präfix `mitte_probe_` und ein eigenes Verzeichnis unter `daten/` an. Sie prüft die Prüfsummen der Dateien und deaktiviert die importierten Konten. Es läuft dabei kein Maildienst. Bei einem Fehler den Versuch abbrechen und die Ursache untersuchen. Auch nach einem Fehler können lokale Kopien vorhanden sein.

4. Anzahl der Konten, Einträge und Dateien mit dem gewählten Tagesstand vergleichen. Der Kurzbericht enthält keine eigenen Zahlen für Termine und Bewerbungen. Ein erfolgreicher Import reicht als Nachweis nicht aus. Fehlen in älteren Ständen die Listen für Termine, Bewerbungen oder den Bewerbungsverlauf, legt der Import sie leer an.
5. Zwei Fassungen eines Artikels, eine Umfrage mit Stimmen, eine Bewerbung mit Verlauf und je ein vorhandenes Bild, PDF und Video prüfen. Termine beider Dienste getrennt mit dem Tagesstand abgleichen. Bei Abweichungen die Ursache klären und bei Bedarf einen älteren Stand in einer weiteren leeren Umgebung prüfen.

### Gelöschte Konten erneut löschen

Ein älterer Stand enthält auch Mitglieder, die ihr [Konto](permissions.md#eigenes-konto-löschen) danach gelöscht haben. Diese Konten vor dem Wiederanlauf erneut löschen. In der bisherigen Datenbank stehen ihre Nummern in `mitte.protokoll` unter der Aktion `konto-geloescht`. Das Protokoll gehört nicht zum Tagesstand. Ist auch die bisherige Datenbank verloren, zeigen neuere Tagesstände die Löschung in `mitte.konto` an einer `mail` mit dem Anfang `geloescht:` oder `loeschung-offen:`.

### Kalenderpost vor dem Wiederanlauf prüfen

**Den Mailversand beider Dienste gesperrt lassen.** Der Import sperrt offene Benachrichtigungen in `mitte.hinweis`, lässt [Versandaufträge im Termin](../apps/staging/event-mail.mjs) aber unverändert. Eine Einladung oder Absage kann seit dem Tagesstand bereits versandt worden sein. Auch eine vorgemerkte Aktualisierung für die Organisation könnte erneut ausgelöst werden.

Diese Abfrage in der lokalen Prüfdatenbank zählt Termine je Dienst. Sie gibt weder Namen noch Adressen aus.

```sql
SELECT CASE WHEN inhalt->>'live' = 'true' THEN 'mitte.de' ELSE 'Staging' END AS dienst,
       count(*) AS termine,
       count(*) FILTER (WHERE inhalt ? 'post') AS mit_versandauftrag,
       count(*) FILTER (WHERE inhalt ? 'statusAb') AS mit_statusmeldung
FROM mitte.termin
GROUP BY 1
ORDER BY 1;
```

Ein Termin kann in beiden Spalten vorkommen und mehrere Empfänger haben. Ohne Termine für einen Dienst fehlt dessen Zeile. Offene Vorgänge mit dem zuletzt bekannten Versandstand abgleichen. Unklare oder bereits erledigte Aufträge vor dem Start der Versanddienste zurückhalten. Den Abgleich für beide Dienste dokumentieren.

### Dienste wieder freigeben

1. Erst nach fachlicher Freigabe den geprüften Stand in eine neue Umgebung übernehmen und die Dateien unter den ursprünglichen Pfaden in einen privaten Speicher zurückspielen. Die lokale Probe überschreibt den laufenden Dienst nie.
2. Anmeldezuordnungen einzeln prüfen. Konten nur entsprechend ihrem vorherigen Status freigeben. Alte Sitzungen und Codes bleiben ungültig. Anmeldung, Zugriff auf private Dateien und die Trennung der Termine prüfen. Erst dann beide Dienste umstellen und zuletzt den Mailversand freigeben.
3. Zeitpunkt, Ergebnis und Dauer festhalten. Temporäre Kopien anschließend geschützt entfernen. Monatlich und nach Schemaänderungen wiederholen.

## Laufende Kontrolle

Der [Betriebstest](../.github/workflows/operations.yml) prüft zweimal pro Stunde die öffentliche Seite, die Betriebsbereitschaft mit Datenbank und die letzte vollständige Sicherung. Nach 36 Stunden ohne Erfolg schlägt die Prüfung fehl. Für eine E-Mail bei Fehlern in den persönlichen GitHub-Einstellungen Benachrichtigungen für fehlgeschlagene Actions aktivieren und den Empfang prüfen.

Die [monatliche Probe](../.github/workflows/recovery.yml) läuft am ersten Tag des Monats auf GitHub mit erfundenen Daten. Sie prüft auch einen fehlenden Anhang, einen beschädigten Stand und die Sperre für offene Benachrichtigungen in `mitte.hinweis`. Sie kann keine Aussage über den tatsächlichen Inhalt eines S3-Ordners treffen. Der Sicherungsdienst behält reine Schreibrechte.

Für eine rein automatische Prüfung ohne anschließenden Datenabgleich die lokale Probe mit `npm run sicherung:pruefen -- /pfad/zur/kopie --aufraeumen` starten. Diese Option löscht die von der Probe angelegte Datenbank und ihre Ausgabedateien auch bei einem Prüffehler. Die heruntergeladene Quelle gesondert vom verschlüsselten Rechner entfernen, sobald die Prüfung dokumentiert ist.

## Bestehende Bilder prüfen (MIT-63)

Erst nach erfolgreicher Wiederherstellungsprobe den [Bestandsabgleich](../apps/staging/image-inventory.mjs) mit dem entpackten Tagesstand und einem befristeten Wartungszugang aufrufen. Die Vorschau ohne Freigabe schreibt keine Dateien. Sie vergleicht alle aktuellen Bilder mit der Sicherung und prüft, ob sie sich bereinigen lassen. PDFs, Videos und separat aufbereitete Profilfotos bleiben außen vor.

Fehlt ein Bild, hat sich seine Zuordnung geändert oder stimmt eine Prüfsumme nicht, stoppt die Vorprüfung vor dem ersten Austausch. Dann eine aktuelle Sicherung abwarten und erneut prüfen. Der Wert `abweichend` zählt Bilder, deren Dateidaten sich beim erneuten Kodieren ändern. Das allein belegt keine persönlichen Metadaten.

Der Austausch braucht eine gesonderte Freigabe für genau den geprüften Tag. Dabei wird jedes Original nochmals geprüft. Erst wenn die neue Kopie nach dem Speichern unverändert lesbar ist und der bisherige Verweis noch stimmt, wird der Verweis umgestellt und das Original aus dem aktiven Speicher entfernt. Ältere Sicherungen bleiben bis zum regulären Ablauf erhalten.
