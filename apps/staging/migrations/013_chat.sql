-- Replies and reactions in the chat. Both live outside "inhalt" and "zusatz", because an
-- older version of the service replaces these fields completely when saving.
ALTER TABLE mitte.eintrag ADD COLUMN antwort_auf uuid,
  ADD CONSTRAINT antwort_nur_im_chat CHECK (antwort_auf IS NULL OR bereich='nachrichten');

-- A reaction changes neither the message nor its revision. So there is no conflict
-- when someone marks the message as read at the same time.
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
