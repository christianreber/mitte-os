# Von der Diskussion zur getesteten Fassung

Lokaler Versuch für MIT-16, aufbauend auf der Expo-App (#128) und den Projektgesprächen (#133). Verbindet die gemeinsame Auswahl aus #56 mit dem privaten Start per `@mitte` aus #132. Keine der beiden älteren Implementierungen muss dafür gemergt werden.

## Start

Node 24, Git, PostgreSQL und Chrome. Wie in [CONTRIBUTING](../../CONTRIBUTING.md#lokal-prüfen) zuerst das dort angegebene Website-Submodul, die Abhängigkeiten im Hauptverzeichnis, `MITTE_WEBSITE` und die **isolierte** PostgreSQL-Instanz mit `MITTE_TEST_SOCKET` vorbereiten. Im Hauptverzeichnis des Checkouts:

```sh
npm --prefix apps/expo ci --ignore-scripts
npm --prefix apps/expo run export:web
MITTE_WEB=expo node tests/collaboration-preview.mjs 4331 --workshop
```

[Start](http://127.0.0.1:4331/os/home) in zwei getrennten Browserprofilen öffnen und die [erfundenen Konten](../../docs/local-test.md) Kim und Max verwenden. Für die native App gilt die [Expo-Anleitung](README.md#entwickeln) mit Port 4331 und lokalem Server. Der normale Desktop-Client lädt weiterhin die bisherige Oberfläche. Ein Test im schmalen Browser ersetzt keinen Test auf einem Gerät.

- **Kurzweg:** Als Kim **Projekte → MITTE OS → Projekt beitreten**. Die Aufgabe „Profilbild im Kontomenü prüfen“ öffnen. Direkt in der Aufgabe liegt „Kompaktes Profil“ von Max bereit. Testfall wählen, kommentieren oder über **Weitere Aktionen** eine eigene Variante erstellen.
- **Ganzer Weg:** Als Kim die [Ausgangsdiskussion](http://127.0.0.1:4331/os/question/04abcde0-1234-41bc-beef-001122334457) öffnen. Unter **Entscheidung festhalten** Ergebnis und Begründung angeben. Daraus eine Aufgabe erstellen, z. B. „Profilbild und Name im Kontomenü“. Erst danach ein Projekt anlegen oder ein bestehendes wählen. Die Diskussion bleibt unter **Abgeschlossen**. Ihre ID steht an der Aufgabe; bei einem neuen Projekt auch am Projekt.
- **Mitarbeiten:** Beide treten dem Projekt direkt in der Aufgabe oder auf der Projektseite bei. Der Beitritt ist eine eigene Testliste, keine Teamaufnahme und keine Verwaltungsrolle. In der Aufgabe im Kommentarfeld **Agent** wählen oder im Kommentar `@mitte codex Zeige ein kompaktes Profil` eingeben. Die Anrede am Anfang öffnet eine private Vorschau, sie veröffentlicht keinen Kommentar. Normale Kommentare bleiben unverändert.
- **Ausprobieren:** Über den Agentennamen im Eingabefeld lässt sich der Zugang wählen. Ein Auftrag wie „kompakt“ oder „mit Trennlinie“ bestimmt das Beispiel. Beim Teilen eines neuen Vorschlags kann er benannt werden. Der Pfeil simuliert den Auftrag. Es gibt keine Schlüssel- oder Anmeldemaske. „Kompakt“ und „Mit Details“ sind feste Beispiele, keine KI-generierten Änderungen. Die Menüprobe reagiert auf Profil-, Avatar- oder Kontothemen; andere Aufgaben zeigen eine Aufgabenkarte. Erst **Zum Testen teilen** macht die Fassung für jetzige und künftige Projektmitglieder sichtbar.
- **Verbessern:** Als Max in der Aufgabe **Langer Name** ausprobieren, unter **Rückmeldung** einen Hinweis schreiben und **Änderung nötig** wählen. Kim kann ihre Fassung weiterbearbeiten. Max kann über **Weitere Aktionen** eine eigene Variante abzweigen. Der Name der Fassung öffnet die Historie. Die Rückmeldung bleibt bei der alten Fassung. „Vorgänger anzeigen“ vergleicht mit dem Ausgangspunkt der Änderung.
- **Entscheiden:** Nach einem bestandenen Test kann die auftraggebende oder verantwortliche Person bzw. die Verwaltung im Projekt die aktuelle Fassung begründet auswählen und einen **Push simulieren**. Auch ein Einzeltest durch die auftraggebende Person ist möglich. Der Eintrag ist nur eine lokale Quittung. Es entsteht kein Git-Zweig, kein echter Commit, kein Pull Request und keine Statusänderung.

Stoppen mit Strg+C. Struktur, Beitritte, persönliche Auswahl, Entwürfe, Testvermerke und Push-Quittungen leben nur für die Dauer des Vorschauprozesses. Ohne `--workshop` gibt es keine Werkstatt. `--projects` allein zeigt weiterhin #133, ohne beide Schalter läuft die normale Expo-App.

## Wo weiterarbeiten?

| Bereich | Einstieg | Grenze |
| --- | --- | --- |
| Diskussion und Aufgabe | [Einstiege](src/components/workshop-entry.tsx), [Datenzugriff](src/data/workshop.ts) | Entscheidung über den vorhandenen Verlauf; das Anlegen eines Projekts und die Zuordnung der Aufgabe sind ein gemeinsamer Schreibvorgang. |
| Persönliche Auswahl | [Agentenauswahl](src/components/task-composer.tsx) | Gespeichert werden pro Testkonto nur die beiden Auswahlwerte, keine Schlüssel. |
| Vertrag und Regeln | [Domäne](src/domain/workshop.ts), [Prüfung im Testdienst](../../tests/workshop-preview.mjs) | Serverseitige Prüfung von Konto, Projekt, Stand, Vorgänger, Sichtbarkeit und Auswahl. Keine Freigabe über allgemeine Kommentare. |
| Agent | [Simulator](../../tests/simulated-agent.mjs) | Eingabe ist ein Auftrag, Ausgabe eine feste Beschreibung. Keine Ausführung von HTML oder Agentencode. |
| Prüfung und Auswahl | [Werkstatt](src/screens/workshop.tsx), [Vorschau](src/components/proposal-preview.tsx) | Test und Kommentar sind an eine ID gebunden. Ein neuer Stand erbt keine bestandenen Tests. |

Für eine echte Anbindung **nicht einfach den Simulator durch einen Netzwerkaufruf ersetzen**: Die lokale Projektprobe serialisiert kurze Änderungen. Längere Läufe brauchen eine eigene Warteschlange mit Abbruch, eindeutiger Auftrags-ID, abgetrennten persönlichen Berechtigungen und festem Git-Ausgangsstand. Ein Lauf darf nur den zuvor angezeigten Auftragsumfang erhalten. Ein geteiltes Ergebnis braucht eine unveränderliche Zuordnung zu Basis, Variante und getesteter Änderung. Private Arbeitsanweisungen und temporäre Vorschau-Links gehören nicht in die Projektansicht. Die Vorschau gibt dem lokalen und dem Web-MCP weder Werkzeuge noch Rechte. Für einen echten Push ist eine getrennte Entscheidung über Repository, Zielzweig, Rechte und geprüften Stand nötig.

## Prüfen

```sh
npm --prefix apps/expo run typecheck
npm --prefix apps/expo run lint
npm --prefix apps/expo test
node --test tests/expo-workshop.test.mjs tests/expo-projects.test.mjs tests/expo-web.test.mjs
# Mit Webexport, MITTE_WEBSITE und lokaler Testdatenbank:
node tests/expo-browser.mjs --workshop
node tests/expo-browser.mjs --projects
node tests/expo-browser.mjs
```
