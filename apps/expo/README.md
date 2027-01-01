# MITTE OS mit Expo

Eine gemeinsame Codebasis für Web, iOS und Android mit Expo SDK 58, Expo Router und React Native Web. Die App nutzt den bestehenden Dienst und dieselben Rechte wie die Weboberfläche. Eine eigene Datenhaltung gibt es nicht.

**Enthalten:** Start mit Posteingang, Aufgaben, Diskussionen mit Antworten, Bewertungen und Umfragen, Direkt- und Gruppennachrichten, Mitglieder, Anmeldung mit zweitem Faktor und die Einwilligung vor dem Arbeitsbereich. Antworten, Reaktionen und die Tippanzeige im Chat erscheinen, sobald der Dienst sie anbietet (`profil.chat`). Alle übrigen Bereiche öffnen die bisherige Weboberfläche.

## Entwickeln

```sh
npm ci
npm run typecheck
npm run lint
npm test
```

**Web.** Die Browser-Sitzung gilt nur für dieselbe Adresse. Deshalb wird der Export zusammen mit dem Dienst geprüft. Dazu im Hauptverzeichnis eine Testdatenbank wie in der [Anleitung für Beiträge](../../CONTRIBUTING.md#lokal-prüfen) starten:

```sh
npm --prefix apps/expo run export:web
MITTE_WEB=expo node tests/collaboration-preview.mjs 4328
```

Danach `http://127.0.0.1:4328/os/home` öffnen. `npm run test:expo` prüft den Export mit erfundenen Daten in Chrome.

**iOS und Android.** Die App enthält eigene native Module und braucht deshalb einen Entwicklungs-Build statt Expo Go. Die Verzeichnisse `ios/` und `android/` erzeugt Expo, sie gehören nicht ins Repository.

```sh
EXPO_PUBLIC_MITTE_SERVER=http://127.0.0.1:4328 npm run ios
adb reverse tcp:4328 tcp:4328
EXPO_PUBLIC_MITTE_SERVER=http://127.0.0.1:4328 npm run android
```

Ohne `EXPO_PUBLIC_MITTE_SERVER` verwendet die App `https://mitte.de` mit echten Daten. Schreib- und Versandtests nur lokal ausführen.

## Auf mitte.de/os ausliefern

Der Dienst liefert den Export nur mit `MITTE_WEB=expo` aus. Ohne diese Einstellung bleibt alles wie bisher. Vor dem Einschalten den Build auf Render ergänzen:

```sh
npm ci --omit=dev --ignore-scripts && npm --prefix apps/expo ci --ignore-scripts && npm --prefix apps/expo run export:web
```

Fehlt der Export, startet der Dienst mit eingeschaltetem Schalter nicht. Zum Zurückschalten `MITTE_WEB` entfernen und neu starten. Daten und Schnittstellen bleiben unverändert. Welche Adressen die Expo-App beantwortet, steht in [expo-web.mjs](../staging/expo-web.mjs). Die Desktop-Apps behalten die bisherige Oberfläche, weil ihre Mitteilungen, Zähler und Anrufe darauf aufbauen.

## Aufgabenwerkstatt lokal testen

Mit [`--workshop` statt `--projects`](workshop.md) geht der Weg von der Diskussion über eine begründete Entscheidung zur Aufgabe und dann zum Projekt. Mitglieder können beitreten, simulierte Vorschläge teilen, einzeln testen und eine Fassung für einen simulierten Push auswählen. Nur mit Testdaten, ohne echte Agenten oder Git-Schreibzugriff.

## Projektgespräche lokal testen

Diese Vorschau läuft nur mit erfundenen Daten. **Ohne `--projects` bleibt die bisherige Navigation aktiv.**
Mit Node 24 im Hauptverzeichnis zuerst das [Submodul und die isolierte PostgreSQL-Instanz](../../CONTRIBUTING.md#lokal-prüfen) vorbereiten. Dann im selben Terminal:

```sh
npm --prefix apps/expo ci --ignore-scripts
npm --prefix apps/expo run export:web
MITTE_WEB=expo node tests/collaboration-preview.mjs 4328 --projects
```

[Start öffnen](http://127.0.0.1:4328/os/home) und mit den [lokalen Testkonten](../../docs/local-test.md) anmelden. Für zwei gleichzeitige Sitzungen Kim und Max in getrennten Browserprofilen verwenden.

1. Als Kim links **MITTE OS → Kontomenü → Profil bearbeiten → Profilbild und Name** aufklappen. Eine Antwort schreiben und die verknüpfte Aufgabe öffnen. Über **Zum Gespräch** zurückkehren.
2. **Abschnitt anlegen**, über das Menü umbenennen und mit **+** einen Thread oder einen benannten Unterchat anlegen. Den Unterchat auf **Konto wechseln** ziehen. Adresse, Verlauf und Aufgaben bleiben erhalten; **Zum Ursprung** öffnet den ersten Thread. Einen Thread auf die Abschnittsüberschrift ziehen. Ablegen auf einem gleichartigen Eintrag sortiert davor ein. Ohne Maus im Gespräch **Verschieben** wählen. In der nativen App liegen Projekte und Teams unter **Mehr**.
3. Über **Mitglieder** Personen vormerken. Das ändert keine Leserechte. **@** im Eingabefeld bietet Mitglieder und nicht verbundene KI-Assistenten an. Es gibt keinen Modellaufruf.
4. Unter **Diskussionen** aus der Frage zum nächsten Treffen ein Projekt erstellen. Die Frage bleibt unter Diskussionen; beide Seiten verweisen aufeinander.
5. Unter **Teams → Offene Runde** eine Nachricht und einen festen Termin für die angezeigten Mitglieder anlegen. Im zweiten Fenster als Max prüfen. Der Teamchat ist kein Direktchat. Für den Termin sind 45 Minuten und eine Adresse oder ein HTTPS-Link vorgesehen. Es wird kein Videodienst gestartet.

[Projektchat im Browser](screenshots/web-project.webp) · [Schmale Navigation](screenshots/web-tree.webp) · [Team mit Termin](screenshots/web-team.webp)

**Daten und Grenzen:** Projekte, Fragen mit Antworten, Aufgaben und Termine verwenden die bestehenden Testdaten und Regeln. Die Struktur, vorgemerkten Mitglieder, Teambeiträge und Zuordnungen zu Terminen hält nur der lokale Vorschauprozess im Speicher. Projektgespräche sind wie andere Fragen für alle Mitglieder sichtbar. Der Teamchat prüft den Empfängerkreis beim Schreiben und die aktuelle Mitgliedschaft beim Lesen. Beim Stoppen der Testinstanz endet die Probe. Für die normale Vorschau ohne `--projects` neu starten. Keine Migration und kein zusätzlicher MCP-Zugriff.

**Tests** (nach dem Webexport mit gesetztem `MITTE_TEST_SOCKET`):

```sh
npm --prefix apps/expo run typecheck
npm --prefix apps/expo run lint
npm --prefix apps/expo test
node --test tests/expo-projects.test.mjs tests/expo-web.test.mjs
node tests/expo-browser.mjs --projects
node tests/expo-browser.mjs
```

## Aufbau

| Ordner | Aufgabe |
| --- | --- |
| `src/app` | Routen. Die Dateinamen sind die Adressen unter `/os`. Die bisherigen deutschen Adressen leitet der Dienst weiter, siehe `src/domain/routes.ts`. |
| `src/screens`, `src/components` | Oberfläche. `.web.tsx` und `.ios.tsx` ersetzen einzelne Teile je Plattform. |
| `src/data` | Sitzung, Abgleich, Speichern und Chat |
| `src/domain` | Regeln ohne Oberfläche, geprüft in `tests/` |

Die Sicherheitsregeln des Dienstes verbieten eingebettete Stile. Neue Web-Abhängigkeiten deshalb mit `npm run test:expo` prüfen. Der Test meldet jeden Verstoß.
