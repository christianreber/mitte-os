-- Die Empfangsbestätigung wird mit der Änderung festgeschrieben.
-- Keine Nachrichten oder Anhänge ein zweites Mal speichern.
CREATE TABLE mitte.mobil_vorgang (
  konto integer NOT NULL REFERENCES mitte.konto(id) ON DELETE CASCADE,
  schluessel uuid NOT NULL,
  anfrage text NOT NULL,
  id uuid NOT NULL,
  fassung integer NOT NULL,
  angelegt timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (konto,schluessel)
);
CREATE INDEX mobil_vorgang_ablauf ON mitte.mobil_vorgang(angelegt);
ALTER TABLE mitte.mobil_vorgang ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, DELETE ON mitte.mobil_vorgang TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.mobil_vorgang TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
