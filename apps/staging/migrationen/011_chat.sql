-- Antworten und Reaktionen im Chat. Beide liegen außerhalb von „inhalt“ und „zusatz“,
-- weil eine ältere Fassung des Dienstes diese Felder beim Speichern vollständig ersetzt.
ALTER TABLE mitte.eintrag ADD COLUMN antwort_auf uuid,
  ADD CONSTRAINT antwort_nur_im_chat CHECK (antwort_auf IS NULL OR bereich='nachrichten');

-- Eine Reaktion ändert weder die Nachricht noch deren Fassung. So entsteht kein Konflikt,
-- wenn jemand die Nachricht gleichzeitig als gelesen markiert.
CREATE TABLE mitte.reaktion (
  bereich text NOT NULL DEFAULT 'nachrichten' CHECK (bereich='nachrichten'),
  nachricht uuid NOT NULL,
  konto integer NOT NULL REFERENCES mitte.konto(id) ON DELETE CASCADE,
  zeichen text NOT NULL CHECK (char_length(zeichen) BETWEEN 1 AND 16),
  zeit timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (nachricht,konto,zeichen),
  FOREIGN KEY (bereich,nachricht) REFERENCES mitte.eintrag(bereich,id) ON DELETE CASCADE
);
CREATE INDEX reaktion_konto ON mitte.reaktion(konto);
ALTER TABLE mitte.reaktion ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, DELETE ON mitte.reaktion TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.reaktion TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
