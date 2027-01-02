-- Die Freigabe bindet das Formular und den Einmalcode an die bestätigende Browsersitzung.
CREATE TABLE mitte.mobil_freigabe (
  anfrage text PRIMARY KEY,
  ursprung text NOT NULL,
  nachweis text NOT NULL,
  zustand text NOT NULL,
  build bigint NOT NULL,
  bis timestamptz NOT NULL,
  sitzung text REFERENCES mitte.sitzung(kennung) ON DELETE CASCADE,
  formular text UNIQUE,
  code text UNIQUE
);
CREATE INDEX mobil_freigabe_bis ON mitte.mobil_freigabe(bis);

-- Eine eigene Sitzung pro iPhone bleibt über die bisherige Geräteübersicht widerrufbar.
-- Sie erhält kein Browser-Cookie. In der Datenbank liegen nur Prüfsummen der Tokens.
CREATE TABLE mitte.mobil_geraet (
  sitzung text PRIMARY KEY REFERENCES mitte.sitzung(kennung) ON DELETE CASCADE,
  ursprung text NOT NULL,
  generation integer NOT NULL,
  zugriff text NOT NULL UNIQUE,
  erneuerung text NOT NULL UNIQUE,
  gueltig timestamptz NOT NULL,
  angelegt timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mitte.mobil_verbraucht (
  wert text PRIMARY KEY,
  sitzung text NOT NULL REFERENCES mitte.mobil_geraet(sitzung) ON DELETE CASCADE
);
CREATE INDEX mobil_verbraucht_geraet ON mitte.mobil_verbraucht(sitzung);
ALTER TABLE mitte.mobil_freigabe ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.mobil_geraet ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.mobil_verbraucht ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.mobil_freigabe,mitte.mobil_geraet,mitte.mobil_verbraucht TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.mobil_freigabe TO mitte_staging USING (true) WITH CHECK (true);
    CREATE POLICY anwendungsdienst ON mitte.mobil_geraet TO mitte_staging USING (true) WITH CHECK (true);
    CREATE POLICY anwendungsdienst ON mitte.mobil_verbraucht TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
