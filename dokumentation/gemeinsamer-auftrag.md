# Kann Ben ohne Anna weitermachen?

**Entwurf für einen lokalen Versuch.** Keine Entscheidung über den laufenden Dienst.

Anna möchte beim Öffnen des Profilmenüs sofort sehen, mit welchem Konto sie angemeldet ist.
Sie startet einen Versuch und geht in die Mittagspause. Ben öffnet die Vorschau auf
dem Handy. Bei einem langen Namen kommt er nicht mehr an „Abmelden“ heran.

Kann Ben den Fehler zeigen, die Korrektur anstoßen und prüfen, ohne Anna zu erreichen,
ihren Chat zu lesen oder ihr Konto zu benutzen?

## Was wir am Menü ausprobieren

Der [Profilknopf](../apps/web/navigation.js) zeigt bereits Bild und Namen.
Unser Vorschlag für den Versuch ist eine nicht anklickbare Kopfzeile **im geöffneten
Menü** über „Mein Konto“. Zuerst klären wir, ob diese Stelle gemeint ist. Reicht der
bestehende Knopf, prüfen wir stattdessen sein Verhalten und ersparen uns eine zweite Anzeige.

Die [Bildfunktion](../apps/web/mitte.js) liefert auch die Initialen. Der bisherige
[Browsertest](../tests/browser.mjs) prüft den Fotowechsel am Knopf. Für die neue
Variante prüfen wir zusätzlich, ob nach einem Bildwechsel beide Stellen dasselbe
Foto zeigen, ohne die Seite neu zu laden. Bei 360 und 1280 Pixeln Breite testen wir
lange Namen, fehlendes Foto, Kontowechsel, Tastaturbedienung und die Erreichbarkeit
von „Abmelden“. Escape soll den Fokus zum Knopf zurückbringen.

## Was Ben vor der Übernahme sieht

> **Profilmenü · Vorschau A · Anna steuert**  
> Ziel: Bild und Name über „Mein Konto“.  
> Geprüft: Desktop. Offen: schmale Ansicht, langer Name, kein Foto.  
> Noch ein Testlauf verfügbar. Keine bezahlten Aufrufe.  
> **Vorschau öffnen** · **Problem zeigen** · **Übernehmen**

Ben verknüpft seinen Einwand mit A. „Übernehmen“ wechselt nur die Steuerung.
Erst „Korrektur starten“ verbraucht einen Versuch. Ben vergleicht B mit A am
selben Gerät und hält fest, ob er sich jetzt abmelden kann. Anna sieht nach ihrer
Rückkehr, wer übernommen hat und was aus dem Einwand geworden ist.

## Zuerst vergleichen, dann bauen

Wir spielen den Fall mit zwei Testkonten, zwei vorbereiteten Ansichten und einem
simulierten Lauf durch. Keine Produktivdaten und kein Zugriff auf den laufenden
Dienst. Die [Staging-Umgebung](../README.md) teilt sich Daten mit diesem Dienst
und ist dafür ungeeignet.

| Variante | Was wir gewinnen | Was dagegen spricht |
| --- | --- | --- |
| Bestehende Aufgabe mit Vorschaulink | Sofort möglich, keine zusätzliche Pflege | Wer gerade korrigiert, kann bei parallelen Versuchen unklar bleiben. |
| Pull Request mit Review | Code, Änderung und Prüfung liegen zusammen. | Wer nur mit dem Handy testet, muss sich in GitHub zurechtfinden. |
| Übergabekarte an der Aufgabe | Stand, Steuerung und nächste Aktion an einem Ort | Ein zweiter Status kann der Aufgabe widersprechen. Deshalb nur Laufdaten ergänzen, das Ziel nicht kopieren. |

Zuerst testen wir den einfachen Link gegen die Karte. Zwei Paare tauschen für eine
zweite, vergleichbare Korrektur die Reihenfolge. Wir notieren Zeit bis zur richtigen
Aktion, Rückfragen, doppelte Starts und Verwechslungen der Vorschau. Die kleine
Stichprobe ist ein Praxistest, kein statistischer Nachweis.

**Abbruchkriterium:** Kommen beide Paare mit dem Link ohne Rückfragen, Doppelstarts
oder Verwechslungen genauso schnell oder schneller ans Ziel, bleiben wir beim Link.
Erlaubt eine Variante die Freigabe des falschen Stands, scheidet sie unabhängig vom Tempo aus.

