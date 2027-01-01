# Aufgaben an @mitte übergeben

Du kannst eine Aufgabe im Browser von Claude Code, Codex oder Pi bearbeiten lassen. Für jeden Auftrag startet MITTE eine eigene kleine VM in deinem persönlichen Boat-Konto. Die Aufgabe bleibt offen oder in ihrem bisherigen Status, bis du ihn selbst änderst.

## Einen Auftrag senden

1. Öffne eine Aufgabe. Schreibe `@mitte` ganz an den Anfang deines Kommentars. Die Anrede erscheint dann mit der MITTE-Flagge, im Textfeld und später im Kommentar. Bei einer neuen Aufgabe kannst du auch den Titel oder die Beschreibung so beginnen.
2. Ohne weitere Angabe übernimmt Claude Code. Mit `@mitte codex` oder `@mitte pi` wählst du einen anderen Agenten. Die Schreibweise `@ mitte` funktioniert ebenfalls.
3. Fehlt die Verbindung zu deinem persönlichen Boat-Konto, erscheint über dem Textfeld **Boat verbinden**. Dort steht auch, wer welche Texte erhält und welche Kosten entstehen. Mit bestehender Verbindung startet der Auftrag direkt mit dem Senden. Prüfe in Boat, für welches Konto und welche Umgebung du den Zugriff erlaubst.
4. Prüfe den Titel, die Beschreibung und deine Anweisung. Teile nur Texte, die du an Boat und den Modellanbieter weitergeben darfst. Lass Zugangsdaten, personenbezogene Angaben und vertrauliche Informationen weg.
5. Sende den Kommentar oder speichere die Aufgabe. Der Beitrag ist für die Mitglieder sichtbar. Die Antwort und die Dateien stehen zunächst nur dir und von dir dafür freigegebenen KI-Apps zur Verfügung.

| Eingabe | Auftrag |
| --- | --- |
| `@mitte` | Das Ziel aus Titel und Beschreibung bearbeiten |
| `@mitte claude Fasse die offenen Fragen in fünf Punkten zusammen.` | Einen Text aus der Aufgabe erstellen |
| `@mitte codex Korrigiere den Tastaturfokus und ergänze einen Test.` | Den Quellcode in einer eigenen Arbeitskopie ändern und prüfen |
| `@mitte pi Erstelle einen klickbaren Entwurf für den beschriebenen Ablauf.` | Einen Entwurf als Teil der Aufgabe ausarbeiten |

Der Agent erhält den Aufgabentext und die direkte Anweisung. Andere Kommentare, private Nachrichten und Dateiinhalte werden nicht mitgeschickt. Verweise im Text können Namen enthalten. Eine Anrede in einem Zitat, eine Korrektur eines alten Kommentars, ein erneutes Öffnen oder eine Statusänderung startet keinen Lauf.

## Das Ergebnis prüfen

Der Verlauf erscheint direkt beim Auftrag. Du kannst einen laufenden Auftrag abbrechen. Die bisherige Laufzeit und Modellnutzung können berechnet werden. Pro Person und Aufgabe kann jeweils ein Lauf aktiv sein.

Bei **Zur Prüfung** lies die Antwort und prüfe die Änderungen. Bei einer sichtbaren Änderung steht darunter ein kurzes Video des neuen Stands. **Dateiänderungen ansehen** zeigt den Unterschied zum angegebenen Ausgangsstand. Über **Patch speichern** erhältst du die vollständige Datei. Prüfe sie vor einer Anwendung in einer eigenen Arbeitskopie, etwa mit `git apply --check datei.patch`. Unter **Vorher und nachher vergleichen** stehen Bilder und kurze Videos des alten und des neuen Stands. MITTE nimmt sie selbst auf und spielt dafür denselben Bedienablauf zweimal ab. Den Ablauf schreibt der Agent. Kommt er im alten Stand nicht bis zum Ende, steht das dabei. Bei neuen Funktionen ist das normal.

