# Bundesrecht in Codex und Claude Code

Mit diesem MCP-Server kann dein KI-Agent das gesamte Bundesrecht durchsuchen, Vorschriften im Wortlaut lesen und Verweisen von Gesetz zu Gesetz folgen. MCP ist ein offener Standard, über den Programme wie Codex und Claude Code zusätzliche Werkzeuge nutzen. Die Gesetze liegen in diesem Repository. Der Server läuft auf deinem Gerät und braucht weder ein Konto bei MITTE OS noch eine Internetverbindung.

Die Texte sind nicht amtlich und ersetzen keine Rechtsberatung.

## Einrichten

Du brauchst Git, Node.js ab Version 24 und etwa 700 MB freien Speicherplatz.

**1. Projekt laden.** Öffne ein Terminal und führe diese Befehle nacheinander aus. Hast du das Projekt schon, genügen `git pull` und `npm ci`.

```bash
git clone https://github.com/christianreber/mitte-os.git
cd mitte-os
npm ci
```

Ersetze in den folgenden Befehlen `/pfad/zu/mitte-os` durch den vollständigen Pfad dieses Ordners. `pwd` zeigt ihn an.

**2. Datenbank erstellen.** Das dauert etwa eine Minute.

```bash
node "/pfad/zu/mitte-os/apps/gesetze/start.mjs" einrichten
```

**3. Agenten verbinden.** Für Claude Code:

```bash
claude mcp add --scope user gesetze -- node "/pfad/zu/mitte-os/apps/gesetze/start.mjs"
```

Für Codex trägst du den Server in `~/.codex/config.toml` ein:

```toml
[mcp_servers.gesetze]
command = "node"
args = ["/pfad/zu/mitte-os/apps/gesetze/start.mjs"]
```

**4. Ausprobieren.** Starte den Agenten neu und frage zum Beispiel: „Welche Vorschriften verweisen auf § 1 des Kündigungsschutzgesetzes?“

Neue Fassungen der Gesetze bekommst du mit `git pull`. Beim nächsten Start erstellt der Server die Datenbank neu und nennt so lange den Fortschritt.

## Was der Agent kann

| Werkzeug | Aufgabe |
| --- | --- |
| `suchen` | Vorschriften und Gesetze nach Stichworten finden |
| `gesetz_ansehen` | Titel, Stand und Gliederung eines Gesetzes zeigen |
| `lesen` | Eine Vorschrift oder einen Absatz im Wortlaut lesen, mit Link zur Quelle |
| `verweise` | Zeigen, was eine Vorschrift nennt und wo sie genannt wird |
| `weg_finden` | Die kürzeste Kette von Verweisen zwischen zwei Stellen suchen |

Alle Werkzeuge lesen nur. Was der Agent liest und wonach er sucht, geht an den Anbieter des KI-Modells, das er verwendet.

## Der Graph

Knoten sind Gesetze, Gliederungsteile, Vorschriften und Absätze. Kanten sind die Verweise im Gesetzestext. Jeder Verweis behält seinen Wortlaut und einen Status:

| Status | Bedeutung | Anteil |
| --- | --- | --- |
| `vorhanden` | Ziel im Bestand gefunden | 82,0 % |
| `extern` | EU-Recht. Der Agent bekommt die Fundstelle, aber keinen Text. | 8,3 % |
| `unklar` | Gesetz nicht eindeutig erkannt | 6,1 % |
| `fehlt` | Die genannte Stelle gibt es im Bestand nicht | 2,5 % |
| frühere Fassung | Der Text meint ausdrücklich eine ältere Fassung | 1,2 % |

Der Bestand umfasst 6.162 Gesetze und Verordnungen mit 109.440 Vorschriften und 554.361 Verweisen.

## Wie zuverlässig sind die Verweise?

Ein Programm erkennt sie im Text. Gemessen am 23. Dezember 2026 zählt ein Verweis nur als richtig, wenn Gesetz, Vorschrift und Absatz stimmen.

| Stichprobe | Absätze | Verweise | Gefunden | Davon korrekt |
| --- | --- | --- | --- | --- |
| A, zur Entwicklung benutzt | 180 | 149 | 100,0 % | 100,0 % |
| B, zur Entwicklung benutzt | 56 | 99 | 97,0 % | 99,0 % |
| **C, unabhängig** | 57 | 103 | 96,1 % | 97,1 % |

Aussagekräftig ist nur C: Diese Gesetze waren bei der Entwicklung nicht geladen, und die Lösung stand fest, bevor die Erkennung darüber lief. Wer die Erkennung anhand von C verbessert, braucht danach eine neue Stichprobe.

