# MITTE OS

**Wie können Tausende Menschen gemeinsam an der Zukunft Deutschlands arbeiten?**

Mit MITTE OS wollen wir einen gemeinsamen Arbeitsraum für [MITTE](https://mitte.de/) schaffen. Hier sollen Menschen Ideen einbringen, Projekte starten und nachvollziehen können, wie Entscheidungen zustande kommen. Auch ohne Programmierkenntnisse soll jeder mitmachen können.

KI-Agenten sollen bei der Recherche helfen, Vorschläge vergleichen und auf übersehene Einwände hinweisen. Die Entscheidungen treffen Menschen.

## MITTE OS v0.4 · Besser zusammenarbeiten

Seit dem 27. Dezember 2026 könnt ihr in einer Diskussion eine Umfrage starten, einen privaten Termin finden und euch in MITTE Video treffen. Überall steht derselbe visuelle Editor bereit. Er zeigt Bilder, PDFs, Markdown-Dateien und Videos direkt im Text. Die Suche mit ⌘K oder Strg+K findet auch andere Wortformen und zeigt die passende Textstelle.

- **Anmeldung.** Richte einen optionalen Passkey ein oder melde dich weiter mit Passwort und App-Code an. Unter [Sicherheit](https://mitte.de/os/konto/sicherheit) kannst du außerdem Ersatzcodes anlegen.
- **Diskussionen.** Bewerte einzelne Beiträge mit den Pfeilen. Die Punkte daraus ergeben das Karma im Profil. Entscheidungen hält die Verwaltung separat mit einer Begründung fest.
- **Bewerbungen.** Die Verwaltung kann Bewerbungen prüfen, Rückfragen stellen und zu- oder absagen. Nach einer Zusage folgt die Einladung separat.
- **KI-Apps.** [MCP](apps/mcp/) ist ein Standard, über den du deine KI-App mit MITTE OS verbinden kannst. Frage sie zum Beispiel nach deinen offenen Aufgaben. Beim Verbinden kannst du den Morgenüberblick per E-Mail wählen. Unter [MCP-Verbindungen](https://mitte.de/os/verbindungen) verwaltest du die [Freigaben](docs/permissions.md#welche-rechte-haben-verbundene-ki-apps).
- **Desktop-Apps.** Unter **Mitte App laden** findest du im Kontomenü die passende Version und die Anleitung zur Installation. Auf dem [Mac](apps/macos/) siehst du ungelesene Nachrichten im Dock, unter [Windows](apps/windows/) in der Taskleiste. Das [signierte Installationsprogramm](https://mitte.de/os/download/windows) wählt automatisch die passende Windows-Version. Beide Apps laden Updates automatisch. Ab Version 0.2.0.5 öffnen sie Videotermine und Direktanrufe in einem eigenen Fenster. Unterstützte Links aus Mail und Kalender können direkt zum verlinkten Beitrag oder Termin führen. Ob sich die App öffnet, hängt vom Quellprogramm und deinen Systemeinstellungen ab.

[Öffentliche Updates](https://mitte.de/updates/) · [Changelog für Mitglieder](https://mitte.de/os/neuigkeiten) · [Video zu v0.4](https://youtu.be/1PHm21A-qi4)

## Gemeinsame App für Web, iOS und Android

Die [Expo-App](apps/expo/) bringt die Kernbereiche mit einer gemeinsamen Codebasis ins Web, auf iOS und Android. Sie läuft neben der bisherigen Weboberfläche und ist im Betrieb zunächst ausgeschaltet.

Die Expo-App verwendet derzeit die Webanmeldung. Für bereits installierte iPhone-Versionen bleiben der [Mobilzugang](docs/iphone-access.md) und die [Schnittstelle für Mitglieder](docs/iphone-data.md) unter `/api/v1/` erhalten.

## Im Arbeitsbereich mitmachen

Auf [Start](https://mitte.de/os/start) findest du deine Aufgaben und aktuelle Diskussionen. **Deine ersten Schritte** führt dich zur Vorstellungsrunde, zu offenen Fragen und zur ersten Aufgabe. Du kannst den Hinweis ausblenden. Im [Handbuch für Mitglieder](https://mitte.de/os/wissen) findest du Anleitungen für die Zusammenarbeit.

- **Posteingang.** Auf Start siehst du die zehn zuletzt aktiven Themen mit ungelesenen Hinweisen. Du kannst jeweils zehn weitere einblenden. Die Zeile führt zur ersten ungelesenen Antwort, die grüne Markierung direkt zur ersten Erwähnung. Beim Öffnen verschwinden alle bisherigen Hinweise zu diesem Thema. **Alle als gelesen markieren** schließt auch die noch ausgeblendeten Themen ein. Die Glocke in der Kopfzeile zeigt auf jeder Seite, wie viele Themen ungelesen sind (ab zehn „9+“). Ein Klick öffnet die sechs neuesten. Direkt- und Gruppennachrichten zählt weiterhin nur **Nachrichten**.
- **Diskussionen.** Du siehst, wer zuletzt geantwortet hat und wie viele Antworten neu sind. Bei **Vorstellungen** bleibt das Foto der vorgestellten Person sichtbar. **Ab hier neu** markiert die erste ungelesene Antwort. Über **Antworten** beziehst du dich auf einen bestimmten Beitrag. Das Zitat zeigt die aktuelle Fassung und führt dich zum Original. Von dort kommst du direkt zu deiner Lesestelle zurück.
- **Mitglieder (v0.4).** Oben rechts im Arbeitsbereich siehst du, wer in den letzten fünf Minuten aktiv war. In MITTE Video ist die Anzeige ausgeblendet. Bei wenig Platz und in der Zugangsverwaltung zeigt **Online** die Anzahl neben einem grünen Punkt. Sie bezieht sich auf den gesamten Arbeitsbereich. Fahre mit der Maus darüber, um alle Personen zu sehen. Ein Klick ist nicht nötig. Auf Handy und Tablet tippst du darauf, mit der Tastatur öffnet die Eingabetaste die Liste. Hinter jeder Person stehen Symbole für eine Nachricht und einen Anruf. Über den Namen kommst du zum Profil. Die Anzeige ist für alle aktiv. Der Dienst speichert keinen Anwesenheitsverlauf. Im Profil findest du die erstellten Diskussionen und Aufgaben. **Von mir erstellt** filtert die jeweilige Liste nach deinen eigenen Einträgen. **Meine Aufgaben** zeigt weiterhin, wofür du zuständig bist.
- **Diskussionen und Texte (v0.4).** Ein Klick auf Name oder Bild öffnet eine Profilvorschau. Mit Escape kehrst du an dieselbe Stelle zurück. Beim Schreiben siehst du Bilder, Überschriften, Zitate, Fettschrift, Listen, Links und die Namen hinter @-Verweisen. Klicke auf ein Bild im Text, um es zu vergrößern. PDFs und Markdown-Dateien erscheinen mit Dateiname und Größe. Öffne sie zum Lesen oder Herunterladen. Videos lassen sich im Text abspielen. Mit den Pfeiltasten setzt du den Cursor vor oder hinter eine Datei. Enter davor schiebt die Datei eine Zeile nach unten. Das × am jeweiligen Medium entfernt es. Markiere einen Satz in einer Diskussion und wähle **Zitieren**. Der Wortlaut bleibt erhalten und der Name führt zum ursprünglichen Beitrag. Erwähnungen im Zitat lösen keinen neuen Hinweis aus. Über **Markdown** kannst du den Quelltext bearbeiten.
- **Bewerbungen mit einer KI-App (v0.4).** Mit [eigener Freigabe](apps/mcp/README.md#bewerbungen) kann die Verwaltung Nachrichten vorbereiten lassen. Das Mitglied prüft und bestätigt jede Nachricht in MITTE OS. Die [lokale Vorschau](docs/local-test.md#profile-texte-und-bewerbungen) verwendet erfundene Bewerbungen.
- **Abstimmungen und Termine (v0.4).** Zentrale Meinungsbilder erscheinen bis zum Ende der Abstimmung auf der Startseite. Unter **Abstimmungen** stehen auch beendete Abstimmungen und die getrennt festgehaltenen Entscheidungen. Unter **Termine** kannst du ein Treffen direkt festlegen oder passende Zeiten abfragen. Über **+ → Termin planen** geht das auch in Kommentaren und bestehenden Chats. Wähle einzelne Gäste über die Namenssuche oder ein ganzes Team. Die Einladung erscheint für die ausgewählten Personen direkt im Verlauf und unter **Termine**. Nur die Eingeladenen sehen den Termin. Die Testversion und der Hauptdienst haben getrennte Terminlisten. Ab 15 Minuten vor Beginn bis zum geplanten Ende öffnest du den Videoanruf direkt auf der Startseite. Laufende Gespräche können noch 15 Minuten auslaufen. Vergangene und abgesagte Termine kannst du ohne E-Mail aus deiner eigenen Liste entfernen. Jede Kamera und Bildschirmfreigabe lässt sich im Vollbild anzeigen. **Staging kann echte E-Mails an alle eingeladenen Mitglieder senden.** Unter **Benachrichtigungen** wählst du, ob du Einladungen, Änderungen und Absagen per E-Mail erhalten möchtest. Bei festen Terminen enthält die Mail eine persönliche Kalenderdatei. Wer das Treffen organisiert, ist bereits als teilnehmend eingetragen. Bei aktivierten Terminmails erhält diese Person die aktuelle Gästeliste mit Antworten im Kalender. MITTE bündelt geänderte Antworten für 30 Sekunden und sendet die Aktualisierung nur an die organisierende Person. Die persönlichen Einladungen der Gäste enthalten jeweils nur ihre eigene Teilnahmeadresse. Mit eingerichtetem [Kalenderempfang](docs/staging.md#kalenderantworten-vor-der-freigabe-prüfen) können Gäste aus ihrer Kalender-App antworten. Dazu muss die App eine Antwort von der eingeladenen Adresse verschicken. Eingeladene können im Termin zusagen, ablehnen oder „Vielleicht“ wählen. Im [Testpostfach](docs/local-test.md#kalendereinladungen-und-antworten) kannst du Antworten aus einer Kalender-App simulieren. In der [lokalen Vorschau](docs/local-test.md#abstimmungen-terminfindung-und-video-lokal-testen) kannst du vor dem Beitritt Mikrofon und Kamera auswählen und dein eigenes Bild prüfen. Im Gespräch kannst du Geräte wechseln, den Raumchat öffnen und zwischen Galerie und Sprecheransicht wechseln. Eine Bildschirmfreigabe erscheint automatisch groß.
- **Direkt anrufen.** Rufe ein Mitglied aus einer privaten Nachricht, dem Profil oder der Online-Liste an. Bei der anderen Person klingelt es in jedem offenen Fenster von MITTE OS, auch in der Desktop-App. Das Gespräch öffnet sich daneben mit eingeschaltetem Mikrofon. Kamera und Bildschirm teilst du auf Wunsch. Auflegen beendet das Gespräch für beide. Ist MITTE OS bei der anderen Person nicht geöffnet, klingelt es nicht. Ein verpasster Anruf erscheint als ungelesene Nachricht im gemeinsamen Chat. Dort kannst du zurückrufen. Eine E-Mail wird dafür nicht verschickt. Angenommene und abgelehnte Anrufe werden nicht gespeichert.
- **Private Termine (v0.4).** Das Schloss markiert private Termine beim Planen, in der Übersicht und in den Details. Als organisierende Person kannst du unter **Termin ändern** Gäste hinzufügen und entfernen. Während der Terminfindung kannst du dort auch Vorschläge hinzufügen, verschieben oder entfernen. Antwortet währenddessen ein Gast, bleiben deine Eingaben erhalten. Jede Auswahl wird direkt gespeichert. Antworten bleiben auf unveränderten Zeiten erhalten. Fehlt der Termin in deiner Kalender-App, öffne die Datei unter **In Kalender eintragen**. Im Videoanruf kannst du den Link kopieren. Angemeldete Mitglieder ohne Einladung können darüber Einlass anfragen. Jede eingeladene Person im Gespräch kann die Anfrage beantworten. Der Einlass gilt nur für diesen Anruf. Die Termindetails bleiben privat.
- **Aufnahmen von Terminen.** Die [Datenschutzhinweise](https://mitte.de/datenschutz/#aufnahmen) erklären Umfang, Speicherung und Widerruf. Unter **Beitreten** siehst du, ob eine Aufnahme gerade startet oder bereits läuft. Mit dem Beitritt erlaubst du Aufnahmen in diesem Gespräch. Alle im Anruf können die Aufnahme starten. Der erste Klick startet sie für alle, einschließlich Bildschirmfreigaben. Der Hinweis lässt sich für dich ausblenden. Ein gelber Punkt zeigt, dass die Aufnahme startet oder beendet wird. Sobald LiveKit die Aufnahme bestätigt, wird der Punkt rot. Nur die Person, die sie gestartet hat, kann sie stoppen. Der Termin zeigt den Aufnahmestatus und das neueste Video zuerst. Die Aufnahme bleibt bis zur Löschung im Termin. Aktuell Eingeladene können sie ansehen und als MP4 herunterladen. Wer dabei war, kann sie für alle aus MITTE löschen. Heruntergeladene Kopien bleiben erhalten. Direkte Anrufe und der Raumchat werden nicht aufgezeichnet. Die Funktion ist erst nach der [Einrichtung](docs/staging.md#aufnahmen-von-terminen) sichtbar. Auch beim [lokalen Aufnahmetest](docs/local-test.md#aufnahmen-mit-livekit-cloud) verarbeitet LiveKit Cloud Bild und Ton. Dafür brauchst du ein eigenes Testprojekt und einen privaten Testspeicher.
- **Umfragen in Diskussionen (v0.4).** Wähle bei **Neue Frage** die Schaltfläche **Umfrage**. Der Titel ist die Frage. Ergänze zwei bis zehn Antworten. Du kannst mehrere Antworten zulassen und eine Frist setzen. Standardmäßig zeigen anklickbare Profilbilder, wer was gewählt hat. Wähle bei Bedarf **Namen im Ergebnis ausblenden**. Die Auswahl wird weiterhin pro Konto gespeichert. Nach dem Veröffentlichen bleiben die Optionen und Regeln fest. Solange die Umfrage offen ist, kannst du deine Stimme ändern oder zurückziehen. Das Ergebnis ist ein unverbindliches Meinungsbild. Die Pfeile bewerten weiterhin den Beitrag.
- **Umfragen anhängen.** Über **+ → Umfrage hinzufügen** kannst du auch in Diskussionsantworten, Aufgabenbeschreibungen, Aufgabenkommentaren, Direktnachrichten und Gruppenchats eine eigene Frage stellen. Im Chat können nur die Beteiligten abstimmen und das Ergebnis sehen. Über [MCP](apps/mcp/README.md#umfragen) können KI-Apps nach gesonderter Freigabe Umfragen lesen und mit Schreibrecht auch anlegen. Abstimmen kannst nur du selbst.
- **Speichern und abonnieren.** Mit **Speichern** merkst du dir eine Frage. Mit **Abonnieren** erhältst du Hinweise zu neuen Antworten. Eigene Diskussionen und solche mit einem eigenen Beitrag abonnierst du automatisch. Ein Klick auf **Abonniert** beendet das Abo. Persönliche Erwähnungen erhältst du weiterhin im Posteingang.
- **Aufgaben.** Für „In Arbeit“ braucht jede Aufgabe eine verantwortliche Person. Ist die Aufgabe noch frei, kannst du beim Start ein Mitglied auswählen. Du kannst die Zuständigkeit direkt wechseln. Um sie ganz zu entfernen, wähle zuerst „Offen“ oder „Erledigt“.
- **Aufgaben → Roadmap.** Die Seitenleiste öffnet direkt die Roadmap. „Alle Aufgaben“ führt zur Liste. „Von mir erstellt“ steht bei den Filtern für Aufgaben und Diskussionen. Alle Mitglieder sehen den Plan eines Projekts und können Aufgaben einem Release zuordnen. Die Projektleitung und die Verwaltung können Version, Ziel, Status und Zieltermin bearbeiten. Der Fortschritt zählt erledigte Aufgaben im Verhältnis zu allen eingeplanten Aufgaben. Die [Roadmap über MCP](apps/mcp/README.md#releases-und-aufgaben) zeigt offene Aufgaben und unterstützt mit gesonderter Freigabe auch die Releaseplanung. Unter „Abgelehnt“ bleiben verworfene Aufgaben und ihre Kommentare erhalten. Sie zählen erst nach dem Wiederöffnen wieder mit.
- **Desktop-App.** Ein einmaliger Hinweis im Browser öffnet über „Download“ die Anleitung für Mac und Windows. Über „Mitte App laden“ im Kontomenü findest du sie jederzeit wieder.
- **Aufgaben → Mithelfen.** Hier findest du offene Hilfegesuche. Markiere beim Bearbeiten, wobei du Unterstützung suchst. Du kannst angeben, welche Fähigkeiten und wie viel Zeit nötig sind, wer Fragen beantwortet und ob sich die Aufgabe für den Einstieg eignet.
- **Mitglieder (lokale Vorschau).** Suche nach einem Namen, einem Ort oder beidem. Die Liste beginnt alphabetisch nach Anzeigenamen. Klicke auf Name, Rolle, Karma oder Ort, um zu sortieren. Ein zweiter Klick kehrt die Reihenfolge um. Über „Mitglieder“ in der Seitenleiste sortierst du wieder von A bis Z. Deine Suche bleibt erhalten.
- **Nachrichten → Neue Nachricht.** Im Feld **An** stehen zuerst die letzten direkten Kontakte, danach die weiteren Mitglieder in alphabetischer Reihenfolge. Tippe einen Vor- oder Nachnamen und bestätige mit einem Klick oder der Eingabetaste. Für eine Gruppe kannst du weitere Personen hinzufügen. Wählst du dieselbe Runde in einer anderen Reihenfolge, schreibst du im bisherigen Gespräch weiter. Über „Gruppenchat“ siehst du alle Beteiligten und kannst ihre Profile öffnen.
- **Suche mit ⌘K oder Strg+K.** Die Wörter können in beliebiger Reihenfolge stehen. „Koenig“ findet „König“, „Finanzierung“ auch „finanzieren“ und „Passwörter“ auch „Passwort“. Direkte Treffer stehen vor anderen Wortformen. Ein Bindestrich hält Wörter zusammen. „Email“, „E Mail“ und „E-Mail“ finden den Begriff „E-Mail“. Mit „MIT 01“ oder „MIT-01“ suchst du nach der vollständigen Aufgabennummer. Bei Treffern im Text oder in Kommentaren siehst du die passende Stelle unter dem Titel. Bei Befehlen und Treffern nur in einer Linkadresse entfällt der Auszug.
- **Neu in MITTE OS.** Der Hinweis verschwindet nach dem Öffnen. Den Changelog mit Videos und Links zu GitHub findest du jederzeit unter **Über MITTE OS** und über die Suche mit ⌘K oder Strg+K. Name und Bild führen zum GitHub-Profil der Person, die den Code beigetragen hat. Wenn kein passendes Profilfoto vorliegt, siehst du den Anfangsbuchstaben. Das MITTE-Zeichen steht für geplante Änderungen ohne zugeordneten Commit.

Diskussionen sind nur für Mitglieder sichtbar. KI-Zusammenfassungen von Diskussionen sind für später vorgesehen.

Kommentare, Diskussionen, Dokumentation, Aufgaben, Projektbeschreibungen, Begründungen und Nachrichten verwenden denselben Editor. Über **+** und **Datei anhängen** kannst du bis zu 20 Bilder, PDFs, Markdown-Dateien (.md) und Videos (MP4, MOV oder WebM) pro Beitrag hochladen. Je Datei sind 10 MB möglich, bei Markdown 1 MB, zusammen 25 MB. Mit **Entwurf sichern** lädst du Text, neu eingefügte Dateien und gegebenenfalls die Umfrageoptionen als private Datei herunter. Über **Entwurf öffnen** liest du sie im leeren Editor wieder ein. Erst wenn der Server das Speichern bestätigt, öffnet sich die Diskussion. In offenen Diskussionen ohne Umfrage kannst du deinen eigenen Startbeitrag über den Stift neben dem Titel ändern. Danach steht am Beitrag „bearbeitet“.

Für den gemeinsamen Betrieb prüft [Amazon GuardDuty](docs/virus-scan.md) neue PDFs, Videos und Markdown-Dateien beim Absenden. Erst bei einem unauffälligen Ergebnis für alle Anhänge speichert der Dienst den Beitrag. Bei abgelehnten Dateien bleiben neue Diskussionen, Projektbeschreibungen und Entscheidungen im Editor geöffnet. Entferne oder ersetze die betroffene Datei und speichere erneut. Die lokale PostgreSQL-Vorschau simuliert die Rückmeldung ohne externe Übertragung. Die einfache SQLite-Vorschau führt keinen Virenscan durch.

### Melden, einwilligen und widerrufen

Im [Leitfaden für Mitglieder und Verwaltung](docs/content-protection.md) steht, wie die Verwaltung eine Meldung, einen Einspruch oder einen Widerruf bearbeitet. Beachte den [Verhaltenskodex](CODE_OF_CONDUCT.md) und die [Sicherheitsrichtlinien](SECURITY.md).

**Entwurf für MIT-154 vom 30. Dezember 2026.** Für den Arbeitsbereich von MITTE OS ist deine ausdrückliche Einwilligung vorgesehen. Damit erlaubst du MITTE, deine eigenen politischen Meinungen in Beiträgen und Abstimmungen für die interne Diskussion und Abstimmung zu speichern und dem jeweiligen Teilnehmerkreis zu zeigen. Eine Weitergabe an externe KI-Anbieter ist davon ausgenommen.

Bei der Registrierung bestätigst du die Teilnahmeregeln und die Einwilligung getrennt. Beides ist erforderlich. Hast du schon ein Konto, fragt MITTE OS dich vor dem Zugang zum Arbeitsbereich, falls die aktuelle Einwilligung fehlt. Solange sie gilt, erscheint beim Schreiben und Abstimmen keine weitere Abfrage.

Du kannst jederzeit unter **Sicherheit → Politische Meinungen** oder per [E-Mail](mailto:christian@mitte.de) für die Zukunft widerrufen. Ohne Einwilligung bleibt der Arbeitsbereich gesperrt. Mit einem bestehenden Konto kannst du weiterhin deine Kontosicherheit verwalten, dein Konto löschen und dich abmelden. Die Verwaltung [prüft frühere Inhalte](docs/content-protection.md#teilnahme-und-widerruf). Sie werden bei einem Widerruf nicht automatisch gelöscht.

## Anmeldung

Für die Einrichtung der Authenticator-App kannst du den QR-Code scannen oder auf demselben Gerät einen Schlüssel eingeben.

Unter [Sicherheit](https://mitte.de/os/konto/sicherheit) kannst du Passkeys einrichten, benennen und entfernen. Danach meldest du dich per Fingerabdruck, Gesichtserkennung oder Gerätesperre an. Ein Passkey ersetzt dabei Passwort und App-Code. Beide bleiben gültig und sind dein Rückweg bei Geräteverlust. Ein Passwortwechsel löscht alle Passkeys. Lege unter **Kontozugang** acht einmalige Wiederherstellungscodes an und bewahre sie getrennt vom Handy auf. [So hängen Passkey, zweiter Faktor und Wiederherstellung zusammen.](docs/passkeys.md)

Mit gültiger Anmeldung öffnet [mitte.de](https://mitte.de/) direkt MITTE OS. Über das Logo erreichst du die [öffentliche Startseite](https://mitte.de/#anfang). Links zu einzelnen Abschnitten und Unterseiten bleiben erhalten.

Die Anmeldung gilt 31 Tage. Beim Öffnen und bei der Rückkehr in den sichtbaren Arbeitsbereich beginnt die Frist erneut. Bei längerer Nutzung verlängern Eingaben die Sitzung höchstens einmal pro halbe Stunde. Automatische Datenabfragen haben keinen Einfluss auf die Frist. Melde dich auf gemeinsam genutzten Geräten nach der Arbeit ab.

Unter [Sicherheit](https://mitte.de/os/konto/sicherheit) siehst du die Sitzungen deiner Browser. Du kannst einen anderen Browser abmelden, ohne die aktuelle Sitzung zu beenden. Die angezeigte Uhrzeit entspricht der letzten Verlängerung. Ältere Sitzungen erhalten ihre Geräteangabe beim nächsten Besuch. Die Testversion verwaltet nur ihre eigenen Sitzungen.

Unten auf derselben Seite kannst du dein Konto löschen. Du bestätigst das mit Passwort und App-Code oder mit einem Passkey. Profil und Zugänge entfallen. Deine Beiträge bleiben unter „Ehemaliges Mitglied“ erhalten. Beende vorher alle Aufnahmen, die du selbst gestartet hast. Für Aufnahmen, die nur noch du löschen kannst, ist eine gesonderte Bestätigung nötig. [Was gelöscht wird und was bleibt](docs/permissions.md#eigenes-konto-löschen)

## Development and releases

| Branch | URL | Purpose |
| --- | --- | --- |
| `dev` | [dev.mitte.de](https://dev.mitte.de) | [Isolated test data](preview/README.md), no outgoing email |
| `staging` | [staging.mitte.de](https://staging.mitte.de) | Rehearse deployment with the production configuration and real data |
| `main` | [mitte.de](https://mitte.de) | Approved production releases |

Follow the [release process](CONTRIBUTING.md#release-process). These are the only permanent branches. Write code in English and preserve German product copy.

## Architektur der geschlossenen Beta

**Stand 28. Dezember 2026 · MITTE OS v0.4** · [Infrastruktur für Mitglieder](https://mitte.de/os/wissen/148b73de-57a6-4068-90b2-b731c49b5f59) · [Datenschutz](https://mitte.de/datenschutz/)

[mitte.de](https://mitte.de/) verwendet die freigegebene Fassung von `main`. [Staging](https://staging.mitte.de/) folgt dem Zweig `staging`. Beide Webdienste nutzen dasselbe Supabase-Projekt in Frankfurt. **Auf Staging bearbeitest du echte Inhalte und kannst echte E-Mails auslösen.** Das betrifft auch Einladungen und Kalenderaktualisierungen. Sitzungen, Terminlisten, Videoräume und die Zustellung von Kalenderpost sind je Dienst getrennt. Nutze für Experimente die [lokale Vorschau mit erfundenen Daten](docs/local-test.md) und ihr Testpostfach.

### Wie die Dienste zusammenspielen

```mermaid
flowchart TD
    web["Browser und Desktop-Apps"] --> cf["Cloudflare · mitte.de"]
    ki["KI-Apps mit Freigabe"] -->|MCP| cf
    cf --> os["MITTE OS auf Render"]
    web <-->|MITTE Video| video["LiveKit Cloud"]
    os -. Raumzugang .-> video
    os <-->|Konten und Inhalte| db["Supabase"]
    os -->|E-Mails und Einladungen| ses["Amazon SES"]
    ses -->|Kalenderantworten| post["Amazon S3 und AWS Lambda"]
    post -->|Geprüfte Antwort| os
    os <-->|PDF, Video und Markdown prüfen| scan["Amazon S3 und GuardDuty"]
    os -->|Tagesstand| kopie["Amazon S3 · Sicherung"]
    video -. "Aufnahme, falls eingerichtet" .-> mitschnitt["Amazon S3 · Aufnahmen"]
    mitschnitt -.-> os
    style os fill:#126447,color:#fff,stroke:#126447
```

Die S3-Speicher für eingehende Kalenderpost, Prüfkopien, Tagesstände und Aufnahmen haben getrennte Aufgaben und Zugriffsrechte. Gestrichelte Wege für Aufnahmen sind erst nach der [Einrichtung](docs/staging.md#aufnahmen-von-terminen) aktiv.

| Baustein | Daten und Aufgabe |
| --- | --- |
| [Website](https://github.com/christianreber/mitte.de/tree/main/website) und Cloudflare | Cloudflare liefert die öffentliche Website aus und leitet Anfragen an MITTE OS weiter. Die Aufrufstatistik bleibt vom Mitgliederbereich getrennt. |
| [Mac und Windows](apps/desktop/) | Beide Apps laden die Weboberfläche und ergänzen Systemhinweise, Updates und Anruffenster. Für [Weblinks](docs/approval.md#weblinks-für-die-desktop-apps) prüft das Betriebssystem die Zuordnung zu mitte.de. Im Termin kannst du auch **Im Browser öffnen** wählen. |
| [MITTE OS auf Render](apps/staging/service.mjs) | Je ein Node.js-Dienst in Frankfurt liefert die [Weboberfläche](apps/web/) aus und prüft Sitzungen und Zugriffsrechte für den Hauptbetrieb und Staging. Die Online-Anzeige zeigt die in den letzten fünf Minuten aktiven Mitglieder. Der letzte Aktivitätszeitpunkt bleibt vorübergehend im Arbeitsspeicher. |
| [Supabase](apps/staging/supabase.mjs) | Supabase verwaltet die Anmeldung. PostgreSQL speichert die [Einträge und ihre Fassungen](apps/staging/schema.sql), darunter Beiträge mit ihren Umfragen und private Termine mit den Antworten. Bilder, Videos und PDFs liegen im privaten Dateispeicher. |
| [KI-Apps über MCP](apps/mcp/) | Der MCP-Server läuft auf dem eigenen Gerät oder im Webdienst. Jede Webverbindung ist einzeln widerrufbar. Für Umfragen und die Bearbeitung von Bewerbungen gelten [eigene Freigaben](apps/mcp/README.md#bewerbungen). Nur die Verwaltung kann Bewerbungsnachrichten vorbereiten lassen und persönlich zum Versand bestätigen. Beide MCP-Zugänge lassen private Termine, Raumchat und Online-Liste außen vor. |
| [MITTE Video](docs/staging.md#termine-und-video-im-testbetrieb) | MITTE OS prüft Einladung, Einlass oder die Beteiligung an einem direkten Anruf. Browser und Desktop-App übertragen Ton, Bild, Bildschirmfreigaben und Raumchat über LiveKit Cloud. MITTE OS speichert den Raumchat nicht als Unterhaltung. Verbindungen können über Server außerhalb der EU laufen. |
| [Aufnahmen](docs/staging.md#aufnahmen-von-terminen) | Bei aktivierter Aufnahmefunktion schreibt LiveKit die Aufnahme in einen eigenen S3-Speicher in Frankfurt. MITTE OS prüft Zustimmung und Einladung, liefert das Video zur Wiedergabe oder zum Download und speichert es bis zur Löschung. Beide MCP-Zugänge und die Datensicherung lassen Aufnahmen außen vor. |
| [Kalenderpost](docs/staging.md#kalenderantworten-vor-der-freigabe-prüfen) | [Amazon SES](apps/api/delivery.mjs) verschickt Bestätigungscodes, Benachrichtigungen und Einladungen und nimmt Kalenderantworten entgegen. In Frankfurt legt SES die eingehende Nachricht vorübergehend in S3 ab. AWS Lambda prüft sie und leitet die Antwort an den zuständigen Dienst weiter. Die Nachricht ist nach einem Tag zur Löschung vorgesehen. |
| [Dateiprüfung](docs/virus-scan.md) | GuardDuty prüft neue PDFs, Videos und Markdown-Dateien in einem eigenen S3-Speicher in Frankfurt. Nur bei unauffälligem Ergebnis speichert MITTE OS die Dateien in Supabase. Für als schädlich eingestufte Inhalte gelten die [Hinweise zur regionalen Verarbeitung](docs/virus-scan.md#datenverarbeitung-ohne-opt-out). |
| [Datensicherung](docs/data-backup.md) | Der Hauptdienst schreibt täglich einen gemeinsamen Stand einschließlich privater Termine und Anhänge in einen getrennten S3-Speicher in Frankfurt. Die reguläre Aufbewahrungsfrist beträgt 30 Tage. |

### Zugang zum Arbeitsbereich

Ohne Sitzung stehen oben **Anmelden** und **Bewerben**. Die [Bewerbungsseite](https://mitte.de/registrieren) führt zum Formular mit bestätigter E-Mail-Adresse. Foto, X und LinkedIn sind freiwillig. Alternativ ist eine Bewerbung per E-Mail möglich. Die Verwaltung [bearbeitet sie in MITTE OS](docs/staging.md#bewerbungen), sieht den Nachrichtenaustausch und kann nach einer Zusage separat einladen. Die freie Registrierung ist auf beiden Domains gesperrt. Für ein Konto brauchst du einen gültigen Einladungslink oder eine freigegebene E-Mail-Adresse. Nach dem Anmelden erscheinen **Dashboard** und **Abmelden**.

**Einladen.** Unter [Mitglieder → Einladen](https://mitte.de/os/mitglieder/einladen) können alle Mitglieder ihren persönlichen Link kopieren oder eine [Willkommensmail](apps/api/invitation.mjs) verschicken. Über ⌘K oder Strg+K findest du „Mitglied einladen“. Teile den wiederverwendbaren Link nur persönlich. Auch wer ihn weitergeleitet bekommt, kann beitreten. **Link erneuern** macht den bisherigen Link und laufende Registrierungen darüber ungültig. Bestehende Konten bleiben erhalten. Mitglieder sehen, wer über sie beigetreten ist. Nur die Verwaltung sieht alle Zuordnungen.

**Zugang.** Das neue Mitglied bestätigt seine Adresse per Code, hinterlegt Bild und Ort, wählt ein Passwort und richtet eine Authenticator-App ein. Erst nach dem zweiten Faktor entsteht eine Sitzung. Danach lassen sich Passkeys einrichten. Eine Adresse unter `@mitte.de` verleiht keine Sonderrechte.

**Profile und Feedback.** Mitglieder sehen untereinander Bild und Ort sowie die freiwillige Angabe zur Mitarbeit. Unter **Mein Profil** kannst du dein Profilfoto und deinen Ort ändern sowie die freiwillige Angabe ergänzen oder leeren. Das neue Foto erscheint vor dem Speichern als Vorschau. Unter **Mitglieder** führt der Stift in deiner Zeile direkt dorthin. Freiwillig sind auch Links zu Instagram, X, LinkedIn, Crunchbase und GitHub, eine Telefonnummer, eine E-Mail-Adresse und bis zu zwei Websites. Ein Klick auf einen Namen in der Mitgliederliste öffnet das Profil mit den ausgefüllten Angaben. Alle angemeldeten Mitglieder können sie sehen. Unter [Feedback](apps/web/feedback.js) können alle Mitglieder Fehler melden, Funktionen vorschlagen und auf jedes Ticket antworten. Wer das Ticket erstellt hat oder die Zugänge verwaltet, kann es schließen und wieder öffnen.

**Projekte.** Ein Titel genügt, um ein Projekt als „Geplant“ anzulegen. Team und Verantwortung können zunächst offenbleiben. Solange kein Team zugeordnet ist, können die Person, die das Projekt erstellt hat, und die Verwaltung es bearbeiten. Danach sind das Team und die Verwaltung zuständig. Für einen anderen Status müssen ein Team und eine verantwortliche Person ausgewählt sein. Wer eine Zuordnung entfernt, sieht vor dem Speichern den Hinweis, dass das Projekt wieder auf „Geplant“ wechselt.

**Dokumentation.** Unter der aktuellen Fassung können alle Mitglieder kommentieren und Bilder einfügen. Kommentare bleiben beim Überarbeiten des Artikels erhalten und erzeugen keine neue Artikelversion. Über „Kommentieren“ oder die Kommentarzahl neben „Historie“ gelangst du direkt zum Gespräch.

**Verweise mit @.** Tippe beim Schreiben `@` und einen Teil des Namens oder Titels. Die Suche schlägt Mitglieder und Seiten vor, zum Beispiel Artikel, Aufgaben und Projekte. Der gewählte Eintrag steht als Link im Text und zeigt auch nach einer Umbenennung den aktuellen Namen oder Titel. Erwähnte Mitglieder werden benachrichtigt. Ein Verweis auf eine Seite löst keine Benachrichtigung aus.

**Zusammenarbeit.** Eigene Kommentare zu Aufgaben, offenen Diskussionen, Artikeln und Feedback kannst du direkt am Beitrag bearbeiten. Bilder, Formatierung und Verweise bleiben erhalten. Geänderte Kommentare tragen den Hinweis „bearbeitet“. Über den Papierkorb löschst du sie nach einer Rückfrage für alle. An der Stelle steht danach „Dieser Kommentar wurde gelöscht.“ Zwei Personen können verschiedene Aufgaben gleichzeitig ändern. Ändern beide denselben Eintrag, bleibt die zuerst gespeicherte Fassung erhalten. Der zweite Entwurf lässt sich herunterladen. Nachrichten und ihre Anhänge sehen nur die Beteiligten der jeweiligen Runde. Eine andere Zusammensetzung hat einen eigenen Verlauf. Auch eine Erwähnung mit @ gewährt keinen Zugriff und löst in einem privaten Gespräch keine zusätzliche Benachrichtigung aus. Der Lesestand einer Gruppe gehört zum persönlichen Konto. Damit können mehrere Personen gleichzeitig lesen.

**Berechtigungen.** Mitglieder können Aufgaben gemeinsam bearbeiten und Artikel um neue Fassungen ergänzen. Autorenschaft, fremde Kommentare und frühere Fassungen bleiben erhalten. Nur die Verwaltung kann auch fremde Kommentare löschen, selbst in abgeschlossenen Diskussionen. Nur die Person, die eine Frage gestellt hat, und die Verwaltung können sie abschließen oder wieder öffnen. Förmliche Entscheidungen und das Sperren von Konten liegen bei der Verwaltung. Der [Server](apps/staging/rules.mjs) prüft diese Regeln auch bei direkten Anfragen. Die Übersicht [Rechte und Verantwortung](docs/permissions.md) zeigt, wer was darf.

**Ladezeiten.** Der Browser behält [versionierte Programmdateien](apps/staging/files.mjs) einschließlich Schrift und Symbolen. Antworten mit Kontodaten, hochgeladene Bilder und Seiteninhalte werden nicht zwischengespeichert. Im sichtbaren Tab fragt MITTE OS nach 2 Sekunden, nach 30 Sekunden Ruhe alle 10 Sekunden und nach zwei Minuten alle 30 Sekunden nach Änderungen. Beim Zurückkehren beginnt der Abgleich sofort. Der Server prüft die Sichtbarkeit erneut und überträgt für unveränderte Beiträge nach Möglichkeit nur ihre Kennung. Fehlt der Vergleichsstand, lädt der Browser die vollständigen Daten.

**Benachrichtigungen.** Auf [mitte.de](https://mitte.de/os/konto/benachrichtigungen) wählst du unter **Mein Profil → Benachrichtigungen**, welche Hinweise du sofort per E-Mail erhalten möchtest. Die Mail zeigt Name, Profilbild und bis zu 500 Zeichen des Beitrags oder die geänderten Werte. Für Direkt- und Gruppennachrichten gilt dieselbe Einstellung. Du kannst die Textvorschau abschalten. Der Betreff bleibt neutral. Bei Antworten, Kommentaren und Aufgabenänderungen kommt die erste Neuigkeit sofort. Weitere fasst MITTE OS themenübergreifend zusammen und schickt höchstens alle 30 Minuten eine gemeinsame Mail. Medien aus Beiträgen bleiben in MITTE OS. Antworten schreibst du dort.

**Systembenachrichtigungen im Browser.** Unter **Mein Profil → Benachrichtigungen** kannst du Hinweise für Direkt- und Gruppennachrichten und für den Posteingang getrennt einschalten. Die Einstellung gilt für den jeweiligen Browser. Hinweise erscheinen, solange ein MITTE-Tab geöffnet ist. Sie enthalten keine Nachrichtentexte.

**Neue Diskussionen.** Allgemeine Themen lösen eine Sofortmail an die anderen aktiven Mitglieder aus. Bei Projekten geht sie an Team und Leitung. Unter **Mein Profil → Benachrichtigungen** lässt sie sich abwählen. Vorstellungen und Korrekturen lösen keine Rundmail aus. Pro Person werden in einer Stunde höchstens drei neue Themen per Mail angekündigt. Weitere Themen erscheinen im Posteingang.

**Rückblicke** sind standardmäßig aktiviert. Sie berücksichtigen Aktivitäten ab dem 23. Dezember 2026 und werden ab 8 Uhr Berliner Zeit eingeplant. Du kannst den Tagesrückblick und den Wochenbrief am Montag getrennt abbestellen. Wenn du beide abonniert hast, ersetzt der Wochenbrief am Montag den Tagesrückblick. Deine Auswahl bleibt gespeichert. Der freiwillige Morgenüberblick ergänzt die Tagesmail um Beitritte, Vorstellungen und veröffentlichte Funktionen. Die [Rückblicke](apps/staging/recap.mjs) enthalten keine Direkt- oder Gruppennachrichten und erscheinen nur bei Neuigkeiten. Einträge aus Staging können darin vorkommen, weil beide Dienste dieselben Daten verwenden.

Der Wochenbrief fasst die vergangene Kalenderwoche für alle Abonnenten gleich zusammen. Er verlinkt Vorstellungen direkt, zeigt Beiträge ohne Antwort zuerst und verlinkt weitere neue Mitglieder über ihr Profil. Profilbilder werden beim Versand verkleinert und eingebettet. Ohne Bild erscheinen Initialen.

Die fünf aktivsten offenen Diskussionen sind nach der Zahl neuer Antworten in dieser Woche sortiert, bei Gleichstand nach der jüngsten Aktivität. Dazu kommen Entscheidungen, die fünf zuletzt erledigten Aufgaben, neue Projekte und Hilfegesuche. „Neu in MITTE OS“ zeigt die ausgewählten Verbesserungen der [Updates-Seite](https://mitte.de/updates/), sofern die Version im Berichtszeitraum veröffentlicht wurde. Vorschauversionen bleiben außen vor.

Einladungen, [Bestätigungscodes](apps/api/account-mails.mjs) und [Benachrichtigungen](apps/api/notice-mail.mjs) nutzen eine [gemeinsame E-Mail-Vorlage](apps/api/mail-template.mjs). Jede Mail enthält auch eine reine Textfassung. Der Link „Benachrichtigungen verwalten“ führt zu den E-Mail-Einstellungen. Angeforderte Sicherheitscodes kommen unabhängig davon und enthalten keinen Einstellungslink.

Die [Betriebsanleitung](docs/staging.md) beschreibt Einrichtung, Mailversand und Tests. Die [Datensicherung](docs/data-backup.md) erklärt, wie du den Tagesstand kontrollierst und eine getrennte Wiederherstellungsprobe durchführst. Passwörter und zweite Faktoren sind nicht im Export enthalten.

## Vorschau lokal ausprobieren

Die [lokale Prüfung der App-Links](docs/approval.md#weblinks-für-die-desktop-apps) simuliert die Übergabe durch das Betriebssystem. Die Testversion verändert die Zuordnung für mitte.de nicht.

Für die Roadmap mit erfundenen Aufgaben und Releases nutze `MITTE_WEBSITE="$PWD/sources/mitte.de/website" node tests/roadmap-preview.mjs`. Melde dich auf der [lokalen Roadmap](http://127.0.0.1:4314/os/aufgaben/roadmap) als Verwaltung mit `kim@example.org` oder als Mitglied mit `max@example.org` an. Beide verwenden das lokale Testpasswort `Mitte-Roadmap-2026!`. Die Daten bleiben im Arbeitsspeicher.

1. Öffne den Projektordner in einem Terminal mit Node.js ab Version 24 und installiere die Pakete mit `npm ci`.
2. Starte die Webversion mit `npm start`.
3. Öffne [die lokale Startseite](http://127.0.0.1:4322/) und wähle „Registrieren“. Mit Strg+C im Terminal beendest du den Dienst.

**Bitte verwende nur Testdaten.** Der lokale Prototyp verwendet SQLite auf diesem Rechner, startet mit Beispielen und simuliert den Posteingang. Das erste Testkonto erhält die lokale Verwaltung. Hier genügt ein Passwort und auch Direktnachrichten sind im gemeinsamen Datenbestand einsehbar. Dieser Modus ist ausschließlich für lokale Tests vorgesehen.

Die [Anleitung zum lokalen Test](docs/local-test.md) beschreibt typische Wege, Speicherort und Grenzen der Version. Mit `npm test` prüfst du Anmeldung, Navigation und Speicherung unabhängig von deinem Arbeitsbereich.

## Gestaltung von Auswahlfeldern

Für jede Einfachauswahl im Arbeitsbereich gilt derselbe Standard wie für „Team“ im Projekt. Abweichungen stimmen wir ausdrücklich ab.

- Verwende ein `<select>` mit einer verständlichen Beschriftung. Höhe, Rahmen, Rundung, Pfeil, Schatten und Fokus kommen aus [selection.css](apps/web/selection.css). Die Breite richtet sich nach dem Inhalt.
- Das Menü öffnet sich über der Seite. Titel und Formular bleiben an ihrem Platz. Ein Häkchen kennzeichnet die Auswahl. Mit Pfeiltasten navigierst du, mit Enter bestätigst du und mit Escape schließt du das Menü ohne Änderung.
- Symbole stehen in einem kompakten Raster. Jedes Symbol hat einen lesbaren Namen. Browser ohne Unterstützung für gestaltbare Menüs zeigen die Namen in ihrer eigenen Auswahlliste.
- Ergänze neue Symbole und Bedienhilfen in [selection.js](apps/web/selection.js). Prüfe auf einem schmalen und einem breiten Bildschirm, dass das Menü vollständig erreichbar ist und keine Inhalte verschiebt.

## Mitmachen

In der [Anleitung für Beiträge](CONTRIBUTING.md) findest du die lokalen Tests, die Prüfung der Desktop-App und den Ablauf von der ersten Änderung bis zur Veröffentlichung. Für Assistenzsysteme gelten ergänzend die [Hinweise im Repository](AGENTS.md).

Die dauerhaften Zweige sind `main` und `staging`. Benenne kurzlebige Arbeitszweige nach der Änderung, ohne Werkzeugpräfix. Übernimm geprüfte Änderungen zeitnah aus `staging` in `main` und entferne vollständig übernommene Arbeitszweige. Offene Beiträge bleiben bis zur Prüfung getrennt.

[GitHub Actions](.github/workflows/checks.yml) wählt den [Prüfumfang](docs/staging.md#automatische-prüfung-und-testversion) anhand der geänderten Dateien. Die Zusammenfassung des Laufs zeigt, welche Tests nötig sind oder von welchem identischen Stand die Ergebnisse stammen. Erst nach erfolgreicher Prüfung auf `staging` wird die Testversion veröffentlicht. Für `main` und [offizielle Releases](docs/approval.md#veröffentlichung) gelten eigene Freigabeschritte.

Welche Aufgabe würdest du mit MITTE OS gern gemeinsam lösen? [Teile deine Idee oder deinen Einwand auf GitHub.](https://github.com/christianreber/mitte-os/issues)

## Lizenz

Die Lizenz von MITTE OS ist noch offen. Das Kernteam entscheidet darüber in MIT-03. Für eingebundene Bibliotheken und andere fremde Inhalte gelten deren eigene Lizenzen.

## Größere Änderungen prüfen

Die [Freigabecheckliste](docs/approval.md) beschreibt den Prüfweg für beide Dienste und die gemeinsame Datenbank. Die freiwillige Lastprobe verwendet ausschließlich erfundene Daten.
