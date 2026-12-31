# MITTE OS auf dem iPhone

Die native SwiftUI-App für Mitglieder ab iOS 18 verwendet eine helle Oberfläche, fünf wählbare App-Symbole und ab iOS 26 die Systemleiste mit Liquid Glass. Das Standardsymbol ist **Gipfel mit Schrift**. Unter **Einstellungen → App-Symbol** stehen auch Aussicht, Abendrot, Lichtkante und Gipfel zur Wahl.

**Release 1.0.0, Projektbuild 6** verwendet ausschließlich `https://mitte.de` mit `MITTE_NETZ=JA`. Die App enthält keine Testdaten und akzeptiert keinen anderen Server. **Bei MITTE anmelden** öffnet nach der Versionsprüfung den privaten Systemdialog im aktuellen Fenster. Schließt er sich vorzeitig, erscheint ein Hinweis. **Erneut anmelden** startet einen eigenen Versuch. Nach der Gerätefreigabe prüft die App den Zugang zum Arbeitsbereich. Gespeicherte Sitzungen prüft sie beim Start erneut. Bei fehlender Verbindung bleiben die Inhalte während der Anmeldeprüfung gesperrt. **Abmelden** entfernt auch lokale Entwürfe.

**Einwilligung im Web (Entwurf MIT-154).** Die Gerätefreigabe bleibt unabhängig von der [persönlichen Einwilligung](../../dokumentation/iphone-daten.md). Fehlt die aktuelle Einwilligung oder wurde sie widerrufen, sperrt die App den Arbeitsbereich bei der nächsten Antwort mit `412 CONSENT_REQUIRED`. Bereits geladene Inhalte werden ausgeblendet. In MITTE OS im Browser kannst du die Einwilligung erteilen oder unter **Sicherheit** widerrufen. Auf dem iPhone bleiben **Erneut prüfen** und **Abmelden** verfügbar. Bei der Rückkehr aus dem Hintergrund prüft die App den Zugang erneut.

## Companion für unterwegs · Build 6

**Start** bündelt den Posteingang, den nächsten Termin, offene Abstimmungen und Zugänge zu Vorstellungen und Aufzeichnungen. **Nachrichten**, **Diskussionen** und **Aufgaben** sind die drei weiteren Hauptbereiche. Die Aufgaben öffnen sich mit dem Filter „Meine“. Das Profilbild öffnet das Menü. Auf breiten Bildschirmen steht die Leiste links und macht dem Detail Platz, sobald du einen Eintrag auswählst. Über die Suche erreichst du unter anderem Mitglieder und Projekte.

