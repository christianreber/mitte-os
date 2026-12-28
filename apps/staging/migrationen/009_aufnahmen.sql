-- Aufnahmen geplanter Videotermine. Ton und Bild liegen im eigenen S3-Speicher.
-- Zustimmungen halten je Kontonummer den Zeitpunkt fest. Nach der Frist entfernt der Dienst die ganze Zeile.
CREATE TABLE mitte.aufnahme (
  id uuid PRIMARY KEY,
  termin uuid NOT NULL REFERENCES mitte.termin(id),
  raum text NOT NULL,
  von integer NOT NULL REFERENCES mitte.konto(id),
  status text NOT NULL DEFAULT 'angefragt' CHECK (status IN
    ('angefragt','abgelehnt','abgelaufen','startet','laeuft','verarbeitung','fertig','fehlgeschlagen','geloescht')),
  zustimmungen jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(zustimmungen)='object'),
  angelegt timestamptz NOT NULL DEFAULT now(),
  beginn timestamptz,
  dauer integer,
  groesse bigint,
  bildspur text,
  tonspur text,
  ki boolean NOT NULL DEFAULT false,
  ki_status text CHECK (ki_status IN ('offen','fertig','fehler')),
  ki_versuche integer NOT NULL DEFAULT 0,
  ki_ab timestamptz NOT NULL DEFAULT now(),
  inhalt jsonb,
  bis timestamptz NOT NULL,
  bereinigt boolean NOT NULL DEFAULT false
);
CREATE INDEX aufnahme_termin ON mitte.aufnahme(termin);
-- Je Termin gibt es höchstens eine offene Anfrage oder laufende Aufnahme.
CREATE UNIQUE INDEX aufnahme_aktiv ON mitte.aufnahme(termin) WHERE status IN ('angefragt','startet','laeuft');
ALTER TABLE mitte.aufnahme ENABLE ROW LEVEL SECURITY;
-- Bei einer Neuinstallation wird die Dienstrolle erst nach den Migrationen angelegt.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.aufnahme TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.aufnahme TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
