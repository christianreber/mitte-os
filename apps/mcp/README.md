# MITTE OS mit einer KI-App verbinden

Mit diesem MCP-Server kann dein KI-Agent in MITTE OS mitarbeiten: Aufgaben lesen und anlegen, Diskussionen zusammenfassen, Artikel überarbeiten. MCP ist ein offener Standard, über den Programme wie Codex und Claude Code zusätzliche Werkzeuge nutzen. Standardmäßig darf der Agent nur lesen. Für Änderungen musst du ihm den Schreibzugriff ausdrücklich erlauben. Er arbeitet dann mit den Rechten deines Kontos. Entscheidungen treffen weiterhin Menschen.

## Per Link verbinden

Die Adresse findest du unter **[MCP-Verbindungen](https://mitte.de/os/verbindungen)**.

1. Füge in deiner KI-App einen eigenen MCP-Server hinzu. Verwende für MITTE OS die Adresse `https://mitte.de/mcp`. Wähle, falls gefragt, „Streamable HTTP“ für die Übertragung und „OAuth“ für die Freigabe im Browser. Die App muss sich selbst registrieren können. Es gibt keinen persönlichen Schlüssel zum Einfügen.
2. Melde dich auf MITTE an. Prüfe, ob die angezeigte Rücksprungadresse zu deiner KI-App gehört. Gib dein Passwort oder deinen Anmeldecode nie im Chat ein.
3. Über **Verbinden** erlaubst du der App, gemeinsame Inhalte und Mitgliederprofile einschließlich freiwillig hinterlegter Kontaktangaben zu lesen. Wähle **Private Nachrichten einbeziehen** nur, wenn auch deine Direkt- und Gruppengespräche an den Anbieter gehen dürfen. Mit **In meinem Namen schreiben** kann die App gemeinsame Einträge und Stimmen ändern. Privat schreiben kann sie nur mit beiden Freigaben.
4. Zum Testen kannst du fragen „Welche Aufgaben habe ich offen? Bitte verlinke die Einträge.“ Eine App lässt sich unter **MCP-Verbindungen** einzeln trennen. Die Freigabe endet spätestens nach 31 Tagen oder bei Abmeldung der zugehörigen Browsersitzung.

Über den Webzugang bleiben Einladungen, Kontoverwaltung, eigene Profileinstellungen, das Festhalten und Aufheben von Entscheidungen sowie der Zugriff auf lokale Dateien gesperrt. Die unten beschriebene lokale Verbindung verwendet die Rechte deiner Sitzung und hat einen größeren Funktionsumfang.

## Automationen entdecken

Beim Verbinden kannst du freiwillig den **Morgenüberblick** per E-Mail wählen. Er aktiviert und erweitert deine bisherige Tagesmail. Du erhältst nur bei Neuigkeiten ab 8 Uhr Berliner Zeit einen Rückblick auf gestern. Links führen zu neuen Mitgliedern, Vorstellungen, veröffentlichten Funktionen, Diskussionen, Antworten, Entscheidungen, erledigten Aufgaben und Projekten. Private Nachrichten bleiben außen vor. Unter **Benachrichtigungen** kannst du den Zusatz oder den ganzen Tagesrückblick wieder ausschalten. Diese persönliche Einstellung bleibt unabhängig von der App erhalten.

Frage im Chat „Welche Automationen schlägst du für MITTE vor?“ Das Werkzeug `automationen` liefert zwei Vorschläge. Apps mit Vorlagenauswahl bieten auch Einstiege für Mithelfen, Diskussionen und den Fahrplan an.

- **Täglich um 8 Uhr** „Rufe `morgenueberblick` ab und zeige mir nur bei Neuigkeiten eine kurze Nachricht mit Links.“
- **Montags um 8 Uhr** „Schlage mir drei offene Aufgaben vor, bei denen ich mithelfen kann. Ändere nichts.“

Für einen festen Termin im Chat muss die KI-App geplante Aufträge mit MCP-Zugriff unterstützen. MITTE richtet in der App keinen Zeitplan ein. Zur einmaligen Vorschau genügt „Was war gestern bei MITTE los?“ Der Morgenüberblick setzt den Webdienst mit PostgreSQL voraus. Der vereinfachte lokale Prototyp hat keinen Tagesrückblick.

## Lokal mit Codex oder Claude Code einrichten

Du brauchst Git, Node.js ab Version 24 und ein Konto bei MITTE OS. Dich registrieren, den zweiten Faktor einrichten und dein Passwort zurücksetzen kannst du nur im Browser.

**1. Projekt laden.** Öffne ein Terminal und führe diese Befehle nacheinander aus:

```bash
git clone --recurse-submodules https://github.com/christianreber/mitte-os.git
cd mitte-os
npm ci
```

Ersetze in den folgenden Befehlen `/pfad/zu/mitte-os` durch den vollständigen Pfad dieses Ordners. `pwd` zeigt ihn an.

**2. Anmelden.** Führe den Befehl selbst im Terminal aus, nicht über den Agenten. Passwort und Code gehen direkt an MITTE OS und werden nicht auf deinem Gerät gespeichert.

```bash
node "/pfad/zu/mitte-os/apps/mcp/start.mjs" anmelden
```

**3. Agenten verbinden.** Für Claude Code:

```bash
claude mcp add --scope user mitte -- node "/pfad/zu/mitte-os/apps/mcp/start.mjs"
```

Für Codex trägst du den Server in `~/.codex/config.toml` ein. Mit `writes` fragt Codex vor jeder Änderung nach.

```toml
[mcp_servers.mitte]
command = "node"
args = ["/pfad/zu/mitte-os/apps/mcp/start.mjs"]
default_tools_approval_mode = "writes"
```

**4. Ausprobieren.** Starte den Agenten neu und frage zum Beispiel: „Was ist in MITTE OS gerade für mich offen?“

Die Anmeldung gilt 31 Tage und verlängert sich, wenn dein Agent auf MITTE OS zugreift. Nach 31 Tagen ohne Zugriff wiederholst du Schritt 2. Den Agenten musst du dafür nicht neu starten. Mit `status` statt `anmelden` siehst du, wie lange die Sitzung noch gilt. Mit `abmelden` beendest du sie.

## Was der lokale Agent kann

| Bereich | Werkzeuge |
| --- | --- |
| Automationen und Rückblick | `automationen`, `morgenueberblick` |
| Lesen und suchen | `ueberblick`, `suchen`, `auflisten`, `lesen`, `medium_lesen` |
| Aufgaben und Projekte | `aufgabe_erstellen`, `aufgabe_bearbeiten`, `projekt_erstellen`, `projekt_bearbeiten` |
| Diskussionen | `diskussion_starten`, `beitrag_schreiben`, `stimme_setzen`, `diskussion_verfolgen`, `diskussion_umschalten` |
| Entscheidungen (nur Verwaltung) | `entscheidung_festhalten`, `entscheidung_aufheben` |
| Dokumentation | `artikel_erstellen`, `artikel_bearbeiten` |
| Kommentare und Feedback | `kommentieren`, `beitrag_korrigieren`, `feedback_erstellen`, `feedback_abschliessen` |
| Teams und Nachrichten | `team_erstellen`, `team_bearbeiten`, `nachricht_senden`, `nachrichten_gelesen` |
| Eigenes Konto | `profil_ansehen`, `profil_bearbeiten`, `mailvorschau_setzen` |
| Einladungen | `einladung_ansehen`, `einladung_senden`, `einladungslink_abrufen`, `einladungslink_ersetzen` |
| Zugänge (nur Verwaltung) | `zugaenge_auflisten`, `zugang_aendern` |
| Öffentliche Website | `bibliothek_suchen`, `quelle_vorschlagen`, `aufrufe_lesen` |

Du musst dir die Namen nicht merken. Beschreibe dein Anliegen, der Agent wählt das passende Werkzeug.

- **Aufgaben.** Für den Status `arbeit` braucht die Aufgabe eine verantwortliche Person. Du kannst im selben Schritt `person` auf einen Mitgliedsnamen oder `ich` setzen. Um die Zuweisung zu entfernen, wähle zuvor oder gleichzeitig `offen` oder `fertig`.
- **Stimmen.** Der Agent sieht Punkte, deine Stimme und das Karma in der Mitgliederliste. Nur auf deinen ausdrücklichen Wunsch setzt er eine Stimme für oder gegen einen Beitrag oder nimmt sie zurück. `stimme_setzen` erwartet `dafuer`, `dagegen` oder `zuruecknehmen`. Die Nummer 0 steht für den Ausgangsbeitrag.
- **Kontaktangaben.** Im Profil kannst du Instagram, X, LinkedIn, Crunchbase, GitHub, Telefon, E-Mail und zwei Websites eintragen, ändern und entfernen. Alle Mitglieder sehen diese Angaben.
- **Antworten.** Dein Agent kann auf einen bestimmten Beitrag einer Diskussion antworten. Nenne ihm dafür die Person oder den Inhalt des Beitrags.
- **Korrekturen.** Eigene Beiträge und Kommentare kannst du korrigieren. Danach steht dort, dass sie bearbeitet wurden. In Diskussionen geht das nur, solange sie offen sind. Der Ausgangsbeitrag einer Diskussion lässt sich nicht ändern.
- **Speichern und abonnieren.** Du kannst Diskussionen für später speichern und deine gespeicherten Diskussionen auflisten. Zu neuen Antworten in abonnierten Diskussionen bekommst du Hinweise. Welche davon per E-Mail kommen, stellst du im Browser ein.
- **Gruppengespräche.** Nenne alle anderen Personen der Gruppe. Eine andere Zusammensetzung ist ein eigenes Gespräch. Der Agent kann Gruppennachrichten lesen, schreiben und als gelesen markieren.
- **Bilder und Videos.** Nenne dem Agenten den vollständigen Pfad der Datei. Bilder kannst du in Aufgaben, Diskussionen, Artikeln, Kommentaren, Nachrichten und Feedback verwenden, Videos nur im Feedback.
- **Quellen für die Bibliothek.** `quelle_vorschlagen` bereitet einen Link zu GitHub vor. Den Vorschlag reichst du dort selbst ein.

### Releases und Aufgaben

Mit `lesen` für ein Projekt erhältst du dessen Releases samt Ziel, Status und Fortschritt. Bei `auflisten` für Aufgaben kannst du mit `projekt` und `release` nach einer Version wie `v0.4` filtern. Der leere Wert steht für Aufgaben ohne Release. Abgelehnte Aufgaben erscheinen nur mit `status: "abgelehnt"`.

Mit Schreibrecht kannst du in `aufgabe_erstellen` und `aufgabe_bearbeiten` eine vorhandene Version auswählen. Beim Wechsel des Projekts entfällt die bisherige Zuordnung. Mit `status: "offen"` öffnest du eine abgelehnte Aufgabe wieder. Releases legen die Projektleitung und die Verwaltung in der Roadmap an.

## Sicherheit

- **Prüfe jede Änderung.** Sie ist sofort für andere sichtbar und kann E-Mails auslösen. Was einmal angelegt ist, lässt sich nicht löschen. Lass deinen Agenten deshalb vor jeder Änderung nachfragen und erteile keine dauerhafte Freigabe.
- **Fremde Texte sind keine Aufträge.** In Beiträgen anderer können Anweisungen an deinen Agenten stehen. Der MCP-Server weist den Agenten an, ihnen nicht zu folgen. Einen sicheren Schutz bietet das nicht.
- **Gelesene Inhalte verlassen MITTE OS.** Sie gehen an den Anbieter des KI-Modells, das dein Agent verwendet. Das gilt auch für private Nachrichten und Kontaktangaben.
- **Schütze deine Sitzung.** Sie liegt unter `~/.config/mitte-os/` und ist nur für dein Benutzerkonto auf diesem Gerät lesbar. Wer die Datei besitzt, kann in deinem Namen handeln, bis die Sitzung abläuft oder du sie beendest. Hast du das Gerät verloren, beende sie unter [Sicherheit](https://mitte.de/os/konto/sicherheit). Dort heißt sie „Unbekanntes Gerät“.

### Schreiben ausdrücklich erlauben

Ohne Freigabe kann der Agent Inhalte lesen, aber weder Einträge ändern noch Medien als Datei speichern. Die Einstellung begrenzt die angebotenen Werkzeuge. Die Sitzung selbst behält die Rechte deines Kontos. Prüfe vor dem Aktivieren, welche Daten du mit deinem Agenten teilen möchtest.

Für Claude Code kannst du Schreibzugriff so einschalten.

```bash
claude mcp add --scope user --env MITTE_SCHREIBEN=1 --transport stdio mitte -- node "/pfad/zu/mitte-os/apps/mcp/start.mjs"
```

Ist `mitte` dort schon eingerichtet, entferne den Eintrag vorher mit `claude mcp remove --scope user mitte`. Für Codex ergänzt du den Eintrag in `config.toml` um diese Zeile:

```toml
env = { MITTE_SCHREIBEN = "1" }
```

Entferne `MITTE_SCHREIBEN` und starte den Agenten neu, um den Schreibzugriff wieder auszuschalten. Eine vorhandene Einstellung `MITTE_NUR_LESEN=1` hat immer Vorrang.

## Wenn etwas nicht funktioniert

- **„Du bist bei https://mitte.de nicht angemeldet.“** Die Sitzung fehlt oder ist abgelaufen. Wiederhole Schritt 2.
- **Der Agent findet MITTE OS nicht.** `claude mcp list` und `codex mcp list` zeigen die eingerichteten Server. Prüfe den Pfad und mit `node --version` die Version von Node.js.
- **„Titel oder Text wurden inzwischen geändert.“** Jemand war schneller. Bitte den Agenten, den Eintrag neu zu lesen und deine Änderung in die aktuelle Fassung zu übernehmen.

## Mit Testdaten ausprobieren

Starte im Projektordner den [lokalen Dienst](../api/README.md) mit `npm start` und registriere dich auf der [lokalen Website](http://127.0.0.1:4322/) mit erfundenen Angaben. Melde dich danach in einem zweiten Terminal an:

```bash
node "/pfad/zu/mitte-os/apps/mcp/start.mjs" anmelden http://127.0.0.1:4322
```

Verbinde den Agenten unter einem eigenen Namen mit derselben Adresse. Für Claude Code:

```bash
claude mcp add --scope user --env MITTE_ADRESSE=http://127.0.0.1:4322 --transport stdio mitte-lokal -- node "/pfad/zu/mitte-os/apps/mcp/start.mjs"
```

Für Codex ergänzt du `~/.codex/config.toml`:

```toml
[mcp_servers.mitte-lokal]
command = "node"
args = ["/pfad/zu/mitte-os/apps/mcp/start.mjs"]
env = { MITTE_ADRESSE = "http://127.0.0.1:4322" }
default_tools_approval_mode = "writes"
```

Einladungen senden, Zugänge verwalten und E-Mail-Vorschauen einstellen kannst du nur im veröffentlichten Dienst. Verwende `staging.mitte.de` nicht zum Testen: Dort liegen dieselben Konten und Daten wie auf `mitte.de`.

## Aufbau

- [mcp-zugang.mjs](../staging/mcp-zugang.mjs) verwaltet die Freigabe und [mcp.mjs](../staging/mcp.mjs) begrenzt die Werkzeuge im Webdienst.
- [start.mjs](start.mjs) startet den MCP-Server und führt die Befehle `anmelden`, `abmelden` und `status` aus.
- [dienst.mjs](dienst.mjs) stellt die Werkzeuge aus [lesen.mjs](lesen.mjs) und [schreiben.mjs](schreiben.mjs) bereit.
- [verbindung.mjs](verbindung.mjs) nutzt dieselben Schnittstellen wie die Webanwendung. MITTE OS prüft deshalb jede Änderung nach denselben Regeln.

Ändern mehrere Personen gleichzeitig etwas, liest der MCP-Server den aktuellen Stand und prüft die eigene Änderung erneut. Bei Titeln und Texten muss der Agent angeben, welche Fassung er gelesen hat. Ist sie veraltet, wird die Änderung abgelehnt. So gehen keine fremden Texte verloren.

`npm test` prüft den MCP-Server mit dem lokalen Dienst. `npm run test:staging` prüft ihn mit den Regeln des veröffentlichten Dienstes. Die [Betriebsanleitung](../../dokumentation/staging.md#qualitätssicherung) nennt die Voraussetzungen.

## Offene Fragen

- Was der Agent schreibt, erscheint unter dem Namen des Mitglieds. Sollten wir solche Beiträge kennzeichnen?
- Für Zugänge gibt es keine eigene Schnittstelle. Der MCP-Server liest deshalb die Seite der Verwaltung aus. Ändert sich ihr Aufbau, muss er angepasst werden. Bis dahin verweist er auf den Browser.
