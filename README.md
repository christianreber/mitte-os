# MITTE OS

**Wie können Tausende Menschen gemeinsam an der Zukunft Deutschlands arbeiten?**

Mit MITTE OS wollen wir einen gemeinsamen Arbeitsraum für [MITTE](https://mitte.de/) schaffen. Hier sollen Menschen Ideen einbringen, Projekte starten und nachvollziehen können, wie Entscheidungen zustande kommen. Auch ohne Programmierkenntnisse soll jeder mitmachen können.

KI-Agenten sollen bei der Recherche helfen, Vorschläge vergleichen und auf übersehene Einwände hinweisen. Die Entscheidungen treffen Menschen.

## Neu in v0.2

[Video zu v0.2 auf YouTube](https://www.youtube.com/watch?v=OHd31crdyTs) · [Changelog für Mitglieder](https://mitte.de/os/neuigkeiten)

Auf **Start** siehst du Hinweise für dich, deine Aufgaben, aktuelle Diskussionen und Möglichkeiten zum Mitmachen. Der Bereich **Deine ersten Schritte** führt dich zur Vorstellungsrunde, zu offenen Fragen und zur ersten Aufgabe. Den Hinweis kannst du ausblenden.

- **Diskussionen** zeigen, wer zuletzt geantwortet hat und wie viele Antworten für dich neu sind. Bei **Vorstellungen** bleibt das Foto der vorgestellten Person sichtbar. Ein Klick führt zur ersten ungelesenen Antwort. Dort steht **Ab hier neu**. Mit den Pfeilen stimmst du für oder gegen einen Beitrag, auch direkt in der Liste. Die Punkte daraus ergeben das **Karma**, das in der Mitgliederliste und im Profil steht. Über **Antworten** beziehst du dich auf einen bestimmten Beitrag. Das Zitat zeigt die aktuelle Fassung und führt dich zum Original. Von dort kommst du direkt zu deiner Lesestelle zurück. Mit **Speichern** merkst du dir eine Frage. Mit **Abonnieren** erhältst du Hinweise zu neuen Antworten. Eigene Diskussionen und solche mit einem eigenen Beitrag abonnierst du automatisch. Ein Klick auf **Abonniert** beendet das Abo. Persönliche Erwähnungen erhältst du weiterhin im Posteingang. Unter **Vorstellungen** lernst du andere Mitglieder kennen. Wenn du dich vorstellst, helfen dir Fragen über dem Textfeld beim Einstieg.
- **Aufgaben → Mithelfen** bündelt offene Hilfegesuche. Markiere beim Bearbeiten, wobei du Unterstützung suchst. Du kannst angeben, welche Fähigkeiten und wie viel Zeit nötig sind, wer Fragen beantwortet und ob sich die Aufgabe für den Einstieg eignet.
- **Nachrichten → Neue Nachricht** öffnet die Auswahl für ein oder mehrere Mitglieder. Wählst du dieselbe Runde in einer anderen Reihenfolge, schreibst du im bisherigen Gespräch weiter. Über „Gruppenchat“ siehst du alle Beteiligten und kannst ihre Profile öffnen.
- **Start → Posteingang** erscheint über den aktuellen Diskussionen, solange es ungelesene Hinweise gibt. Du kannst einzelne Hinweise öffnen oder alle auf einmal als gelesen markieren. Persönliche Gespräche bleiben unter **Nachrichten**.
- **Neu in MITTE OS** erscheint bei einer neuen Version und verschwindet nach dem Öffnen. Den **Changelog** mit Links zu den Änderungen auf GitHub findest du jederzeit unter **Über MITTE OS** und über die Suche mit ⌘K oder Strg+K. Bei Versionen mit Video lädt der YouTube-Player direkt im erweiterten Datenschutzmodus. Die Wiedergabe startest du direkt im Player. Name und Bild vor jeder veröffentlichten Änderung führen zum GitHub-Profil der Person, die den Code beigetragen hat. Wenn kein passendes Profilfoto in MITTE OS vorliegt, siehst du den Anfangsbuchstaben. Das MITTE-Zeichen steht für Vorschaupunkte ohne zugeordneten Commit.

MITTE OS bleibt ein interner Arbeitsbereich. Diskussionen sind nur für Mitglieder sichtbar. KI-Zusammenfassungen sind für später vorgesehen.

## Anmeldung

Für die Einrichtung der Authenticator-App kannst du den QR-Code scannen oder auf demselben Gerät einen Schlüssel eingeben.

Mit gültiger Anmeldung öffnet [mitte.de](https://mitte.de/) direkt MITTE OS. Über das Logo erreichst du die [öffentliche Startseite](https://mitte.de/#anfang). Links zu einzelnen Abschnitten und Unterseiten bleiben erhalten.

Die Anmeldung gilt 31 Tage. Beim Öffnen und bei der Rückkehr in den sichtbaren Arbeitsbereich beginnt die Frist erneut. Bei längerer Nutzung verlängern Eingaben die Sitzung höchstens einmal pro halbe Stunde. Automatische Datenabfragen haben keinen Einfluss auf die Frist. Melde dich auf gemeinsam genutzten Geräten nach der Arbeit ab.

Unter [Mein Konto](https://mitte.de/os/konto/sicherheit) siehst du die Sitzungen deiner Browser. Du kannst einen anderen Browser abmelden, ohne die aktuelle Sitzung zu beenden. Die angezeigte Uhrzeit entspricht der letzten Verlängerung. Ältere Sitzungen erhalten ihre Geräteangabe beim nächsten Besuch. Die Testversion verwaltet nur ihre eigenen Sitzungen.

## Architektur der geschlossenen Beta

[mitte.de](https://mitte.de/) läuft mit `main`. [staging.mitte.de](https://staging.mitte.de/) folgt dem Zweig `staging`. Beide Dienste nutzen dieselben Konten, Dateien und Projekte. Wer auf Staging schreibt, ändert echte Inhalte. Die Anmeldung gilt nur für die gewählte Domain. Automatisierte Tests verwenden eine getrennte lokale Datenbank.

Ohne Sitzung stehen oben **Anmelden** und **Bewerben**. Die [Bewerbungsseite](https://mitte.de/registrieren) erklärt den internen Test und verlinkt die E-Mail-Adresse für Bewerbungen. Die freie Registrierung ist auf beiden Domains gesperrt. Für ein Konto brauchst du einen gültigen Einladungslink oder eine freigegebene E-Mail-Adresse. Nach dem Anmelden erscheinen **Dashboard** und **Abmelden**.

| Baustein | Aufgabe |
| --- | --- |
| Cloudflare | Liefert die öffentliche Website samt Statistik aus und leitet Konto- und OS-Anfragen direkt an den Produktivdienst auf Render weiter. |
| [Website](https://github.com/christianreber/mitte.de/tree/main/website) | Eine fest verknüpfte Fassung liefert die Startseite, Bibliothek, Informationsseiten und Medien. Der Server ergänzt das Kontomenü. |
| [Mac-App](apps/macos/) | Öffnet den Arbeitsbereich mit eigener Anmeldung, Dock-Symbol, Nachrichtenhinweisen und einem Neustartknopf für geladene Updates. |
| [Webanwendung](apps/web/) und [Server](apps/staging/dienst.mjs) | Ein Node.js-Dienst in Frankfurt liefert die Oberfläche aus, prüft die Sitzung und entscheidet, welche Einträge sichtbar und bearbeitbar sind. |
| [Supabase](apps/staging/supabase.mjs) | Prüft Passwort und zweiten Faktor. PostgreSQL speichert die [Einträge und ihre Fassungen](apps/staging/schema.sql). Bilder und Videos liegen in einem privaten Speicherbereich. |
| [Amazon SES](apps/api/versand.mjs) | Verschickt Einladungen, Bestätigungscodes und Benachrichtigungen über Frankfurt. Bis Amazon den Versand freigibt, gilt die Testliste. |
| [Amazon S3](dokumentation/datensicherung.md) | Tägliche Sicherung der Arbeitsdaten und Anhänge in Frankfurt, getrennt vom laufenden System. Aufbewahrung für 30 Tage. |
| [Bundesrecht](apps/gesetze/) | Ein MCP-Server auf dem eigenen Gerät, mit dem Codex und Claude Code [alle Bundesgesetze](quellen/gesetze/) durchsuchen, lesen und Verweisen folgen. |

**Einladen.** Unter [Mitglieder → Einladen](https://mitte.de/os/mitglieder/einladen) können alle Mitglieder ihren persönlichen Link kopieren oder eine [Willkommensmail](apps/api/einladung.mjs) verschicken. Über ⌘K oder Strg+K findest du „Mitglied einladen“. Teile den wiederverwendbaren Link nur persönlich. Auch wer ihn weitergeleitet bekommt, kann beitreten. **Link erneuern** macht den bisherigen Link und laufende Registrierungen darüber ungültig. Bestehende Konten bleiben erhalten. Mitglieder sehen, wer über sie beigetreten ist. Nur die Verwaltung sieht alle Zuordnungen.

**Zugang.** Das neue Mitglied bestätigt seine Adresse per Code, hinterlegt Bild und Ort, wählt ein Passwort und richtet eine Authenticator-App ein. Erst nach dem zweiten Faktor entsteht eine Sitzung. Eine Adresse unter `@mitte.de` verleiht keine Sonderrechte.

**Profile und Feedback.** Mitglieder sehen untereinander Bild und Ort sowie die freiwillige Angabe zur Mitarbeit. Unter **Mein Konto** kannst du dein Profilfoto und deinen Ort ändern sowie die freiwillige Angabe ergänzen oder leeren. Das neue Foto erscheint vor dem Speichern als Vorschau. Unter **Mitglieder** führt der Stift in deiner Zeile direkt dorthin. Freiwillig sind auch Links zu Instagram, X, LinkedIn, Crunchbase und GitHub, eine Telefonnummer, eine E-Mail-Adresse und bis zu zwei Websites. Ein Klick auf einen Namen in der Mitgliederliste öffnet das Profil mit den ausgefüllten Angaben. Alle angemeldeten Mitglieder können sie sehen. Unter [Feedback](apps/web/feedback.js) können alle Mitglieder Fehler melden, Funktionen vorschlagen und auf jedes Ticket antworten. Wer das Ticket erstellt hat oder die Zugänge verwaltet, kann es schließen und wieder öffnen.

**Projekte.** Ein Titel genügt, um ein Projekt als „Geplant“ anzulegen. Team und Verantwortung können zunächst offenbleiben. Solange kein Team zugeordnet ist, können die Person, die das Projekt erstellt hat, und die Verwaltung es bearbeiten. Danach sind das Team und die Verwaltung zuständig. Für einen anderen Status müssen ein Team und eine verantwortliche Person ausgewählt sein. Wer eine Zuordnung entfernt, sieht vor dem Speichern den Hinweis, dass das Projekt wieder auf „Geplant“ wechselt.

**Dokumentation.** Unter der aktuellen Fassung können alle Mitglieder kommentieren und Bilder einfügen. Kommentare bleiben beim Überarbeiten des Artikels erhalten und erzeugen keine neue Artikelversion. Über „Kommentieren“ oder die Kommentarzahl neben „Historie“ gelangst du direkt zum Gespräch.

**Verweise mit @.** Tippe beim Schreiben `@` und einen Teil des Namens oder Titels. Die Suche schlägt Mitglieder und Seiten vor, zum Beispiel Artikel, Aufgaben und Projekte. Der gewählte Eintrag steht als Link im Text und zeigt auch nach einer Umbenennung den aktuellen Namen oder Titel. Erwähnte Mitglieder werden benachrichtigt. Ein Verweis auf eine Seite löst keine Benachrichtigung aus.

**Zusammenarbeit.** Eigene Kommentare zu Aufgaben, offenen Diskussionen, Artikeln und Feedback kannst du direkt am Beitrag bearbeiten. Bilder, Formatierung und Verweise bleiben erhalten. Geänderte Kommentare tragen den Hinweis „bearbeitet“. Zwei Personen können verschiedene Aufgaben gleichzeitig ändern. Ändern beide denselben Eintrag, bleibt die zuerst gespeicherte Fassung erhalten. Der zweite Entwurf lässt sich herunterladen. Nachrichten und ihre Bilder sehen nur die Beteiligten der jeweiligen Runde. Eine andere Zusammensetzung hat einen eigenen Verlauf. Auch eine Erwähnung mit @ gewährt keinen Zugriff und löst in einem privaten Gespräch keine zusätzliche Benachrichtigung aus. Der Lesestand einer Gruppe gehört zum persönlichen Konto. Damit können mehrere Personen gleichzeitig lesen.

**Berechtigungen.** Mitglieder können Aufgaben gemeinsam bearbeiten und Artikel um neue Fassungen ergänzen. Autorenschaft, fremde Kommentare und frühere Fassungen bleiben erhalten. Nur die Person, die eine Frage gestellt hat, und die Verwaltung können sie abschließen oder wieder öffnen. Förmliche Entscheidungen und das Sperren von Konten liegen bei der Verwaltung. Der [Server](apps/staging/regeln.mjs) prüft diese Regeln auch bei direkten Anfragen.

**Ladezeiten.** Der Browser behält [versionierte Programmdateien](apps/staging/dateien.mjs) einschließlich Schrift und Symbolen. Antworten mit Kontodaten, hochgeladene Bilder und Seiteninhalte werden nicht zwischengespeichert. Im sichtbaren Tab fragt MITTE OS nach 2 Sekunden, nach 30 Sekunden Ruhe alle 10 Sekunden und nach zwei Minuten alle 30 Sekunden nach Änderungen. Beim Zurückkehren beginnt der Abgleich sofort. Der Server prüft die Sichtbarkeit erneut und überträgt für unveränderte Beiträge nach Möglichkeit nur ihre Kennung. Fehlt der Vergleichsstand, lädt der Browser die vollständigen Daten.

**Benachrichtigungen.** Auf [mitte.de](https://mitte.de/os/konto/benachrichtigungen) wählst du unter **Mein Profil → Benachrichtigungen**, welche Hinweise du sofort per E-Mail erhalten möchtest. Die Mail zeigt Name, Profilbild und bis zu 500 Zeichen des Beitrags oder die geänderten Werte. Für Direkt- und Gruppennachrichten gilt dieselbe Einstellung. Du kannst die Textvorschau abschalten. Der Betreff bleibt neutral. Medien aus Beiträgen bleiben in MITTE OS. Antworten schreibst du dort.

**Rückblicke** sind standardmäßig aktiviert. Sie berücksichtigen Aktivitäten ab dem 23. Dezember 2026 und werden ab 8 Uhr Berliner Zeit eingeplant. Du kannst den Tagesrückblick und den Wochenbrief am Montag getrennt abbestellen. Deine Auswahl bleibt gespeichert. Wer beide erhält, bekommt im Wochenbrief nur neue Hilfegesuche und eine Liste neuer Mitglieder. Die [Rückblicke](apps/staging/rueckblick.mjs) enthalten keine Direkt- oder Gruppennachrichten und erscheinen nur bei Neuigkeiten. Einträge aus Staging können darin vorkommen, weil beide Dienste dieselben Daten verwenden.

Einladungen, [Bestätigungscodes](apps/api/kontomails.mjs) und [Benachrichtigungen](apps/api/hinweismail.mjs) nutzen eine [gemeinsame E-Mail-Vorlage](apps/api/mailvorlage.mjs). Jede Mail enthält auch eine reine Textfassung. Der Link „Benachrichtigungen verwalten“ führt zu den E-Mail-Einstellungen. Angeforderte Sicherheitscodes kommen unabhängig davon und enthalten keinen Einstellungslink.

Die [Betriebsanleitung](dokumentation/staging.md) beschreibt Einrichtung, Mailversand und Tests. Die [Datensicherung](dokumentation/datensicherung.md) erklärt, wie du den Tagesstand kontrollierst und eine getrennte Wiederherstellungsprobe durchführst. Passwörter und zweite Faktoren sind nicht im Export enthalten.

## Vorschau lokal ausprobieren

1. Öffne den Projektordner in einem Terminal mit Node.js ab Version 24 und installiere die Pakete mit `npm ci`.
2. Starte die Webversion mit `npm start`.
3. Öffne [die lokale Startseite](http://127.0.0.1:4322/) und wähle „Registrieren“. Mit Strg+C im Terminal beendest du den Dienst.

**Bitte verwende nur Testdaten.** Der lokale Prototyp verwendet SQLite auf diesem Rechner, startet mit Beispielen und simuliert den Posteingang. Das erste Testkonto erhält die lokale Verwaltung. Hier genügt ein Passwort und auch Direktnachrichten sind im gemeinsamen Datenbestand einsehbar. Dieser Modus ist ausschließlich für lokale Tests vorgesehen.

Die [Anleitung zum lokalen Test](dokumentation/lokaler-test.md) beschreibt typische Wege, Speicherort und Grenzen der Version. Mit `npm test` prüfst du Anmeldung, Navigation und Speicherung unabhängig von deinem Arbeitsbereich.

## Gestaltung von Auswahlfeldern

Für jede Einfachauswahl im Arbeitsbereich gilt derselbe Standard wie für „Team“ im Projekt. Abweichungen stimmen wir ausdrücklich ab.

- Verwende ein `<select>` mit einer verständlichen Beschriftung. Höhe, Rahmen, Rundung, Pfeil, Schatten und Fokus kommen aus [auswahl.css](apps/web/auswahl.css). Die Breite richtet sich nach dem Inhalt.
- Das Menü öffnet sich über der Seite. Titel und Formular bleiben an ihrem Platz. Ein Häkchen kennzeichnet die Auswahl. Mit Pfeiltasten navigierst du, mit Enter bestätigst du und mit Escape schließt du das Menü ohne Änderung.
- Symbole stehen in einem kompakten Raster. Jedes Symbol hat einen lesbaren Namen. Browser ohne Unterstützung für gestaltbare Menüs zeigen die Namen in ihrer eigenen Auswahlliste.
- Ergänze neue Symbole und Bedienhilfen in [auswahl.js](apps/web/auswahl.js). Prüfe auf einem schmalen und einem breiten Bildschirm, dass das Menü vollständig erreichbar ist und keine Inhalte verschiebt.

## Mitmachen

Die dauerhaften Zweige sind `main` und `staging`. Benenne kurzlebige Arbeitszweige nach der Änderung, ohne Werkzeugpräfix. Übernimm geprüfte Änderungen zeitnah aus `staging` in `main` und entferne vollständig übernommene Arbeitszweige. Offene Beiträge bleiben bis zur Prüfung getrennt.

[GitHub Actions](.github/workflows/pruefen.yml) prüft Pull Requests und beide Zweige mit einer eigenen Datenbank und Chrome. Nur ein erfolgreicher Lauf auf `staging` darf die Testversion veröffentlichen. Die [Betriebsanleitung](dokumentation/staging.md) erklärt die Versionskontrolle und den getrennten Schritt für den Livebetrieb.

Welche Aufgabe würdest du mit MITTE OS gern gemeinsam lösen? [Teile deine Idee oder deinen Einwand auf GitHub.](https://github.com/christianreber/mitte-os/issues)
