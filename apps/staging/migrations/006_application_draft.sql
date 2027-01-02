-- Nur bestätigte Nachrichten gehören in den Verlauf. Widerruf entfernt offene Entwürfe.
CREATE TABLE mitte.bewerbungsentwurf (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bewerbung integer NOT NULL REFERENCES mitte.bewerbung ON DELETE CASCADE,
  konto integer NOT NULL REFERENCES mitte.konto,
  sitzung text NOT NULL REFERENCES mitte.sitzung(kennung) ON DELETE CASCADE,
  freigabe uuid REFERENCES mitte.mcp_verbindung ON DELETE CASCADE,
  app text NOT NULL, stand integer NOT NULL, mail text NOT NULL,
  art text NOT NULL CHECK (art IN ('frage','zusage','absage')), nachricht text NOT NULL,
  bis timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
  UNIQUE (bewerbung,konto)
);
CREATE INDEX entwurf_sitzung ON mitte.bewerbungsentwurf(sitzung);
CREATE INDEX entwurf_freigabe ON mitte.bewerbungsentwurf(freigabe);
ALTER TABLE mitte.bewerbungsentwurf ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.bewerbungsentwurf TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.bewerbungsentwurf TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
