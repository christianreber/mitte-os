-- Der Token gehört zu genau einer Gerätesitzung. Kein Nachrichtentext,
-- keine Anmeldebelege und keine E-Mail-Adressen in der Zustelltabelle.
CREATE TABLE mitte.mobil_push (
  sitzung text PRIMARY KEY REFERENCES mitte.mobil_geraet(sitzung) ON DELETE CASCADE,
  token text UNIQUE NOT NULL CHECK (token ~ '^([0-9a-f]{2}){16,128}$'),
  zuletzt bigint NOT NULL,
  ab timestamptz NOT NULL DEFAULT now(),
  versuche integer NOT NULL DEFAULT 0
);
ALTER TABLE mitte.mobil_push ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mitte.mobil_push FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.mobil_push TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.mobil_push TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
