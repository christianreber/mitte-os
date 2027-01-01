# iPhone-Zugang für MITTE OS

Diese Anleitung beschreibt den [Mobilzugang](api/ios-v1.yaml) unter `/api/v1/` für bereits installierte iPhone-Versionen. Sie melden Mitglieder ausschließlich auf `https://mitte.de` an. Ohne Anmeldedienst und gültige `MITTE_IOS`-Regel bleiben die Routen geschlossen. Der gemeinsame Staging-Dienst ignoriert die Einstellung, weil er echte Konten und Inhalte nutzt. Die [Expo-App](../apps/expo/) verwendet derzeit die Webanmeldung.

Der [Quellstand von Build 6](https://github.com/christianreber/mitte-os/tree/ed64c6eea56d8b57cad7c737c8c1fe1557e64a31/apps/ios) bleibt in der Git-Historie verfügbar. Solange dieser Build unterstützt wird, darf die Mindestversion nicht über 6 liegen.

## Lokal prüfen

Der [Vertragstest](../tests/ios-contract.test.mjs) prüft den OpenAPI-Vertrag und die Weiterleitung ohne Datenbank oder Netzwerkzugriff.

```sh
node --test tests/ios-contract.test.mjs
```

Für die Integrationstests die [isolierte PostgreSQL-Testinstanz](../CONTRIBUTING.md#lokal-prüfen) starten. `MITTE_TEST_SOCKET` und gegebenenfalls `MITTE_TEST_PORT` für diese Instanz setzen. Die Tests legen eigene Datenbanken an, verwenden erfundene Konten und speichern Post und Dateien im Arbeitsspeicher. Für den Test beider Worker muss `MITTE_WEBSITE` auf den lokalen Website-Ordner mit den zugehörigen iPhone-Änderungen zeigen.

```sh
export MITTE_WEBSITE="$PWD/sources/mitte.de/website"
node --test tests/mobile-access.test.mjs tests/mobile-access.staging.mjs tests/mobile-data.staging.mjs
node --test tests/iphone-redirect.mjs
node tests/iphone-browser.mjs
```

Der Worker-Test ruft beide Weiterleitungen im selben Prozess auf und lenkt ihre Anfragen ausschließlich zum lokalen Dienst um. Die Browser-Tests verwenden Chrome und ein lokales Passkey-Testgerät. Sie prüfen den direkten Rücksprung nach dem Passkey und nach einem abgebrochenen Passkey mit anschließendem Passwort und zweitem Faktor. Danach prüfen sie das App-Protokoll über HTTP. Die im Browser erledigte Aufgabe bleibt auch bei verspäteter Wiederholung und veralteter App-Fassung erledigt. Die Sperre gilt sofort für Lese- und Schreibzugriffe und lässt sich zurücknehmen. Auf einem iPhone sind der HTTPS-Rücksprung, die Passkey-Anmeldung und die Speicherung im Schlüsselbund separat zu prüfen.

Die simulierte Anmeldung und die lokalen Prüfdatenbanken dürfen nicht ins Netz gestellt werden.

## Geräte anmelden und abmelden

`GET /api/v1/auth/authorize` startet für den öffentlichen Client `mitte-ios` die Systemanmeldung mit PKCE S256, zufälligem `state` und der Buildnummer. Als Ziel ist ausschließlich `/api/v1/auth/callback` an der fest konfigurierten öffentlichen HTTPS-Herkunft zugelassen. Der Dienst leitet direkt zur Anmeldeseite weiter. Im Parameter `weiter` steht ein einmaliges Ticket in der Form `/os/iphone/…`. Dieser Pfad ist keine aufrufbare Seite.

Wähle **Mit Passkey anmelden** oder verwende Passwort und zweiten Faktor. Nach erfolgreicher Anmeldung kehrst du direkt in die App zurück. Zurück zum Einstieg gelangst du, indem du den Systemdialog schließt. Die persönliche Einwilligung für den Arbeitsbereich bleibt davon unabhängig.

Auch bei bestehender Websitzung ist eine neue Anmeldung für das iPhone erforderlich. Sie ersetzt die vorhandene Websitzung nicht. Der Dienst bindet das Ticket über einen kurzlebigen HttpOnly-Cookie an den Browser. Beim zweiten Faktor gilt nur die zuletzt angezeigte Taste dieses Anmeldevorgangs. Die Passkey-Abfrage beginnt erst auf ausdrückliche Auswahl. Ein automatischer Vorschlag oder ein Link allein reicht nicht aus. Der Dienst prüft beim Erstellen der Sitzung erneut Ticket, Herkunft, PKCE-Anfrage, Zustand, Ablauf und Build. Ein abgelaufener oder vertauschter Vorgang muss in der App neu gestartet werden.

Die App prüft Ziel, Aussteller und State. `POST /api/v1/auth/token` tauscht den höchstens 90 Sekunden gültigen Code und den PKCE-Nachweis gegen ein Zugriffstoken für 15 Minuten und ein Erneuerungstoken. Das Zugriffstoken bleibt im Arbeitsspeicher. Nur das Erneuerungstoken liegt im gerätegebundenen Schlüsselbund. Die App fasst parallele Erneuerungen zusammen. Jede Erneuerung ersetzt beide Tokens und verlängert die Gerätesitzung auf 31 Tage. Die erneute Verwendung eines alten Schlüssels beendet die betroffene Gerätesitzung und erfordert eine neue Freigabe. In der Datenbank bleiben nur Prüfsummen der Tokens.

Die App verwendet `Authorization: Bearer …`. Cookies, `X-Mitte-Profil` und MCP-Zugänge gewähren keinen Zugriff auf die mobilen Daten. Die Browserfreigabe behält den Herkunftsschutz. Die persönliche Geräteliste im Web und `GET /api/v1/auth/devices` erlauben, ein einzelnes iPhone zu erkennen. `POST /api/v1/auth/devices/{id}/revoke` beendet genau diese eigene Sitzung. Beim Abmelden sendet die App das Erneuerungstoken als `{"token":"…"}` an `POST /api/v1/auth/revoke`. Dieser Widerruf bleibt bei einer Updatesperre erreichbar. Scheitert er nach lokaler Abmeldung, die Sitzung zusätzlich in der Geräteübersicht im Web beenden.

## Voraussetzungen für den Live-Zugang

1. Vor dem ersten Einschalten die [Freigabe für den gemeinsamen Datenbestand](approval.md) einholen, Sicherung und Wiederherstellung prüfen und die Migrationen 011 und 012 in Reihenfolge anwenden. Den [Rückfall](iphone-data.md#freigabe-und-rückfall) vorher isoliert prüfen.
2. Nach Freigabe zuerst den Website-Worker aus `mitte.de/website/worker.mjs` mit den neuen Routen und dann den kompatiblen Dienst bereitstellen. Auf beiden dasselbe zufällige Geheimnis `MITTE_WEITERLEITUNG` mit mindestens 32 Zeichen setzen. Als öffentlicher Ursprung für Passkeys und Rücksprung gilt `https://mitte.de`. Der Staging-Worker ist eine getrennte Weiterleitung.
3. Für die [Apple-Zuordnung](../apps/macos/association.mjs) zusätzlich zur bestehenden `MITTE_MAC_KENNUNG` die `MITTE_IOS_KENNUNG` auf den signierten App-Identifier mit Präfix und `.de.mitte.os.iphone` setzen. Unter `https://mitte.de/.well-known/apple-app-site-association` den Eintrag für `webcredentials` und den Rücksprung `/api/v1/auth/callback` unter `applinks` prüfen. Die zugehörigen Associated Domains müssen auch in der signierten App enthalten sein.
4. Die Versionsregel erst mit Freigabe aktivieren. Die Apple-Zuordnung und die Anmeldung mit den unterstützten Versionen auf einem Gerät prüfen.

## Mindestversion und Rücknahme

`GET /api/v1/app-config/ios` ist ohne Sitzung erreichbar. Die Versionsregel `MITTE_IOS` gilt weiterhin für installierte Builds mit Mobilzugang. Vor dem Anheben der Mindestversion prüfen, ob alle Betroffenen die neue Version über das angegebene Ziel installieren können. Der Live-Dienst akzeptiert ausschließlich App-Store-Ziele. Ein interner TestFlight-Build allein macht das Update im App Store noch nicht verfügbar.

Das folgende Beispiel verwendet die Buildnummer 2.

```json
{
  "minimumBuild": 2,
  "latestBuild": 2,
  "latestVersion": "1.0.0",
  "updateUrl": "https://apps.apple.com/de/app/id6853816223"
}
```

Die positive Ganzzahl in `X-Mitte-Build` entspricht dem fortlaufenden `CFBundleVersion`. Ein fehlender oder fehlerhafter Wert führt bei geschützten Anfragen zu HTTP 400. Bei einer Anfrage mit Build 1 antwortet der Dienst im Beispiel mit HTTP 403 und `{"code":"APP_UPDATE_REQUIRED","minimumBuild":2}`. Ab `minimumBuild` ist der Zugriff möglich. Unterhalb von `latestBuild` erscheint zusätzlich ein optionaler Hinweis. Der Header kann verändert werden und ersetzt keine Rechteprüfung.

1. Alte und neue App vor jeder Anhebung testen. Verfügbarkeit im jeweiligen Land und auf den unterstützten Geräten prüfen. Zuerst die neueste Version bekannt geben. Die Mindestversion nur bei Bedarf und nach Freigabe anheben.
2. Eine fehlerhafte Grenze durch erneutes Ausrollen der vorherigen gültigen Einstellung zurücknehmen. Die Umgebungsvariable wird beim Dienststart gelesen. Ungültige Angaben verhindern den neuen Start, deshalb die letzte gültige Instanz bis zum erfolgreichen Funktionstest weiterlaufen lassen. Bei einer inkompatiblen Backendänderung zuerst die Kompatibilität wiederherstellen.
3. Um den Mobilzugang vollständig zu deaktivieren, `MITTE_IOS` entfernen und den Dienst neu starten. Die zusätzlichen Tabellen bleiben erhalten. Bestehende Sitzungen laufen weiter ab und können im Web widerrufen werden. Vor einer Wiederaktivierung betroffene Sitzungen und die unterstützten Builds prüfen.
