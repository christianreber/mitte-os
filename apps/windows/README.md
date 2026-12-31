# Mitte für Windows

Die App verwendet den [gemeinsamen Electron-Code](../desktop/) und lädt [mitte.de/os/](https://mitte.de/os/). Die installierte Version arbeitet mit echten Daten. Anmeldung, geschützte Entwürfe, Verlauf, Benachrichtigungen und Lesestand verwenden dieselben Abläufe wie auf dem Mac.

## MITTE Video

**Videoanruf beitreten** öffnet einen Termin im [eigenen Fenster](../desktop/call-window.cjs). Mit **Anrufen** erreichst du ein Mitglied direkt aus einer Nachricht, dem Profil oder der Online-Liste. Bei einem Direktanruf ist das Mikrofon nach dem Annehmen eingeschaltet. Die Anmeldung bleibt dieselbe und du kannst im Hauptfenster weiterarbeiten. Nur die Raumseite im Anruffenster darf Kamera, Mikrofon und Bildschirm verwenden. Beim Abmelden schließt sich der Anruf.

Prüfe bei gesperrten Geräten unter **Einstellungen → Datenschutz und Sicherheit** die Kamera- und Mikrofonberechtigungen für Desktop-Apps. Alternativ öffnet **Im Browser öffnen** in den Termindetails den Raum im Standardbrowser. Dort musst du gegebenenfalls erneut dein Konto anmelden. In älteren Versionen kopierst du den Anruflink in den Browser.

Wähle zum Teilen ein Fenster oder einen Bildschirm aus und bestätige mit **Teilen**. Bei einem Anruf im Hintergrund erscheint „Eingehender Anruf“ ohne Namen und das Symbol in der Taskleiste blinkt, wenn Mitteilungen für Nachrichten aktiviert sind.

## Installation und Updates

Im Browser führt „Mitte App laden“ im Kontomenü zur aktuellen Fassung. Ab der signierten Version 0.2.0.4 wählt [Mitte installieren](https://mitte.de/os/download/windows) automatisch das passende Paket. Die Direktlinks für [Intel und AMD](https://mitte.de/os/download/windows-x64) und [ARM64](https://mitte.de/os/download/windows-arm64) bleiben verfügbar.

Ab 0.2.0.4 tragen die Windows-App, beide Installer und der Starter eine Windows-Codesignatur. Du kannst sie in den Dateieigenschaften unter „Digitale Signaturen“ prüfen. Lass den Windows-Schutz eingeschaltet.

Wer die erste Beta oder eine lokale Testversion nutzt, beendet Mitte mit Strg + Q und installiert die neue Fassung einmal über die vorhandene App. Seit Beta 2 sind automatische Updates verfügbar. Die aktuelle Version sucht kurz nach dem Start und anschließend etwa alle 120 Minuten nach Updates. Beim Aufwachen prüft sie sofort im Hintergrund. Mehrere automatische Prüfungen innerhalb von 30 Sekunden fasst sie zusammen. Laufende Downloads und bereitstehende Updates bleiben unberührt. Im Menü kannst du jederzeit „Nach Updates suchen …“ wählen. Mitte lädt das passende Paket im Hintergrund. Erst „Neu starten“ installiert es. Ungespeicherte Eingaben können den Neustart aufhalten.

### Beta-Updates veröffentlichen

Die App prüft die ECDSA-Signatur der [Versionsliste](https://github.com/christianreber/mitte-os/releases/download/windows-beta-aktuell/mitte-windows.json) mit dem eingebauten [öffentlichen Prüfschlüssel](update-public-key.txt). Aus der signierten Version und dem Prozessor ergibt sich eine feste GitHub-Adresse. Die App prüft Größe und SHA-512-Prüfsumme nach dem Download und unmittelbar vor der Installation. Eine gleich alte oder ältere Fassung wird nicht installiert.

1. In [package.json](package.json) die technische `version` und die öffentliche `mitteVersion` erhöhen und die Beta-Nummer `beta` setzen. Den Lockfile-Eintrag angleichen. Die Mac-Version bleibt unabhängig.
2. Auf dem Windows-Signierrechner im vorgesehenen Benutzerkonto mit PowerShell ab 7.3 in `apps/desktop` den Befehl `npm run paket:windows-beta` ausführen. Er baut und prüft beide Pakete, signiert ausschließlich die Versionsliste und veröffentlicht nichts.
3. Beide EXE-Dateien aus `ausgabe/windows/Beta/x64` und `arm64` sowie `SHA256SUMS.txt` unter `windows-v<mitteVersion>-beta.<beta>` als Vorabversion veröffentlichen und die Downloads gegen die lokalen Prüfsummen vergleichen.
4. Erst dann `mitte-windows.json` aus dem Beta-Ordner unter der festen Vorabversion `windows-beta-aktuell` bereitstellen. Die Liste enthält beide Prozessoren. Die festen Browserlinks verwenden dieselbe signierte Liste. Das [Downloadmodul](../api/app-download.mjs) speichert die geprüften Angaben bis zu 30 Sekunden. Bei Problemen die letzte funktionierende Liste wiederherstellen und eine korrigierte, höhere Version ausliefern.

### Signierrechner wechseln

Der private Schlüssel `Mitte.Windows.Beta.1` liegt nicht exportierbar im Windows-Schlüsselspeicher des Benutzerkontos. Nur der öffentliche Schlüssel gehört ins Repository. Der Parameter `-Einrichten` von [update-sign.ps1](update-sign.ps1) dient der Ersteinrichtung ohne vorhandenen Prüfschlüssel. Er ersetzt keinen vorhandenen Schlüssel.

Vor einem Wechsel des Rechners oder des Windows-Kontos eine Übergangsversion mit dem neuen öffentlichen Schlüssel bauen. Ihre Liste noch mit dem bisherigen Schlüssel autorisieren und für ältere Installationen erreichbar halten. Die neue Fassung braucht dafür eine eigene Kanaladresse. Ohne Zugriff auf den alten Schlüssel bleibt die einmalige Neuinstallation über das vorhandene Programm.

## Weblinks ab Version 0.2.0.5

Klicke in Mail auf eine verlinkte Antwort oder im Kalender auf einen Termin. Wenn das Quellprogramm die Adresse an Windows übergibt, kann Mitte den Inhalt direkt öffnen. Die App merkt sich das Ziel auch während der Anmeldung. Bleibt ein Link im Browser, prüfe unter **Einstellungen → Apps → Apps für Websites** die Zuordnung für `mitte.de`.

Der signierte Installer enthält für [Apps für Websites](https://learn.microsoft.com/en-us/windows/apps/develop/launch/web-to-app-linking) ein kleines, separat signiertes Windows-Paket. Es registriert nur `mitte.de` und übergibt die Adresse über das vorhandene Mitte-Protokoll. Die bisherige Installation, ihr Profil und die Updates bleiben getrennt von diesem Paket. Die Testversion registriert keine Website.

Für den Bau sind das Windows SDK mit MakeAppx und der C#-Compiler von .NET Framework 4 erforderlich. Im isolierten Testkonto nach einer signierten Installation den Wert von `(Get-AppxPackage -Name Mitte.Weblinks).PackageFamilyName` für die [Website-Zuordnung](../../docs/approval.md#weblinks-für-die-desktop-apps) ablesen. Nach der Deinstallation prüfen, dass das eigene Linkpaket entfernt ist.

## Lokale Testversion

Eine kurze [Anleitung für den Test](testing.txt) liegt den Paketen bei. Auf Intel- und AMD-PCs genügt der Installer für x64. Windows auf ARM nutzt den ARM64-Installer. Der kleine Starter kann im entpackten Testordner selbst die passende Datei wählen. Er prüft deren SHA-512-Prüfsumme vor dem Start. Die Installation gilt nur für das aktuelle Windows-Konto.

Beim ersten Start zeigt Mitte die Symbolauswahl. Nach dem Abmelden und bei einer Neuinstallation ist das bisherige Symbol vorausgewählt. Erst „Auswahl übernehmen“ führt weiter. Ein Neustart oder eine Installation über die vorhandene App behält die Auswahl bei. Die Deinstallation lässt das lokale Profil mit Sitzung und Mitteilungseinstellungen bestehen.

„Mitte → Mitte vollständig zurücksetzen …“ entfernt nach Bestätigung die lokale Anmeldung und Einstellungen und stellt das Standardsymbol wieder her. Offene Änderungen können das Zurücksetzen verhindern. Konto, Nachrichten und Passkeys bleiben erhalten. Auf einem gemeinsam verwendeten Rechner vor der Deinstallation abmelden oder zurücksetzen.

Das Menü links oben und die Alt-Taste öffnen die Windows-Menüs. Strg + Komma öffnet die Symbolauswahl. Schon beim ersten Start zeigt Mitte das gewählte Motiv direkt am Fenster, in der Taskleiste und im Infobereich. Beim späteren Wechsel stellt Escape das bisherige Motiv wieder her. Erst beim Bestätigen aktualisiert Mitte die eigenen Verknüpfungen im Startmenü und auf dem Desktop. Bereits angeheftete oder vom System zwischengespeicherte Symbole können ihr vorheriges Aussehen behalten. Entfernte Verknüpfungen werden nicht erneut angelegt.

Das X blendet das Fenster in den Infobereich aus. Dort lässt es sich öffnen und beenden. Ist der Infobereich nicht verfügbar, beendet das X die App. Strg + Q beendet sie ebenfalls. Die Aufgabenleiste zeigt die Zahl der ungelesenen Nachrichten bis 9, danach „9+“. Im Infobereich steht die genaue Zahl. Die [Windows-Mitteilungen](https://www.electronjs.org/docs/latest/tutorial/notifications) nennen keine vertraulichen Inhalte und lassen sich im Menü „Mitte“ getrennt für Nachrichten und den Posteingang umschalten. Ein Klick öffnet das zugehörige Gespräch oder Ziel.

Die fünf [Motive](motifs/) verwenden die bestehende MITTE-Gestaltung. „Aussicht“ ist als freistehendes M ausgeführt. Unter 48 Pixeln wird die Wortmarke auf das Monogramm reduziert. Der [Generator](icons.cjs) erzeugt je Motiv die 15 Größen für Titelleiste, Taskleiste, Infobereich, Startmenü und Explorer nach [Microsofts Gestaltungsrichtlinien](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-design) und [Größentabelle](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-construction).

## Lokal bauen und prüfen

Im Stammverzeichnis mit Node.js ab Version 24 beginnen. Für die automatisierten Oberflächentests wird das eingebundene Website-Repository benötigt.

```sh
git submodule update --init sources/mitte.de
npm ci --ignore-scripts
npm ci --prefix apps/windows --ignore-scripts
cd apps/desktop
npm ci --ignore-scripts
node node_modules/electron/install.js
npm test
npm run test:windows-update
npm run symbole:windows
npm run test:app
npm run paket:windows
npm run test:windows-paket
```

Die Windows-Pakete lassen sich auch auf dem Mac erstellen. Die Oberfläche im Befehl `test:app` läuft auf dem jeweiligen Betriebssystem mit einem lokalen Dienst und einem fiktiven Konto. Die [Prüfung der Installer](../desktop/tests/windows-package.cjs) entpackt die Dateien, vergleicht den Programmcode und kontrolliert Prozessor, Symbole, Rechte und Integrität. Der [Windows-Test](installation-check.ps1) installiert und entfernt die App nur auf einer frischen Windows-Prüfmaschine. Erst dort lassen sich das reale Windows-Fenster und die Verknüpfungen prüfen.

Unter `apps/desktop/ausgabe/windows/Testpaket` liegen die drei EXE-Dateien und die Anleitung zusammen. Der Befehl `npm run paket:windows -- x64` bzw. `-- arm64` erstellt nur den jeweiligen vollständigen Installer. Für einen neuen Starter immer beide Pakete gemeinsam bauen.

Auf einem ausreichend großen Windows-Desktop prüft die folgende Schleife zusätzlich 100, 125, 150 und 200 Prozent Skalierung. Die App verwendet in jedem Durchlauf ein neues Testprofil. Die Prüfung erwartet nach acht Wechseln zur Symbolwahl exakt dieselbe Fensterposition und Größe.

```powershell
try {
  foreach ($faktor in '1','1.25','1.5','2') {
    $env:MITTE_TEST_SKALIERUNG = $faktor
    npm.cmd run test:app
    if ($LASTEXITCODE -ne 0) { throw "Fensterprüfung bei Faktor $faktor fehlgeschlagen" }
  }
} finally {
  Remove-Item Env:MITTE_TEST_SKALIERUNG -ErrorAction SilentlyContinue
}
```

Die Windows-Prüfung in GitHub Actions ist für [x64 und ARM64](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) eingerichtet. Sie prüft den Arbeitsstand und ab dem [Standardumfang](../../docs/staging.md#automatische-prüfung-und-testversion) alle mit `windows-vX.Y.Z.N` oder `windows-vX.Y.Z.N-beta.B` markierten Fassungen mit dem aktuellen Webdienst, jeweils eigenem Testprofil und lokaler PostgreSQL-Datenbank. Die Anmeldung verwendet einen virtuellen Passkey. Der Nachrichtentest fängt Systemmitteilungen ab und simuliert den Klick. Im vollständigen Lauf prüft sie zusätzlich beide Archive und installiert auf jeder Maschine das vom Starter gewählte Paket. Der Test vergleicht den Prozessor der installierten EXE mit dem der Maschine und prüft das Verhalten nach Update und Neuinstallation.

## Signaturen und Updates

Die lokale Testversion ist unsigniert. Der kleine Starter arbeitet mit den beigelegten Dateien. Die Windows-Updateprüfung ist deaktiviert.

Der normale Paketbau bleibt auch auf einem eingerichteten Signierrechner unsigniert. Die Windows-Signatur und der Schlüssel für die Versionsliste der Beta haben getrennte Aufgaben. Der Windows-Signaturdienst benötigt keinen Zugriff auf den Beta-Schlüssel.

### Certum mit SimplySign

Für [Standard Code Signing in the Cloud](https://shop.certum.eu/standard-code-signing-in-the-cloud.html?___store=certum_en) die [Identität bei Certum bestätigen](https://support.certum.eu/en/code-signing-required-documents/) und [SimplySign auf dem Telefon und SimplySign Desktop auf Windows einrichten](https://support.certum.eu/en/installation-of-the-simplysign-applications/). Bei einer Ausstellung auf eine Privatperson erscheint deren Name als Herausgeber. Vor einem späteren Wechsel zu einer Organisation den Übergang für die Updateprüfung planen.

Nach der Anmeldung in SimplySign Desktop im Stammverzeichnis mit PowerShell 7 ausführen.

```powershell
& .\apps\windows\certum-prepare.ps1
```

Das Skript sucht im persönlichen Windows-Speicher ein zeitlich gültiges Certum-Zertifikat für Codesignaturen mit privatem Schlüssel. Bei mehreren Treffern den gewünschten Fingerabdruck aus `certmgr.msc` mit `-Fingerabdruck` angeben. Den angezeigten Herausgeber kontrollieren. Die Auswahl gilt nur für diese PowerShell. Der Befehl erzeugt keine Pakete und löst keine Signatur aus.

Der Paketbau verwendet `MITTE_WINDOWS_ZERTIFIKAT` zur Auswahl und zur Prüfung der fertigen Dateien. Die Signatur verwendet SHA-256. Die App prüft bei Updates den Herausgeber aus `MITTE_WINDOWS_HERAUSGEBER`. Damit kann das Zertifikat unter demselben Namen erneuert werden.

### Weitere Signaturwege

Für andere Signaturwege in einer neuen PowerShell den exakten Zertifikatsnamen (CN) als `MITTE_WINDOWS_HERAUSGEBER` setzen.

- Für [Microsoft Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) die Identität des Herausgebers bestätigen, ein öffentlich vertrauenswürdiges Zertifikatsprofil einrichten und der Build-Identität das Signieren für dieses Profil erlauben. Die authentifizierte Build-Umgebung stellt `MITTE_SIGNATUR_ENDPUNKT`, `MITTE_SIGNATUR_KONTO` und `MITTE_SIGNATUR_PROFIL` bereit. Electron Builder verwendet dafür sein Azure-Signaturmodul.
- Für ein lokales Zertifikat die drei Dienstvariablen weglassen. Der Paketbau sucht den Herausgeber im Windows-Zertifikatsspeicher. Alternativ unterstützt Electron Builder `WIN_CSC_LINK` mit `WIN_CSC_KEY_PASSWORD`. Geheimnisse gehören ausschließlich in die geschützte Build-Umgebung.

### Signierte Pakete erstellen

Vor dem Bau in [package.json](package.json) die dreiteilige technische `version` (0.2.5) und die öffentliche `mitteVersion` (0.2.0.5) kontrollieren. Für jedes Update muss die technische Version steigen. In derselben PowerShell in `apps/desktop` mit `npm run paket:windows-signiert` beide Architekturen zusammen bauen. Dieser Befehl startet die Signierung. Er veröffentlicht nichts. Der Paketbau verlangt signierte Apps, Deinstallationsprogramme, beide NSIS-Installer und den Starter. Anschließend prüft er Paketinhalt, Updatekanal, Herausgeber, Signaturen und Zeitstempel von Apps, Installern und Starter. Das Ergebnis liegt unter `ausgabe/windows/Signiert/Freigabe-<Version>`.

Für die Abnahme zwei signierte Versionen in einer isolierten Prüfung verwenden. Auf x64 und ARM64 mit einem Testkonto Installation, Versionswechsel, Downloadabbruch, Wiederholung, Deinstallation und erneute Installation prüfen. Auch den Herausgeber der installierten `Uninstall Mitte.exe` prüfen. Bei minimierter App und nach Klick auf das X müssen Benachrichtigungen ohne Nachrichteninhalt eintreffen. Der Klick soll das richtige Gespräch öffnen. Die lokalen Update-Tests verwenden einen HTTP-Dienst auf 127.0.0.1 und simulieren die Zertifikatsprüfung. Sie führen keine heruntergeladene Datei aus.

## Reihenfolge für die signierte Freigabe

1. Die drei EXE-Dateien aus `windows-v<Version>` unter der gleichnamigen GitHub-Veröffentlichung bereitstellen. Der Starter kennt die SHA-512-Prüfsummen beider Installer. Er kann die passende Datei aus dem Ordner oder von dieser festen Adresse laden.
2. Beide Downloadziele prüfen. Dann die zwei geprüften Dateien `windows-x64.yml` und `windows-arm64.yml` aus `windows-aktuell` unter diesem festen Kanal bereitstellen. Sie verweisen direkt auf die signierten vollständigen Pakete der freigegebenen Version. Erst nach erfolgreichem Download und Signaturprüfung erscheint der Neustartknopf.
3. Sobald die beiden Listen in `windows-aktuell` dieselbe Fassung nennen, wechselt das Kontomenü automatisch vom Beta-Hinweis zum Starter unter `/os/download/windows`. Die bisherigen Prozessorlinks führen ab dann ebenfalls zur regulären Ausgabe. Sind die Listen uneinheitlich, ist der Windows-Download vorübergehend gesperrt. Die Dateien in der Reihenfolge aus Schritt 1 und 2 bereitstellen und alle drei Browserlinks prüfen. Bei einem Wechsel den Beta-Kanal für installierte ältere Fassungen getrennt weiterführen.
4. Für den einmaligen Wechsel von Beta 2 die beiden geprüften, bereits signierten Installer unverändert unter `windows-v0.2.0.4-beta.3` bereitstellen. Für die Beta-Liste dieselben Dateien in die jeweiligen Prozessorordner unter `ausgabe/windows/Beta` kopieren. Nur `node windows-beta-approval.cjs` in `apps/desktop` ausführen. Ein erneuter Beta-Bau würde die signierten Dateien ersetzen. Beide Downloads mit der neuen Liste vergleichen und erst danach die Liste unter `windows-beta-aktuell` freigeben. Die installierte Version wechselt mit dem Neustart auf `windows-aktuell`. Den Übergang für zurückkehrende Installationen verfügbar halten.
