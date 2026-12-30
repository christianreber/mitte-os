-- Ein Bot ist ein Konto ohne Anmeldung. Der Wert in „bot“ benennt den Adapter.
-- Statt einer E-Mail-Adresse steht ein Vermerk ohne @, wie bei gelöschten Konten.
ALTER TABLE mitte.konto ADD COLUMN bot text;
ALTER TABLE mitte.konto ADD CONSTRAINT konto_bot CHECK (
  bot IS NULL OR (bot ~ '^[a-z][a-z0-9-]{0,31}$' AND mail LIKE 'bot:%' AND position('@' in mail)=0
    AND uid IS NOT NULL AND NOT verwaltung)
);

-- Die Prüfungen im Dienst gelten zuerst. Diese Sperre hält auch bei einem Fehler im Dienst.
CREATE FUNCTION mitte.bot_ohne_anmeldung() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF EXISTS (SELECT FROM mitte.konto WHERE id=NEW.konto AND bot IS NOT NULL) THEN
    RAISE EXCEPTION 'Bots können sich nicht anmelden.' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bot_ohne_anmeldung BEFORE INSERT OR UPDATE ON mitte.sitzung
  FOR EACH ROW EXECUTE FUNCTION mitte.bot_ohne_anmeldung();
CREATE TRIGGER bot_ohne_anmeldung BEFORE INSERT OR UPDATE ON mitte.einmal
  FOR EACH ROW EXECUTE FUNCTION mitte.bot_ohne_anmeldung();
CREATE TRIGGER bot_ohne_anmeldung BEFORE INSERT OR UPDATE ON mitte.passkey
  FOR EACH ROW EXECUTE FUNCTION mitte.bot_ohne_anmeldung();

-- Ein Vorgang gehört zu genau einem privaten Gespräch oder zu einer Diskussion. „kreis“ enthält alle
-- Konten des Gesprächs sortiert, den Bot nur, wenn er selbst Mitglied ist. Diskussionen lesen alle
-- Mitglieder. Sie haben deshalb keinen Kreis, sondern nennen den Eintrag im Bereich „fragen“.
CREATE TABLE mitte.bot_sitzung (
  id uuid PRIMARY KEY,
  bot integer NOT NULL REFERENCES mitte.konto(id) ON DELETE CASCADE,
  -- Bots arbeiten nur in Gruppengesprächen, nie zwischen zwei Mitgliedern oder allein mit einer Person.
  kreis integer[] CHECK (cardinality(kreis)>2),
  diskussion uuid,
  ausgeloest integer NOT NULL REFERENCES mitte.konto(id) ON DELETE CASCADE,
  -- Kennung der Nachricht. In Diskussionen die Nummer des Beitrags, 0 für den Startbeitrag.
  ausloeser text NOT NULL,
  aktiv boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'wartet'
    CHECK (status IN ('wartet','arbeitet','rueckfrage','pausiert','fertig','fehler','beendet')),
  devin_session_id text,
  session_url text,
  links jsonb NOT NULL DEFAULT '[]',
  -- Zuletzt übernommene Antwort und Lesezeichen in der Liste des Anbieters.
  last_event_id text,
  lesezeichen text,
  -- Bis zu welcher Nachricht der Verlauf übertragen ist, bei langen Texten auch wie weit.
  -- In Diskussionen zählt die Position, 1 für den Startbeitrag.
  gesendet bigint NOT NULL DEFAULT 0,
  gesendet_teil integer NOT NULL DEFAULT 0,
  gesendet_am timestamptz,
  -- Vor dem Anlegen festgehalten. Nach einer verlorenen Antwort wird die Sitzung gesucht statt neu bezahlt.
  versucht bigint,
  versucht_teil integer,
  -- Jede neue Nachricht erhöht den Anstoß. Offen ist alles oberhalb von „bearbeitet“.
  anstoss integer NOT NULL DEFAULT 1,
  bearbeitet integer NOT NULL DEFAULT 0,
  naechste timestamptz DEFAULT now(),
  versuche integer NOT NULL DEFAULT 0,
  leerlauf integer NOT NULL DEFAULT 0,
  -- Nur wer die Sperre hält, darf das Ergebnis eines Abrufs speichern.
  sperre uuid,
  gesperrt_bis timestamptz,
  angelegt timestamptz NOT NULL DEFAULT now(),
  geaendert timestamptz NOT NULL DEFAULT now(),
  CHECK ((kreis IS NULL)<>(diskussion IS NULL))
);
CREATE UNIQUE INDEX bot_sitzung_gespraech ON mitte.bot_sitzung(bot,kreis) WHERE aktiv;
CREATE UNIQUE INDEX bot_sitzung_diskussion ON mitte.bot_sitzung(bot,diskussion) WHERE aktiv;
CREATE INDEX bot_sitzung_faellig ON mitte.bot_sitzung(naechste) WHERE naechste IS NOT NULL;
CREATE INDEX bot_sitzung_kreis ON mitte.bot_sitzung USING gin(kreis);

-- Jedes Ereignis des Anbieters erscheint höchstens einmal im Gespräch.
CREATE TABLE mitte.bot_ereignis (
  sitzung uuid NOT NULL REFERENCES mitte.bot_sitzung(id) ON DELETE CASCADE,
  ereignis text NOT NULL,
  PRIMARY KEY (sitzung,ereignis)
);
ALTER TABLE mitte.bot_sitzung ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.bot_ereignis ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mitte.bot_sitzung,mitte.bot_ereignis FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.bot_sitzung TO mitte_staging;
    GRANT SELECT, INSERT, DELETE ON mitte.bot_ereignis TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.bot_sitzung TO mitte_staging USING (true) WITH CHECK (true);
    CREATE POLICY anwendungsdienst ON mitte.bot_ereignis TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
