# An MITTE OS mitarbeiten

Beginne mit einem konkreten Anwendungsfall. Was ist heute schwierig, was soll nach der Änderung gelingen und woran erkennt jemand beim Testen den Unterschied? Verlinke die Aufgabe aus MITTE OS, wenn es eine gibt. Beschreibe das Ziel auch für Menschen ohne Zugang zum internen Arbeitsbereich.

## Verantwortung für Code

Lies den [Verhaltenskodex](CODE_OF_CONDUCT.md) und die [Sicherheitsrichtlinien](SECURITY.md). Vertrauliche Hinweise gehören in den dort beschriebenen Meldeweg.

Reiche nur eigene oder passend lizenzierte Beiträge ein und nenne übernommene Quellen und Lizenzen. Verwende erfundene Testdaten. Entferne Schlüssel, personenbezogene Daten und private Protokolle vor dem Einreichen. Versteckte Zugänge und schädliche Funktionen sind unzulässig. Das gilt auch für Code aus KI-Apps. Eine zweite Person soll Änderungen vor der Veröffentlichung prüfen. Verdächtigen Code nicht ausführen und vertraulich über den [Meldeweg](dokumentation/inhaltsschutz.md) melden.

## Lokal prüfen

Nutze einen kurzen Arbeitszweig mit einem beschreibenden Namen, etwa `diskussionen-lesestand`. Beschränke einen Pull Request auf eine nachvollziehbare Änderung. Für die Webversion brauchst du Node.js ab Version 24 und Git.

```sh
git submodule update --init quellen/mitte.de
npm ci --ignore-scripts
export MITTE_WEBSITE="$PWD/quellen/mitte.de/website"
```

Starte für die Entwicklung mit dem betroffenen Ablauf. Bei den Termindetails genügen zum Beispiel `node --test tests/termine.test.mjs` für die Terminregeln und `node tests/termine-browser.mjs` für die Oberfläche in Chrome. Die [lokale Vorschau](dokumentation/lokaler-test.md) bietet Testkonten zum Ausprobieren.

Für Änderungen an Berechtigungen, E-Mails und Anmeldung führe auch die betroffenen Tests mit PostgreSQL aus. Für einen vollständigen lokalen Lauf verwende `npm test` und die beiden Befehle im folgenden Block. Einen einzelnen Datenbanktest kannst du im selben Block direkt aufrufen, etwa `node --test tests/termine.staging.mjs`.

Führe den Block im selben Terminal aus. Die Datenbank läuft kurzzeitig in einem eigenen Ordner und ist nur lokal erreichbar. Die Tests legen eigene Konten an und fangen E-Mails ab.

```sh
(
  set -eu
  export PATH="$(pg_config --bindir):$PATH"
  MITTE_TEST_SOCKET="$(mktemp -d /tmp/mitte-test.XXXXXXXX)"
  export MITTE_TEST_SOCKET MITTE_TEST_PORT=55892
  export PGDATA="$MITTE_TEST_SOCKET/datenbank"
  initdb -A trust --encoding=UTF8 --locale=C
  pg_ctl -l "$MITTE_TEST_SOCKET/ablauf.log" -o "-h '' -k $MITTE_TEST_SOCKET -p $MITTE_TEST_PORT" start
  trap 'pg_ctl -m fast stop && rm -rf "$MITTE_TEST_SOCKET"' EXIT
  npm run test:staging
  npm run test:browser
)
```