- Im Chat direkt antworten. Das Plus öffnet den Editor für Anhänge und Umfragen. Mit einer externen Tastatur sendet ⌘↩ die kurze Nachricht. Textentwürfe liegen kontogebunden mit vollständigem iOS-Dateischutz auf diesem Gerät und sind von Backups ausgeschlossen. Beim Abmelden werden sie entfernt. Anhänge müssen nach einem Neustart neu ausgewählt werden.
- Unter **Vorstellungen** Beiträge lesen, antworten und sich selbst vorstellen. **Termine und Aufzeichnungen** führt zu Video-Terminen und bereits verfügbaren Aufnahmen. Der Player lädt jeweils höchstens 2 MiB über die angemeldete Verbindung. Bei einem Sprung im Film prüft der Dienst die Berechtigung erneut.
- Nur die Verwaltung sieht **Bewerbungen**. Eine Zusage bleibt intern. Vor dem endgültigen Versand siehst du die Zieladresse und die E-Mail. Die Einladung ermöglicht die Registrierung.
- Bei älteren Diensten führen Bewerbungen, Vorstellungen und Aufnahmen zur angemeldeten Website. Dort kann eine eigene Anmeldung nötig sein. Die App fragt ältere Dienste im Vordergrund regelmäßig ab. Der neue Dienst meldet Änderungen über eine wartende Anfrage. Das ist keine Offline-Replikation.
- Push ist für diese Signierung abgeschaltet. Die Voraussetzungen für die spätere Aktivierung stehen im [Betriebsabschnitt](../../dokumentation/iphone-daten.md#push-mitteilungen). Der interne App-Test löst weder eine Datenbankumstellung noch eine Veröffentlichung des Dienstes aus.

## Änderungen in Build 5

Diskussionen, Aufgaben, Suchergebnisse und Termine laden beim Erreichen des Listenendes automatisch nach. Bei einem Fehler kannst du es an Ort und Stelle erneut versuchen. Der Posteingang gruppiert Hinweise zum selben Thema. Die optionalen Angaben für Titel und Antwortzahlen benötigen den erweiterten Mobilzugang. Beim bisherigen Dienst nutzt die App die Daten der Startseite. Ein kurzer App-Wechsel unterbricht die Anmeldung nicht. Der App-Umschalter verdeckt private Inhalte und die App prüft die Sitzung nach der Rückkehr aus dem Hintergrund.

## Lokal prüfen

1. `Mitte.xcodeproj` mit Xcode 27.2 auf dem Mac öffnen. Das Scheme heißt **Mitte**. Swift Package Manager benötigt für den ersten Abruf des LiveKit-SDK 2.21.0 und seiner Abhängigkeiten Internetzugang.
2. Einen iPhone-Simulator wählen. In Debug ist `MITTE_NETZ=NEIN` voreingestellt. Die Anmeldung bleibt deaktiviert. Einstellungen und Symbolvorschau sind zugänglich.
3. **Product → Test** prüft unter anderem Rücksprung, Sitzungsentzug, Pflichtupdate und Wiederholung mit simulierten Antworten im Testziel. Die UI-Tests starten mit `-OhneNetz` und prüfen den Einstieg, die Symbolauswahl und große Schrift.

Die [Ablauftests](MitteUITests/AblaufTests.swift) übergeben ihre erfundenen Antworten im Debug-Simulator direkt an die [Simulatorverbindung](Mitte/Simulatorverbindung.swift). Die Verbindung benötigt `MITTE_NETZ=NEIN` und `-OhneNetz`. Sie nutzt weder Browser noch Schlüsselbund oder Netzwerk. Der Test durchläuft den Einstieg nach abgebrochener Anmeldung, Aufgabenstatus, Kommentarentwurf, Nachrichtenhinweis, Diskussionen, Suche, Hintergrundwechsel, Geräteliste, Abmeldung und Pflichtupdate. Ein Schreibvorgang muss die erwarteten Felder und einen Wiederholungsschlüssel enthalten. Das Release-Archiv wird auf die Abwesenheit des Schalters geprüft. Die echte Systemanmeldung bleibt ein Test auf einem signierten Gerät.

Im Hauptverzeichnis lassen sich die Prüfungen auch einzeln starten. Den Simulatornamen durch ein vorhandenes Gerät ersetzen.

```sh
node --test tests/ios-vertrag.test.mjs tests/iphone-pruefdienst.test.mjs
xcrun simctl list devices available
xcodebuild -project apps/ios/Mitte.xcodeproj -scheme Mitte \
  -destination 'platform=iOS Simulator,name=iPhone Duo,OS=27.2' \
  -configuration Debug -parallel-testing-enabled NO MITTE_NETZ=NEIN test
```

Der [Workflow](../../.github/workflows/iphone.yml) verwendet Xcode 27.2 und verlangt den iPhone-Duo-Simulator mit iOS 27.2. Er vergleicht die Fläche des App-Fensters im Hoch- und Querformat mit der Bildschirmfläche. Für das [Vollbild auf dem Duo](https://developer.apple.com/iphone-duo/prepare/) muss das Release-Archiv mit dem iOS-SDK 27.1 oder neuer gebaut sein. Die Mindestversion bleibt iOS 18. Die Prüfung veröffentlicht nichts.

Die [OpenAPI-Datei](../../dokumentation/api/ios-v1.yaml) verwendet die JSON-Schreibweise von YAML 1.2. Nach Änderungen erzeugt `node apps/ios/werkzeuge/client.mjs` den Swift-Anfragecode neu. Mit `--pruefen` wird nur verglichen. Pfade, Methoden, Anmeldung, Nutzdatenpflicht und Wiederholungsschlüssel werden generiert. Für die fachlichen Inhalte verwenden die Ansichten einen gemeinsamen JSON-Typ. Der Server validiert jedes Kommando.

## Aufbau und Prüfumfang

| Paket | Einstieg zum Prüfen |
| --- | --- |
| 01 | [Vertrag](../../dokumentation/api/ios-v1.yaml), [Generator](werkzeuge/client.mjs), [Vertragstests](../../tests/ios-vertrag.test.mjs) |
| 02 | [App und Tabs](Mitte/MitteApp.swift), [Seitenmenü](Mitte/Seitenmenue.swift), [Dienstziel](Mitte/Dienstziel.swift), [Unit-Tests](MitteTests/), [UI-Tests](MitteUITests/) |
| 03 | [Mindestbuild und gesperrte Sitzung](Mitte/MitteModell.swift), [Serverprüfung](../staging/mobil.mjs) |
| 04 | [Weiterleitung](../staging/weiterleitung.mjs), [Apple-Zuordnung](../macos/zuordnung.mjs), [Test beider Weiterleitungen](../../tests/iphone-weiterleitung.mjs) und eigener Änderungssatz in mitte.de |
| 05 | [Systemanmeldung und Keychain](Mitte/Anmeldung.swift), [Verbindung](Mitte/Verbindung.swift), [Sitzungsdienst](../staging/mobil-zugang.mjs) |
| 06 | [Start und Hinweise](Mitte/Bereiche/Startseite.swift), [Lesezugriffe](../staging/mobil-lesen.mjs) |
| 07 | [Aufgaben](Mitte/Bereiche/Aufgaben.swift), [Schreiben und Wiederholungen](../staging/mobil-schreiben.mjs) |
| 08 | [Browser und App-Protokoll](../../tests/iphone-browser.mjs), [Rückfalltest](../../tests/iphone-rueckfall.mjs), [privater Prüfdienst](../staging/iphone-pruefdienst.mjs) |
| 09 | [Diskussionen](Mitte/Bereiche/Diskussionen.swift), [Editor](Mitte/Bereiche/Editor.swift), [Medien](Mitte/Bereiche/Medien.swift) |
| 10 | [Aufgaben, Roadmap und Mithelfen](Mitte/Bereiche/Aufgaben.swift), [Suche](Mitte/Bereiche/Verzeichnis.swift) |
| 11 | [Nachrichten](Mitte/Bereiche/Nachrichten.swift), [Mitglieder und Verzeichnisse](Mitte/Bereiche/Verzeichnis.swift) |
| 12 | [Termine und Kalender](Mitte/Bereiche/Termine.swift), [Abstimmungen](Mitte/Bereiche/Diskussionen.swift), [Video](Mitte/Bereiche/Video.swift), Projekte, Teams, Entscheidungen und Dokumentation im Verzeichnis |

## Voraussetzungen für eine Anmeldung

- Der [Mobilzugang](../../dokumentation/iphone-zugang.md) braucht die freigegebenen Migrationen 011 und 012, den Dienst mit `MITTE_IOS`, die Weiterleitung der Website und die Apple-Zuordnung für `mitte.de`. Der bisherige Webzugang allein genügt nicht.
- Die Bundle-ID lautet `de.mitte.os.iphone`, die App-Store-ID `6853816223`. Im Apple-Team Associated Domains aktivieren. Am signierten Build `applinks:mitte.de` und `webcredentials:mitte.de` sowie den HTTPS-Rücksprung auf dem Gerät prüfen.
- Der [private Prüfdienst](../../dokumentation/iphone-pruefdienst.md) dient isolierten API-Tests. Der Release-Build kann ihn nicht auswählen. Auch Staging enthält echte Daten.

## Interner TestFlight-Build

Der [iPhone-Workflow](../../.github/workflows/iphone.yml) prüft Simulator und unsigniertes Release-Archiv ohne Upload. Lokal prüft `python3 apps/ios/werkzeuge/testflight.py pruefen` unter anderem Kennung, Buildnummer, Ziel, Symbole, Darstellung und das Fehlen der früheren Testdateien.

Auch die [geschützte TestFlight-Steuerung](https://github.com/christianreber/mitte-os/tree/testflight-steuerung) benötigt Xcode 27.2 und die freigegebene Prüfsumme des iPhone-Workflows. Beim Export aus einem unsignierten Archiv müssen beide Domainrechte vor der automatischen Signierung hinterlegt und geprüft werden. Vor einer gesonderten Uploadfreigabe den geprüften Commit, Signierungsrechte, Exportangaben und die automatische Verteilung an interne Gruppen prüfen.

Das [Uploadwerkzeug](werkzeuge/testflight.py) verwendet für `hochladen` die Variablen `APPLE_TEAM_ID`, `APPLE_BUNDLE_ID` und automatische Signierung. Lokal kann Xcode das eingerichtete Teamkonto verwenden. In CI sind zusätzlich `ASC_KEY_ID`, `ASC_ISSUER_ID` und das Geheimnis `ASC_PRIVATE_KEY` nötig. Vor dem lokalen Export prüft das Werkzeug die signierte App-Kennung und die beiden Domainrechte. Der Export ist auf interne Tests begrenzt. Xcode darf die Buildnummer ändern. Nach der Verarbeitung die tatsächliche Nummer in App Store Connect mit der Serverregel abgleichen. Backendfreigabe, TestFlight-Verteilung und App-Store-Veröffentlichung erfolgen getrennt.

### Exportangabe für TestFlight

Für MITTE OS 1.0.0 (3) hat der Inhaber die Exportfrage in App Store Connect beantwortet. Die [Statusabfrage](https://github.com/christianreber/mitte-os/actions/runs/52840574368) bestätigt `usesNonExemptEncryption=false`. Ab Projektbuild 4 enthält die [Info.plist](Info.plist) die entsprechende [Apple-Angabe](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption) als `ITSAppUsesNonExemptEncryption` mit `<false/>`. Die Angabe umfasst auch ausgenommene Verschlüsselung. HTTPS, Schlüsselbund und die Verschlüsselung von Videoanrufen bleiben aktiv.

Die App verwendet Apple-Systemfunktionen für Anmeldung und Schlüsselbund sowie CryptoKit für PKCE und Wiederholungsprüfungen. [LiveKit 2.21.0](https://github.com/livekit/client-sdk-swift/blob/2.21.0/Package.swift) bindet WebRTC 150.7871.10 und LiveKitFFI 0.13.4 ein. Die App aktiviert keine optionale Ende-zu-Ende-Verschlüsselung für Anrufe. Bei Änderungen der Verschlüsselung, der Pakete oder der Vertriebsgebiete die Einstufung erneut prüfen. Der [Vertragstest](../../tests/ios-vertrag.test.mjs) erkennt Änderungen an den direkten Swift-Paketen.

Der lokale Archivtest und die getrennte TestFlight-Steuerung prüfen die Angabe am fertigen Archiv. Fehlt der Wert, stimmt sein Typ nicht oder liegt ein zusätzlicher Exportcode vor, endet der Vorgang vor dem Upload. Bei einer neuen Einstufung zuerst die Angaben mit Apple klären und dann die App und beide Prüfungen gemeinsam anpassen.

## Noch auf Geräten und vor Veröffentlichung prüfen

- Auf dem iPhone Duo das äußere und das aufgeklappte Display prüfen. Der Hintergrund soll bis zum Rand reichen und die Einstellungen müssen erreichbar bleiben. Während einer Anmeldung das Gerät aufklappen, die Anmeldung abbrechen und mit **Erneut anmelden** abschließen.
- Auf kleinen und großen iPhones VoiceOver, Schriftgröße, Zurückgeste, Sichtschutz im App-Umschalter, Passkey, zweiten Faktor, Schlüsselbund, Entzug im Web und Verbindungsabbruch prüfen.
- LiveKit mit zwei Geräten prüfen, einschließlich Kamera, Ton, Aufnahmehinweis, unberechtigtem Beitritt und Wechsel in den Hintergrund. Anrufe werden nur im aktiven Arbeitsbereich signalisiert.
- Vor externer Verteilung Datenflüsse, Datenschutzangaben, Melden und Blockieren, Kontolöschung, Berechtigungstexte und Apple-Prüfkonto abnehmen. Die übrige Verwaltung, Einwilligung zu politischen Meinungen und MCP-Verbindungen verbleiben im Web.