## Regeln für den gemeinsamen Auftrag

- **Eine Person steuert.** Benannte Beteiligte können einen laufenden Versuch
  anhalten. Nach Pause, bei vorliegender Vorschau oder vor einer Korrektur kann
  eine andere beteiligte Person übernehmen. Die Projektverantwortung bleibt gleich.
- **Stopp ist eine Anfrage.** Während der Lauf stoppt, ist kein Neustart möglich.
  Bestätigt der Runner den Stopp, geht es vom letzten gesicherten Stand weiter.
  Antwortet er nach 30 Sekunden nicht, prüft die Ausführungsumgebung, ob der
  konkrete Prozess beendet und sein Schreibzugriff erloschen ist. Nur dieser
  Nachweis ersetzt die Bestätigung. Zeitablauf allein genügt nicht. Bei unklarem
  Ergebnis bleibt der Lauf gesperrt und die zuständige Person erhält einen Hinweis.
- **Fehler bleiben sichtbar.** Endet ein Lauf mit Fehler, bleiben Ursache und
  letzter brauchbarer Stand erhalten. Ein neuer Versuch benötigt einen bewussten
  Start. Zwei Starts je Auftrag, höchstens fünf Minuten je Lauf. Auch gestoppte
  oder fehlgeschlagene Starts zählen. Übernehmen und Kommentieren kosten keinen Lauf.
- **Hinweis oder Hindernis?** Hinweise sind auch ohne Restbudget möglich. Erst ein
  bestätigter Verstoß gegen ein Abnahmekriterium sperrt die Annahme. Der Prüfer
  dokumentiert das Kriterium. Ohne weitere Läufe kann die Projektleitung begründet
  ablehnen und einen Folgeauftrag vorschlagen. Das Limit steigt nie automatisch.
- **Eine konkrete Fassung prüfen.** Wer den Patch erstellt hat, darf ihn nicht
  selbst abnehmen. Die technische Prüfung gilt nur für den geprüften Commit und
  die Prüfsumme der Vorschau. Jede neue Fassung braucht eine neue Prüfung.
  Die verantwortliche Person hält Entscheidung und Grund fest. Das löst weder
  einen Merge noch eine Veröffentlichung aus.

## Falls sich die Karte bewährt

Die [Steuerung](../pakete/steuerung/) verwaltet den Auftrag unabhängig vom Chat.
Der [Zugang](../pakete/zugang/) leitet die Person aus der aktiven Sitzung ab und
prüft ihr Recht am Auftrag bei jeder Aktion erneut. Eine Übernahme ändert die
erwartete Version atomar. Bei zwei gleichzeitigen Klicks gewinnt nur einer;
die andere Person sieht den aktuellen Stand und behält ihre Eingabe.

Ein erneuter Versand derselben Anforderung mit identischem Inhalt liefert für
dieselbe Person und denselben Auftrag das gespeicherte Ergebnis. Dieselbe Kennung
mit anderem Inhalt wird abgewiesen. Das ist etwas anderes als der Versionsvergleich.
Laufnummer und Phase verhindern, dass ein verspätetes Ergebnis die Korrektur ersetzt.

Erst danach schließen wir über [MCP](../pakete/agenten/) einen Agenten an.
Mit `auftrag_lesen` und `vorschau_lesen` soll er dieselben freigegebenen Angaben
wie Ben sehen, ohne private Chats oder Zugriff auf andere Aufträge. Er darf weder
übernehmen noch freigeben. Ein späterer Vorschlag des Agenten ist ein Hinweis,
kein Veto. Für echte Änderungen braucht es eine getrennte Ausführungsumgebung
mit Testdaten, begrenzter Laufzeit und einem überprüfbaren Stopp.

## Offene Einwände

1. Ist die zusätzliche Kopfzeile auf kleinen Bildschirmen selbst das Problem?
2. Könnte häufiges Übernehmen die Arbeit stören? Wäre eine ausdrückliche Übergabe
   besser, obwohl Anna dann in der Mittagspause erreichbar bleiben müsste?
3. Wer kann in einem kleinen Team unabhängig prüfen, wenn nur eine Person den
   betroffenen Code kennt? Bis das geklärt ist, bleibt der Versuch lokal.
