-- Vorschläge, Abstimmungen und Überprüfungen einer Diskussion. Frühere Versionen
-- bearbeiten die Diskussion weiter, ohne diese Angaben zu kennen oder zu überschreiben.
CREATE TABLE mitte.beschlussvorlage (
  id uuid PRIMARY KEY,
  bereich text NOT NULL DEFAULT 'fragen' CHECK (bereich='fragen'),
  inhalt jsonb NOT NULL CHECK (inhalt->>'id'=id::text AND jsonb_typeof(inhalt->'fassungen')='array'),
  FOREIGN KEY(bereich,id) REFERENCES mitte.eintrag(bereich,id)
);
ALTER TABLE mitte.beschlussvorlage ENABLE ROW LEVEL SECURITY;
-- Bei einer Neuinstallation wird die Dienstrolle erst nach den Migrationen angelegt.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE ON mitte.beschlussvorlage TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.beschlussvorlage TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
