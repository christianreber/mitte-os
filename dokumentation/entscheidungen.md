# Vom Vorschlag zur Entscheidung

Aus einer Diskussion kann ein Vorschlag werden, über den Mitglieder abstimmen. Diese Seite beschreibt den Ablauf, die Regeln und die Gründe dafür. Sie gehört zu MIT-96, MIT-97, MIT-98, MIT-99, MIT-100 und MIT-102.

## Ablauf

1. **Vorschlag ausarbeiten.** Öffne eine Diskussion und wähle **Vorschlag ausarbeiten**. Halte Ziel, konkrete Änderung, erwartetes Ergebnis, Alternativen und Quellen fest. Die Diskussion bleibt verknüpft.
2. **Beraten.** Alle Mitglieder können Argumente, Einwände und Änderungsvorschläge ergänzen. Jeder Beitrag gehört dauerhaft zu der Fassung, zu der er geschrieben wurde.
3. **Überarbeiten.** Eine neue Fassung braucht einen Grund. Dabei lässt sich ankreuzen, welche Beiträge eingearbeitet sind. Wer einen Beitrag nicht übernimmt, muss das begründen. Alle übrigen Einwände bleiben sichtbar offen.
4. **Abstimmen.** Vor dem Start stehen Fassung, Stimmberechtigte, Frist, Mehrheit und Mindestbeteiligung fest. Danach lassen sie sich nicht mehr ändern.
5. **Entscheiden.** Die Verwaltung hält die Entscheidung fest. Ergebnis und verbleibende Einwände stehen schon als Entwurf in der Begründung.
6. **Umsetzen.** Lege auf der Seite der Entscheidung Aufgaben an. Dort stehen der Fortschritt, die offenen Schritte und Aufgaben ohne zuständige Person. Jede Aufgabe verlinkt zurück.
7. **Überprüfen.** Lege fest, wer wann prüft, ob das erwartete Ergebnis eingetreten ist. Diese Person wird am Termin erinnert und dokumentiert die Wirkung. Bei Bedarf empfiehlt sie eine Neubewertung. Die Verwaltung öffnet dafür die Diskussion wieder.

Der **Verlauf** zeigt alle Schritte als Graph. Einwände zweigen vom Vorschlag ab und kehren zurück, sobald jemand sie einarbeitet oder begründet ablehnt. Offene Einwände bleiben als leerer Kreis stehen.

## Wer darf was?

| Schritt | Wer |
| --- | --- |
| Den ersten Vorschlag machen | Jedes Mitglied |
| Argumente, Einwände und Änderungsvorschläge ergänzen | Jedes Mitglied |
| Neue Fassung, Antwort auf Einwände, Abstimmung starten oder abbrechen | Wer die Diskussion begonnen oder den Vorschlag gemacht hat, und die Verwaltung |
| Abstimmen | Nur der festgelegte Kreis |
| Entscheidung festhalten oder wieder öffnen | Verwaltung |
| Überprüfung planen | Wer die Diskussion begonnen oder den Vorschlag gemacht hat, und die Verwaltung |
| Wirkung dokumentieren | Die zuständige Person und die Verwaltung |

## Regeln der Abstimmung

- Jede Person hat eine Stimme und kann sie bis zur Frist ändern.
- Angenommen ist ein Vorschlag mit mehr Stimmen dafür als dagegen oder, je nach Wahl, mit zwei Dritteln dafür. Enthaltungen zählen nur für die Beteiligung.
- Während der Abstimmung ist nur sichtbar, wie viele Stimmen abgegeben sind. Zwischenstände könnten andere beeinflussen.
- Nach dem Ende sind die Namen sichtbar, außer sie wurden vor dem Start ausgeblendet. **Ausgeblendete Namen sind keine geheime Wahl.** Die Stimmen bleiben in der Datenbank mit den Konten verknüpft.
- Bis zum Ende kann es keine neue Fassung geben, und die Diskussion lässt sich nicht abschließen. Ein Abbruch braucht einen Grund und bleibt im Verlauf. Seine Stimmen werden nicht ausgewertet.
- Wer nach dem Start beitritt, stimmt nicht mit ab. Die Stimme eines später gesperrten Kontos zählt weiter, erscheint aber ohne Namen.

Umfragen in Diskussionen bleiben davon getrennt. Sie sind ein unverbindliches Meinungsbild.

## Warum so?

- **Das Ergebnis ist keine Entscheidung.** Erst die Verwaltung hält sie fest. Sie kann vom Ergebnis abweichen, muss das aber begründen. Alternative war ein automatischer Beschluss nach Fristende. Dafür fehlen noch gemeinsame Regeln, wann eine Abstimmung bindet.
- **Fassungen und Stimmen liegen in einer eigenen Tabelle.** Frühere Versionen der App bearbeiten Diskussionen weiter, ohne Vorschläge zu überschreiben. Der Dienst prüft jeden Schritt einzeln, deshalb gehen gleichzeitige Stimmen nicht verloren.
- **KI-Apps erhalten keinen Zugang.** Weder der lokale noch der webbasierte MCP-Zugang zeigt Vorschläge oder kann abstimmen. Versucht eine App, die Diskussion während einer Abstimmung abzuschließen, erhält sie den Grund als Antwort.

## Offene Punkte

- Den Kreis der Stimmberechtigten legt fest, wer die Abstimmung startet. Ob es dafür Vorgaben geben soll, ist offen.
- Fällige Überprüfungen meldet nur der Dienst für `main`, damit niemand doppelt erinnert wird. Im Testbetrieb erscheinen sie auf der Startseite, ohne E-Mail.
- Abstimmungen erscheinen auf der Startseite der Stimmberechtigten. Eine eigene E-Mail zum Start gibt es noch nicht.

## Prüfen

`node --test tests/beschlussvorlagen.test.mjs` prüft die Regeln. `tests/beschlussvorlagen.staging.mjs` prüft gleichzeitige Stimmen, Rechte und Erinnerungen mit PostgreSQL. `node tests/beschlussvorlagen-browser.mjs` spielt den ganzen Ablauf mit zwei erfundenen Mitgliedern in Chrome durch, breit und auf Handygröße. Zur Datenbank siehe [Freigabe](freigabe.md).