## Auf einem Ergebnis aufbauen

Wähle beim neuesten Ergebnis **Weiter daran arbeiten** oder schreibe einen weiteren Kommentar mit `@mitte`. Der Auftrag baut automatisch auf dem letzten Ergebnis auf. Der Agent erhält zusätzlich die letzte Antwort, alle bisherigen Dateiänderungen und deine früheren Anweisungen. Du kannst dabei auch den Agenten wechseln. Dann gehen diese Inhalte an den neuen Modellanbieter.

Lege eine neue Aufgabe an, um mit dem aktuellen Stand von MITTE OS neu zu beginnen. Das ist sinnvoll, wenn sich MITTE OS seit dem ersten Auftrag stark verändert hat, denn Folgeaufträge behalten ihren Ausgangsstand. Eine Anrede in Titel oder Beschreibung beginnt immer neu.

Jeder Folgeauftrag startet eine eigene VM. Eine noch offene Live-Vorschau zur selben Aufgabe endet dabei. Patch, Bilder und Videos zeigen alle Änderungen seit dem ursprünglichen Ausgangsstand, nicht nur die letzten. Gescheiterte und abgebrochene Aufträge werden übersprungen.

## Die Änderung live testen

Hat der Agent Dateien geändert, öffnet **Live testen** den neuen Stand direkt auf der Boat-VM. Du bist dort als Kim Beispiel angemeldet. Alle Inhalte sind erfunden, und nichts davon gelangt in den echten Arbeitsbereich. Die Vorschau bleibt bis zu 60 Minuten offen. Sie endet früher, wenn du **Vorschau beenden** wählst, dich abmeldest, Boat trennst, für dieselbe Aufgabe einen neuen Auftrag sendest oder deine Boat-Freigabe oder dein Kontingent vorher ausläuft. Danach wird die VM gelöscht. Antwort, Bilder, Videos und Patch bleiben erhalten.

Der Link enthält seinen eigenen Zugang. Wer ihn kennt, kann die Vorschau öffnen. Gib ihn nicht weiter.

**Als Kommentar übernehmen** legt einen Entwurf an. Der bisherige Entwurf bleibt geschützt. Prüfe den Text vor dem Senden. MITTE veröffentlicht keinen Code, versendet keine Nachrichten im Namen des Agenten und setzt die Aufgabe nicht auf „Erledigt“. Bei einem Fehler kannst du einen neuen Kommentar mit einer präziseren Anweisung schreiben.

## Persönlichen Zugang vorbereiten