Die [automatische Qualitätssicherung](.github/workflows/pruefen.yml) prüft die aktuelle App mit dem neuen Webdienst auf Apple Silicon, Intel und unter Windows auf x64 und ARM64. Je nach [Prüfumfang](dokumentation/staging.md#automatische-prüfung-und-testversion) kommen frühere Fassungen und die Windows-Installation dazu. Für den Vergleich werden die Git-Markierungen der Veröffentlichungen benötigt. Auf einem Mac mit PostgreSQL kannst du dasselbe lokal ausführen.

```sh
(
  set -e
  cd apps/desktop
  npm ci --ignore-scripts
  ./node_modules/.bin/install-electron
  npm run test:kompatibilitaet
)
```

## Schrift im Arbeitsbereich

- Nutze die Systemschrift aus `apps/web/gestaltung.css`. Die gemeinsame Regel `font-synthesis-weight: none` verhindert, dass Chrome auf dem Mac Zeichen künstlich verdickt. Lass sie auch für neue Ansichten, Dialoge und Schaltflächen gelten.
- Listentitel wie Aufgaben und Releases verwenden die gemeinsame `strong`-Regel mit Gewicht 460. Beschreibungen bleiben bei 400. Nutze 550 für Überschriften. Bewusste Hervorhebungen wie ungelesene Beiträge behalten ihren eigenen Stil.
- Vergleiche bei Änderungen die Darstellung in Chrome und Safari auf dem Mac mit der Aufgabenliste, jeweils schmal und breit. Prüfe in den Entwicklerwerkzeugen die tatsächlich berechneten Schriftwerte. Ergänze bei neuen Listen den Vergleich in `tests/browser.mjs` und führe diese Datei mit der lokalen Testdatenbank aus.

## Helle und dunkle Darstellung

- Verwende die Farbvariablen aus `apps/web/gestaltung.css`. Text auf `--schrift`, `--gruen` oder `--mitteilung` erhält `--kontrast`, damit er in beiden Darstellungen lesbar bleibt.
- Braucht eine Stelle eine feste Farbe, ergänze die dunkle Entsprechung in `apps/web/farbschema.css`.
- Prüfe neue Ansichten unter **Kontomenü → Darstellung** hell und dunkel. `node tests/farbschema-browser.mjs` misst den Kontrast der Texte in der dunklen Darstellung. Ergänze dort neue Seiten. Braucht eine Ansicht die Datenbank, rufe `dunkelLesbar` aus `tests/kontrast.mjs` in ihrem Browser-Test auf.

## Änderungen prüfen

| Bereich | Was sollte ein zweites Mitglied nachvollziehen können? |
| --- | --- |
| Oberfläche | Schmale und breite Ansicht, Tastaturnavigation, verständliche Schaltflächen, leere Listen und lange Texte |
| Eingaben | Entwürfe überstehen Datenabgleich und Netzfehler. Eine wiederholte Aktion erzeugt keinen zweiten Eintrag. |
| Rechte und Versand | Ein Mitglied ohne Berechtigung erhält auch über die Schnittstelle keine Daten. Der Test zeigt Empfänger, Inhalt und Auslöser einer E-Mail. |
| Gemeinsame Daten | Alte und neue Versionen lesen und ändern dieselben Einträge, ohne unbekannte Felder zu verlieren. Gleichzeitige Änderungen bleiben erhalten oder führen zu einem verständlichen Konflikt. |
| [KI-Apps über MCP](apps/mcp/) | Prüfe bei jeder Codeänderung beide Zugänge (lokal und per Link). Bleiben Ergebnisse, Links und Rechte korrekt? Teste bei Änderungen auch den reinen Lesezugriff, getrennte Freigaben und den Widerruf. Dokumentiere die Auswirkungen oder begründe kurz, warum es keine gibt. |
| Desktop | Eine geöffnete App erkennt Änderungen an der Oberfläche. Entwürfe, laufende Übertragungen und die Sitzung bleiben geschützt. |

Der Abschnitt **Auswirkungen auf KI-Apps (MCP)** in der [Vorlage](.github/pull_request_template.md) ist bei jeder Codeänderung Pflicht. Nenne für beide Zugänge die Änderung oder kurz den Grund, warum sie unberührt bleiben. Prüfe neue Werkzeuge mit den bisherigen Freigaben und danach mit den neuen. Ergänze bei Bedarf die [Anleitung](apps/mcp/README.md), den [lokalen Test](tests/mcp.test.mjs) und die [Prüfung des Webzugangs](tests/mcp-zugang.staging.mjs). Die regulären Tests führen diese Prüfungen bei jedem Pull Request aus.

Beschreibe im Pull Request die zutreffenden Fälle mit kurzen Testschritten und Ergebnis. Ein Vorher-Nachher-Bild mit Beispieldaten hilft bei visuellen Änderungen. Melde Sicherheitsprobleme vertraulich an die Projektverwaltung. Persönliche Daten, Schlüssel und echte Bewerbungen bleiben außerhalb von GitHub.

## Staging und Veröffentlichung

1. Reiche den Pull Request für `staging` ein. Die automatischen Tests laufen lokal auf den Prüfmaschinen. Das Team prüft die Änderung vor der Übernahme.
2. Nach erfolgreicher Prüfung des Zweigs `staging` startet die Veröffentlichung auf [staging.mitte.de](https://staging.mitte.de/). Vergleiche die [Versionskennung](https://staging.mitte.de/gesundheit/version) mit dem geprüften Commit. Prüfe die [Betriebsbereitschaft](https://staging.mitte.de/gesundheit) und die betroffenen Ansichten.
3. **Staging und mitte.de teilen Konten, Dateien und Inhalte.** Schon das Öffnen einer Diskussion kann den Lesestand ändern. Bei aktivem [Staging-Versand](dokumentation/staging.md#echter-mailversand-auf-staging) können alle Mitglieder echte E-Mails erhalten. Versandtests ausschließlich lokal mit erfundenen Konten durchführen. Ein dort erstellter Beitrag kann später im echten E-Mail-Rückblick erscheinen. Nutze für Testeinträge und Löschversuche die lokale Datenbank.
4. Übernimm nach Freigabe den geprüften Stand in `main`. Prüfe gemäß [Betriebsanleitung](dokumentation/staging.md) die tatsächlich ausgelieferte Version und den betroffenen Weg auf [mitte.de](https://mitte.de/). Plane bei Datenänderungen vorab, wie die bisherige Fassung weiterlaufen kann und welche Sicherung nötig ist.
5. Danke den Beteiligten im Pull Request und nenne Nachbesserungen, Teststand und Veröffentlichung. Verlinke Commit und vorhandenen Changelog-Eintrag. Aktualisiere die zugehörige Aufgabe und entferne nur vollständig übernommene Arbeitszweige. Dauerhaft bleiben `main` und `staging`.

## Changelog und öffentliche Updates

Die [Versionsbeiträge](apps/web/neuerungen.js) versorgen den internen Changelog, den Morgenüberblick und die [öffentliche Website](https://mitte.de/updates/). Bei einer neuen Version zuerst die Reihenfolge festlegen. Erst `oeffentlich:true` gibt alle Beiträge dieser Version einschließlich GitHub-Namen und Verweisen zur Veröffentlichung frei. Texte als Klartext eintragen, Verweise gesondert angeben.

Ohne Freigabe für ein Profilfoto kann ein Beitrag unter dem öffentlichen GitHub-Namen mit `nurInitiale:true` erscheinen. Webdienst und Changelog zeigen dann ausschließlich den Anfangsbuchstaben. Entferne die Einstellung erst nach der Freigabe und der Zuordnung des Kontos.

Bei der ersten Mitwirkung prüft die Verwaltung gemeinsam mit der Person die Zuordnung zum MITTE-Konto und die Freigabe des Profilfotos. Sie hinterlegt den GitHub-Namen in Kleinbuchstaben einmalig in `mitte.konto.beitragskonto`. Ein selbst eingetragener Profillink reicht dafür nicht aus. Die Website zeigt nur bei einem öffentlichen Beitrag das aktuelle Profilfoto als 96 × 96 Pixel große Vorschau. Die Zuordnung lässt sich mit `NULL` aufheben. Fotografien, Kontonummern und interne Bildadressen gehören nicht ins Repository.

Nach der Veröffentlichung auf Staging prüft `node tests/beitragsbilder.mjs` jeden Beitrag und jedes Bild ohne Anmeldung. Vor der Übernahme in den Livebetrieb fehlende Zuordnungen klären. Nach dem Wechsel auf `main` mit `node tests/beitragsbilder.mjs https://mitte.de` nachprüfen, sobald die öffentliche Versionsliste aktuell ist.

Ein Ausblick erhält `vorschau:true`. Für die Versionsmeldung im OS gilt weiterhin `aktuelleVersion`. Nur Gruppen mit Datum und Kurzfassung erscheinen im Morgenüberblick. Die Auswahl der drei hervorgehobenen Beiträge auf der Website erfolgt über die Symbole in `auswahl`. Vergleiche bei Änderungen `/updates/` und `/os/neuigkeiten` und führe `node --test tests/updates.test.mjs tests/persoenlich.test.mjs` aus.
