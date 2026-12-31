-- This role may work with application data but may not change the schema.
CREATE ROLE mitte_staging NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA mitte TO mitte_staging;
GRANT SELECT, INSERT ON mitte.sicherung TO mitte_staging;
CREATE POLICY sicherungsdienst ON mitte.sicherung TO mitte_staging USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON mitte.stand, mitte.konto, mitte.eintrag, mitte.hinweis TO mitte_staging;
GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.sitzung, mitte.einmal TO mitte_staging;
GRANT SELECT, INSERT, DELETE ON mitte.einladungslink TO mitte_staging;
GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.linkcode TO mitte_staging;
GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.passkey TO mitte_staging;
CREATE POLICY anwendungsdienst ON mitte.einladungslink TO mitte_staging USING (true) WITH CHECK (true);
CREATE POLICY anwendungsdienst ON mitte.linkcode TO mitte_staging USING (true) WITH CHECK (true);
CREATE POLICY anwendungsdienst ON mitte.passkey TO mitte_staging USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON mitte.bild TO mitte_staging;
GRANT INSERT ON mitte.protokoll TO mitte_staging;
-- The history of an application cannot be changed, only deleted together with it.
GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.bewerbung TO mitte_staging;
GRANT SELECT, INSERT ON mitte.bewerbungsverlauf TO mitte_staging;
CREATE POLICY anwendungsdienst ON mitte.bewerbung TO mitte_staging USING (true) WITH CHECK (true);
CREATE POLICY anwendungsdienst ON mitte.bewerbungsverlauf TO mitte_staging USING (true) WITH CHECK (true);
GRANT USAGE ON ALL SEQUENCES IN SCHEMA mitte TO mitte_staging;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['stand','konto','eintrag','hinweis','sitzung','einmal','bild','protokoll']
  LOOP
    EXECUTE format('CREATE POLICY anwendungsdienst ON mitte.%I TO mitte_staging USING (true) WITH CHECK (true)',t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.rueckweg TO mitte_staging;
CREATE POLICY anwendungsdienst ON mitte.rueckweg TO mitte_staging USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, DELETE ON mitte.antwortweg TO mitte_staging;
CREATE POLICY anwendungsdienst ON mitte.antwortweg TO mitte_staging USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.mcp_programm,mitte.mcp_verbindung,mitte.mcp_verbraucht TO mitte_staging;
CREATE POLICY anwendungsdienst ON mitte.mcp_programm TO mitte_staging USING (true) WITH CHECK (true);
CREATE POLICY anwendungsdienst ON mitte.mcp_verbindung TO mitte_staging USING (true) WITH CHECK (true);
CREATE POLICY anwendungsdienst ON mitte.mcp_verbraucht TO mitte_staging USING (true) WITH CHECK (true);
DO $$
BEGIN
  IF to_regclass('mitte.mobil_geraet') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.mobil_freigabe,mitte.mobil_geraet,mitte.mobil_verbraucht TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.mobil_freigabe TO mitte_staging USING (true) WITH CHECK (true);
    CREATE POLICY anwendungsdienst ON mitte.mobil_geraet TO mitte_staging USING (true) WITH CHECK (true);
    CREATE POLICY anwendungsdienst ON mitte.mobil_verbraucht TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
  IF to_regclass('mitte.bewerbungsentwurf') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.bewerbungsentwurf TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.bewerbungsentwurf TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
  IF to_regclass('mitte.termin') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE ON mitte.termin TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.termin TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
  IF to_regclass('mitte.meldung') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.meldung TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.meldung TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
  IF to_regclass('mitte.aufnahme') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.aufnahme TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.aufnahme TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
  IF to_regclass('mitte.reaktion') IS NOT NULL THEN
    GRANT SELECT, INSERT, DELETE ON mitte.reaktion TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.reaktion TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
  IF to_regclass('mitte.mobil_vorgang') IS NOT NULL THEN
    GRANT SELECT, INSERT, DELETE ON mitte.mobil_vorgang TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.mobil_vorgang TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
  IF to_regclass('mitte.bot_sitzung') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.bot_sitzung TO mitte_staging;
    GRANT SELECT, INSERT, DELETE ON mitte.bot_ereignis TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.bot_sitzung TO mitte_staging USING (true) WITH CHECK (true);
    CREATE POLICY anwendungsdienst ON mitte.bot_ereignis TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
  IF to_regclass('mitte.bot_pr') IS NOT NULL THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.bot_pr TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.bot_pr TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
