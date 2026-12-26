-- Private Termine stehen getrennt von den gemeinsamen Einträgen und dem MCP.
CREATE TABLE mitte.termin (
  id uuid PRIMARY KEY,
  inhalt jsonb NOT NULL CHECK (inhalt->>'id'=id::text AND jsonb_typeof(inhalt->'kreis')='array')
);
CREATE INDEX termin_kreis ON mitte.termin USING gin ((inhalt->'kreis') jsonb_path_ops);
ALTER TABLE mitte.termin ENABLE ROW LEVEL SECURITY;
-- Bei einer Neuinstallation wird die Dienstrolle erst nach den Migrationen angelegt.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE ON mitte.termin TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.termin TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
