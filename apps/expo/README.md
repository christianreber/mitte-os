# MITTE OS mit Expo

Eine gemeinsame Codebasis für Web, iOS und Android mit Expo SDK 58, Expo Router und React Native Web. Die App nutzt den bestehenden Dienst und dieselben Rechte wie die Weboberfläche. Eine eigene Datenhaltung gibt es nicht.

**Enthalten:** Start mit Posteingang, Aufgaben, Diskussionen mit Antworten, Bewertungen und Umfragen, Direkt- und Gruppennachrichten, Mitglieder, Anmeldung mit zweitem Faktor und die Einwilligung vor dem Arbeitsbereich. Der Chat bietet Antworten mit Sprung zum Original, Reaktionen mit Namen, Schreibanzeige, Lesestatus, Erwähnungen, Bilder, Details und Meldungen. Antworten, Reaktionen und Schreibanzeige erscheinen, sobald der Dienst sie anbietet (`profil.chat`). [Bots](../../docs/bots.md) tragen überall ein Zeichen. In Gruppengesprächen und Diskussionen zeigt die App vor dem Senden, was an Devin geht, und danach den Stand der Sitzung. Mitgliederliste und Profil zeigen das Karma einschließlich der Punkte für [gemergte Pull Requests](../../docs/bots.md#karma-für-gemergte-pull-requests). Alle übrigen Bereiche, auch die Verwaltung der Bots, öffnen die bisherige Weboberfläche.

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

Danach `http://127.0.0.1:4328/os/home` öffnen. `npm run test:expo` prüft den Export, alle Wege im Chat und die Bots mit erfundenen Daten in Chrome.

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

## Aufbau

| Ordner | Aufgabe |
| --- | --- |
| `src/app` | Routen. Die Dateinamen sind die Adressen unter `/os`. Die bisherigen deutschen Adressen leitet der Dienst weiter, siehe `src/domain/routes.ts`. |
| `src/screens`, `src/components` | Oberfläche. `.web.tsx` und `.ios.tsx` ersetzen einzelne Teile je Plattform. |
| `src/data` | Sitzung, Abgleich, Speichern und Chat |
| `src/domain` | Regeln ohne Oberfläche, geprüft in `tests/` |

Die Sicherheitsregeln des Dienstes verbieten eingebettete Stile. Neue Web-Abhängigkeiten deshalb mit `npm run test:expo` prüfen. Der Test meldet jeden Verstoß.
