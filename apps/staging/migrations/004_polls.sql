-- Die bisherige Anwendung aktualisiert Inhalt und Zusatzfelder bei jeder Antwort.
-- Die Umfrage bleibt davon unabhängig. Die allgemeine Ansicht liest nur die Vorgabe.
ALTER TABLE mitte.eintrag ADD COLUMN IF NOT EXISTS umfrage jsonb
  CHECK (umfrage IS NULL OR bereich IN ('fragen','aufgaben','nachrichten'));
