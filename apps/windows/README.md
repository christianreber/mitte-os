# Mitte für Windows

Die App verwendet den [gemeinsamen Electron-Code](../desktop/) und lädt [mitte.de/os/](https://mitte.de/os/). Die installierte Version arbeitet mit echten Daten. Anmeldung, geschützte Entwürfe, Verlauf, Benachrichtigungen und Lesestand verwenden dieselben Abläufe wie auf dem Mac.

## Testversion

Eine kurze [Anleitung für den Test](Testen.txt) liegt den Paketen bei. Auf Intel- und AMD-PCs genügt der Installer für x64. Windows auf ARM nutzt den ARM64-Installer. Der kleine Starter kann im entpackten Testordner selbst die passende Datei wählen. Er prüft deren SHA-512-Prüfsumme vor dem Start. Die Installation gilt nur für das aktuelle Windows-Konto.

Das Menü links oben und die Alt-Taste öffnen die Windows-Menüs. Strg + Komma öffnet die Symbolauswahl. Ein Klick zeigt eine Vorschau, Escape verwirft sie. Beim Bestätigen aktualisiert Mitte die eigenen Verknüpfungen im Startmenü und auf dem Desktop. Bereits angeheftete oder vom System zwischengespeicherte Symbole können ihr vorheriges Aussehen behalten. Entfernte Verknüpfungen werden nicht erneut angelegt.

Das X blendet das Fenster in den Infobereich aus. Dort lässt es sich öffnen und beenden. Ist der Infobereich nicht verfügbar, beendet das X die App. Strg + Q beendet sie ebenfalls. Die Aufgabenleiste zeigt die Zahl der ungelesenen Nachrichten bis 9, danach „9+“. Im Infobereich steht die genaue Zahl. Die [Windows-Mitteilungen](https://www.electronjs.org/docs/latest/tutorial/notifications) nennen keine vertraulichen Inhalte. Ein Klick öffnet das zugehörige Gespräch.

Die fünf [Motive](motive/) verwenden die bestehende MITTE-Gestaltung. „Aussicht“ ist als freistehendes M ausgeführt. Unter 48 Pixeln wird die Wortmarke auf das Monogramm reduziert. Der [Generator](symbole.cjs) erzeugt je Motiv die 15 Größen für Titelleiste, Taskleiste, Infobereich, Startmenü und Explorer nach [Microsofts Gestaltungsrichtlinien](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-design) und [Größentabelle](https://learn.microsoft.com/en-us/windows/apps/design/iconography/app-icon-construction).

## Lokal bauen und prüfen

Im Stammverzeichnis mit Node.js ab Version 24 beginnen. Für die automatisierten Oberflächentests wird das eingebundene Website-Repository benötigt.

```sh
git submodule update --init quellen/mitte.de
npm ci --ignore-scripts
npm ci --prefix apps/windows --ignore-scripts
cd apps/desktop
npm ci --ignore-scripts
node node_modules/electron/install.js
npm test
npm run symbole:windows
npm run test:app
npm run paket:windows
npm run test:windows-paket
```

Die Windows-Pakete lassen sich auch auf dem Mac erstellen. Die Oberfläche im Befehl `test:app` läuft auf dem jeweiligen Betriebssystem mit einem lokalen Dienst und einem fiktiven Konto. Die [Prüfung der Installer](../desktop/tests/windows-paket.cjs) entpackt die Dateien, vergleicht den Programmcode und kontrolliert Prozessor, Symbole, Rechte und Integrität. Der [Windows-Test](installation-pruefen.ps1) installiert und entfernt die App nur auf einer frischen Windows-Prüfmaschine. Erst dort lassen sich das reale Windows-Fenster und die Verknüpfungen prüfen.

Unter `apps/desktop/ausgabe/windows/Testpaket` liegen die drei EXE-Dateien und die Anleitung zusammen. Der Befehl `npm run paket:windows -- x64` bzw. `-- arm64` erstellt nur den jeweiligen vollständigen Installer. Für einen neuen Starter immer beide Pakete gemeinsam bauen.

## Signaturen und Updates

Die lokale Testversion ist unsigniert. Der kleine Starter arbeitet mit den beigelegten Dateien. Die Windows-Updateprüfung ist deaktiviert.

Für signierte Pakete sind ein passendes Windows-Zertifikat in der Build-Umgebung und der Herausgebername in `MITTE_WINDOWS_HERAUSGEBER` vorgesehen. Der Paketbau verlangt dann die Signatur von App, Deinstallation, beiden [NSIS-Installern](https://www.electron.build/docs/nsis/) und Starter. In dieser Variante kann der Starter fehlende Pakete von der versionsgebundenen GitHub-Veröffentlichung `windows-v<Version>` herunterladen. Die Prüfsummen sind fest eingebaut.

Für automatische Updates nutzt die App den getrennten Kanal `windows-aktuell` mit `windows-x64.yml` und `windows-arm64.yml` sowie den zugehörigen signierten Installern. Die App prüft die Signatur des Herausgebers. Erst nach erfolgreichem Download erscheint der blaue Neustartknopf. Vor einer Veröffentlichung sind beide Prozessorvarianten, der signierte Versionswechsel, ein abgebrochener Download, Benachrichtigungen bei minimiertem Fenster und die Deinstallation auf Windows zu prüfen. Der Paketbau lädt selbst nichts hoch.
