# Rechte und Verantwortung

[Zur Architektur](../README.md) · [Beta betreiben](staging.md)

Diese Übersicht beschreibt die Rechte in dieser Fassung. Maßgeblich sind die [Regeln auf dem Server](../apps/staging/rules.mjs). Der [lokale Dienst](../apps/api/README.md) setzt sie noch nicht durch.

## Rollen

MITTE OS kennt zwei Rollen:

- **Mitglied** ist, wer ein aktives Konto hat.
- **Verwaltung** ist ein zusätzliches Recht am Konto. Der [erste Start](../apps/staging/start.mjs) vergibt es an die Adresse aus `MITTE_STAGING_VERWALTUNG`. In der Anwendung lässt es sich weder vergeben noch entziehen.

**Verantwortlich** ist keine eigene Kontorolle. Die im Projekt eingetragene Person kann dessen Releases planen. Für die übrigen Projektdaten gelten weiterhin die Regeln für Team und Verwaltung.

## Wer darf was?

| Handlung | Mitglied | Verwaltung |
| --- | --- | --- |
| Mitglieder einladen | Ja. Eigene offene Einladungen auch erneut | Ja. Offene Einladungen anderer auch erneut |
| Konten sperren und wieder freigeben | Nein | Ja, außer dem eigenen |
| [Eigenes Konto löschen](#eigenes-konto-löschen) | Ja, auf mitte.de | Nein |
| [Bewerbungen](../apps/staging/applications.mjs) einsehen, bearbeiten und löschen | Nein | Ja |
| [Passkeys](passkeys.md) einrichten, umbenennen und entfernen | Nur eigene | Nur eigene |
| Team ändern | Nur im eigenen Team | Ja |
| Projekt mit Team bearbeiten | Nur im Team | Ja |
| Projekt ohne Team bearbeiten | Nur, wer es erstellt hat | Ja |
| Projekt aus einem Team nehmen oder einem anderen geben | Nein | Ja |
| Releases anlegen und bearbeiten | Nur als eingetragene Projektleitung | Ja |
| Aufgaben einem Release zuordnen, ablehnen oder wieder öffnen | Ja, alle | Ja, alle |
| Aufgaben bearbeiten | Ja, alle | Ja, alle |
| Startbeitrag in einer offenen Diskussion ohne Umfrage bearbeiten | Nur eigene | Nur eigene |
| Kommentare und Antworten bearbeiten | Nur eigene. In Diskussionen, solange sie offen sind | Nur eigene. In Diskussionen, solange sie offen sind |
| Kommentare und Antworten löschen | Nur eigene. In Diskussionen, solange sie offen sind | Ja, alle. Auch in abgeschlossenen Diskussionen |
| Diskussion abschließen oder wieder öffnen | Nur, wer sie eröffnet hat | Ja |
| [Aufnahme eines Termins](staging.md#aufnahmen-von-terminen) starten | Alle im Anruf | Alle im Anruf |
| Aufnahme ansehen oder als MP4 herunterladen | Nur Eingeladene | Nur Eingeladene |
| Aufnahme stoppen | Nur die Person, die sie gestartet hat | Nur die Person, die sie gestartet hat |
| Aufnahme für alle löschen | Nur Aufgezeichnete | Nur Aufgezeichnete |
| [Bots](bots.md) anlegen, sperren und wieder freigeben | Nein | Ja |
| Bot in einem Gruppengespräch beauftragen oder anhalten, nicht in Direktnachrichten | Nur Beteiligte des Gesprächs | Nur Beteiligte des Gesprächs |
| Bot in einer Diskussion beauftragen oder anhalten | Alle Mitglieder, solange sie offen ist | Alle Mitglieder, solange sie offen ist |
| Entscheidung festhalten oder wieder öffnen | Nein | Ja. Zum Festhalten gehört eine Begründung |

Vorstellungen lassen sich nicht abschließen. Eine festgehaltene Entscheidung lässt sich nur ändern, indem die Verwaltung sie wieder öffnet und neu festhält. Der bisherige Stand bleibt im Verlauf.

Beim Löschen entfallen Text, Umfrage, Stimmen und Verweise auf Anhänge. Die Stelle im Verlauf bleibt mit einem Hinweis stehen, damit Links auf spätere Beiträge stimmen. Löscht die Verwaltung einen fremden Kommentar, hält das interne Protokoll Zeitpunkt, Konto und Stelle fest, aber keinen Inhalt. Für Startbeiträge, Aufgaben, Artikel und Nachrichten gibt es keine solche Löschfunktion. Der [Entwurf zum Melden von Inhalten](content-protection.md) sieht eine eigene vorläufige Sperre und eine begründete Entscheidung der Verwaltung vor. Wer selbst gemeldet oder den Inhalt verfasst hat, kann den Fall nicht entscheiden.

Einladungen und Sperren prüft der [Zugang](../apps/staging/access.mjs). Für Bewerbungen und Passkeys gelten die oben verlinkten Regeln. Auf dem gemeinsamen Testdienst sind Bewerbungen gesperrt. Dort kann man sich mit bestehenden Passkeys anmelden. Die übrigen Rechte für gemeinsame Inhalte stehen in den [Regeln](../apps/staging/rules.mjs).

## Welche Rechte haben verbundene KI-Apps?

Über [MCP](../apps/mcp/) kannst du eine KI-App mit MITTE OS verbinden. Für jede App legst du beim Verbinden über `https://mitte.de/mcp` eigene Freigaben fest. Die [Webanbindung](../apps/staging/mcp.mjs) prüft zusätzlich die Rechte deines Kontos. Inhalte, die die App abruft, können an ihren Anbieter gelangen.

| Freigabe im Browser | Was die App damit tun kann |
| --- | --- |
| **Verbinden** ohne Zusatz | Gemeinsame Inhalte und Mitgliederprofile lesen, einschließlich freiwilliger Kontaktangaben. |
| **In meinem Namen schreiben** | Zum Beispiel Aufgaben ändern, Artikel bearbeiten, antworten und Beiträge bewerten. Änderungen sind sofort sichtbar und können E-Mails auslösen. |
| **Private Nachrichten einbeziehen** | Deine Direkt- und Gruppengespräche lesen. |
| Schreiben und private Nachrichten | Zusätzlich Nachrichten senden und Gespräche als gelesen markieren. |
| **Bewerbungen einbeziehen** (v0.4) | Nur für die Verwaltung. Bewerbungstexte, Kontakt und Verlauf mit internen Notizen lesen. Mit Schreibrecht E-Mails zur persönlichen Bestätigung in MITTE OS vorbereiten. |

Für [Bewerbungen](../apps/mcp/README.md#bewerbungen) braucht jede App eine eigene Freigabe. Bestehende Verbindungen erhalten keinen Zugriff. Auch der lokale MCP-Server benötigt die ausdrückliche Einstellung `MITTE_BEWERBUNGEN=1`.

Einladungen, Kontoverwaltung, Profileinstellungen und lokale Dateien bleiben über den Webzugang gesperrt. Die App kann dort auch keine Kommentare löschen und keine Entscheidungen festhalten oder aufheben. Das gilt selbst für Verwaltungskonten.

Unter [MCP-Verbindungen](https://mitte.de/os/verbindungen) kannst du jede App einzeln trennen. Neue Freigaben bleiben beim Abmelden bestehen. Sie gelten 90 Tage ab der Freigabe oder der letzten Erneuerung durch die App. Ältere Freigaben bleiben an die Browsersitzung gebunden und enden spätestens nach 31 Tagen. Die neue Regel gilt für sie erst nach erneutem Verbinden. Ein neues Passwort, eine neue Authenticator-App oder eine Kontosperre beendet alle Verbindungen. Den Morgenüberblick per E-Mail schaltest du unabhängig davon unter [Benachrichtigungen](https://mitte.de/os/konto/benachrichtigungen) aus.

**Lokal eingerichtete KI-Apps** nutzen eine eigene Sitzung mit deinen Kontorechten. Schon beim Lesen können sie auf deine Nachrichten zugreifen. Die Einstellung `MITTE_SCHREIBEN=1` schaltet zusätzliche Werkzeuge frei, etwa für Einladungen und bei Verwaltungskonten auch für Entscheidungen. Details stehen in der [Anleitung für den lokalen Zugang](../apps/mcp/README.md#was-der-lokale-agent-kann).

**Bots** lassen sich über den Webzugang weder erwähnen noch anschreiben. Eine lokal eingerichtete KI-App handelt mit deiner eigenen Sitzung. Liest in einem Gruppengespräch oder einer Diskussion bereits ein [Bot](bots.md) mit, geht auch ihr Beitrag an den Anbieter des Bots. Ein Diskussionsbeitrag über den Webzugang löst keine Übertragung aus, gehört aber zum Verlauf, sobald der nächste Beitrag aus MITTE OS folgt.

## Verantwortung übertragen und zurückgeben

**Projekte.** Wer ein Projekt bearbeiten darf, kann jedes aktive Mitglied als verantwortlich eintragen. Eine Zustimmung ist nicht nötig. Zum Zurückgeben wählst du „Noch offen“. Das Projekt wechselt dann auf „Geplant“, weil jeder andere Status ein Team und eine verantwortliche Person braucht.

**Ohne Teammitgliedschaft.** Bist du verantwortlich, aber nicht im Team, kannst du die Releases planen, aber die übrigen Projektdaten und die Zuständigkeit nicht selbst ändern. Bitte jemanden aus dem Team oder die Verwaltung darum. Bei einem Projekt ohne Team hilft die Person, die es erstellt hat, oder die Verwaltung.

**Aufgaben.** Alle Mitglieder können Aufgaben übernehmen und weitergeben. Für „In Arbeit“ muss ein aktives Mitglied verantwortlich sein. Wer die Zuweisung ganz entfernen möchte, setzt die Aufgabe zuerst auf „Offen“ oder „Erledigt“.

**Gesperrte Konten.** Wird ein Konto gesperrt, bleibt der Name in Projekten, Aufgaben und Teams stehen. Das Team kann ein Projekt an eine andere Person übertragen. Hat das Projekt kein Team und ist das Konto der Person gesperrt, die es erstellt hat, kann nur die Verwaltung es bearbeiten.

## Eigenes Konto löschen

Mitglieder löschen ihr Konto unter [Sicherheit](https://mitte.de/os/konto/sicherheit). Dafür brauchen sie Passwort und App-Code oder einen Passkey. Der [Dienst](../apps/staging/account-deletion.mjs) führt den Vorgang sofort aus. Er lässt sich nicht rückgängig machen.

| Bereich | Was geschieht? |
| --- | --- |
| Profil und Konto | Name, E-Mail-Adresse, Ort, Foto, Kontaktangaben, Einstellungen und die eigene Bewerbung samt Verlauf werden gelöscht. |
| Zugänge | Sitzungen, Passkeys, Wiederherstellungscodes, Einladungslink, KI-Apps und die Anmeldung bei Supabase werden entfernt. |
| Beiträge | Diskussionen, Kommentare, Artikel, Aufgaben, Stimmen und gesendete Nachrichten bleiben samt Anhängen erhalten. Statt des Namens steht „Ehemaliges Mitglied“ mit der Kontonummer. Das gilt auch für @-Verweise. Einen Namen im frei geschriebenen Text ändert der Dienst nicht. |
| Reaktionen im Chat | Die eigenen Reaktionen werden gelöscht. |
| Teams | Das Mitglied scheidet aus. Nur wenn es allein im Team war, bleibt sein Platz ohne Namen stehen. |
| Projekte und Aufgaben | Die Zuständigkeit bleibt ohne Namen stehen und lässt sich wie bei gesperrten Konten übertragen. |
| Termine | Eigene kommende Termine werden abgesagt. Wer dazu eine Kalendereinladung per E-Mail hat, erhält auch die Absage. Aus anderen kommenden Terminen scheidet das Mitglied aus. Vergangene bleiben unverändert. |
| Aufnahmen | Wer die Aufnahme gestartet hat oder als letzte Person löschen kann, muss vor der Kontolöschung das Ende der Aufnahme und der Verarbeitung abwarten. Wenn kein anderes aktives Mitglied mit Löschrecht bleibt, fragt MITTE zusätzlich nach. Ohne diese Bestätigung bleiben Konto und Aufnahmen erhalten. Mit Bestätigung sind die betroffenen Videos sofort gesperrt. Der Aufnahmedienst entfernt die Dateien beim nächsten Abgleich. Heruntergeladene Kopien bleiben bestehen. |
| Protokoll und Sicherungen | Das interne Protokoll behält die Kontonummer. In [Sicherungen](data-backup.md) können die Angaben noch rund 31 Tage stehen. |

In Diskussionen ersetzt MITTE auch automatisch erzeugte Namen über Zitaten, wenn sich der Name und die Quelle dem Konto zuordnen lassen. Frei geschriebene Namen, Codebeispiele und der zitierte Wortlaut bleiben erhalten.

Ist Supabase gerade nicht erreichbar, ist das Konto trotzdem sofort geschlossen. Der Hauptdienst entfernt Foto und Anmeldung dann beim nächsten stündlichen Lauf. Die Verwaltung kann ein gelöschtes Konto nicht wieder freigeben. Dieselbe Adresse lässt sich neu einladen und erhält ein neues Konto ohne Verbindung zum alten.

Verwaltungskonten sind ausgenommen, weil der Dienst ohne die eingetragene Verwaltung nicht startet und sich das Recht in der Anwendung nicht entziehen lässt. KI-Apps können kein Konto löschen.

## Vorschläge zur Diskussion

Die folgenden Änderungen sind noch offen. Bis zu einer Entscheidung gelten die Regeln oben.

| Beispiel | Heutige Regel | Vorschlag |
| --- | --- | --- |
| Anna übernimmt die Leitung eines Projekts, ohne im zugehörigen Team zu sein. | Sie kann die Verantwortung nur mit Hilfe des Teams oder der Verwaltung abgeben. | Anna darf sich selbst als Verantwortliche entfernen. Weitere Bearbeitungsrechte bleiben beim Team. |
| Ben wird als verantwortlich eingetragen, obwohl er die Aufgabe noch nicht zugesagt hat. | Die Zuweisung gilt sofort. | Ben kann eine Projektleitung ausdrücklich annehmen oder ablehnen. Bis zur Annahme bleibt die bisherige Verantwortung bestehen. |

In der [Diskussion zur Entscheidungsfindung](https://mitte.de/os/frage/36e387a5-b5d0-4e7c-bc52-e05c2464c1b3) können wir klären, wie ein Team bei einer Rückgabe informiert wird und wer bei Uneinigkeit entscheidet.