Verbinde in [Boat](https://boat.dev/dashboard) den gewünschten Modellzugang. Welche Abos und API-Schlüssel funktionieren, hängt vom gewählten Agenten ab. Ein Claude-Abo gilt für Claude Code. Pi lässt sich in Boat zwar ebenfalls damit verbinden, im Test vom 31. Dezember 2026 verlangte Anthropic dafür aber zusätzliches Guthaben unter **Extra usage**. Die Auswahl des Modells erfolgt in Boat. Gib in MITTE keine Modellschlüssel ein.

Die Anmeldung mit einem Claude-Abo läuft in Boat unter [Agents & Proxying](https://boat.dev/dashboard?tab=agents). Wähle oben das Profil der Umgebung `mitte` und dann bei Claude **Sign in**. MITTE fragt diese Anmeldung bewusst nicht selbst ab, denn [Anthropic erlaubt sie nur im eigenen Ablauf](https://code.claude.com/docs/en/legal-and-compliance#authentication-and-credential-use). Fehlt der Zugang, zeigt der fehlgeschlagene Auftrag einen Link zur Anmeldung.

Verwende eine eigene persönliche Umgebung namens `mitte`. Aktiviere **Safe for third parties**, den [KI-Proxy](https://docs.boat.dev/ai-credentials) und für diese Umgebung `proxyAiCredentials`. Verknüpfe ein Profil ausschließlich mit den benötigten Modellzugängen. Prüfe bei der [Boat-Freigabe](https://docs.boat.dev/oauth-apps), dass nur der persönliche Bereich und die Umgebung `mitte` ausgewählt sind. Die Freigabe umfasst unter anderem die Ausführung von Befehlen. Schließe andere Umgebungen aus.

Sind die Netzregeln oder der KI-Proxy für dein Konto nicht verfügbar, startet MITTE keine VM. Der Dienst fragt vor jedem Start Tarif und [Preise](https://docs.boat.dev/pricing) ab. Reicht die Inklusivzeit für die volle Laufzeit nicht, zahlt dein persönliches Boat-Guthaben die VM. MITTE rechnet dafür mit der längsten möglichen Laufzeit samt Startaufpreis und startet nur bis höchstens 5 Cent pro Auftrag. Beim Preis vom 31. Dezember 2026 sind es für 80 Minuten 2,4 Cent. Fehlt das Guthaben, genügen 15 Minuten Inklusivzeit für den Auftrag. Die Vorschau endet dann entsprechend früher. Die Prüfung reserviert kein Guthaben. Andere gleichzeitig laufende VMs und das Modell können zusätzliche Kosten verursachen.

Um die Verbindung zu lösen, öffne dein Konto und wähle unter **Sicherheit** den Punkt **Boat trennen**. Du kannst die App auch direkt in Boat unter **OAuth apps** trennen. [Für MCP](../apps/mcp/README.md#aufgaben-an-mitte-übergeben) ist zusätzlich eine eigene Freigabe nötig.

## Dienst einrichten

Die Einrichtung erfolgt einmal für den Webdienst. Mitglieder brauchen keine lokale Installation.

1. Prüfe für die gemeinsame Datenbank die [Freigabe der Migration](staging.md) und die aktuelle Sicherung. Die neue Tabelle entsteht mit [013_agentenauftraege.sql](../apps/staging/migrationen/013_agentenauftraege.sql). Die beiden Dienste halten persönliche Ergebnisse über `testbetrieb` getrennt. Staging arbeitet mit echten Inhalten.
2. Registriere eine serverseitige [OAuth-Anwendung in Boat](https://docs.boat.dev/oauth-apps). Verwende pro Dienst die passende öffentliche Rücksprungadresse, `https://mitte.de/api/agenten/rueckkehr` oder `https://staging.mitte.de/api/agenten/rueckkehr`.
3. Hinterlege `MITTE_BOAT_CLIENT_ID` und `MITTE_BOAT_CLIENT_SECRET` nur im jeweiligen Dienst. Die Freigabe verwendet einmaligen Status, PKCE und die angemeldete Sitzung. Erforderlich sind `account.read`, `environment.read`, `sandbox.read`, `sandbox.create`, `sandbox.delete-own`, `agent.prompt`, `exec`, `network.write` und `host`.
4. Prüfe die Anmeldung mit einem eigenen Testkonto und einer fiktiven Aufgabe in einer isolierten Installation. Verifiziere die Modellantwort, die Löschbestätigung und den Widerruf, bevor du den Zugang für andere freigibst.

Der Dienst hält die persönliche Verbindung im Arbeitsspeicher. Er erneuert sie nicht automatisch. Vor einem Auftrag müssen noch mindestens 16 Minuten Gültigkeit verbleiben. Nach einem Neustart ist eine neue Anmeldung nötig. Die Ausführung und der Abbruch setzen dieselbe Dienstinstanz voraus. Es gibt keine automatische Wiederholung nach einem Neustart. Prüfe unterbrochene Läufe im persönlichen Boat-Konto.

## Ausführung und Aufbewahrung

- Kommentar oder Aufgabe und Auftrag werden in derselben Transaktion gespeichert. Erst danach darf die VM starten. Eine verlorene Boat-Startantwort führt zu einem erneuten Versuch mit derselben Kennung.
- Ein Folgeauftrag lädt statt des neuesten Stands genau den Ausgangsstand des letzten Ergebnisses. Der Patch gelangt erst nach der Netzsperre über die Standardeingabe in die VM. Passt er nicht, erhält der Agent keine Aufgabe. Verwendet werden nur eigene, noch sichtbare Ergebnisse derselben Aufgabe.
- Die Vorbereitung lädt den öffentlichen Zweig `staging` von MITTE OS mit dem zugehörigen Stand von mitte.de und den npm-Paketen ohne Installationsskripte. Vor dem Start prüft der Dienst, dass die Umgebung `mitte` als **Safe for third parties** markiert ist, Modellzugänge nur über den KI-Proxy weitergibt und keine Geheimnisse, GitHub-Zugänge oder Boat-Zugänge enthält. Nach dem Start müssen Version und Platzhalter dazu passen. `noEnv` wird nicht verwendet, weil Boat damit auch die Platzhalter zurückhält. Die VM läuft ohne Snapshots und ohne Prozessüberwachung. Nur Boat darf sich verbinden. Vor dem Modellaufruf muss Boat die ausgehende Netzsperre bestätigen. Die [Netzregeln](https://docs.boat.dev/network-policy/outbound) lassen den KI-Proxy weiterhin zu.
- Das Zeitlimit für den Lauf beträgt 15 Minuten. Der Dienst fordert die Löschung nach der Vorschau, bei Fehlern und bei einem Abbruch an. Bei einem offenen Löschvorgang fragt **Löschung prüfen** den Stand erneut ab. Fehlt der Beleg, prüfe die VM direkt in Boat. Das Zeitlimit ersetzt keine Löschbestätigung.
- Die Antwort wird als Markdown angezeigt. HTML bleibt sichtbarer Text, Bilder und Anhänge daraus werden nicht geladen. Sie darf bis zu 100.000 Zeichen und der Patch bis zu 1 MiB umfassen. Übernommen werden zwei Bilder mit je bis zu 512 KiB und zwei Videos mit je bis zu 2 MiB und 30 Sekunden.
- Für Aufnahme und Live-Vorschau startet der Dienst den alten und den neuen Stand mit [erfundenen Daten](../tests/roadmap-vorschau.mjs) in der VM. Die [Skripte](../apps/api/vorschau/) kommen vom Dienst. Das ausgehende Netz bleibt gesperrt, und die Prozesse starten ohne die Umgebungsvariablen der VM. Der [Boat-Link](https://docs.boat.dev/hosting) wird nur übernommen, wenn er durch ein Token geschützt ist. Er bleibt im Arbeitsspeicher und steht weder in der Datenbank noch in Antworten an KI-Apps. Der Code in der Vorschau stammt vom Agenten und ist ungeprüft.
- Mit offener Vorschau läuft die VM höchstens 80 Minuten. Fällt der Dienst aus, stoppt Boat sie spätestens dann. Die Löschung musst du in diesem Fall in Boat prüfen.
- Die persönlichen Ergebnisse stehen getrennt vom gemeinsamen Arbeitsbereich in der Datenbank. Die Oberfläche zeigt die letzten 20 Aufträge der Person je Aufgabe. Das Löschen des zugehörigen Kommentars oder des Kontos entfernt die Ergebnisse. Bereits veröffentlichte Kommentare und die Aufbewahrung bei den beteiligten Anbietern folgen deren eigenen Regeln.

## Lokal prüfen

Die Tests verwenden erfundene Konten und nachgebildete Boat-Antworten. Starte die [isolierte PostgreSQL-Instanz](../CONTRIBUTING.md#lokal-prüfen) und verwende die passende Version der Website. Es wird keine echte VM benötigt.

```sh
node --test --test-concurrency=1 tests/agenten.test.mjs tests/mcp.test.mjs
node --test --test-concurrency=1 tests/mcp-zugang.staging.mjs tests/agenten-weiterleitung.mjs
node tests/agenten-browser.mjs
node tests/vorschau-browser.mjs
```
