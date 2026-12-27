# Datensicherung und Wiederherstellung · v0.3

MITTE OS und Staging teilen sich einen Datenbestand. Ein Fehler auf einer der beiden Domains betrifft beide. Die tägliche Sicherung liegt unabhängig von Supabase in einem privaten Amazon-S3-Speicher in Frankfurt.

## Was wird gesichert?

- MITTE-Konten mit ihren bisherigen Zuordnungen, Profilen samt freiwilligen Kontaktangaben, Projekten, Aufgaben, Diskussionen, Vorschlägen samt Abstimmungen, Entscheidungen, Nachrichten, Feedback und Dokumenten einschließlich ihrer Historie.
- Alle zugehörigen Bilder und Videos, einschließlich des jeweils aktuellen Profilbilds. Eine [Datenbanksicherung von Supabase](https://supabase.com/docs/guides/platform/backups) allein erfasst die Dateien nicht.
- Bewerbungen mit ihrem Verlauf. In der Anwendung gelöschte Bewerbungen bleiben in älteren Tagesständen, bis diese ablaufen.
- Die Benachrichtigungsliste. Beim Einlesen werden offene Versandaufträge gesperrt.

Der Export enthält personenbezogene Angaben, Bewerbungen und Direktnachrichten. Zugang nur für die für Wiederherstellung zuständige Verwaltung. Keine Ablage im Repository, in öffentlichen Dateien oder im Chat.

**Grenze der Sicherung.** Passwörter, zweite Faktoren und Sitzungen aus Supabase Auth, [Passkeys](passkeys.md), Einmalcodes, Betriebsprotokolle, E-Mail-Postfächer und die öffentliche Aufrufstatistik gehören nicht zum Export. Die Kontodaten enthalten die Zuordnung zum bisherigen Anmeldedienst. Geht auch dieser verloren, müssen Mitglieder nach Identitätsprüfung einen neuen Zugang und einen neuen zweiten Faktor erhalten. Konfiguration und Zugangsdaten gesondert im freigegebenen Passwortmanager verwalten. Der Quellcode liegt in den beiden Git-Repositories.

## Ablauf und Kontrolle

1. Der [Sicherungslauf](../apps/staging/sicherung.mjs) prüft beim Start und alle 30 Minuten, ob für den Berliner Kalendertag bereits ein erfolgreicher Stand vorliegt. Zusätzlich zur Datenbanksperre reserviert er den Tag vor dem ersten Upload. Erst nach vollständiger Übertragung wird dieser Eintrag sichtbar. Bei einem Fehler gibt die Datenbank den Tag wieder frei. So kann auch bei zwei zeitgleichen Starts nur ein Lauf den Stand hochladen.
2. Er schreibt Dateien einzeln, dann die komprimierte Datei `stand.json.gz` in einen eigenen Ordner unter `mitte/JJJJ-MM-TT/`. S3 bestätigt die SHA-256-Prüfsumme jeder Übertragung. Erst anschließend vermerkt die Datenbank den abgeschlossenen Ordner in `mitte.sicherung`. Fehlt ein Anhang, schreibt der Dienst die übrigen Daten mit der Kennzeichnung `unvollstaendig.json.gz`. Das zählt als Fehler. Bei einem Abbruch ignorieren wir den Teilstand und starten beim nächsten Lauf neu.
3. [GitHub prüft zweimal pro Tag](../.github/workflows/sicherung.yml) um 03:17 und 09:17 Uhr Weltzeit über die Weiterleitung von mitte.de den [Tagesstand](https://mitte.de/gesundheit/sicherung). Der Aufruf weckt bei Bedarf den Dienst. Die Antwort enthält keine Daten. Bei einer fehlgeschlagenen Prüfung die Meldung in GitHub Actions beachten, die Render-Protokolle auf „Datensicherung fehlgeschlagen“ prüfen, Datenbankzugriff, Dateispeicher und Schreibrechte kontrollieren und den Lauf durch Neustart erneut anstoßen. Danach den Tagesstand nochmals prüfen. Benachrichtigungen für fehlgeschlagene Läufe in GitHub aktivieren.
4. Ziel ist ein Stand je Tag. Änderungen seit dem letzten erfolgreichen Lauf können verloren gehen. Zeitpläne können sich verzögern. Vor kritischen Umbauten einen gesonderten bestätigten Stand einplanen.

## Einrichtung

S3 in Frankfurt mit gesperrtem öffentlichem Zugriff, verschlüsselter Übertragung, serverseitiger Verschlüsselung, Versionierung und Ablauf nach 30 Tagen einrichten. Alte Versionen nach einem weiteren Tag entfernen. Die tatsächliche Löschung erfolgt asynchron. Unvollständige Übertragungen nach einem Tag abbrechen. Der Dienst darf unter `mitte/*` nur neue Objekte [mit Schreibbedingung](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes-enforce.html) anlegen. Er hat weder Lese- noch Löschzugriff. Den getrennten Lesezugriff für den Notfall regelmäßig prüfen.

Bei Render `MITTE_SICHERUNG_SPEICHER`, `MITTE_SICHERUNG_ID` und `MITTE_SICHERUNG_SCHLUESSEL` hinterlegen. Schema und Rollen sind in [schema.sql](../apps/staging/schema.sql) und [zugriffsrechte.sql](../apps/staging/zugriffsrechte.sql) beschrieben. Ohne diese Einstellungen bleibt die Tagesprüfung ohne Erfolg.

## Probe und Ernstfall

1. Bei Datenverlust Schreibzugriffe und Mailversand vor der Rückkehr in den Betrieb stoppen. Den letzten intakten Stand vor dem Fehler auswählen. Den aktuellen Stand für eine spätere Klärung erhalten.
2. Mit einem getrennten Lesezugang den vollständigen Tagesordner einschließlich `dateien/` und `stand.json.gz` auf einen verschlüsselten Rechner kopieren. Für die Probe eine isolierte lokale PostgreSQL-Instanz ohne Netzwerkzugriff starten. Nur die Verwaltung darf die Kopie lesen.
3. Nach `npm ci` im Projektordner mit dem lokalen Socket der Testinstanz ausführen.

```sh
MITTE_TEST_SOCKET=/pfad/zum/socket MITTE_TEST_PORT=5432 npm run sicherung:pruefen -- /pfad/zum/tagesordner
```

Die [Probe](../apps/staging/wiederherstellen.mjs) legt eine neue Datenbank mit Präfix `mitte_probe_` und ein eigenes Verzeichnis unter `daten/` an. Sie prüft die Anhänge, deaktiviert alle Zugänge und sendet keine E-Mails. Bei einem Fehler den Versuch abbrechen und die Ursache untersuchen. Auch nach einem Fehler können lokale Kopien vorhanden sein.

4. Anzahl der Konten, Einträge und Dateien vergleichen. Beispielhaft eine Aufgabe, zwei Fassungen eines Artikels und einen Anhang prüfen. Bei Abweichungen einen älteren Stand in einer weiteren leeren Umgebung prüfen.
5. Die Probe überschreibt den laufenden Dienst nie. Erst nach fachlicher Freigabe den geprüften Stand in eine neue Umgebung übernehmen, Medien unter den ursprünglichen Pfaden in einen privaten Speicher zurückspielen und die Anmeldezuordnungen einzeln prüfen. Konten nur entsprechend ihrem vorherigen Status freigeben. Alte Sitzungen und Codes bleiben ungültig. Anmeldung und Zugriffsgrenzen prüfen, dann den Dienst umstellen und zuletzt den Mailversand starten.
6. Zeitpunkt, Ergebnis und Dauer festhalten. Temporäre Kopien anschließend geschützt entfernen. Monatlich und nach Schemaänderungen wiederholen. `npm run test:staging` prüft zusätzlich mit erfundenen Daten den vollständigen Import, beschädigte Anhänge und erneute Aufrufe.

## Laufende Kontrolle für v0.3

Der [Betriebstest](../.github/workflows/betrieb.yml) prüft zweimal pro Stunde die öffentliche Seite, die Betriebsbereitschaft mit Datenbank und die letzte vollständige Sicherung. Nach 36 Stunden ohne Erfolg schlägt die Prüfung fehl. Für eine E-Mail bei Fehlern in den persönlichen GitHub-Einstellungen Benachrichtigungen für fehlgeschlagene Actions aktivieren und den Empfang prüfen.

Die [monatliche Probe](../.github/workflows/wiederherstellung.yml) läuft am ersten Tag des Monats auf GitHub mit erfundenen Daten. Sie prüft auch einen fehlenden Anhang, einen beschädigten Stand und den Schutz vor einem erneuten Mailversand. Sie kann keine Aussage über den tatsächlichen Inhalt eines S3-Ordners treffen. Der Sicherungsdienst behält reine Schreibrechte.

Für einen echten Tagesstand die lokale Probe mit `npm run sicherung:pruefen -- /pfad/zur/kopie --aufraeumen` starten. Diese Option löscht die von der Probe angelegte Datenbank und ihre Ausgabedateien auch bei einem Prüffehler. Die heruntergeladene Quelle gesondert vom verschlüsselten Rechner entfernen, sobald die Prüfung dokumentiert ist.

## Bestehende Bilder prüfen (MIT-63)

Erst nach erfolgreicher Wiederherstellungsprobe den [Bestandsabgleich](../apps/staging/bildbestand.mjs) mit dem entpackten Tagesstand und einem befristeten Wartungszugang aufrufen. Die Vorschau ohne Freigabe schreibt keine Dateien. Sie vergleicht alle aktuellen Bilder mit der Sicherung und prüft, ob sie sich bereinigen lassen. Videos und separat aufbereitete Profilfotos bleiben außen vor.

Fehlt ein Bild, hat sich seine Zuordnung geändert oder stimmt eine Prüfsumme nicht, stoppt die Vorprüfung vor dem ersten Austausch. Dann eine aktuelle Sicherung abwarten und erneut prüfen. Der Wert `abweichend` zählt Bilder, deren Dateidaten sich beim erneuten Kodieren ändern. Das allein belegt keine persönlichen Metadaten.

Der Austausch braucht eine gesonderte Freigabe für genau den geprüften Tag. Dabei wird jedes Original nochmals geprüft. Erst wenn die neue Kopie nach dem Speichern unverändert lesbar ist und der bisherige Verweis noch stimmt, wird der Verweis umgestellt und das Original aus dem aktiven Speicher entfernt. Ältere Sicherungen bleiben bis zum regulären Ablauf erhalten.
