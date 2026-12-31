# MITTE OS intern über TestFlight

Dieser Zweig steuert ausschließlich die [iPhone-App MITTE OS](https://appstoreconnect.apple.com/apps/6853816223/distribution/info) mit der Kennung `de.mitte.os.iphone`. Der App-Code kommt aus [ios-app](https://github.com/christianreber/mitte-os/tree/ios-app). Die bisherigen Upload- und Einladungs-Tags haben keinen Zugang zur geschützten Umgebung mehr. Für interne Aufträge gilt diese Anleitung anstelle des alten Tag-Verfahrens in der iPhone-Anleitung.

## Aufträge für Cloud-Codex

Nur im Auftrag des Inhabers mit dessen GitHub-Identität arbeiten. Keine Zugangsdaten in den Cloud-Arbeitsbereich kopieren. Die folgenden Befehle in einem eigenen Arbeitsordner ausführen.

```sh
git clone --branch testflight-steuerung --single-branch --no-tags https://github.com/christianreber/mitte-os.git mitte-testflight
cd mitte-testflight
python3 -B auftrag.py status
```

Ohne `--senden` erscheint nur eine Vorschau. Mit `--senden` setzt [auftrag.py](auftrag.py) einen einzelnen leichten Git-Tag auf den aktuellen Stand der Steuerung. Der Tag enthält den Auftrag und eine Zufallskennung. Niemals einen fremden Commit direkt markieren. Keine Adressen, Klarnamen oder Zugangsdaten in Aufträge schreiben. Gruppenkürzel sind öffentlich.

| Beispiel | Wirkung |
| --- | --- |
| `python3 -B auftrag.py status --senden` | Liest bis zu 20 aktuelle interne iOS-Builds, Exportstatus und Gruppengrößen. |
| `python3 -B auftrag.py bauen --senden` | Baut ausschließlich die geprüfte Spitze von `ios-app` mit Anmeldung auf mitte.de. Signiert und lädt sie intern hoch. |
| `python3 -B auftrag.py gruppe-kern --senden` | Legt die Gruppe „MITTE OS intern kern“ ohne automatische Verteilung an oder prüft sie. |
| `python3 -B auftrag.py zuordnen-kern-1.0.0-2 --senden` | Ordnet nach Apple-Freigabe genau Version 1.0.0, Build 2 der Gruppe zu. Bereits aufgenommene Personen erhalten Zugriff. |
| `python3 -B auftrag.py einladen-kern-inhaber --senden` | Nimmt den Apple-Team-Inhaber in diese Gruppe auf. Apple kann dabei die Einladung versenden. |
| `python3 -B auftrag.py entfernen-kern-inhaber --senden` | Entfernt ausschließlich die Mitgliedschaft in dieser Testgruppe. |

Für weitere bereits berechtigte Teammitglieder kann statt `inhaber` der SHA-256-Prüfwert der genauen Apple-Ressourcen-ID des Benutzers stehen, als 64 kleine Hexadezimalzeichen. Die Ressourcen-ID ist die `id` des Kontos in Apples [Benutzerliste](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-users). Kein Hash einer E-Mail-Adresse. Eine Auswahl ist nur zulässig, wenn das Teamkonto bereits Zugriff auf diese App und eine für interne Tests geeignete Rolle hat. Der Ablauf legt weder Apple-Teamkonten noch externe Gruppen an. Bei mehrdeutiger Zuordnung oder unvollständiger Liste bricht er ab.

### Ablauf und Wiederholung

1. Einen Auftrag nach dem anderen senden und den gemeldeten Tag mit dem [Actions-Lauf](https://github.com/christianreber/mitte-os/actions/workflows/testflight.yml) abgleichen. Im öffentlichen Lauf erscheinen nur technische Statusangaben und Gruppenkürzel. Die Schritte mit Apple-Zugang verwenden den Schlüssel ausschließlich auf GitHub.
2. Nach dem Upload den Status abfragen. Erst bei `VALID` und `READY_FOR_BETA_TESTING` oder `IN_BETA_TESTING` einen aktiven internen Build zuordnen. Niemanden ohne Auftrag einladen. Gruppen haben keinen öffentlichen Link. Vor der ersten Einladung den gewünschten Build zuordnen.
3. Bei unterbrochenem Upload oder Versand zuerst den Stand bei Apple prüfen. Nur den tatsächlich fehlgeschlagenen Vorgang wiederholen. In GitHub ist das mit `gh run rerun LAUFNUMMER --failed --repo christianreber/mitte-os` oder der entsprechenden Actions-Funktion möglich. Keinen Diagnosemodus verwenden. Nach Ablauf des eintägigen Archivs oder ohne Zugriff auf die Wiederholungsfunktion einen neuen Auftrag senden. Nach bereits erfolgreichem Upload keinen zweiten Build anstoßen. Historische Läufe vor der Umstellung bleiben gesperrt.

## Anmeldung vor der Verteilung

Der Upload gibt die App noch keiner Gruppe frei. Beim Zuordnen ab Build 2 ruft [dienst.py](dienst.py) die öffentliche Versionsregel und Apples Domainzuordnung auf mitte.de ab. Die Prüfung erwartet die App-ID 6853816223 im Updateziel, eine passende Mindestversion sowie den Rückweg zur App und die Kennung für Webanmeldungen. Die Prüfung legt keine Sitzung an und verwendet keinen Apple-Schlüssel. Build 1 ohne Netzzugang bleibt von dieser Prüfung ausgenommen.

Die [Voraussetzungen des Dienstes](https://github.com/christianreber/mitte-os/blob/ios-app/dokumentation/iphone-zugang.md) und die Zuordnung der Domains in der signierten App auf einem Gerät prüfen. Erst nach erfolgreicher Anmeldung, Laden des eigenen Arbeitsbereichs und Abmeldung weitere Tester aufnehmen.

## Schutz und Zuständigkeit

Der Inhaber verantwortet den zugelassenen Code und die Auswahl der internen Testpersonen. Das [Environment](https://github.com/christianreber/mitte-os/settings/environments/32570622768/edit) darf nur den Tag-Typ `testflight-intern-auftrag-*` akzeptieren. Die [Repository-Regeln](https://github.com/christianreber/mitte-os/settings/rules) beschränken die Erstellung auf das Inhaberkonto, verbieten das Überschreiben und Löschen interner Tags und sperren gleichnamige Zweige. Die Identität des Inhabers ist die Vertrauensgrenze. GitHub prüft beim Anlegen das Tag-Muster und den Akteur. Ein Tag auf geändertem Workflow-Code könnte dessen eigene Prüfungen umgehen. Deshalb ausschließlich die geschützte Steuerung als Ziel verwenden und niemals allgemeine Schreibrollen oder Apps als Ausnahme eintragen. Bei Änderungen an dieser Vertrauensgrenze zuerst die Pflichtfreigabe wieder aktivieren.

Der [Workflow](.github/workflows/testflight.yml) prüft den Auslöser auch bei Wiederholungen und vergleicht den Tag mit der Spitze von `testflight-steuerung`. Für Uploads prüft er den aktuellen Commit, den Inhalt von `iphone.yml` und beide erfolgreichen Jobs aus demselben iPhone-Lauf. Nach Änderungen an der iPhone-Prüfung muss deren Prüfsumme nach Durchsicht in [freigabe.py](freigabe.py) aktualisiert werden. Änderungen an der App, an Produktionsdiensten und an den lokalen und webbasierten MCP-Zugängen für KI-Apps sind nicht Teil dieses Zweigs.

### Archiv und Anmelderechte

Beide macOS-Jobs verwenden den [Runner `xcode-27`](https://github.com/actions/runner-images/blob/main/images/macos/xcode-27-arm64-Readme.md) und Xcode 27.2. Für die volle Bildschirmfläche des iPhone Duo muss das Archiv mit mindestens dem iOS 27.1 SDK gebaut sein. Die Mindestversion auf dem Gerät bleibt unabhängig davon. Die Steuerung prüft `DTSDKName` und verlangt für neue Uploads mindestens die Projekt-Buildnummer 4. Bei der Zuordnung bereits hochgeladener Builds gelten weiterhin die bisherigen Prüfungen.

App-Code und Pakete laufen ausschließlich im Job ohne Apple-Zugang. Vor dem Build vergleicht [archiv.py](archiv.py) die Domainvorlage in `Mitte.entitlements` mit den erwarteten Rechten. Das unsignierte Archiv wird höchstens einen Tag als GitHub-Artefakt aufbewahrt. Es darf keine Konto- oder Testdaten enthalten. Vor dem Auspacken prüft die Steuerung die SHA-256-Prüfsumme der gesamten Übertragung. Sie akzeptiert nur die Anmeldung auf mitte.de, die helle Oberfläche, „Gipfel mit Schrift“ als Standardsymbol und genau die vier Alternativen „Aussicht“, „Abendrot“, „Lichtkante“ und „Gipfel“.

Auf einem neuen Rechner zeichnet `codesign` die geprüfte App lokal ohne Apple-Zertifikat vor. So kann Xcode die Anmelderechte beim Export aus der Signatur lesen. Die Steuerung erzeugt diese Rechte selbst aus Team-ID, App-Kennung, `applinks:mitte.de` und `webcredentials:mitte.de`. Sie prüft die Signatur und vergleicht alle eingebetteten Rechte, bevor sie die temporäre Schlüsseldatei schreibt. Die abschließende automatische Signierung und der direkte Upload mit `testFlightInternalTestingOnly` bleiben bei Xcode. Die Vorzeichnung prüft den Eingang dieses Exports. Die Anmeldung der ausgelieferten App ist anschließend wie oben beschrieben auf dem Gerät zu prüfen.

Der vorhandene [Apple-Teamschlüssel](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/) gilt für das ganze Team. Seine Rolle ist nach Erstellung nicht änderbar. [Automatische Verteilungssignaturen](https://developer.apple.com/documentation/appstoreconnectapi/userrole) brauchen zusätzliche Rechte. Ein Wechsel zu einem schwächer berechtigten Schlüssel wäre erst nach separatem Signaturtest sinnvoll. Eine Trennung von Signierung und Verwaltung mit zwei ausschließlich für ihren jeweiligen Zweck verfügbaren Zugangsdaten wäre eine weitere Möglichkeit. Keinen bestehenden Schlüssel automatisch ersetzen oder widerrufen.

## Exportangaben

Der Statusauftrag liest pro Build Apples Feld `usesNonExemptEncryption` aus. Nur echte Wahrheitswerte erscheinen als `true` oder `false`. `unbekannt` bedeutet, dass keine eindeutige Angabe vorliegt. Die Abfrage ändert keine Erklärung und gibt keine Dokumente oder Exportcodes aus.

`MISSING_EXPORT_COMPLIANCE` und `IN_EXPORT_COMPLIANCE_REVIEW` sperren die Verteilung. Der Workflow beantwortet keine Rechtsfragen. Die App bindet [LiveKit 2.21.0 mit WebRTC und weiteren Bibliotheken](https://github.com/livekit/client-sdk-swift/blob/2.21.0/Package.swift) ein. Vor einer Erklärung die tatsächlich enthaltenen Bibliotheken und ihre Versionen, die Transportverschlüsselung von WebRTC, optionale [Ende-zu-Ende-Verschlüsselung](https://docs.livekit.io/transport/encryption/), die Apple-Systemfunktionen und die vorgesehenen Länder prüfen.

Für 1.0.0 (3) hat der Inhaber die Exportfrage in App Store Connect beantwortet. Die [Statusabfrage](https://github.com/christianreber/mitte-os/actions/runs/52840574368) bestätigt `usesNonExemptEncryption=false`. Ab Projektbuild 4 muss das Archiv [ITSAppUsesNonExemptEncryption](https://developer.apple.com/documentation/bundleresources/information-property-list/itsappusesnonexemptencryption) als boolesches `false` ohne Exportcode enthalten. [archiv.py](archiv.py) prüft das vor der Übertragung, nach dem Entpacken und vor der Signierung. Die Angabe schließt ausgenommene Verschlüsselung ein und ändert nichts am verschlüsselten Transport.

Die [iPhone-Anleitung](https://github.com/christianreber/mitte-os/blob/ios-app/apps/ios/README.md) beschreibt die geprüften Komponenten. Bei Änderungen der Verschlüsselung, Abhängigkeiten oder Vertriebsgebiete die Einstufung erneut prüfen. Falls Dokumente erforderlich sind, zuerst [Apples Verfahren](https://developer.apple.com/help/app-store-connect/manage-app-information/determine-and-upload-app-encryption-documentation/) abschließen. Erst dann App und beide Archivprüfungen gemeinsam anpassen und gegebenenfalls den erteilten Code mit `ITSEncryptionExportComplianceCode` verwenden.

## Lokal prüfen

```sh
python3 -B -m unittest test_freigabe
node --test steuerung.test.mjs
actionlint .github/workflows/testflight.yml
```

Die Tests arbeiten ausschließlich mit erfundenen Daten ohne Apple-Anfrage, Versand, Upload oder Tag. Auf macOS mit Xcode kompiliert `test_vorzeichnung_auf_macos` zusätzlich eine minimale iPhone-App und prüft die lokale Signatur mit `codesign` ohne Apple-Zugang oder Zertifikat. Diesen Test führt auch der Archivjob vor dem Auschecken des App-Codes aus. Auf anderen Plattformen wird er übersprungen.

Bei Pull Requests auf `testflight-steuerung` führt eine [eigene Prüfung](.github/workflows/testflight-pruefen.yml) die Tests aus und vergleicht die Prüfsumme mit `ios-app`. Sie baut und entpackt das Archiv dieses Zweigs, zeichnet die App mit einer erfundenen Teamkennung lokal vor und liest die Rechte wieder aus. Sie hat keinen Zugang zur TestFlight-Umgebung und führt weder Export noch Upload durch.
