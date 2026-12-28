-- Ein Mitschnitt pro Start, auch wenn mehrere Personen gleichzeitig starten.
CREATE TABLE mitte.aufnahme (
  id uuid PRIMARY KEY,
  termin uuid NOT NULL REFERENCES mitte.termin(id),
  raum text NOT NULL,
  von integer NOT NULL REFERENCES mitte.konto(id),
  status text NOT NULL DEFAULT 'startet' CHECK (status IN
    ('startet','laeuft','stoppt','fertig','fehlgeschlagen','geloescht')),
  beteiligte integer[] NOT NULL,
  beginn timestamptz NOT NULL DEFAULT now(),
  dauer integer,
  groesse bigint,
  bildspur text,
  -- Nur nach dem Entfernen einer Datei wird der Eintrag zur Bereinigung vorgemerkt.
  bereinigt_am timestamptz
);
CREATE INDEX aufnahme_termin ON mitte.aufnahme(termin,beginn);
-- Fertige Videos ohne Ablaufdatum bei der regelmäßigen Prüfung überspringen.
CREATE INDEX aufnahme_bereinigung ON mitte.aufnahme(bereinigt_am) WHERE status<>'fertig';
-- Erst die Bestätigung des Aufnahmedienstes gibt den nächsten Start frei.
CREATE UNIQUE INDEX aufnahme_aktiv ON mitte.aufnahme(termin) WHERE status IN ('startet','laeuft','stoppt');
ALTER TABLE mitte.aufnahme ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.aufnahme TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.aufnahme TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
