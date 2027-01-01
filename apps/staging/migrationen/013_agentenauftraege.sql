-- Private Prüfergebnisse getrennt vom gemeinsamen Stand. Keine Anmeldedaten.
CREATE TABLE mitte.agentenauftrag (
  kennung uuid PRIMARY KEY,
  konto integer NOT NULL REFERENCES mitte.konto(id) ON DELETE CASCADE,
  testbetrieb boolean NOT NULL,
  aufgabe uuid NOT NULL,
  aktiv boolean NOT NULL,
  zeit bigint NOT NULL,
  daten jsonb NOT NULL
);
CREATE INDEX agentenauftrag_verlauf ON mitte.agentenauftrag(konto,testbetrieb,aufgabe,zeit DESC);
CREATE UNIQUE INDEX agentenauftrag_laeuft ON mitte.agentenauftrag(konto,testbetrieb,aufgabe) WHERE aktiv;
ALTER TABLE mitte.agentenauftrag ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.agentenauftrag TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.agentenauftrag TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
