# Lokaler Dienst

[Start](start.mjs) bindet den Dienst ausschließlich an `127.0.0.1:4322`. [Der Dienst](dienst.mjs) liefert die Webanwendung und speichert Texte und Bilder in einer SQLite-Datenbank. SQLite speichert Daten direkt in einer Datei auf diesem Rechner.

- `GET /api/stand` liefert die Versionsnummer und den Arbeitsbereich. Mit `?seit=12` erhält der Browser bei unveränderter Version 12 eine leere Antwort mit Status 204.
- `PUT /api/stand` prüft die vorherige Version und schreibt den neuen Stand mit neuen Bildern in einem gemeinsamen Vorgang. Bei veralteter Version antwortet der Dienst mit Status 409 und lässt den bisherigen Inhalt unverändert.
- `GET /api/bilder/{kennung}` liefert ein gespeichertes Bild. Jede Fassung eines Artikels kann dieselbe Bildkennung verwenden.

Dieser Dienst ist ausschließlich für lokale Tests mit fiktiven Daten vorgesehen. Er prüft die Sitzung vor dem Zugriff auf den Arbeitsbereich. Bei Stimmen in Diskussionen lässt er nur Änderungen an der eigenen zu. Die übrigen Berechtigungen für einzelne Inhalte werden noch nicht auf dem Server durchgesetzt. Er darf nicht im Netzwerk freigegeben werden. Einzelheiten stehen in der [Testanleitung](../../dokumentation/lokaler-test.md).

## Persönliche Boat-Verbindung

Für [Aufträge an @mitte](../../dokumentation/agenten.md) kann der lokale Dienst einen eingeschränkten Boat-Zugang genau einem lokalen Konto zuordnen. Setze dazu im Prozess des Dienstes `MITTE_BOAT_KONTO` auf die numerische Kontokennung und `MITTE_BOAT_ZUGANG` auf einen dafür eingerichteten Boat-Zugang. Beschränke ihn auf die persönliche Umgebung `mitte` und die benötigten Aktionen. Übertrage ihn weder in eine Aufgabe noch ins Repository. Ohne Einrichtung starten keine VMs. Ist Port 4322 belegt, wähle mit `MITTE_PORT` einen anderen.

Ein Auftrag wird ausschließlich mit dem zugehörigen Schreibvorgang unter `PUT /api/stand` angelegt. `GET /api/agenten?aufgabe=<id>` liest eigene Ergebnisse mit der passenden Profilkennung. Der zusätzliche Parameter `kennung` liefert die zugehörigen Dateiänderungen und Medien. `POST /api/agenten/abbrechen?kennung=<id>` stoppt nur einen eigenen Lauf.

## Lokale Konten

Der [Kontodienst](konten.mjs) führt Anmeldedaten und Sitzungen getrennt vom Arbeitsbereich. Die Formulare unter `/registrieren` und `/anmelden` erstellen eine Sitzung. `POST /abmelden` beendet sie. `GET /api/sitzung` liefert die Kontonummer oder 0 für Gäste. Nur die eigene Anmeldung liefert die zugehörige E-Mail-Adresse.

`PUT /api/profil` ändert das eigene Profil. Freiwillige [Kontaktangaben](kontakt.mjs) prüfen der lokale Dienst und Staging nach denselben Regeln. Geänderte Felder kommen mit ihrem bisherigen Wert, zum Beispiel `github` und `bisher-github`. Fehlende Felder bleiben unverändert. Lokal stehen die Angaben in der Spalte `kontakt`. Der Dienst ergänzt sie beim Start, wenn eine ältere Datenbank sie noch nicht hat. Vorhandene Profile bleiben dabei erhalten.

Die Kennwortprüfung verwendet die [scrypt-Funktion von Node.js](https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback) mit zufälligem Salz pro Konto. Die Einstellungen orientieren sich an den [OWASP-Empfehlungen für gespeicherte Passwörter](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Die Datenbank enthält einen Prüfwert. Das zufällige Sitzungskennzeichen erhält der Browser als `HttpOnly`-Cookie mit `SameSite=Strict`. Nach zwölf Stunden läuft die Sitzung ab. Für einen späteren öffentlichen Betrieb wären unter anderem HTTPS und die [weiteren OWASP-Empfehlungen zu Sitzungen](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) zu prüfen.
