-- Ein Fall je gemeldeter Stelle. Die regulären Daten enthalten während der Prüfung
-- nur den Platzhalter. Private Unterhaltungen werden nie als Ganzes kopiert.
CREATE TABLE mitte.meldung (
  id uuid PRIMARY KEY,
  bereich text NOT NULL,
  eintrag uuid NOT NULL,
  nr integer NOT NULL,
  von integer REFERENCES mitte.konto(id) ON DELETE SET NULL,
  autor integer REFERENCES mitte.konto(id) ON DELETE SET NULL,
  grund text NOT NULL,
  gemeldet timestamptz NOT NULL DEFAULT now(),
  stand text NOT NULL CHECK (stand IN ('offen','freigegeben','entfernt')),
  verdeckt boolean NOT NULL,
  abdruck text NOT NULL,
  original jsonb,
  anhaenge text[] NOT NULL DEFAULT '{}',
  geprueft_von integer REFERENCES mitte.konto(id) ON DELETE SET NULL,
  entschieden timestamptz,
  begruendung text,
  CHECK ((original IS NOT NULL) = (stand='offen' AND verdeckt))
);
CREATE UNIQUE INDEX meldung_offen ON mitte.meldung(bereich,eintrag,nr) WHERE stand='offen';
CREATE INDEX meldung_verlauf ON mitte.meldung(bereich,eintrag,nr,abdruck);
CREATE INDEX meldung_zeit ON mitte.meldung(von,gemeldet);
ALTER TABLE mitte.meldung ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.meldung TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.meldung TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;

-- Keine rückwirkende Zustimmung für bisherige Konten.
ALTER TABLE mitte.konto ADD COLUMN teilnahme jsonb;
