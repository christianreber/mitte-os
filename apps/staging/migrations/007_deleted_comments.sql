-- Die bisherige Anwendung ersetzt Inhalt und Zusatzfelder bei jeder Antwort.
-- Die Nummern gelöschter Kommentare bleiben davon unabhängig. Die Zählung beginnt bei 1.
ALTER TABLE mitte.eintrag ADD COLUMN IF NOT EXISTS geloescht integer[];
