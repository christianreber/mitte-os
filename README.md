# MITTE OS

**Wie können Tausende Menschen gemeinsam an der Zukunft Deutschlands arbeiten?**

Mit MITTE OS wollen wir einen gemeinsamen Arbeitsraum für [MITTE](https://mitte.de/) schaffen. Hier sollen Menschen Ideen einbringen, Projekte starten und nachvollziehen können, wie Entscheidungen zustande kommen. Auch ohne Programmierkenntnisse soll jeder mitmachen können.

KI-Agenten sollen bei der Recherche helfen, Vorschläge vergleichen und auf übersehene Einwände hinweisen. Die Entscheidungen treffen Menschen.

## Einstieg

Nach der ersten Anmeldung führt ein ausblendbarer Hinweis von den Aufgaben zu Projekten, Diskussionen und dem eigenen Profil. Für die Einrichtung der Authenticator-App kannst du den QR-Code scannen oder auf demselben Gerät einen Schlüssel eingeben.

## Architektur der geschlossenen Beta

[mitte.de](https://mitte.de/) und [staging.mitte.de](https://staging.mitte.de/) nutzen während des internen Tests denselben Dienst, dieselben Konten, Dateien und Projekte. Änderungen auf Staging wirken sich unmittelbar auf den [Arbeitsbereich](https://mitte.de/os/) aus. Die Anmeldung gilt jeweils nur für die gewählte Domain. Für automatisierte Tests gibt es eine getrennte lokale Datenbank.

Ohne Sitzung stehen oben **Anmelden** und **Bewerben**. Die [Bewerbungsseite](https://mitte.de/registrieren) erklärt den internen Test und verlinkt die E-Mail-Adresse für Bewerbungen. Die freie Registrierung ist auf beiden Domains gesperrt. Für ein Konto brauchst du einen gültigen Einladungslink oder eine freigegebene E-Mail-Adresse. Nach dem Anmelden erscheinen **Dashboard** und **Abmelden**.

| Baustein | Aufgabe |
| --- | --- |
| Cloudflare | Liefert die öffentliche Website samt Statistik aus und leitet Konto- und OS-Anfragen an den gemeinsamen Dienst auf Render weiter. |
| [Website](https://github.com/christianreber/mitte.de/tree/main/website) | Eine fest verknüpfte Fassung liefert die Startseite, Bibliothek, Informationsseiten und Medien. Der Server ergänzt das Kontomenü. |
| [Webanwendung](apps/web/) und [Server](apps/staging/dienst.mjs) | Ein Node.js-Dienst in Frankfurt liefert die Oberfläche aus, prüft die Sitzung und entscheidet, welche Einträge sichtbar und bearbeitbar sind. |
| [Supabase](apps/staging/supabase.mjs) | Prüft Passwort und zweiten Faktor. PostgreSQL speichert die [Einträge und ihre Fassungen](apps/staging/schema.sql). Bilder und Videos liegen in einem privaten Speicherbereich. |
| [Amazon SES](apps/api/versand.mjs) | Verschickt Einladungen, Bestätigungscodes und Benachrichtigungen über Frankfurt. Bis Amazon den Versand freigibt, gilt die Testliste. |
| [Amazon S3](dokumentation/datensicherung.md) | Tägliche Sicherung der Arbeitsdaten und Anhänge in Frankfurt, getrennt vom laufenden System. Aufbewahrung für 30 Tage. |
| [Bundesrecht](apps/gesetze/) | Ein MCP-Server auf dem eigenen Gerät, mit dem Codex und Claude Code [alle Bundesgesetze](quellen/gesetze/) durchsuchen, lesen und Verweisen folgen. |

**Einladen.** Unter [Mitglieder → Einladen](https://mitte.de/os/mitglieder/einladen) können alle Mitglieder ihren persönlichen Link kopieren oder eine [Willkommensmail](apps/api/einladung.mjs) verschicken. Über ⌘K oder Strg+K findest du „Mitglied einladen“. Teile den wiederverwendbaren Link nur persönlich. Auch wer ihn weitergeleitet bekommt, kann beitreten. **Link erneuern** macht den bisherigen Link und laufende Registrierungen darüber ungültig. Bestehende Konten bleiben erhalten. Mitglieder sehen, wer über sie beigetreten ist. Nur die Verwaltung sieht alle Zuordnungen.

**Zugang.** Das neue Mitglied bestätigt seine Adresse per Code, hinterlegt Bild und Ort, wählt ein Passwort und richtet eine Authenticator-App ein. Erst nach dem zweiten Faktor entsteht eine Sitzung. Eine Adresse unter `@mitte.de` verleiht keine Sonderrechte.

**Profile und Feedback.** Mitglieder sehen untereinander Bild und Ort sowie die freiwillige Angabe zur Mitarbeit. Unter **Mein Konto** kannst du dein Profilfoto und deinen Ort ändern sowie die freiwillige Angabe ergänzen oder leeren. Das neue Foto erscheint vor dem Speichern als Vorschau. Unter [Feedback](apps/web/feedback.js) können alle Mitglieder Fehler melden, Funktionen vorschlagen und auf jedes Ticket antworten. Wer das Ticket erstellt hat oder die Zugänge verwaltet, kann es schließen und wieder öffnen.

**Projekte.** Ein Titel genügt, um ein Projekt als „Geplant“ anzulegen. Team und Verantwortung können zunächst offenbleiben. Solange kein Team zugeordnet ist, können die Person, die das Projekt erstellt hat, und die Verwaltung es bearbeiten. Danach sind das Team und die Verwaltung zuständig. Für einen anderen Status müssen ein Team und eine verantwortliche Person ausgewählt sein. Wer eine Zuordnung entfernt, sieht vor dem Speichern den Hinweis, dass das Projekt wieder auf „Geplant“ wechselt.

**Dokumentation.** Unter der aktuellen Fassung können alle Mitglieder kommentieren, Bilder einfügen und Personen mit @ erwähnen. Kommentare bleiben beim Überarbeiten des Artikels erhalten und erzeugen keine neue Artikelversion. Über „Kommentieren“ oder die Kommentarzahl neben „Historie“ gelangst du direkt zum Gespräch.

**Zusammenarbeit.** Zwei Personen können verschiedene Aufgaben gleichzeitig ändern. Ändern beide denselben Eintrag, bleibt die zuerst gespeicherte Fassung erhalten. Der zweite Entwurf lässt sich herunterladen. Direktnachrichten und ihre Bilder sind in der Anwendung nur für die beiden Beteiligten sichtbar.

**Benachrichtigungen.** Der Server speichert die Änderung und den [Versandauftrag](apps/staging/postausgang.mjs) gemeinsam. Direkt danach stößt er den Versand an. Die E-Mail zeigt Name, Profilbild und bis zu 500 Zeichen des Beitrags oder die geänderten Werte. Links führen zum jeweiligen Gespräch oder Kommentar und gegebenenfalls zum Projekt. Medien aus Beiträgen bleiben in MITTE OS. Antworten schreibst du dort.

Unter **Mein Profil → Benachrichtigungen** findest du die letzten 20 Hinweise. Dort kannst du die Textvorschau für eingehende Direktnachrichten abschalten. Sie ist zunächst aktiv. Der Betreff von Direktnachrichten bleibt neutral.

Einladungen, [Bestätigungscodes](apps/api/kontomails.mjs) und [Benachrichtigungen](apps/api/hinweismail.mjs) nutzen eine [gemeinsame E-Mail-Vorlage](apps/api/mailvorlage.mjs). Jede Mail enthält auch eine reine Textfassung. Bestätigungscodes lassen sich als sechs zusammenhängende Ziffern kopieren.

Die [Betriebsanleitung](dokumentation/staging.md) beschreibt Einrichtung, Mailversand und Tests. Die [Datensicherung](dokumentation/datensicherung.md) erklärt, wie du den Tagesstand kontrollierst und eine getrennte Wiederherstellungsprobe durchführst. Passwörter und zweite Faktoren sind nicht im Export enthalten.

## Version 0.1 lokal ausprobieren

Die erste Webversion enthält Aufgaben, Projekte, Diskussionen, Entscheidungen, Dokumentation, Mitglieder, Feedback, Teams und Direktnachrichten. KI-Agenten und eigener KI-Chat sind Zukunftsideen. Die nativen Apps sind noch in Planung.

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

Welche Aufgabe würdest du mit MITTE OS gern gemeinsam lösen? [Teile deine Idee oder deinen Einwand auf GitHub.](https://github.com/christianreber/mitte-os/issues)