- **C ist klein.** Der wahre Anteil liegt mit 95 % Wahrscheinlichkeit grob zwischen 90 und 99 %.
- **Lange Absätze fehlen.** C enthält nur Absätze bis 900 Zeichen. Etwa jeder fünfte ist länger.
- **Niemand hat juristisch gegengeprüft.** Dieselbe KI hat Erkennung und Lösung geschrieben.
- **Bekannte Schwächen** sind „des Gesetzes“ in Verordnungen, abgedruckte Tarifverträge, Normen in Anlagen und lange Aufzählungen mit mehreren Gesetzen.

## Was fehlt

- Landesrecht, Rechtsprechung und frühere Fassungen. EU-Recht erscheint nur als Ziel von Verweisen, ohne Text.
- Bilder und Formeln, die in der Quelle als Bild vorliegen, sowie redaktionelle Anmerkungen. Amtliche Fußnoten stehen am Ende des letzten Absatzes, ihre Zeichen im Fließtext fehlen.
- Eine Suche nach Bedeutung. Der Server sucht nach Wörtern. Begriffe aus der Gesetzessprache finden mehr als Alltagswörter.

## Gesetze aktualisieren

Der Bestand ändert sich nur, wenn ihn jemand aktualisiert. Der Tag des letzten Abrufs steht in [stand.json](../../quellen/gesetze/stand.json) und in jeder Antwort.

```bash
node apps/gesetze/aktualisieren.mjs
```

Der Befehl fragt jedes Gesetz bei [gesetze-im-internet.de](https://www.gesetze-im-internet.de/) an und lädt nur geänderte. Aus Rücksicht auf den Dienst lässt er Pausen und braucht dafür etwa 40 Minuten. Prüfe danach mit `git diff --stat`, was sich geändert hat, und reiche es als Pull Request ein. Nach einer Änderung an [einlesen.mjs](einlesen.mjs) lädt der Zusatz `alles` alle Gesetze neu.

## Wenn etwas nicht funktioniert

- **Der Agent findet die Gesetze nicht.** `claude mcp list` und `codex mcp list` zeigen die eingerichteten Server. Prüfe den Pfad und mit `node --version` die Version von Node.js.
- **„Die Datenbank wird gerade erstellt.“** Warte den Fortschritt ab. Mit Schritt 2 der Einrichtung erledigst du das vorab.
- **Du brauchst den Speicherplatz.** Die Datenbank liegt unter `~/.cache/mitte-os/gesetze/`. Du kannst sie jederzeit löschen, der Server erstellt sie neu.

## Aufbau

- [aktualisieren.mjs](aktualisieren.mjs) lädt über [quelle.mjs](quelle.mjs) die Gesetze. [einlesen.mjs](einlesen.mjs) macht daraus Text, [bestand.mjs](bestand.mjs) legt ihn in [quellen/gesetze](../../quellen/gesetze/) ab: je Gesetz eine Datei, je Absatz eine Zeile.
- [verweise.mjs](verweise.mjs) erkennt die Verweise mit den Gesetzesnamen aus [namen.mjs](namen.mjs).
- [datenbank.mjs](datenbank.mjs) erstellt daraus den Graphen als SQLite-Datenbank. Sie liegt nur auf deinem Gerät.
- [start.mjs](start.mjs) startet den Server, [dienst.mjs](dienst.mjs) stellt die Abfragen aus [abfragen.mjs](abfragen.mjs) als Werkzeuge bereit.
- [pruefung](pruefung/) misst die Erkennung (`messen.mjs`), zählt Verweise ohne Ziel (`ziele.mjs`) und vergleicht den eingelesenen Text Zeichen für Zeichen mit der Quelle (`verlust.mjs`).

`npm test` prüft alles mit zwei erfundenen Gesetzen und braucht dafür kein Netz.

## Entscheidung und offene Einwände

**Entscheidung.** Die Gesetze liegen als Textdateien im Repository. Damit braucht das Projekt keinen eigenen Dienst, jede Änderung ist in der Versionsgeschichte sichtbar, und alle arbeiten mit demselben Stand. Der Graph entsteht auf dem eigenen Gerät, weil die Datenbank für GitHub zu groß ist und sich vollständig aus den Texten ergibt.

**Alternativen.** Ein Server im Internet würde die Installation ersparen, kostet aber Betrieb und Pflege. Jedes Mitglied könnte die Gesetze selbst laden. Das belastet die Quelle, dauert lange und führt zu verschiedenen Ständen. Die Datenbank als Download anzubieten wäre schneller, trennt aber die Texte von ihrer Geschichte.

**Offene Einwände.**

- Das Repository wächst um etwa 41 MB und mit jeder Aktualisierung weiter. Alle laden das mit, auch wer die Gesetze nicht braucht. Sollten sie später in ein eigenes Repository?
- Niemand ist für die Aktualisierung zuständig. Soll sie jemand übernehmen oder automatisch laufen?
- Ein falsch erkannter Verweis kann einen Agenten in die Irre führen. Reicht der Hinweis auf den Wortlaut, oder braucht es vor politischer Arbeit eine juristische Prüfung?
