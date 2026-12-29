# Geschlossene Beta testen

[Zur Architektur](../README.md) · [Lokalen Prototyp starten](lokaler-test.md)

## Umgebung einrichten

**Achtung, gemeinsame Daten.** [staging.mitte.de](https://staging.mitte.de/) und [mitte.de](https://mitte.de/) verwenden getrennte Programme, aber dasselbe Supabase-Projekt und denselben Dateispeicher. Wer auf Staging schreibt, ändert echte Inhalte und kann E-Mails an alle Mitglieder auslösen. Das gilt auch für Abos, gespeicherte Fragen und den Lesestand. Beiträge können später im Rückblick des Produktivdienstes erscheinen. Für Testeinträge, automatisierte Prüfungen und Löschversuche die lokale Testdatenbank verwenden.

Die Website ist als Git-Submodul eingebunden. Das ist ein Verweis auf eine feste Fassung des öffentlichen Repositorys. [Render lädt die verknüpfte Fassung beim Bereitstellen](https://render.com/docs/git-provider). Für lokale Staging-Tests zuerst `git submodule update --init quellen/mitte.de` ausführen. Nur Dateien aus `quellen/mitte.de/website/` werden als Website ausgeliefert. Die Statistik zeigt den mitgelieferten Stand. Testaufrufe werden auf mitte.de nicht mitgezählt.

Für ein Website-Update die gewünschte veröffentlichte Fassung in `quellen/mitte.de` auswählen, den Verweis auf `main` festhalten und die Tests wiederholen. Auf der Startseite und in der Bibliothek müssen ausgeloggte Besucher **Anmelden** und **Bewerben** sehen. Nach dem Anmelden müssen **Dashboard** und **Abmelden** erscheinen. Über das Mitte-Logo gelangt man aus dem Arbeitsbereich zurück zur Website.

1. **Supabase in Frankfurt** – Öffentliche Selbstregistrierung abschalten. Passwortanmeldung und [zeitbasierte Einmalcodes per Authenticator-App](https://supabase.com/docs/guides/auth/auth-mfa/totp) aktivieren. Das [Schema](../apps/staging/schema.sql) und anschließend einmalig die [Zugriffsrechte](../apps/staging/zugriffsrechte.sql) mit der Verwaltungsrolle einrichten. Für `mitte_staging` ein zufälliges Passwort und die Anmeldung freigeben. Der Dienst benötigt keine Rechte zum Ändern der Tabellen. Er prüft den privaten Medienspeicher `mitte-staging` beim Start und legt ihn bei Bedarf an. Ein bestehender privater Speicher erhält bei Bedarf die Freigabe für MP4, MOV und WebM.
2. **Amazon SES in Frankfurt** – `updates@mitte.de` als Absender verifizieren, die von SES angegebenen Einträge zur Bestätigung der Domain in Cloudflare prüfen und die [Versandrechte](#echter-mailversand-auf-staging) auf diesen Absender begrenzen. Im [SES-Testbetrieb](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) die Empfänger ebenfalls verifizieren. Der Server verwendet die [HTTPS-Schnittstelle](https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_SendEmail.html). Damit entfallen die [im kostenlosen Render-Tarif gesperrten Mailports](https://render.com/docs/free).
3. **Render in Frankfurt** – Den [Bauplan](../render.yaml) mit der freigegebenen Codequelle verbinden. Eine Instanz genügt für den Test. Die laufende Anmeldung bis zum zweiten Faktor liegt fünf Minuten im Arbeitsspeicher. Ein Neustart erfordert dann eine erneute Anmeldung. Die erste Anfrage nach einer Ruhephase kann im kostenlosen Tarif länger dauern.
4. **Veröffentlichung** – Der Dienst `mitte-os-produktion-4ghk` liefert `main` für mitte.de. Cloudflare ruft ihn über die feste Adresse `mitte-os-staging-4ghk.onrender.com` auf. Nur dieser Dienst verarbeitet den gemeinsamen Postausgang, verschickt Rückblicke und erstellt Sicherungen. Der Dienst `mitte-os-testbetrieb-4ghk` liefert `staging` für staging.mitte.de über `mitte-os-test-4ghk.onrender.com`. Er verwendet einen eigenen Versandzugang und erhält keine Zugangsdaten für Sicherungen. `/gesundheit` muss „Bereit“ melden. Die Prüfung der Sicherung läuft über die Weiterleitung von mitte.de.

### Termine und Video im Testbetrieb

Der Testdienst bietet die [Terminfindung](https://staging.mitte.de/os/termine) unabhängig vom Hauptdienst an. Beide benötigen die [vierte und fünfte Datenbankerweiterung](freigabe.md). Für Video einen eigenen [LiveKit-Projektschlüssel](https://docs.livekit.io/reference/api/projects/keys/) erstellen und `LIVEKIT_URL`, `LIVEKIT_API_KEY` und `LIVEKIT_API_SECRET` direkt beim Testdienst hinterlegen. Die Adresse beginnt mit `wss://` und endet auf `.livekit.cloud`. Ohne diese drei Einstellungen lassen sich Treffen mit einem eigenen Link oder vor Ort planen. Der Dienst erzeugt den Videozugang nur für eingeladene, angemeldete Mitglieder. Nur die Raumseite erlaubt die Freigabe von Kamera, Mikrofon und Bildschirm.

**Desktop-Apps.** Für Videotermine im eigenen Fenster sind neue [Mac-](../apps/macos/README.md#mitte-video) und [Windows-Pakete](../apps/windows/README.md#mitte-video) nötig. Der Webdienst kann zuerst aktualisiert werden. Ältere Apps bieten dann den Link zum Kopieren an. Vor der Freigabe auf beiden Systemen mit einem Testprofil das Erlauben und Ablehnen der Geräte, das Teilen und Beenden einer Freigabe sowie den Wechsel zum Browser prüfen. Beim Rückwechsel zur bisherigen Webversion erscheint wieder die Browseradresse. Nach Veröffentlichung der Apps den Abschnitt „Was passiert bei einem Videoanruf?“ und die Grafik im Artikel „Infrastruktur von MITTE“ anpassen.

Für mitte.de die [Virenprüfung](virenpruefung.md), eigene LiveKit-Zugangsdaten, den Kalenderempfang und das auf den Absender beschränkte SES-Recht `ses:SendRawEmail` einrichten. Erst dann `MITTE_TERMINE=aktiv` setzen. Termine auf mitte.de tragen intern die Kennzeichnung `live`. Ohne diese Kennzeichnung bleiben sie beim Testdienst. Die Listen, Räume und ausgehenden Einladungen der beiden Dienste sind getrennt. Das persönliche Entfernen eines vergangenen Termins ändert weder den Kalender noch die Sichtbarkeit für andere.

„Termin finden“ öffnen, Personen und Zeiten wählen und anschließend einen Vorschlag bestätigen. Die Eingeladenen sehen ihn unter „Termine“. Der Raum öffnet 15 Minuten vor Beginn. Die Kalenderdatei enthält einen Link zu Staging, keine Zugangsdaten. Bei aktiviertem Versand erhalten die Gäste nach dem Speichern echte Mails. Die bisherige Sicherung auf `main` erfasst die neue Termintabelle erst nach Übernahme des Sicherungscodes. Für den Test nur entbehrliche Termine verwenden. Beiträge mit Umfragen sind auch auf mitte.de als gewöhnliche Beiträge sichtbar.

Vor der Freigabe des Raumchats die [lokale Anleitung](lokaler-test.md#abstimmungen-terminfindung-und-video-lokal-testen) mit zwei Testkonten prüfen. Für den Chat erlaubt der Videozugang auch das Senden von Daten im jeweiligen Raum (`canPublishData`). Nur Anwesende erhalten die Nachrichten. MITTE OS legt dafür weder Gesprächseinträge noch Datenbanktabellen an. Die beiden MCP-Zugänge erhalten keine zusätzlichen Rechte.

**Einlassanfragen.** Ein Anruflink allein gewährt keinen Zugang. Angemeldete Mitglieder ohne Einladung können für einen geöffneten Raum anfragen. Der Dienst prüft vor der Entscheidung und beim Beitritt über die [LiveKit-Raumschnittstelle](https://docs.livekit.io/reference/other/roomservice-api/), ob die freigebende Person eingeladen und verbunden ist. Einlass gewährt einmalig Zugang zum Anruf und zum laufenden Raumchat. Termindetails, Gästeliste und E-Mail-Adressen bleiben den Eingeladenen vorbehalten. Aktuelle Desktop-Apps öffnen den Raum in einem eigenen Fenster, ältere verweisen auf den Browser.

Die einzelne Webinstanz hält Einlassanfragen bis zu 90 Sekunden im Arbeitsspeicher. Eine Zusage gilt 60 Sekunden für den Beitritt. Bei verbundenen Gästen verfällt der Eintrag zwei Minuten nach dem letzten Statusabruf. So übersteht er auch das Prüfintervall und die Wartezeit vor dem ersten Fehler. Ein erneuter Beitritt mit derselben Freigabe bleibt ausgeschlossen. Bei einem Neustart müssen Gäste erneut Einlass anfragen. Vor einer Verteilung auf mehrere Instanzen muss dieser Zustand gemeinsam verfügbar sein. Prüfe mit Testkonten auch das Entfernen einer bereits verbundenen Person. Der Dienst fordert die Trennung bei LiveKit an. Bei einer Absage, einem neuen Zeitpunkt oder einem neuen Ort schließt er den bisherigen Raum für alle. Die Raumseite prüft den Zugang zusätzlich alle 15 Sekunden. Eine Ablehnung beendet den Anruf sofort. Antwortet der Dienst nicht, versucht sie es alle fünf Sekunden erneut und beendet den Anruf erst nach einer Minute ohne Bestätigung.

**Direkte Anrufe.** Zwei Mitglieder sprechen ohne Termin über dieselbe Raumseite und dieselben LiveKit-Zugangsdaten. Ohne eingerichtetes LiveKit fehlt der Knopf **Anrufen**. Nur die beiden Beteiligten erhalten einen Raumzugang, für alle anderen verhält sich die Adresse wie ein unbekannter Raum. Pro Konto sind 30 Anrufe in zehn Minuten möglich. Der [Anrufdienst](../apps/api/anrufe.mjs) hält laufende Anrufe wie die Einlassanfragen im Arbeitsspeicher der einzelnen Webinstanz. Es gibt dafür keine Datenbanktabelle und keinen Zugriff über MCP. Nur ein verpasster Anruf wird als private Nachricht zwischen den beiden gespeichert. Er zählt als ungelesen, erzeugt aber unabhängig von den Einstellungen keine E-Mail. Mitglieder können diesen Vermerk nicht selbst anlegen. Ältere Fassungen zeigen ihn als Nachricht „Verpasster Anruf“. Ein Neustart bricht das Klingeln ohne Vermerk ab. Vor einer Verteilung auf mehrere Instanzen muss auch dieser Zustand gemeinsam verfügbar sein. Der Testdienst und mitte.de sind getrennt: Es klingelt nur bei Mitgliedern, die denselben Dienst geöffnet haben.

Ein Anruf klingelt höchstens 45 Sekunden. Schließt die anrufende Person ihr Fenster, hört es spätestens nach 15 Sekunden auf. Pro Browser wartet ein Tab mit einer offenen Anfrage von bis zu 25 Sekunden auf Anrufe und gibt sie an die übrigen Tabs weiter.

### Aufnahmen von Terminen

Ohne die folgende Einrichtung bleibt die Funktion ausgeblendet. Sind nur einzelne der fünf Speicherwerte gesetzt, startet der Dienst nicht. Direkte Anrufe lassen sich nicht aufzeichnen.

Bei aktivierter Aufnahmefunktion steht der Hinweis auf mögliche oder laufende Aufnahmen unter **Beitreten**. Der Klick bestätigt die Zustimmung. Alte Eintrittskarten gelten nur in Räumen ohne Aufnahmefunktion. Aktiviere oder deaktiviere die Funktion daher außerhalb laufender Termine.

Alle im Gespräch sehen einen ausblendbaren Hinweis und können die Aufnahme starten. Der erste Start gilt für alle. Solange LiveKit auf Ton oder Bild wartet, zeigt MITTE „Aufnahme startet …“ an. Erst wenn LiveKit den Start bestätigt, zeigt der rote Punkt „Aufnahme läuft“ an. Nur wer gestartet hat, kann die Aufnahme stoppen. Bis zur Bestätigung des Stopps bleiben neue Starts und der Beitritt gesperrt. LiveKit zeichnet die [Galerie und geteilte Bildschirme](https://github.com/livekit/egress/blob/main/template-default/src/Room.tsx) als ein Video mit Ton auf. Der Chat bleibt außen vor.

MITTE übergibt die Bildschirmfreigabe direkt an LiveKit. [LiveKit Cloud](https://docs.livekit.io/transport/media/ingress-egress/egress/composite-recording/) setzt Bild und Ton des Raums zu einer MP4 zusammen. Die Browser senden die Spuren mit den Standardeinstellungen von LiveKit.

Für die MP4 fordert MITTE 1280 × 720 Pixel mit 30 Bildern pro Sekunde und Ton mit 48 kHz an. Die [Aufnahmetests](lokaler-test.md#aufnahmen-mit-livekit-cloud) in Safari und Chrome mit einem eigenen Cloud-Testprojekt durchführen. Bei wechselnder Bandbreite und erneutem Teilen besonders auf Lesbarkeit, Standbilder und die zeitliche Übereinstimmung mit dem Ton achten.

Fertige Aufnahmen haben kein automatisches Ablaufdatum. Die aktuell Eingeladenen können sie ansehen und als MP4 herunterladen. Der Dienst prüft die Einladung bei jedem Abruf. Auch ein weitergegebener Downloadlink erfordert die Anmeldung und eine aktuelle Einladung.

Wer bei der Aufnahme dabei war, kann sie für alle aus MITTE löschen. Eingelassene Gäste können dazu den Anruflink öffnen, erhalten aber keinen Zugriff auf die Videodatei. Bereits gespeicherte Kopien auf Geräten bleiben erhalten. Die Löschung sperrt neue Abrufe sofort. Falls das Entfernen der Datei fehlschlägt, wiederholt der Dienst es. Erst 30 Tage nach erfolgreicher Bereinigung entfernt er den Eintrag eines gelöschten oder fehlgeschlagenen Mitschnitts. Aufnahmen von Staging und mitte.de sind getrennt.

1. Vor dem ersten Einsatz die [Datenschutzhinweise](https://mitte.de/datenschutz/) ergänzen. Sie müssen Zweck, Einwilligung und Widerruf, Ton, Bild, Namen und geteilte Bildschirme, den Kreis der Berechtigten, die Downloadmöglichkeit, die Speicherung bis zur manuellen Löschung sowie LiveKit und Amazon S3 nennen. Vor der Aktivierung festlegen, wer regelmäßig prüft, ob die gespeicherten Aufnahmen noch benötigt werden. Verträge zur Auftragsverarbeitung prüfen. LiveKit sichert eine Verarbeitung in der EU [erst im Tarif Scale](https://docs.livekit.io/deploy/admin/regions/data-residency/) zu.
2. Die [neunte Erweiterung](freigabe.md) anwenden.
3. Je Dienst die [CloudFormation-Vorlage](aufnahmespeicher.yaml) getrennt in `eu-central-1` anwenden. Das [Skript](aufnahmespeicher.sh) erledigt diesen und den nächsten Schritt in der AWS CloudShell und zeigt am Ende die Werte für Render. Die Schlüssel nicht weitergeben. Die Vorlage legt einen privaten, verschlüsselten S3-Speicher und zwei IAM-Zugänge an. **Versionierung ausgeschaltet lassen**, sonst bleiben gelöschte Aufnahmen als alte Fassung erhalten. Für fertige Videos unter `aufnahmen/` keine automatische Löschfrist ergänzen. Auch übergeordnete Regeln prüfen. Nur unvollständige Uploads bricht S3 nach einem Tag ab. Die [Hinweise zur Wiederherstellung](datensicherung.md) beachten.
4. Für beide Zugänge je einen Schlüssel erstellen. `Dienstzugang` liest und löscht Videos. Sein Recht `s3:ListBucket` ist nötig, weil S3 fehlende Dateien sonst als gesperrt meldet und der Dienst eine verlorene Aufnahme nicht abschließen kann. `Schreibzugang` geht bei jedem Start einer Aufnahme an LiveKit und darf nur schreiben und eigene Uploads abbrechen. Vor dem Eintragen mit einer harmlosen Probedatei prüfen, dass LiveKit weder lesen, auflisten noch löschen und der Dienst nicht schreiben kann.
5. Beim Dienst `MITTE_AUFNAHME_SPEICHER` mit der Ausgabe `Speicher` sowie `MITTE_AUFNAHME_ID` und `MITTE_AUFNAHME_SCHLUESSEL` für den Dienstzugang und `MITTE_AUFNAHME_SCHREIB_ID` und `MITTE_AUFNAHME_SCHREIB_SCHLUESSEL` für den Schreibzugang hinterlegen. Sind nur einige der fünf Werte gesetzt, startet der Dienst nicht. Fehlen alle, bleibt die Aufnahme ausgeblendet. Für Staging einen eigenen Speicher verwenden.
6. Nach Freigabe auf Staging mit zwei Testkonten den Hinweis schließen und auf der anderen Seite starten. Den roten Punkt auf beiden Seiten prüfen. Den Bildschirm teilen und die Aufnahme auf der Seite stoppen, die sie gestartet hat. Ton und Bild einschließlich der geteilten Inhalte im Termin und in der heruntergeladenen Datei prüfen. Danach die Aufnahme löschen, den bisherigen Downloadlink prüfen und im Speicher kontrollieren, dass keine Datei übrig ist.

LiveKit berechnet Aufnahmen [nach Minuten](https://livekit.com/pricing). Im kostenlosen Tarif sind höchstens zwei Aufnahmen gleichzeitig möglich. Eine Datei endet nach [drei Stunden](https://docs.livekit.io/deploy/admin/quotas-and-limits/).

### Kalenderantworten vor der Freigabe prüfen

1. Starte mit dem [lokalen Testpostfach](lokaler-test.md#kalendereinladungen-und-antworten). Für die Kalenderdatei und für die E-Mail gelten dieselbe Kennung, Antwortadresse und Versionsnummer. Die organisierende Person nimmt bereits teil. Bei einer neuen Uhrzeit werden bisherige Zusagen zurückgesetzt. Eine neue Adresse allein ändert den Status nicht.
2. Der Webdienst setzt für feste Termine mit [Nodemailer](https://nodemailer.com/message/calendar-events) eine mehrteilige Einladung zusammen, die Amazon SES als [vollständige E-Mail](https://docs.aws.amazon.com/ses/latest/dg/send-email-raw.html) verschickt. Prüfe vor dem ersten echten Versand Absender, Berechtigungen und Darstellung mit eigenen Testkonten. Die Mail verlinkt auf den Termin. Erst eine bestätigte Aktion nach Anmeldung ändert die Antwort im Browser.
3. Der Versandstatus allein bestätigt keinen Empfang. Für native Antworten aus dem Kalender auch den [Posteingang](#posteingang-für-bewerbungen) für die Subdomain `antwort.mitte.de` einrichten. Die aktualisierte Funktion benötigt zusätzlich [kalenderantwort.mjs](../apps/staging/kalenderantwort.mjs) und `ical.js`. Die Regel muss auch Adressen mit dem Präfix `t-` erreichen. Bewerbungspost mit `b-` bleibt beim Hauptdienst.
4. Einen eigenen zufälligen Schlüssel mit mindestens 32 Byte als `MITTE_TERMINPOST_GEHEIMNIS` im Empfänger und im Testdienst hinterlegen. Den Schlüssel der Bewerbungen getrennt halten. Die Funktion sendet signierte Antworten mit `t-` an `https://staging.mitte.de/api/termine/kalenderantwort`. Für `l-` verwendet sie ausschließlich `MITTE_LIVE_TERMINPOST_GEHEIMNIS` und `https://mitte.de/api/termine/kalenderantwort`. Diesen zweiten Schlüssel auf dem Hauptdienst als `MITTE_TERMINPOST_GEHEIMNIS` hinterlegen. Der Dienst prüft Signatur, Frist, Konto, persönliche Antwortadresse und Fassung des Termins. Ohne Schlüssel bleibt die Antwort über den Link zu MITTE OS möglich. Kalenderprogramme werden dann nicht um eine Antwort gebeten.
5. Mit freigegebenen Testkonten eine echte Einladung, Zu- und Absage sowie Terminänderung prüfen. Die Kalender-App muss eine Antwort von der eingeladenen Adresse senden. Lokal im Kalender abgelegte Termine ohne Rückmeldung ändern den Status in MITTE OS nicht. Die beiden MCP-Zugänge erhalten keine zusätzlichen Rechte. Die Desktop-App verwendet für Antworten dieselbe Terminansicht.

#### Empfang für Staging in Frankfurt einrichten

Für den ersten Empfang ohne vorhandenen Regelsatz dient [kalenderpost.yaml](kalenderpost.yaml). Ein bereits aktiver Regelsatz darf dabei nicht ersetzt werden. Die [Empfangsregel](https://docs.aws.amazon.com/ses/latest/dg/receiving-email-setting-up.html) gilt ausschließlich für `antwort.mitte.de`. Die normale Post von `mitte.de` bleibt unverändert.

1. Die Subdomain in Amazon SES verifizieren. Die Vorlage in Frankfurt zuerst ohne `Paket` anlegen. Aus dem geprüften Stand `posteingang.mjs`, `kalenderantwort.mjs` und die über `package-lock.json` festgelegten Laufzeitabhängigkeiten von `postal-mime`, `ical.js` und `@aws-sdk/client-s3` als ZIP packen. Beide Module liegen auf der obersten Ebene, die Pakete in `node_modules`. Keine Konfigurationsdateien oder Zugangsdaten einpacken.
2. Unter `pakete/<SHA-256 des ZIP>.zip` in den privaten Speicher der Vorlage laden. Den Pfad als `Paket` setzen und die Vorlage aktualisieren. Nur die Empfangsregel darf dort Post unter `eingang/` ablegen. Nach einem Tag greift die Löschregel. Die Empfangsfunktion kann nur die Rohpost lesen. Ohne Bewerbungsschlüssel überspringt sie Bewerbungspost vor dem Lesen.
3. Funktion, Rechte, Spam- und Virenprüfung kontrollieren. Erst bei freiem Empfang den Regelsatz aktivieren. Den MX-Eintrag ausschließlich für `antwort.mitte.de` auf `10 inbound-smtp.eu-central-1.amazonaws.com` setzen. Den erzeugten Schlüssel aus Secrets Manager ausschließlich als `MITTE_TERMINPOST_GEHEIMNIS` an den Testdienst übergeben. Weder Schlüssel noch Adressen oder Mailinhalte protokollieren.
4. Mit erfundener, nicht existierender Terminkennung die signierte Übergabe prüfen. Der Dienst antwortet bei unbekanntem Termin mit 404 und bei ungültiger Signatur mit 403. Die Funktion gibt nur Statuscodes zurück. Echte Änderungen und Wiederholungen mit der lokalen Testdatenbank prüfen. Beim Rückbau zuerst den Kalenderempfang im Testdienst deaktivieren. Bei einem Schlüsselwechsel ändern sich die persönlichen Antwortadressen. Frühere Einladungen können dann über den Link im Browser beantwortet werden.

### Einstellungen bei Render

Render ergänzt bei diesem Bauplan die Dienstnamen um `-4ghk`. In der Datei stehen die Namen ohne diesen Zusatz, auch bei den sechs Verweisen über `fromService`. Vergleiche vor einem Abgleich die Namen im Dashboard, die Dienstkennungen, beide festen Adressen und die Tarife. Brich ab, wenn die Vorschau bei einer Umbenennung Dienste anlegen, ersetzen oder entfernen würde.

Der [Bauplan](../render.yaml) liegt auf `main`. Die Ergänzung `MITTE_BETRIEB=test` ist ausschließlich für den Zweig `staging` vorgesehen. Ein Widerspruch zwischen Zweig und Betriebsart verhindert den Start. Änderungen am Bauplan erfordern eine manuelle Prüfung bei Render. Die Dienste übernehmen referenzierte Konfigurationen erst beim Abgleich des Bauplans. Nach einem Schlüsselwechsel beide Dienste prüfen.

Für `staging.mitte.de/*` gilt eine [eigene Weiterleitung](../apps/staging/weiterleitung.mjs) auf Cloudflare. Sie sendet nur Sitzungscookies der Testversion an den Testdienst. Das Kennzeichen „Staging · Echte Daten“ erinnert an die gemeinsame Datenbank. Passwortwechsel und Verwaltung bleiben auf mitte.de.

### Echter Mailversand auf Staging

Für den Testdienst in Render die beiden Geheimnisse `MITTE_TESTVERSAND_ID` und `MITTE_TESTVERSAND_SCHLUESSEL` eines eigenen Zugangs für Amazon SES in Frankfurt hinterlegen. Für normale Nachrichten braucht der Dienst `ses:SendEmail`. Für fertige Nachrichten mit Kalendereinladung, Änderung oder Absage braucht er zusätzlich `ses:SendRawEmail`. Beide [Versandrechte](https://docs.aws.amazon.com/ses/latest/dg/control-user-access.html) auf die Domain `mitte.de` in Frankfurt und den Absender `updates@mitte.de` beschränken.

Mit `MITTE_TESTVERSAND=aktiv` neu bereitstellen. Der [Versandstatus](https://staging.mitte.de/gesundheit/versand) prüft über `ses:GetAccount` die Freigabe des Kontos. „Bereit“ kann auch bei fehlenden Versandrechten erscheinen. Vor der Freigabe beide Aktionen für den tatsächlich verwendeten Zugang im IAM-Richtliniensimulator prüfen. Für einen anderen Absender oder eine andere Region müssen beide Aktionen gesperrt bleiben. Diese Prüfung verschickt keine Mail. Zum Abschalten die Freigabe entfernen und erneut bereitstellen. Offene Terminmails können nach dem Wiedereinschalten weiterlaufen.

- Direkt versandte Einladungen tragen „[MITTE Staging]“ im Betreff. Alle Mitglieder können E-Mails erhalten. Die Benachrichtigungseinstellungen gelten für beide Dienste. Allgemeine Hinweise laufen einmal über den gemeinsamen Postausgang.
- Bei der Terminfindung bekommen nur aktive Gäste mit eingeschalteten Terminmails eine Nachricht. Einzelne Antworten lösen dabei keine Post aus. Ändert die Organisation Zeiten, erhalten bei aktiviertem Versand nur Gäste mit mindestens einer offenen Antwort die Nachricht „Zeiten geändert“. Neu Eingeladene bekommen die erste Einladung. Eine reine Änderung der Gästeliste informiert bei einer offenen Suche nur neu Eingeladene. Bei festen Terminen, Änderungen und Absagen gilt dieselbe Einstellung auch für die organisierende Person. Nur die Organisation erhält die aktuellen Gäste und ihren Status in der Kalenderdatei. Gäste sehen in ihrer eigenen Kalenderdatei nur die eigene Teilnahmeadresse. Der manuelle Import über „In Kalender eintragen“ bleibt frei von Teilnehmeradressen.
- Bei neu versandten festen Terminen aktualisiert eine geänderte Antwort aus dem Kalender oder aus MITTE OS nur den Kalender der Organisation. Der Dienst bündelt Antworten für 30 Sekunden und prüft vor dem Versand die Benachrichtigungseinstellung. Die Aktualisierung kann als E-Mail erscheinen. Kennung und Versionsnummer bleiben gleich, der Zeitstempel wird erneuert ([RFC 5546, Abschnitt 3.2.2.2](https://www.rfc-editor.org/rfc/rfc5546.html#section-3.2.2.2)). Antworten auf Zeitvorschläge, unveränderte Antworten und Alttermine ohne Versandauftrag lösen keine Aktualisierung aus.
- Bei einer reinen Änderung der Gästeliste erhalten neu Eingeladene eine Einladung und entfernte Gäste eines festen Termins eine persönliche Absage für die bisherige Zeit. Bei festen Terminen bekommt die Organisation die neue Gästeliste. Andere Zusagen und der Videoraum bleiben bestehen. Die organisierende Person ist bereits als teilnehmend eingetragen. Prüfe den manuellen Import bei einer Weiterleitung an eine andere Kalenderadresse.
- Die Warteschlange liegt im bestehenden Termindatensatz. Bei Fehlern gibt es bis zu fünf Versuche pro Gast. Eine neuere Fassung ersetzt noch ausstehende Nachrichten für denselben Termin.

`GET /api/sitzung` prüft die Anmeldung für das öffentliche Menü. Nur `PUT /api/sitzung` verlängert eine bestehende Sitzung. Der Dienst prüft Herkunft, Profilnummer, aktives Konto und Ablaufzeit. Die [Frist](../apps/api/sitzung.mjs) für Datenbank und Cookie beträgt 31 Tage. Die Fristen der Einmalcodes und des zweiten Faktors bleiben unverändert. Sitzungen nach einer Anmeldung mit [Passkey](passkeys.md) gelten genauso lange. Abmelden, Passwortwechsel und Kontosperre widerrufen die betroffenen Sitzungen. Bereits abgelaufene Sitzungen erfordern eine neue Anmeldung.

Werte direkt im Dienst hinterlegen. Zugangsdaten gehören weder in Git noch in Protokolle oder Testberichte.

| Variable | Wert |
| --- | --- |
| `MITTE_STAGING_PROJEKT` | Kennung des gemeinsamen Supabase-Projekts |
| `MITTE_STAGING_DATENBANK` | PostgreSQL-Verbindungsadresse dieses Projekts mit Datenbank `postgres`, ohne URL-Optionen. Direktverbindung oder Sitzungspool auf Port 5432. |
| `MITTE_STAGING_CA` | Falls erforderlich das Stammzertifikat des Projekts für die verschlüsselte Datenbankverbindung. Die Zertifikatsprüfung bleibt aktiv. |
| `MITTE_SUPABASE_PUBLIC` und `MITTE_SUPABASE_SECRET` | Öffentlicher und geheimer Schlüssel des gemeinsamen Projekts. Beide bleiben auf dem Server. |
| `MITTE_STAGING_VERWALTUNG` | Vorab festgelegte E-Mail-Adresse der ersten Verwaltung. Die Reihenfolge der Registrierungen ist unerheblich. |
| `MITTE_SES_ID` und `MITTE_SES_SCHLUESSEL` | Kennung und geheimer AWS-Zugriffsschlüssel für die SES-Schnittstelle |
| `MITTE_SES_TESTADRESSEN` | Durch Kommas getrennte Testpostfächer einschließlich der Verwaltung. Im Testmodus erreichen wir ausschließlich diese Adressen. |
| `MITTE_SES_MODUS` | `automatisch` prüft alle fünf Minuten über `ses:GetAccount` die Freigabe und die Sperrlisten in Frankfurt. Ohne diese Einstellung bleibt die Begrenzung auf Testadressen aktiv. |
| `MITTE_ANSCHRIFT` | Öffentliche Anschrift im Impressum, in zwei Zeilen wie bei Cloudflare |
| `MITTE_SICHERUNG_SPEICHER`, `MITTE_SICHERUNG_ID`, `MITTE_SICHERUNG_SCHLUESSEL` | Privater Speicher und eigener Schreibzugang für die [Datensicherung](datensicherung.md) |
| `MITTE_AUFNAHME_SPEICHER` | Optional. Eigener S3-Speicher in Frankfurt für [Aufnahmen](#aufnahmen-von-terminen) |
| `MITTE_AUFNAHME_ID`, `MITTE_AUFNAHME_SCHLUESSEL` | Zugang des Dienstes zum Lesen und Löschen von Aufnahmen |
| `MITTE_AUFNAHME_SCHREIB_ID`, `MITTE_AUFNAHME_SCHREIB_SCHLUESSEL` | Getrennter Zugang für LiveKit, nur zum Schreiben |

Unter `/registrieren` führt der Weg zur Bewerbung für das Kernteam. Die vorab freigegebene Verwaltung erstellt ihr Konto unter `/einladung`. Unter **Mitglieder → Einladen** können alle Mitglieder die Willkommensmail vorab ansehen. **Einladung senden** gibt eine neue Adresse zur Registrierung frei und versendet die Mail mit einem öffentlichen Beispielbild. Im Testbetrieb müssen Empfänger in `MITTE_SES_TESTADRESSEN` stehen und von AWS zugelassen sein. Im Produktivbetrieb nur angeforderte Einladungen verschicken.

Mitglieder können eigene offene Einladungen nach einer Minute erneut versenden. Bereits registrierte oder gesperrte Personen erhalten keine weiteren Einladungen. Die Antwort an Mitglieder verrät weder den Kontostatus einer fremden Adresse noch, ob jemand anderes sie eingeladen hat. Nur die Verwaltung kann fremde Einladungen erneut versenden, Adressen ohne Versand freigeben und Konten sperren. Eine Sperre beendet die Sitzungen der Person. Das Zurücksetzen des Passworts lässt den zweiten Faktor bestehen. Beides löscht alle [Passkeys](passkeys.md) des Kontos. Bei einem Verlust der Authenticator-App zuerst verfügbare Anmeldewege klären. Unter **Sicherheit** können Mitglieder Wiederherstellungscodes sichern. Geht die App verloren, hilft ein solcher Code zusammen mit dem Passwort. Für ein Verwaltungskonto ohne Ersatzcode müssen zwei andere Administratoren die Wiederherstellung freigeben. Ein Passwortwechsel kann den letzten funktionierenden Passkey entwerten.

### Persönliche Einladungslinks

Jedes angemeldete Mitglied kann unter **Mitglieder → Einladen** den eigenen Link kopieren. Für bestehende Installationen vor dem Update die Ergänzungen für `eingeladen_von`, `einladungslink` und `linkcode` aus dem Schema und die zugehörigen Rechte und Richtlinien aus `zugriffsrechte.sql` einspielen.

Der zufällige Schlüssel steht hinter dem `#` im Link. Der Browser entfernt ihn aus der Adresszeile und übermittelt ihn per Formular an `/einladung`. Dafür muss JavaScript aktiv sein. Die Anwendung [prüft den Link](../apps/staging/einladungslink.mjs) und zeigt den Namen der einladenden Person. Das Öffnen verschickt keine Mail. Erst nach Eingabe der Adresse wird ein Code angefordert. Für einen Link sind pro laufender Instanz bis zu 20 Anforderungen in zehn Minuten möglich. Die bisherigen Versandbeschränkungen gelten auch hier.

Erst die Kontoerstellung speichert die Zuordnung zur einladenden Person. Bei einer offenen E-Mail-Einladung zählt der tatsächlich zur Registrierung benutzte Weg. Wer einen Link weiterleitet, ändert dessen Zuordnung nicht. Die Verwaltung sieht sie unter **Mitglieder → Einladen** und **Zugänge**. Der Link und alle zugehörigen Bestätigungen verfallen beim Erneuern oder Sperren des einladenden Kontos. Die tägliche Sicherung umfasst die Zuordnung, aber keine Links oder Codes.

### Bewerbungen

Die öffentliche Website verlinkt unter **Bewerben** das Formular `/api/bewerben`. Der Browser prüft den vollständigen sechsstelligen Code automatisch. Erst die bestätigte Adresse schaltet die Angaben und das freiwillige Foto frei. Die einmalige Freigabe gilt 60 Minuten. Der Code gilt zehn Minuten und höchstens fünf Versuche. Beides bleibt im Speicher des Dienstes. Nach einem Neustart einen neuen anfordern. Bei mehr als einer Instanz die Bestätigungen und Versandgrenzen zentral verwalten. Name und Beitrag sind nötig. LinkedIn, X und Foto sind freiwillig. Bilder werden neu kodiert und ohne Metadaten auf 256 × 256 Pixel zugeschnitten. Die Daten bleiben getrennt vom Mitgliederprofil.

Unter **Mitglieder → Bewerbungen** sieht nur die Verwaltung die Liste und den Verlauf. Sie kann eine per E-Mail erhaltene Bewerbung von Hand eintragen. Im Testbetrieb mit gemeinsamen Daten sind Verwaltung und Versand gesperrt. Nutze für Schreibtests ausschließlich lokale Beispieldaten.

- **Prüfung beginnen** verändert nur den Stand. Interne Notizen und Entscheidungen bleiben intern.
- **E-Mail ansehen** öffnet eine Vorschau ohne Versand. Die Schaltfläche darin ist ein Platzhalter. **E-Mail senden** verschickt die Mail mit Anrede, Text, Gruß und persönlichem Antwortlink. Rückfragen setzen den Stand auf „Rückfrage offen“. Eine Antwort öffnet die Prüfung wieder. Eine allgemeine Nachricht lässt den Stand unverändert. **Absage senden** versendet die Absage und schließt die Bewerbung.
- **Zusage vermerken** sendet nichts. Erst **Einladung senden** verschickt die Einladung und gibt die Adresse frei. Die freie Registrierung bleibt gesperrt. Die bestehenden persönlichen Einladungen durch Mitglieder sind davon unabhängig.
- Beim Eingang einer Bewerbung oder Antwort erhalten aktive Verwaltungskonten einen Hinweis ohne Bewerbungstext. Über **Verlauf → Aktualisieren** den aktuellen Stand laden. Der Verlauf unterscheidet interne Handlungen, versendete Nachrichten und Antworten. Der Dienst prüft den Stand beim Senden und erkennt wiederholte Übermittlungen desselben Auftrags. Bei unklarer Versandbestätigung zuerst Verlauf und Status beim Maildienst prüfen. Die Datenbank und der externe Versand können unabhängig voneinander ausfallen.
- **Bewerbung löschen** entfernt auch Foto, Verlauf und Antwortwege. Versendete Einladungen bleiben erhalten. Sicherungen können die Angaben noch rund 31 Tage enthalten. Vor dem Echtbetrieb Aufbewahrungsfrist und Datenschutzhinweis prüfen. Bis zur Entscheidung löscht die Verwaltung von Hand.

### Entwürfe aus KI-Apps in v0.4

Die [lokale Vorschau](lokaler-test.md#profile-texte-und-bewerbungen) benötigt die [Migration 006](../apps/staging/migrationen/006_bewerbungsentwurf.sql). Auf der gemeinsamen Datenbank nur nach separater Freigabe und Sicherung anwenden. Ohne diese Migration funktioniert die bisherige manuelle Bearbeitung weiter. Staging sperrt Bewerbungen auch für KI-Apps.

Die Tabelle `mitte.bewerbungsentwurf` bindet den Text an Bewerbung, Mitglied und je nach Zugang an die lokale Sitzung oder die Webfreigabe. Der Dienst prüft beim Bestätigen den Empfänger und den Stand unter einer Datenbanksperre. Entwürfe laufen nach 30 Minuten ab. Beim nächsten Vorbereiten entfernt der Dienst abgelaufene Einträge. Das Löschen der Bewerbung, Sitzung oder Freigabe entfernt zugehörige Entwürfe sofort. Die Tagessicherung enthält den bestätigten Verlauf, offene Entwürfe bleiben ausgenommen. Der Nachweis von Lesezugriffen und Entwürfen im Protokoll enthält keine Nachrichtentexte.

### Posteingang für Bewerbungen

Der [Antwortlink](../apps/staging/bewerbungspost.mjs) gilt 30 Tage. Er erlaubt ausschließlich eine Nachricht an das Team. Wer den Link hat, kann schreiben. Der Link gibt keine Auskunft über Bewerbungsdetails. Ohne gesondert eingerichteten Empfang gehen direkte Antworten aus dem Mailprogramm an das bisherige Postfach. Der Text der Oberfläche und der E-Mail nennt den jeweils verfügbaren Weg.

Für direkte Antworten ist ein getrennter [Empfänger für Amazon SES](../apps/staging/posteingang.mjs) vorbereitet. Vor der Aktivierung in Frankfurt mit einem eigenen Testpostfach verifizieren. Es wird kein vorhandenes Postfach gelesen.

1. Nur für `antwort.mitte.de` den E-Mail-Empfang einrichten. Die Zustellung an `mitte.de` unverändert lassen. Spam- und Virenprüfung aktivieren. SES muss zunächst die Originalnachricht in einem privaten, verschlüsselten S3-Speicher unter `eingang/` ablegen und danach die Funktion über das [SES-Empfangsereignis](https://docs.aws.amazon.com/ses/latest/dg/receiving-email-action-lambda-event.html) aufrufen. Zugriff auf genau diese Regel begrenzen. Rohdaten nach einem Tag löschen. Keine Nachrichtentexte, Adressen oder Antwortlinks in Protokolle übernehmen.
2. Die Funktion mit Node.js, den Abhängigkeiten `postal-mime` und `@aws-sdk/client-s3` sowie dem Einstieg `posteingang.handler` betreiben. Sie benötigt lediglich Lesezugriff auf das Präfix im Speicher `MITTE_POST_EIMER`. In Funktion und Webdienst denselben zufälligen, geheimen Wert mit mindestens 32 Byte als `MITTE_POST_GEHEIMNIS` hinterlegen. Erst nach erfolgreichem Empfangstest im Webdienst aktivieren. Den Wert nie ins Repository übernehmen.
3. Die Funktion prüft Empfänger, Viren-, Spam- und Absenderprüfungen, verwirft automatische Antworten und übergibt signierten Klartext. Der Dienst prüft zusätzlich Frist, Signatur und ursprüngliche Bewerbungsadresse. Doppelte Ereignisse werden zusammengefasst. Anhänge und reines HTML werden nicht übernommen. Grenzen sind 2 MiB pro Nachricht und 20.000 Zeichen Text. Für abgewiesene Mails bleibt der Weblink in Rückfragen, Nachrichten und Absagen. Fehlerüberwachung und Wiederholungen vor dem Echtbetrieb einrichten.
4. Vor dem Update [Schema](../apps/staging/schema.sql) und die neuen Rechte aus [zugriffsrechte.sql](../apps/staging/zugriffsrechte.sql) für beide Dienste einspielen. Bei vorhandener Rolle nur fehlende Rechte und Richtlinien ergänzen. Für Bewerbungen sind `bewerbung`, `bewerbungsverlauf` und `antwortweg` nötig. Den Website-Stand zuerst im Website-Repository verfügbar machen und den öffentlichen Link erst mit laufendem Formular freigeben.

### Einmalcodes und Passwörter

Bei der Registrierung und einem neuen Passwort prüft der Dienst nach der Adressbestätigung, ob das Passwort bereits aus einem Datenleck bekannt ist. An [Pwned Passwords](https://haveibeenpwned.com/API/v3#PwnedPasswords) gehen lediglich die ersten fünf Zeichen eines berechneten Prüfwertes. Die Antwort wird mit Fülldaten angefordert und lokal ausgewertet. Bei einem Ausfall später erneut versuchen. Bestehende Anmeldungen bleiben davon unabhängig.

Bei der Registrierung und beim Zurücksetzen des Passworts bestätigt das Mitglied zuerst den sechsstelligen E-Mail-Code. Ein falscher Code lässt das Feld für den nächsten Versuch offen. Der Code gilt zehn Minuten und erlaubt fünf Versuche. Nach einer Minute lässt sich ein neuer anfordern. Damit verfällt der alte.

Nach der Prüfung ersetzt der Server den Code durch eine einmalige Bestätigung für den jeweiligen Vorgang. Sie gilt zehn Minuten und ist über ein geschütztes Cookie an den Browser gebunden. Erst jetzt erscheinen E-Mail-Adresse und neues Passwort zusammen. Die Codefelder sind für [Einmalcodes in Safari](https://developer.apple.com/documentation/security/enabling-password-autofill-on-an-html-input-element) gekennzeichnet und von den [Speicher- und Ausfüllvorschlägen von 1Password](https://www.1password.dev/web/compatible-website-design) ausgenommen.

Bei einer Neuanmeldung sind Ort und Profilbild Pflicht. Ein kurzer Text zur Mitarbeit ist freiwillig. Die Mitglieder sehen diese Angaben im Arbeitsbereich. Der Server speichert nur eine quadratische Kopie des Bilds ohne Metadaten. Bestehende Konten behalten ihre bisherigen Daten.

Nach der Registrierung geht es direkt zur Einrichtung der Authenticator-App. Nach einem Passwortwechsel ist eine erneute Anmeldung erforderlich. Ein falscher App-Code lässt sich direkt korrigieren. Nach fünf Fehlversuchen oder fünf Minuten ist eine neue Anmeldung nötig.

## KI-Apps über MCP verbinden

Die [Anleitung für Mitglieder](../apps/mcp/README.md) beschreibt beide Wege. Die Webanbindung teilt die bestehende Anwendung, Anmeldung und Datenbank. Die KI-App erhält nach der Freigabe im Browser einen eigenen befristeten Zugang über OAuth. Beide Domains verlangen getrennte Freigaben.

Bestehende Verbindungen behalten ihre bisherigen Rechte. Für Umfragen braucht die App `mitte.umfragen`, in Chats zusätzlich `mitte.nachrichten`. Schreiben setzt `mitte.schreiben` voraus. Zum Planen von Releases müssen auch `mitte.releases` und die passende Rolle vorliegen. Die Rechte liegen in den vorhandenen Listen pro App und Verbindung. Bei einer erneuten Freigabe mit einer älteren App-Registrierung kann eine neue Registrierung nötig sein. Die Umfragedaten benötigen die [vierte Datenbankerweiterung](freigabe.md).

1. Vor dem ersten Start das gemeinsame Schema einmal ergänzen. In einer Transaktion nur den Abschnitt ab `-- MCP-Verbindungen` aus [schema.sql](../apps/staging/schema.sql) und anschließend den Block ab `GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.mcp_programm` aus [zugriffsrechte.sql](../apps/staging/zugriffsrechte.sql) anwenden. Die bestehende Rolle bleibt erhalten. Der Start prüft alle drei Tabellen.
2. Auf Staging den Dienst und die [Weiterleitung](../apps/staging/weiterleitung.mjs) gemeinsam aktualisieren. Im Livebetrieb gehört die Weiterleitung zur Website (`website/worker.mjs` im Repository mitte.de). Nur die Maschinenrouten für `/mcp`, Registrierung, Token und Metadaten übernehmen die Autorisierung der App. Sie erhalten keine Sitzungscookies. Die Freigabe verwendet die eigene Browsersitzung.
3. Ohne Anmeldung muss `/mcp` mit Status 401 auf `/.well-known/oauth-protected-resource/mcp` verweisen. Ressource und Aussteller müssen zur aufgerufenen Domain passen. Erst lokal mit erfundenen Daten testen. Auf Staging mit dem eigenen Konto ausschließlich Lesen freigeben, `ueberblick` abrufen, unter **MCP-Verbindungen** trennen und den Entzug prüfen.
4. Für einen Rückbau zuerst die Weiterleitungen und den Dienst auf den vorherigen Stand bringen. Datenbanktabellen bis zur Abstimmung beider Dienste behalten.

Die App registriert ihre Rücksprungadressen selbst. Die Oberfläche zeigt das tatsächliche Ziel. Die Freigabeanfrage liegt zehn Minuten im Arbeitsspeicher der einzelnen Instanz. Bei einem Neustart beginnt die Verbindung erneut. Vor einer Verteilung auf mehrere Instanzen diese Anfragen gemeinsam speichern. Für den einmaligen Code gelten 90 Sekunden und der Nachweis PKCE mit S256. Der Zugriff läuft nach einer Stunde ab. Bei Erneuerung ersetzt ein neuer Schlüssel den alten. Geht die Antwort verloren oder erneuern zwei Fenster gleichzeitig, liefert der alte Schlüssel eine Minute lang denselben Nachfolger. Jede spätere Verwendung entzieht die Freigabe. Der einmalige Freigabecode ist von dieser Wiederholung ausgeschlossen. Neue Freigaben gehören zum Konto und gelten ab dem ersten Austausch sowie nach jeder Erneuerung jeweils 90 Tage. Frühere Freigaben enden weiterhin mit der Browsersitzung oder spätestens nach 31 Tagen. Nur eine neue Zustimmung wechselt auf die längere Laufzeit. Passwortwechsel, Ersatz der Authenticator-App und Kontosperre beenden sie sofort. Dafür ist die [achte Datenbankerweiterung](freigabe.md) nötig. Die Sicherung enthält keine KI-Verbindungen. Nach einer Wiederherstellung müssen die Mitglieder ihre Apps neu verbinden.

## Stimmen und Karma in Diskussionen

In der Liste gehören die Pfeile zur ursprünglichen Frage. Die Zahl der ungelesenen Antworten steht neben dem Titel. In der Diskussion hat jede Antwort ihre eigenen Pfeile. Ein zweiter Klick auf denselben Pfeil nimmt die Stimme zurück, der andere Pfeil wechselt die Richtung. Der Server erlaubt nur Änderungen der eigenen Stimme. Bei abgeschlossenen Diskussionen bleibt der Stand unverändert.

Der Punktestand ergibt sich aus den Stimmen dafür abzüglich der Stimmen dagegen. Die Summe der Punkte auf den eigenen Fragen und Antworten ergibt das Karma im Profil und in der Mitgliederliste. Eigene Stimmen zählen dafür nicht. Die Abstimmung ist nicht anonym. Der Browser erhält die Namen in den Listen `zustimmung` und `ablehnung` und berechnet das Karma daraus.

**Vor dem ersten Start mit Gegenstimmen** das [Schema](../apps/staging/schema.sql) in der gemeinsamen Datenbank aktualisieren. Der bisherige Dienst ersetzt beim Speichern sowohl `inhalt` als auch `zusatz`. Deshalb liegen die Gegenstimmen separat in `mitte.eintrag.gegenstimmen`. Die Nummer 0 bezeichnet die Frage, die Nummern ab 1 die Antworten. Die Sicherung erfasst diese Spalte mit dem jeweiligen Eintrag.

Ein älterer Dienst sieht nur Zustimmungen. Bei einem neuen Like entfernt die Datenbank die Gegenstimme dieser Person zum selben Beitrag. Antworten, Bearbeitungen und das spätere Entfernen des Likes lassen die übrigen Stimmen unverändert. Auch beim Zurückwechseln auf die frühere Anwendung die zusätzliche Spalte und die Funktion `alte_zustimmung` beibehalten.

Ändern zwei Fenster gleichzeitig Stimmen, lädt der Browser die Diskussion erneut. Er übernimmt die eigene Auswahl als einen Wert (dafür, dagegen oder neutral) und behält die Stimmen anderer Mitglieder bei. Nach höchstens drei weiteren Versuchen meldet er einen Konflikt. Inzwischen abgeschlossene Diskussionen bleiben geschlossen.

## Kontaktangaben im Profil

Unter „Mein Profil“ kann jedes Mitglied freiwillig Links zu Instagram, X, LinkedIn, Crunchbase und GitHub, eine Telefonnummer, eine E-Mail-Adresse und bis zu zwei Websites eintragen. Alle angemeldeten Mitglieder sehen die ausgefüllten Angaben im Profil. Leere Felder erscheinen nicht. Die E-Mail-Adresse für die Anmeldung ist davon getrennt. Das Formular übernimmt sie nicht, und andere Mitglieder sehen sie nicht.

[Der Server prüft jede Angabe](../apps/api/kontakt.mjs). Ein Link zu einem Netzwerk muss auf dessen eigene Domain und auf ein Profil führen. Aus einem Namen wie `@kim` wird die vollständige Adresse. Websites sind nur mit `http` oder `https` möglich. Das Konto ergibt sich immer aus der Anmeldung. Ein Mitglied kann daher nur das eigene Profil ändern.

Die Angaben liegen im Profileintrag unter `kontakt`. Bestehende Profile funktionieren ohne Umstellung. Ein Client übermittelt nur geänderte Felder und ihren bisherigen Wert. Kennt er die Kontaktfelder nicht, bleiben sie erhalten. Hat inzwischen ein anderes Gerät dasselbe Feld geändert, lehnt der Server die Änderung mit Status 409 ab.

## Feedback

Alle angemeldeten Mitglieder sehen die Tickets und dürfen auch nach dem Abschluss antworten. Die Verwaltung erhält einen Hinweis zu neuen Tickets. Antworten erreichen die Person, die das Ticket erstellt hat, bisherige Beteiligte und die Verwaltung. Für eigene Beiträge gibt es keine Benachrichtigung.

## Medien und Anwesenheit in der lokalen v0.4

Der gemeinsame Editor unterstützt Bilder, PDFs, Markdown-Dateien und Videos in Beiträgen und Gesprächen. Pro Datei gelten 10 MB, bei Markdown 1 MB, pro Beitrag 25 MB und höchstens 20 neue Dateien. Der Server prüft das Dateiformat und die Leserechte. Die PDF-Vorschau zeichnet die Seiten mit lokal ausgeliefertem PDF.js. Markdown muss gültiger UTF-8-Text sein und wird nur zum Herunterladen ausgeliefert. Die Vorschau zeigt weder HTML noch fremde Bilder. Nur die Beteiligten können Dateien aus privaten Nachrichten abrufen. Ohne eingerichtete [Virenprüfung](virenpruefung.md) sind neue PDFs, Videos und Markdown-Dateien im gemeinsamen Betrieb gesperrt. Bilder werden weiterhin aus den Bildpunkten neu erzeugt.

Die Online-Liste steht auf allen Seiten des Arbeitsbereichs bereit und ist nur mit einer Mitgliedersitzung erreichbar. Auf der Seite für die Zugangsverwaltung und bei der Freigabe und Verwaltung von MCP-Verbindungen erscheint die Anzahl der aktiven Mitglieder. Der Link öffnet die Liste im Arbeitsbereich. MITTE Video meldet Aktivität, zeigt aber keine Online-Liste. Ein sichtbarer Tab mit Online-Anzeige ruft die Liste alle 20 Sekunden ab. Das bloße Abrufen verlängert die eigene Sichtbarkeit nicht. Sie gilt für den jeweiligen Serverprozess. Er hält aktive Kontokennungen bis zu fünf Minuten im Arbeitsspeicher. Es gibt keine Verlaufstabelle und keinen Zugriff über MCP. Mehrere gleichzeitig laufende Instanzen haben jeweils ihre eigene Liste.

## Langsame Dashboard-Starts eingrenzen

Im Render-Protokoll des betroffenen Dienstes um die beobachtete Uhrzeit nach `"vorgang":"Ladezeit"` suchen. Alle Zeiten sind in Millisekunden. Staging und Produktion stehen im Feld `umgebung`.

Der [Webdienst](../apps/staging/ladezeit.mjs) misst bei gültiger Sitzung den Einstieg über die Website (`Einstieg`), die Dashboard-Seite (`Seite`) und den ersten vollständigen Datenabruf (`Daten`). Ab einer Sekunde schreibt er selbst einen Eintrag. `server` reicht vom Beginn der Verarbeitung bis zum Antwortkopf. Darin enthalten ist `datenbank` für die Sitzungsprüfung, das Warten auf eine freie Verbindung und die Datenbankabfragen. Auch bei schnellen Anfragen stehen beide Zeiten im Antwortkopf `Server-Timing` unter `mitte` und `db`.

Bei mindestens zwei Sekunden bis zur ersten Gelegenheit, das Dashboard zu zeichnen, meldet der [sichtbare Tab](../apps/web/speicher.js) einmalig den Abschnitt `Dashboard`. Die fünf Abschnitte von `gesamt` helfen bei der Zuordnung.

| Feld | Zeitraum |
| --- | --- |
| `html` | Beginn der Navigation auf das Dashboard bis zum Ende der HTML-Antwort |
| `oberflaeche` | Danach bis zum Start des Datenabrufs, etwa für Skripte und Stile |
| `antwort` | Datenabruf bis zum ersten empfangenen Byte |
| `uebertragung` | Empfang der restlichen Daten |
| `anzeige` | Ende des Empfangs bis zur Darstellung, einschließlich Datenaufbereitung im Browser |

Die Serverzeiten `htmlServer` und `datenServer` sind bereits in `html` bzw. `antwort` enthalten, die Datenbankzeiten `htmlDatenbank` und `datenbank` jeweils in der Serverzeit. Fehlende Angaben erscheinen als `null`. Wenn zum Beispiel `antwort` 2.500 und `datenServer` 150 beträgt, liegt der größte Teil der Wartezeit außerhalb der gemessenen Serverarbeit. Das kann etwa die Übertragung zum Dienst oder das Hochfahren einer Instanz sein. Für diese Unterscheidung die Startmeldungen des Dienstes hinzuziehen.

Eine vorgeschaltete Website oder Anmeldung gehört nicht zu `gesamt`. Für abgebrochene Starts, ausgeblendete Tabs oder fehlende Browsermesswerte kann der Dashboard-Eintrag fehlen. Der erste Datenabruf kann auch von einer Unterseite stammen. Die regelmäßigen Aktualisierungen bleiben ausgenommen.

Der Browser rundet auf 50 Millisekunden und begrenzt jeden Wert auf fünf Minuten. Der Dienst prüft Sitzung und Profil und nimmt je Konto höchstens zehn Versuche in zehn Minuten an. Die Ladezeitprotokolle enthalten keine Kennungen, Adressen, Inhalte oder Gerätenamen. Die Messung legt keine Datenbankeinträge an. Aus den langsamen Einzelfällen lässt sich keine durchschnittliche Ladezeit für alle Starts ableiten.

## Geöffnete Desktop-App aktualisieren

Der [Dienst](../apps/staging/dateien.mjs) berechnet eine Kennung aus der HTML-Seite mit den Versionsangaben ihrer Dateien. Die Kennung steht im Dokument und im Antwortfeld `X-Mitte-Oberflaeche` des normalen Datenabgleichs, auch wenn dieser keine geänderten Daten liefert. Reine Änderungen am Server lösen keinen Neustart der Oberfläche aus.

Die [Desktop-Ansicht](../apps/web/speicher.js) wartet auf zwei übereinstimmende Antworten und zehn Sekunden Ruhe in einer Übersicht. Bei offenen Entwürfen, laufenden Speichervorgängen, Konflikten oder ausgeblendetem Fenster wartet sie weiter. Je Zielversion und Fenster lädt sie höchstens einmal. Browser-Tabs bleiben unverändert.

Beim ersten Ausrollen müssen zuvor geöffnete Apps einmal neu geladen werden. Die Aktualisierung der installierten App bleibt ein eigener Vorgang. Der [Mac-Test](../apps/desktop/tests/app.cjs) prüft den Wechsel mit einem Entwurf und einer veralteten Oberfläche.

## v0.2 schrittweise veröffentlichen

1. **Lokal prüfen.** Die Tests mit einer eigenen Datenbank ausführen. Das Zusammenspiel beider Versionen besonders bei Gruppenchats, bearbeiteten Kommentaren, Hilfegesuchen und Vorstellungen prüfen.
2. **Gemeinsame Datenbank vorbereiten.** Zuerst eine Sicherung anlegen. Vor der ersten Veröffentlichung die Ergänzungen aus [schema.sql](../apps/staging/schema.sql) anwenden. Dazu gehören `konto.persoenlich`, `konto.beigetreten`, `eintrag.angelegt`, `eintrag.erledigt_am`, `eintrag.weitere`, `eintrag.zusatz` und der eindeutige Index `ein_rueckblick`. Unbekannte Zeitpunkte älterer Einträge bleiben leer.
3. **Parallelbetrieb prüfen.** Die Merkmale `bearbeitet`, `hilfe` und `vorstellung` liegen getrennt vom bisherigen Inhalt in `eintrag.zusatz`. So bleibt der Inhalt unter v0.1 bearbeitbar. Die Reihenfolge der Kommentare und Antworten muss erhalten bleiben. Die Markierung einer Korrektur bezieht sich auf die Position des Beitrags. Ein [gelöschter Kommentar](../apps/web/geloescht.js) behält seine Position. Seine Nummer steht getrennt in `eintrag.geloescht`, deshalb kann eine frühere Version die Löschung beim Speichern nicht verlieren. Der Hinweistext im Inhalt ist nur für diese Version da und löst selbst keine Löschung aus. Dort kann die ursprüngliche Person ihn noch bearbeiten. Die aktuelle Version zeigt den Kommentar trotzdem weiter als gelöscht. Vor dem Aktualisieren die [Migration 007](freigabe.md#staging-und-gemeinsamer-datenbestand) anwenden. Ohne sie funktioniert alles außer dem Löschen. Hochgeladene Dateien sind nach dem Löschen nicht mehr abrufbar, sofern sie kein anderer Eintrag verwendet. Im Speicher und in früheren Sicherungen bleiben sie, weil der Dienst dort nichts entfernen darf.
4. **Vorschau auf `staging` prüfen.** Nach erfolgreichem Prüflauf die Versionskennung, Anmeldung, Navigation und Anzeige bestehender Daten kontrollieren. Die Vorschau darf keinen Versand starten. Gruppenchats sind erst mit v0.2 sichtbar. Bei unterschiedlichen Versionen erreichen Antworten zunächst nur Mitglieder, die die neue Oberfläche öffnen.
5. **Nach Freigabe veröffentlichen.** Die geprüfte Fassung in `main` übernehmen und den Produktivdienst bei Render manuell aktualisieren. Die Version im Render-Dashboard und die Anmeldung auf beiden Domains prüfen. Für eine Rückkehr eine kompatible Fassung verwenden, die alle gespeicherten Felder und die neuen Auftragsarten im Postausgang unterstützt. Die zusätzlichen Spalten erhalten.

### Automatische Prüfung und Testversion

Der [Prüflauf](../.github/workflows/pruefen.yml) startet für Pull Requests und Änderungen an beiden Zweigen. Er verwendet nur lokale Testkonten und eine kurzlebige PostgreSQL-Datenbank ohne Netzwerkzugriff. Nur der Veröffentlichungsschritt auf `staging` erhält den Auslöser des Testdienstes. Er läuft vor dem Abruf des Prüfskripts für die öffentlichen Bilder.

Die [Auswahl](../.github/pruefumfang.mjs) berücksichtigt alle geänderten, verschobenen und entfernten Dateien. Der umfangreichste betroffene Bereich entscheidet. Die fünf Pflichtprüfungen bleiben auf beiden Zweigen aktiv.

| Umfang | Beispiele | Prüfungen |
| --- | --- | --- |
| Klein | Dokumentation, ausgewählte Stile und Symbole | Programm, Sicherheit, Datenbank und Chrome |
| Standard | Aufgaben, Diskussionen, Terminoberfläche und Fachfunktionen von MCP | Zusätzlich die aktuelle App mit Passkeys auf Apple Silicon und Windows x64 |
| Vollständig | Anmeldung, Rechte, Datenbank, Desktop, Abhängigkeiten, Prüflogik und alles Unbekannte | Zusätzlich Intel-Mac und Windows ARM64, frühere Desktop-Versionen sowie Bau, Installation und Deinstallation der Windows-Pakete |

Die Desktop-Aufträge auf GitHub bestätigen den vorgesehenen Umfang auch dann, wenn ihr Plattformtest erst im vollständigen Lauf folgt. Neue Commits in einem Pull Request brechen dessen älteren Prüflauf ab.

Die Zusammenfassung in GitHub zeigt den Umfang oder verlinkt den übernommenen Lauf. Bei einem internen Pull Request für `staging` müssen Ausgangsstand und eingereichter Commit zum tatsächlichen Merge passen. Für `main` zählt nur der erfolgreich veröffentlichte Stand des Testzweigs. In beiden Fällen müssen alle fünf Prüfungen, der gesamte Dateibaum samt Website, die Desktop-Markierungen und der Umfang übereinstimmen. Ein Nachweis gilt höchstens 24 Stunden. Ohne passenden Nachweis laufen die Tests erneut. Bei einem Fehler im Vergleich gilt der vollständige Umfang.

Der Zwischenspeicher enthält nur npm-Downloads, Electron und die PostgreSQL-Archive, getrennt nach System, Prozessor und Abhängigkeiten. Die Neuinstallation und die Prüfung der Downloads bleiben aktiv. Keine Testdaten, Zugangsdaten oder installierten Programme aufnehmen.

Der vollständige Lauf startet außerdem jede Nacht um 01:37 UTC, bei einem manuellen Start und bei Versionsmarkierungen. Diese zusätzlichen Läufe veröffentlichen nichts. Vor einem offiziellen Release die [Freigabeprüfung](freigabe.md#veröffentlichung) ausführen.

1. In GitHub unter „Settings → Secrets and variables → Actions“ den [Deploy Hook](https://render.com/docs/deploy-hooks) von **mitte-os-testbetrieb-4ghk** als `MITTE_STAGING_DEPLOY_HOOK` hinterlegen. Die Adresse bleibt geheim. Bei einem Wechsel des Dienstes auch die geprüfte Dienstkennung im Prüflauf anpassen.
2. Den automatischen Start bei Render für beide Dienste deaktivieren. So startet der Testdienst erst nach erfolgreicher Prüfung. Die Veröffentlichung von `main` erfolgt weiter separat.
3. GitHub vergleicht den aktuellen Zweig mit der geprüften Version und prüft nach der Veröffentlichung [Versionskennung](https://staging.mitte.de/gesundheit/version) und [Betriebsbereitschaft](https://staging.mitte.de/gesundheit). Bei einem Fehler zuerst den Zweig und den letzten Render-Vorgang vergleichen. Danach den fehlgeschlagenen Auftrag für den aktuellen Stand erneut starten.

Für die Geräteübersicht vor dem ersten Start die Ergänzungen zu `mitte.sitzung` im [Schema](../apps/staging/schema.sql) anwenden. Die neue Nummer ist unabhängig vom Sitzungscookie. Der Dienst speichert nur eine grobe Gerätebezeichnung und die letzte Verlängerung. Der vorherige Programmstand kann die ergänzte Tabelle weiter nutzen.

Für [Passkeys](passkeys.md#veröffentlichen) vor dem Start beider Dienste die Sitzungsspalten `passkey_bis` und `passkey_abfrage` ergänzen. Bei der Ersteinrichtung außerdem die Tabelle `mitte.passkey` sowie ihre Rechte und Richtlinie einspielen. Ohne die Tabelle startet der Dienst nicht. Das gilt für beide Dienste.

### Dauer der Veröffentlichung messen

Für einen Vergleich die Erstellungszeit des ersten GitHub-Prüflaufs für den Pull Request nach `staging` als Start nehmen. Für beide Dienste jeweils die Zeit bis zur Live-Meldung von Render für den zugehörigen Merge-Commit messen. Den Zeitpunkt der Bestätigung über die Domain und eine eventuelle Pause vor der Freigabe getrennt festhalten. Prüfumfang und Treffer im Zwischenspeicher mit angeben.

Nach der Freigabe im Repository den ausgelieferten Stand prüfen. Die [Dateiauslieferung](../apps/staging/dateien.mjs) ergänzt bei einer gültigen Versionskennung auch die Verweise auf Schriftdateien. Deshalb jede Adresse mit ihrer eigenen lokalen Fassung vergleichen. Bei reinen Dokumentationsänderungen zusätzlich die Commit-Kennungen kontrollieren, da die Oberfläche unverändert bleibt.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import {oberflaeche, statischeDatei} from './apps/staging/dateien.mjs'
const pfad = oberflaeche.match(/\/os\/gestaltung\.css\?v=[0-9a-f]+/)[0]
for (const domain of ['staging.mitte.de', 'mitte.de']) {
  for (const weg of [pfad, pfad.split('?')[0]]) {
    const url = new URL(weg, 'https://' + domain)
    const {inhalt} = await statischeDatei(url, {setHeader() {}})
    const antwort = await fetch(url, {signal: AbortSignal.timeout(15000)})
    assert.equal(antwort.status, 200, url.href)
    assert.ok(inhalt.equals(Buffer.from(await antwort.arrayBuffer())), url.href)
    console.log(new Date().toISOString(), url.href, 'stimmt überein')
  }
}
JS
```

## Freigabe für Kontomails

Der Versandzugang darf nur als `updates@mitte.de` über Frankfurt senden und den Kontostatus lesen. Die [Produktivfreigabe](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html) erfolgt durch Amazon. Die Anwendung verlangt zusätzlich aktiven Versand und die [Sperrlisten für dauerhafte Rückläufer und Beschwerden](https://docs.aws.amazon.com/ses/latest/dg/sending-email-suppression-list.html). Nach 15 Minuten ohne erfolgreiche Bestätigung gilt wieder die Testliste. Bei Störungen die Meldungen im Render-Protokoll sowie den Status im SES-Konto prüfen. Rückmeldungen zum Absenderpostfach kontrollieren. Bei einer Beschwerde weitere Einladungen stoppen und die Ursache klären. Gesperrte Empfänger erst nach Klärung und ausdrücklichem Wunsch erneut anschreiben. Der Zugang ist für Kontomails, Einladungen und interne Benachrichtigungen vorgesehen. Keine Werbung versenden.

### Posteingang und Sofortmails

Beim ersten Anwenden des Schemas starten bestehende Konten mit den bisherigen Antworten und Hinweisen als gelesen. Die Lesestände von Direktnachrichten bleiben erhalten.

Der **Posteingang** erscheint auf **Start** nur bei ungelesenen Hinweisen. Er fasst die letzten 100 Hinweise nach Thema zusammen. Die ersten drei Themen sind direkt sichtbar, weitere lassen sich aufklappen. Die bisherigen Links zum Posteingang führen auf **Start**. Direkt- und Gruppennachrichten stehen separat unter **Nachrichten**. Über **Mein Profil → Benachrichtigungen** auf mitte.de lassen sich Sofortmails nach Art ein- und ausschalten. Hinweise zu Artikelkommentaren und Antworten auf Feedback gehören zu den Antworten. Die Einstellung ändert nur den Versand. Aktivitätsmails, Einladungen und Rückblicke verlinken diese Einstellungen im Fußbereich und in der Textfassung. Sicherheitscodes bleiben unabhängig davon.

| Ereignis | Empfänger |
| --- | --- |
| Direktnachricht | Ausschließlich die angeschriebene Person |
| Gruppennachricht | Je eine einzelne Mail an alle anderen Beteiligten, nach deren Einstellungen für Direkt- und Gruppennachrichten |
| Erwähnung über die Suche mit `@` oder ausgeschrieben als `@Anzeigename` | Die erwähnte Person im gemeinsamen Arbeitsbereich |
| Zuweisung | Die neu zuständige Person |
| Neue Diskussion | Alle anderen aktiven Mitglieder, bei Projekten nur Team und Leitung |
| Antwort in einer Diskussion | Verfasser, bisherige Beteiligte und Abonnenten |
| Änderung einer Aufgabe | Zuständige, Ersteller und bisherige Beteiligte |
| Entscheidung | Alle aktiven Mitglieder |
| Kommentar zu einem Artikel | Erstautor, letzte Bearbeitung und bisherige Beteiligte |
| Neues Feedback | Verwaltung |
| Antwort auf Feedback | Verwaltung, Verfasser und bisherige Beteiligte |

Die Sofortmail für neue Diskussionen ist voreingestellt. Beim Planen und erneut beim Versand gilt die persönliche Auswahl. Pro Autor werden in einer Stunde bis zu drei neue Themen per Mail angekündigt. Dabei zählt das Thema einmal für die ganze Gruppe. Weitere Themen bleiben im Posteingang. Das Kontingent für einzelne Benachrichtigungen bleibt unabhängig. Ohne die zweite Datenbankerweiterung gibt es nur interne Diskussionshinweise. Beim Wechsel der Versionen unterdrückt der alte gemeinsame Postausgang noch die neuen Diskussionsmails.

Allgemeine Projektaktivität und Vorstellungen erscheinen weiter ohne eigene Sofortmail im Posteingang. Bei mehreren Gründen für dasselbe Ereignis gilt der persönlichste Hinweis. Eigene Aktionen, Lesebestätigungen und Zustimmungen bleiben still. Beim Bearbeiten eigener Kommentare erhalten nur neu erwähnte Personen einen Hinweis.

Vor der ersten Veröffentlichung die beiden Ergänzungen für `mitte.hinweis.kontext` und `mitte.konto.mailvorschau` aus dem [Datenbankschema](../apps/staging/schema.sql) anwenden. Ältere Aufträge ohne Kontext verwenden die bisherige Vorlage.

[Die Mail](../apps/api/hinweismail.mjs) zeigt die auslösende Person und die Änderung. Bei Kommentaren verweist die laufende Nummer auf die Stelle im Verlauf. Das funktioniert, weil der Dienst nur neue Kommentare am Ende zulässt und gelöschte ihre Nummer behalten. Vor dem Versand prüft er, ob der Kommentar noch besteht. Zu einem gelöschten geht keine Mail mehr raus. Profilbilder werden vor dem Versand auf 88 × 88 Pixel verkleinert und eingebettet. Wenn das Foto fehlt, erscheinen Initialen. Die übrigen Bilder und Videos bleiben im Arbeitsbereich.

**Gruppenchats.** Beim Speichern löst der Dienst die Namen der gewählten Mitglieder in aktive Kontokennungen auf. Die erste Kennung steht wie bisher in `empfang`, die übrigen stehen für Gruppennachrichten in der zusätzlichen Spalte `weitere` von `mitte.eintrag`. Diese Spalte muss vor dem Start der neuen Fassung vorhanden sein. Das Schema ergänzt sie, ohne bestehende Nachrichten umzuschreiben. Für die Anzeige von Bildern gelten dieselben Zugriffsrechte wie für die zugehörige Nachricht. In jeder Runde dient die erste Nachricht als Kennung für den eigenen Lesestand. Dieser zählt nur empfangene Nachrichten und wird unter `persoenlich.gruppen` gespeichert.

Für Direkt- und Gruppennachrichten stehen im Auftragskontext nur die Kennungen von Absender und Nachricht. Der Dienst liest die Nachricht bei jedem Versandversuch mit der Empfängerkennung und der aktuellen Einstellung für die Textvorschau. Für gemeinsame Beiträge speichert er einen kurzen Auszug im Auftrag. Sobald der Auftrag abgeschlossen ist, entfernt er den Kontext. Antworten erfolgen über MITTE OS. Aktivitätsmails verwenden `nicht-antworten@mitte.de` als Antwortadresse. Für diese Adresse ist keine Übernahme von E-Mail-Antworten in MITTE OS eingerichtet.

Der [Postausgang](../apps/staging/postausgang.mjs) wird nach dem Speichern sofort angestoßen und prüft beim Start sowie alle 30 Sekunden offene Aufträge. Nach fünf fehlgeschlagenen Versuchen ist der Status `fehlgeschlagen`. `versandt` bedeutet von SES angenommen. Bei einem Verbindungsabbruch nach Annahme durch SES kann die Wiederholung zu einer zweiten E-Mail führen.

### Tages- und Wochenrückblick

Beide Rückblicke sind für bestehende und neue Konten standardmäßig aktiv. Eine gespeicherte Abmeldung gilt weiterhin für den jeweiligen Rückblick. Bei aktiver SES-Produktivfreigabe prüft der [Produktivdienst](../apps/staging/rueckblick.mjs) beim Start und zur vollen und halben Stunde ab 8 Uhr Berliner Zeit, ob es Neuigkeiten gibt. Der Tagesbrief bündelt die Diskussionen, Entscheidungen, erledigten Aufgaben und neuen Projekte des Vortags. Der Wochenbrief fasst montags die Vorwoche zusammen und ergänzt neue Hilfegesuche und Mitglieder. Wer beide abonniert, erhält montags nur den Wochenbrief. Er umfasst auch den Sonntag. Der Dienst plant ihn deshalb zuerst und lässt den Tagesbrief für dieses Konto aus. Gibt es keinen Inhalt für den Wochenbrief, bleibt der Tagesbrief möglich.

Pro Rubrik erscheinen bis zu fünf Links. Direkt- und Gruppennachrichten sowie Kommentartexte bleiben außen vor. Der Index `ein_rueckblick` verhindert doppelte Aufträge je Konto, Zeitraum und Art. Beide Rückblicke werden in einer gemeinsamen Transaktion geplant. Eine Datenbanksperre verhindert, dass zwei gleichzeitig laufende Dienste für dasselbe Konto und denselben Morgen unterschiedliche Übersichten einplanen. Auch nach einer Aboänderung zählt ein bereits geplanter Auftrag für beide Arten. Vor jedem Versandversuch prüft der Dienst die aktuelle Einstellung erneut. Die [Mail](../apps/api/rueckblickmail.mjs) verlinkt die Einstellungen zum Abbestellen.

Im [kostenlosen Render-Tarif](https://render.com/docs/free#spinning-down-on-idle) kann der Dienst nach 15 Minuten ohne eingehenden Verkehr einschlafen. Dann pausieren die Prüfungen. Beim nächsten Start prüft der Dienst den laufenden Versandtag. Bleibt er etwa den ganzen Montag inaktiv, entfällt der Wochenbrief dieser Woche.

Der optionale Morgenüberblick (`mail.morgen`) erweitert `mail.tag`. Beim Einschalten wird der Tagesrückblick aktiv, beim Abbestellen des Tagesrückblicks endet auch die Erweiterung. Pro Konto und Tag entsteht maximal ein Tagesbrief. Eine [tägliche Erreichbarkeitsprüfung](../.github/workflows/morgenueberblick.yml) ist im Hauptrepository für 7:54 Uhr [Berliner Zeit](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onschedule) vorgesehen. Damit kann der Dienst vor 8 Uhr starten. Die Prüfung erhält keine Mitgliederdaten. Wenn sich der Start verzögert, plant der Dienst die Zustellung beim nächsten Start am selben Tag ein. Das MCP-Werkzeug `morgenueberblick` nutzt dieselben Daten des Vortags und löst keinen Versand aus. Montags ersetzt der Wochenbrief auch den erweiterten Tagesbrief.

Für neue Funktionen im [Changelog](../apps/web/neuerungen.js) eine Gruppe mit `version`, `kurz` und `eintraege` anlegen. `tag` erst bei Veröffentlichung im Format `JJJJ-MM-TT` nach Berliner Zeit setzen. So erscheinen Vorschauen ohne Datum ausschließlich im Changelog.

### Verweise mit @

Die Suche speichert einen gewöhnlichen Markdown-Link mit einem `@` am Anfang des Linktexts.

- Mitglied: `[@Kim](/os/mitglieder/1)`
- Seite: `[@Handbuch](/os/wissen/{Kennung})`, ebenso für Aufgaben, Projekte, Diskussionen, Entscheidungen, Feedback und Teams

Maßgeblich ist die Kennung in der Adresse. [Die Webversion](../apps/web/verweise.js) zeigt dazu den aktuellen Namen oder Titel. Bei einem gelöschten Ziel bleibt der gespeicherte Text stehen. Links ohne `@` am Anfang behalten immer ihren eigenen Text.

[Der Dienst](../apps/api/benachrichtigungen.mjs) erkennt erwähnte Mitglieder an der Kontonummer. Er zählt jede Person pro Beitrag einmal, auch wenn sie mehrfach oder zusätzlich mit ausgeschriebenem Namen vorkommt. Wird ein Beitrag überarbeitet, erhalten nur neu erwähnte Personen einen Hinweis. Verweise auf Seiten lösen keinen Hinweis aus.

Beim Speichern eines Artikels vergleicht der Dienst den Text mit der vorigen Fassung. Nur neu erwähnte Mitglieder erhalten eine Mail mit dem Link zum Artikel. Kommentare zählen einzeln. Codebeispiele und Bildbeschreibungen lösen keine Erwähnung aus. In Direkt- und Gruppennachrichten erhalten ausschließlich die angeschriebenen Personen eine Benachrichtigung.

Im Textfeld ist beim Schreiben die vollständige Linkadresse zu sehen. Der Markdown-Link bleibt auch in älteren Versionen und in exportierten Texten lesbar.

## Qualitätssicherung

`npm ci` und `npm test` prüfen den lokalen Dienst, Navigation und Benachrichtigungsregeln. Für die weiteren Prüfungen wird ein lokaler PostgreSQL-Server benötigt. Das lokale Benutzerkonto muss leere Testdatenbanken erstellen dürfen. `MITTE_TEST_SOCKET` ist der absolute Pfad zum Ordner des lokalen Datenbankanschlusses. `MITTE_TEST_PORT` ist optional und steht standardmäßig auf 5432.

```sh
MITTE_TEST_SOCKET=/tmp npm run test:staging
MITTE_TEST_SOCKET=/tmp npm run test:browser
```

Die Tests erstellen eigene zufällig benannte Datenbanken und entfernen sie wieder. Die Browserprüfung braucht Chrome, die PostgreSQL-Werkzeuge und die freien lokalen Ports 4347 bis 4349, 4351 und 4355. Sie verwendet getrennte Browserprofile, prüft die freiwillige Anmeldung mit einem virtuellen Passkey, führt erfundene Bewerbungen bis zur Zusage und Absage und vergleicht die gespeicherten Einträge mit einer wiederhergestellten Kopie. Anmeldung beim Anbieter, Medienspeicher und Mailzustellung sind in diesen Tests simuliert.

**In einer separaten Testumgebung** mit zwei erlaubten Postfächern Registrierung, QR-Code, erneutes Anmelden, Passwortwechsel, Abmeldung und Sperre prüfen. Eine Aufgabe zuweisen, eine Diskussion beantworten, eine Entscheidung festhalten und einen privaten Bildanhang versenden. Mit einem dritten Konto den Zugriff auf Nachricht und Bild ausschließen. Eingehende E-Mails und Links prüfen. Bei unberechtigtem Zugriff, Datenverlust oder Fehlversand den Test stoppen und den Dienst sperren.

## Betrieb und Wiederherstellung

- `/gesundheit` prüft den Datenbankzugriff. Für Fehler die Render-Protokolle und `SELECT status, count(*) FROM mitte.hinweis GROUP BY status` prüfen. Keine Nachrichteninhalte oder Schlüssel protokollieren.
- Vor Änderungen an der Datenstruktur gesonderte Sicherungen von PostgreSQL, Benutzerkonten und privaten Bildern vorsehen. [Supabase-Datenbanksicherungen enthalten die Bilddateien nicht](https://supabase.com/docs/guides/platform/backups). Wiederherstellungen in einer isolierten Umgebung ohne Mailversand prüfen. Alte Sitzungen und Einmalcodes verwerfen und frühere Versandaufträge deaktivieren.
- Bei einem reinen Fehler der Anwendung die vorherige kompatible Version auf Render wiederherstellen. Automatische Veröffentlichungen sind im Bauplan aus. Die [Wiederherstellungsanleitung](datensicherung.md) beschreibt den Tagesstand und die getrennte Probe. Rückläufer und Löschabläufe regelmäßig prüfen.

## v0.3 prüfen

Die [Freigabecheckliste](freigabe.md) beschreibt die Übergänge zwischen beiden Fassungen und die gesonderte Datenbankfreigabe. Bis zur Freigabe bleibt der bisherige Versand aktiv. Danach geht bei Direktnachrichten und Erwähnungen die erste Mail sofort raus. Innerhalb der nächsten fünf Minuten folgt höchstens eine gemeinsame Mail pro Unterhaltung, Empfänger und Art. Der Posteingang enthält weiterhin alle Hinweise.

Antworten, Kommentare zu Artikeln und Aufgabenänderungen bündelt der [Versandplan](../apps/staging/versandplan.mjs) pro Person über alle Themen. Die erste Mail geht sofort raus, danach folgt höchstens alle 30 Minuten eine [Sammelmail](../apps/api/sammelmail.mjs). Nach 30 ruhigen Minuten kommt die nächste Neuigkeit wieder sofort. Der Auftrag speichert jedes Ereignis einzeln. Vor dem Versand prüft der Dienst für jedes davon Einstellungen, abbestellte Diskussionen und den Lesestand von Diskussionen und fasst erst danach pro Thema zusammen. Inzwischen korrigierte Kommentare zitiert die Mail in der aktuellen Fassung. Bleibt nur ein Ereignis übrig, erhält es die ausführliche Einzelmail. Der Auftrag enthält höchstens 100 Ereignisse, die Mail zeigt höchstens 20 Themen mit je einem kurzen Auszug und nennt darüber hinaus nur die Anzahl. Nach dem Abschluss verliert der Auftrag seinen Inhalt. Ein älterer Produktivdienst zeigt aus einem Sammelauftrag von Staging nur die erste Neuigkeit. Beide Dienste deshalb kurz nacheinander aktualisieren. Direktnachrichten, Erwähnungen und Zuweisungen bleiben davon unberührt.

Pro auslösendem Konto werden innerhalb einer Stunde höchstens 100 neue Benachrichtigungsmails eingeplant. Kontomails und Rückblicke laufen getrennt.
