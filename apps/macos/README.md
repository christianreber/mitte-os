# Mitte für macOS

Die [Desktop-App](../desktop/) öffnet den bestehenden Arbeitsbereich unter [mitte.de/os/](https://mitte.de/os/). Sie verwendet dieselbe Anmeldung mit zweitem Faktor und dieselben Zugriffsrechte. Änderungen in der installierten App sind echte Änderungen an MITTE OS.

## MITTE Video

**Videoanruf beitreten** öffnet einen Termin im [eigenen Fenster](../desktop/call-window.cjs). Mit **Anrufen** erreichst du ein Mitglied direkt aus einer Nachricht, dem Profil oder der Online-Liste. Bei einem Direktanruf ist das Mikrofon nach dem Annehmen eingeschaltet. Die Anmeldung bleibt dieselbe und du kannst im Hauptfenster weiterarbeiten. Nur die Raumseite im Anruffenster darf Kamera, Mikrofon und Bildschirm verwenden. Beim Abmelden schließt sich der Anruf.

macOS fragt beim ersten Zugriff nach der Berechtigung. Prüfe bei Bedarf in **Systemeinstellungen → Datenschutz & Sicherheit** die Freigaben für Kamera, Mikrofon und Bildschirmaufnahme. Starte Mitte danach neu, falls macOS dich dazu auffordert. Alternativ öffnet **Im Browser öffnen** in den Termindetails den Raum im Standardbrowser. Dort musst du gegebenenfalls erneut dein Konto anmelden. In älteren Versionen kopierst du den Anruflink in den Browser.

Zum Teilen öffnet sich ab macOS 15 die Auswahl des Systems. Auf älteren Systemen zeigt Mitte Bildschirme und Fenster selbst an.

Ruft dich jemand an, während Mitte im Hintergrund läuft, erscheint die Mitteilung „Eingehender Anruf“ ohne Namen. Das Symbol im Dock hüpft. Sind Mitteilungen im Menü „Mitte“ abgeschaltet, klingelt es nur im Arbeitsbereich. Der Zugriff auf Kamera und Mikrofon braucht die Berechtigungen aus [`permissions.plist`](permissions.plist) und damit ein neu signiertes Paket.

## Bedienung

Ziehe „Mitte“ aus dem geöffneten Installationspaket in „Programme“. Starte die App von dort. Beim ersten Öffnen siehst du unter der [MITTE-Wortmarke](../desktop/media/Wordmark.svg) und dem Leitsatz des Projekts fünf Dock-Symbole. Die Kontur der Wortmarke und der Farbverlauf stammen von [mitte.de](../../sources/mitte.de/website/punkte.js). Ein Klick zeigt deine Wahl sofort im Dock. „Auswahl übernehmen“ speichert sie und öffnet den Arbeitsbereich. Wenn du das Symbol später änderst, stellt „Abbrechen“ oder die Escape-Taste das gespeicherte Symbol wieder her. „Aussicht“ stellt das Standardsymbol wieder her. Deine Auswahl und die Einstellung für Mitteilungen liegen in deinem macOS-Benutzerkonto.

Nach der Bestätigung setzt Mitte über [AppKit](https://developer.apple.com/documentation/appkit/nsworkspace/seticon(_:forfile:options:)) auch das Finder-Symbol der installierten App. Dadurch bleibt die Wahl im angehefteten Dock nach dem Beenden sichtbar. Nach einem Update übernimmt Mitte die gespeicherte Wahl beim ersten Start. Dafür muss die App beschreibbar sein. Bei einer gemeinsam genutzten Installation ist das Finder-Symbol für alle Benutzer dieses Macs sichtbar.

Das [Hilfsprogramm](AppIcon.swift) setzt das Symbol am App-Ordner. Die signierten Dateien unter `Contents` bleiben unverändert. Die zusätzliche Finder-Information kann bei der strikten Paketprüfung mit `codesign --strict` beanstandet werden. Die Auslieferungspakete werden mit Standardsymbol strikt geprüft. Der Wechseltest prüft außerdem die normale Signatur mit eigenem Symbol und die strikte Prüfung nach dem Zurücksetzen.

| Aktion | Tastatur |
| --- | --- |
| Dock-Symbol ändern | ⌘, |
| Suchen | ⌘K |
| Auf Seite suchen | ⌘F (weitersuchen mit ⌘G / ⇧⌘G) |
| Start, Nachrichten, Aufgaben | ⌘1, ⌘2, ⌘3 |
| Zurück oder vorwärts | ⌘[ oder ⌘] |
| Neu laden | ⌘R |
| Fenster ausblenden, Benachrichtigungen weiter empfangen | ⌘W |
| App beenden | ⌘Q |

Der Arbeitsbereich öffnet sich mittig auf dem Bildschirm mit dem Mauszeiger. Er nutzt rund 72 Prozent der verfügbaren Breite und 86 Prozent der Höhe. Menüleiste und Dock bleiben frei. Die Symbolauswahl hat ein eigenes, kleineres Format. Beim späteren Ändern des Symbols bleiben Größe und Position des Arbeitsbereichs erhalten.

Das Fenster kommt ohne zusätzliche Titelleiste aus. Zum Verschieben kannst du eine freie Stelle am oberen Fensterrand ziehen. Die Pfeile neben den Fensterknöpfen erscheinen erst, wenn es ein Ziel gibt. Der Verlauf wird beim Übergang zwischen Anmeldung und Arbeitsbereich geleert. Unter „Hilfe“ erreichst du die öffentliche Website im Browser.

Nach dem Abmelden öffnet sich die Symbolauswahl mit deinem bisherigen Symbol. Du kannst es bestätigen oder ein anderes wählen. Erst dann erscheint die Anmeldung. Auch wenn du Mitte vorher beendest, bleibt die Auswahl beim nächsten Start offen.

Wenn du die App erneut aus dem Installationspaket in „Programme“ kopierst, siehst du die Symbolauswahl wieder. Eine noch gültige Sitzung auf diesem Mac bleibt erhalten. Automatische Updates übernehmen deine Einstellungen und die Sitzung ohne erneute Auswahl. Die [Erkennung](../desktop/profile-mac.cjs) vergleicht die lokale Dateikennung und das Erstellungsdatum von `Contents/Info.plist`. Das [Paket für Updates](../desktop/build-package.cjs) trägt an dieser Datei zusätzlich das Merkmal `de.mitte.aktualisierung` mit der Paketversion. Diese Angaben steuern nur die Einrichtung.

Über **Mitte → Mitte vollständig zurücksetzen …** kannst du die lokale Anmeldung, gespeicherte Webdaten, Einstellungen und dein eigenes App-Symbol entfernen. Nach der Bestätigung startet Mitte mit dem Standardsymbol in der Einrichtung. Offene Änderungen müssen zuerst gespeichert sein. Dein Konto, deine Nachrichten und deine Passkeys bleiben erhalten.

Das Dock zeigt die Anzahl ungelesener Nachrichten. Neue Direkt- und Gruppennachrichten lösen eine Mitteilung aus, auch wenn du gerade in einem anderen Bereich der App arbeitest. Optional kannst du im Menü „Mitte“ getrennt davon auch Mitteilungen für neue Einträge im Posteingang (Erwähnungen, Antworten, Zuweisungen und weitere Hinweise) einschalten. Beim aktiven Lesen des betreffenden Gesprächs oder Themas bleibt die App still. Beim Start zählen bereits vorhandene Einträge nicht als neue Mitteilung.

Die Mitteilungen nennen keine vertraulichen Textinhalte, sondern nur Anzahl oder Art des Hinweises. Ein Klick öffnet das zugehörige Gespräch, das Thema oder bei mehreren verschiedenen Zielen die Übersicht. Zum Empfang muss die App laufen. Unter „Systemeinstellungen → Mitteilungen → Mitte“ kannst du die Anzeige erlauben. Im Menü „Mitte“ lassen sich beide Mitteilungsarten getrennt umschalten.

Weboberfläche und Server ermitteln ungelesene Nachrichten und Posteingangs-Hinweise mit [denselben Regeln](../web/read-state.js). Im sichtbaren Fenster verwendet die App den vorhandenen Abgleich der Weboberfläche. Im Hintergrund liefert `/api/stand?posteingang=1` nur die Kontokennung, Kennungen, Arten und Ziele ungelesener Einträge sowie Versionsstände. Die bisherige Anfrage ohne diesen Parameter funktioniert für installierte ältere Versionen weiter. Ein ausgeblendetes Fenster prüft nach drei Sekunden und danach alle zehn Sekunden den Lesestand, ohne die Sitzung zu verlängern. Beim Abmelden werden der Zähler und die für Mitteilungen gemerkten Kennungen gelöscht.

Direktlinks wie `mitte://os/aufgaben` öffnen die passende Seite in der installierten App. Ab Version 0.2.0.5 kann macOS auch [Weblinks von mitte.de](../../docs/approval.md#weblinks-für-die-desktop-apps) an Mitte übergeben. Klicke zum Testen in Mail auf eine verlinkte Antwort oder im Kalender auf einen Termin. Die App merkt sich das Ziel, falls du dich zuerst anmelden musst. Das Quellprogramm und deine Browserwahl können den Link im Browser öffnen. Die Eingabe in der Adresszeile ist kein Test für die Übergabe.

## Mit Passkey anmelden

Bei **Mit Passkey anmelden** öffnet die App die Passkey-Auswahl von macOS. Aktiviere dafür den gewünschten Anbieter in den Systemeinstellungen unter **Allgemein → Automatisch ausfüllen & Passwörter**. Bei [1Password](https://support.1password.com/macos-autofill/) muss das automatische Ausfüllen für macOS eingerichtet sein. Alternativ kannst du dich mit Passwort und App-Code anmelden.

Die signierte Mac-App öffnet auf ausdrücklichen Klick den [Systemdialog](Passkey.m) für `mitte.de`. Für Passwortmanager und Sicherheitsschlüssel fordert sie die [Benutzerbestätigung bei Apple](https://developer.apple.com/documentation/authenticationservices/asauthorizationpublickeycredentialassertionrequest/userverificationpreference) ausdrücklich an. [Electron 45.8.2 reicht diese Anforderung nicht zuverlässig weiter](https://github.com/electron/electron/issues/56080). Sobald eine Electron-Version die Bestätigung nachweislich verlangt, kann dieser Zwischenschritt entfallen.

Die [bestehende Passkey-Anmeldung](../../docs/passkeys.md) prüft den Nachweis weiterhin auf dem Server. Abbruch, Seitenwechsel oder ein ausgeblendetes Fenster beenden die Auswahl. Nach spätestens 90 Sekunden gibt die App den Knopf für einen neuen Versuch frei. Das Anlegen von Passkeys läuft weiterhin über die Weboberfläche.

### Zuordnung zwischen App und Domain

Die Apple-Kennung `de.mitte.os` braucht die [Berechtigung für zugeordnete Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains). Für ein Installationspaket außerhalb des App Store ist ein [Developer-ID-Profil](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/) mit dieser Berechtigung erforderlich. Xcode legt es beim Export mit automatischer Signierung ab. Der Paketbau sucht es im Profilordner von Xcode. Mit `MITTE_MAC_PROFIL` kannst du stattdessen den absoluten Pfad zu einer passenden Datei mit der Endung `.provisionprofile` setzen. Profile bleiben außerhalb des Repositorys.

Nur das Hauptprogramm erhält die Kennungen aus dem Profil und die Berechtigungen `webcredentials:mitte.de` für Passkeys und `applinks:mitte.de` für Weblinks. Die Hilfsprogramme behalten ihre bisherigen Rechte. Der Paketbau prüft die Signatur und das eingebettete Profil. Das Profil für die Beglaubigung mit `notarytool` ist davon unabhängig.

Die [öffentliche Apple-Zuordnung](https://mitte.de/.well-known/apple-app-site-association) wird vom Cloudflare Worker `mitte-mac-zuordnung` aus [association.mjs](association.mjs) ausgeliefert. Die Textvariable `MITTE_MAC_KENNUNG` enthält den öffentlichen Wert von `com.apple.application-identifier` aus der signierten App. Bei einer Änderung der Kennung auch die Zuordnung anpassen und die bisherige App weiter berücksichtigen. Vor der Veröffentlichung die Zuordnung auf mitte.de und im Apple-Zwischenspeicher mit `node tests/passkey-domain.cjs` im Ordner `apps/desktop` prüfen.

### Prüfen

Der [Test in Electron](../desktop/tests/passkey.cjs) prüft in `npm run test:kompatibilitaet` die Aktivierung von macOS und anschließend mit einem virtuellen Gerät Registrierung, Abbruch, erneute Auswahl und Anmeldung per Eingabetaste. Alle Konten und Sitzungen sind lokal. Der Test greift auf keinen persönlichen Passkey zu.

Im Verzeichnis `apps/desktop` nach dem Paketbau `npm run test:passkey-domain -- arm64` und `npm run test:passkey-domain -- x64` ausführen. Das prüft die öffentliche Datei auf mitte.de und die Kopie bei Apple gegen die Signatur des jeweiligen Pakets. Apple kann eine ältere Antwort noch zwischenspeichern. Vor einer Freigabe mit einem Testkonto die echte Systemauswahl, 1Password und den Abbruch auf einem Mac prüfen.

## Updates

Der Paketbau für v0.2.0.5 verwendet für [macOS](https://developer.apple.com/documentation/bundleresources/information-property-list/cfbundleshortversionstring) die dreiteilige Versionsnummer `0.2.5`. Diese Nummer vergleicht der Updater. Der öffentliche Name steht unter `mitteVersion` und erscheint in „Über Mitte“, bei GitHub und in den Dateinamen.

Für den Wechsel von einer lokalen „MITTE OS“-Vorabversion auf „Mitte“ v0.2 (0.2.0) die bisherige App beenden und die neue Fassung aus dem DMG installieren. Die Vorabversionen 0.2.1 und 0.2.2 haben höhere Versionsnummern und erhalten diesen Wechsel deshalb nicht als automatisches Update. Mitte verwendet das vorhandene Profil weiter, sofern noch kein neues eingerichtet wurde.

Die installierte App sucht kurz nach dem Start und anschließend etwa alle 120 Minuten nach Updates. Beim Aufwachen prüft sie sofort im Hintergrund. Mehrere automatische Prüfungen innerhalb von 30 Sekunden fasst sie zusammen. Laufende Downloads und bereitstehende Updates bleiben unberührt. „Mitte → Nach Updates suchen …“ startet die Prüfung sofort. Fehler bei der manuellen Suche erscheinen rechts oben im Fenster. Die automatische Suche bleibt im Hintergrund.

Erst nach erfolgreichem Download und Prüfung erscheint rechts oben der blaue Knopf **Neu starten**. Ein Klick installiert die neue Version und öffnet die App erneut. Solange die Weboberfläche wegen laufender oder fehlgeschlagener Speichervorgänge das Schließen verhindert, bleibt die App offen. Noch nicht abgeschickte Formulare und lokale Entwürfe sollten vor dem Neustart abgeschlossen werden. Ein vorbereitetes Update kann auch beim normalen Beenden installiert werden. Grundlage ist der [native Update-Dienst von Electron](https://www.electronjs.org/docs/latest/api/auto-updater).

Der [Hauptprozess](../desktop/main.cjs) trennt die lokale Symbolwahl und den Update-Knopf vom online geladenen Arbeitsbereich. Die Weboberfläche erhält keine Steuerung des Update-Dienstes und keinen Zugriff auf Node.js. Die Sitzung wird im eigenen Browserprofil der App aufbewahrt. Die App legt keine Passwortdatei an. Der [Sicherheitsleitfaden von Electron](https://www.electronjs.org/docs/latest/tutorial/security) erläutert die Trennung von Webinhalten und nativen Funktionen.

## Entwickeln und prüfen

Vorausgesetzt werden ein Mac, Node.js ab Version 24, das eingebundene Website-Repository und für den vollständigen Abgleich PostgreSQL 17 mit `initdb` und `pg_ctl` im Suchpfad. Im Stammverzeichnis des Projekts beginnen.

```sh
npm ci --ignore-scripts
cd apps/desktop
npm ci --ignore-scripts
./node_modules/.bin/install-electron
npm run test:kompatibilitaet
```

Der [Kompatibilitätstest](../desktop/tests/compatibility.sh) startet eine lokale Datenbank und den nächsten Stand von Web und Server. Für jeden Versionsstand mit der Git-Markierung `mac-vX.Y.Z` oder `mac-vX.Y.Z.N` führt er die damaligen App-Quellen mit der zugehörigen Electron-Version gegen diesen lokalen Dienst aus. Alle Testkonten und Sitzungen sind isoliert. Die Prüfung umfasst Anmeldung mit zweitem Faktor, erneutes Öffnen, Symbolwahl, Direktlinks, Verlauf, Nachrichtenzähler, Mitteilungen, Abmeldung, Netzverlust und Neustart. Der Test fängt die Mitteilung vor der Anzeige durch macOS ab und simuliert den Klick. Die [automatische Prüfung](../../.github/workflows/checks.yml) läuft auf je einem Mac mit Apple-Chip und einem Intel-Mac. Bei [kleinen Änderungen](../../docs/staging.md#automatische-prüfung-und-testversion) genügt vor Staging der aktuelle Stand.

- `npm test` prüft Adressregeln, Nachrichten und Update-Zustände.
- `npm run test:app` prüft ohne PostgreSQL die Oberfläche mit einer lokalen Datenbank im Arbeitsspeicher.
- `npm run test:paket -- arm64` und `npm run test:paket -- x64` öffnen die fertigen Pakete schreibgeschützt. Die Prüfung umfasst die Signaturen, die Update-Prüfsumme, die Prozessorarchitektur, beide Symbole, die Verknüpfung zum Programme-Ordner, den Hintergrund und die Positionen im Finder.
- `npm run test:wechsel` erstellt zwei signierte Test-Apps mit eigener Kennung und prüft den tatsächlichen Wechsel über einen lokalen Dienst. Der Test kontrolliert nach dem Neustart das Finder-Symbol, die Mitteilungseinstellung und eine lokale Testsitzung. Dafür wird eine gültige Developer ID Application benötigt.
- `npm start` öffnet standardmäßig den echten Dienst. Für die lokale Entwicklung kann `MITTE_TEST_ORT` eine Adresse wie `http://127.0.0.1:4321` vorgeben. Installationspakete ignorieren diese Einstellung.

## Pakete und Veröffentlichung

Im Verzeichnis `apps/desktop` erstellt `npm run paket -- arm64` die Fassung für Apple Silicon und `npm run paket -- x64` die Intel-Fassung. Für den Paketbau werden Xcode, Google Chrome und eine Developer ID Application im Schlüsselbund verwendet. Der Paketbau erzeugt den [Hintergrund](Installation.html) für normale und hochauflösende Bildschirme. Das [Laufwerkssymbol](disk.svg) verwendet das Monogramm „Aussicht“. Beide Befehle erzeugen unter `ausgabe/<Architektur>/` eine signierte App, ein signiertes DMG zum Installieren, ein ZIP für Updates und eine JSON-Datei mit Versionsnummer, Dateigröße und SHA-256-Prüfsumme. Sie laden die Pakete nirgends hoch.

Für die Verteilung außerhalb des App Store werden beide Fassungen [von Apple geprüft](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow). Erst mit der ausdrücklichen Option `--apple-pruefung PROFILNAME` nach der Architektur sendet der Paketbau App und DMG an Apple und heftet die Prüfbestätigung an. Der Profilname verweist auf einen vorhandenen Eintrag für `notarytool` im Schlüsselbund. Das ZIP und seine Prüfsumme werden nach dem Anheften neu erstellt.

### Freigabe und Aktualisierungen

1. Die technische Version in `apps/desktop/package.json` und der zugehörigen Sperrdatei gemeinsam erhöhen. Den öffentlichen Namen unter `mitteVersion` eintragen. Im Wechseltest die bisherige technische Version als Ausgangsversion verwenden. Alle Tests ausführen und die geprüften App-Quellen mit `mac-v` gefolgt vom öffentlichen Namen markieren.
2. Beide Pakete für die Verteilung mit derselben Signaturidentität wie die installierte Version erstellen. Die Installation und den Wechsel auf beiden Prozessorfamilien prüfen.
3. DMG und ZIP für beide Architekturen unter der jeweiligen GitHub-Veröffentlichung bereitstellen. Die Dateinamen aus dem Paketbau beibehalten.
4. Erst wenn die Downloads erreichbar sind, die Dateien `mitte-mac-arm64.json` und `mitte-mac-x64.json` unter der festen GitHub-Veröffentlichung `mac-aktuell` austauschen. Das [Dateiformat von Squirrel.Mac](https://github.com/Squirrel/Squirrel.Mac#update-file-json-format) verweist auf die versionsgebundenen ZIP-Dateien. Die App verwendet nur neuere Versionen. Eine Korrektur erhält deshalb eine höhere Versionsnummer.

Die Veröffentlichung ist vom lokalen Paketbau getrennt. Vor der Freigabe im Web beide Downloads ohne Anmeldung abrufen und ihre Prüfsummen mit den geprüften Paketen vergleichen.

Die festen Browserlinks für [Apple Silicon](https://mitte.de/os/download/mac-arm64) und [Intel](https://mitte.de/os/download/mac-x64) verwenden ebenfalls `mac-aktuell`. Das [Downloadmodul](../api/app-download.mjs) leitet aus dem freigegebenen ZIP die Adresse des zugehörigen DMG ab. Nach dem Wechsel beider Listen bis zu 30 Sekunden warten und beide Downloads im Browser prüfen. Änderungen am Webcode sind dafür nicht erforderlich.
