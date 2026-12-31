-- A bot is an account without a sign-in. The value in "bot" names the adapter.
-- Instead of an email address there is a marker without @, as with deleted accounts.
ALTER TABLE mitte.konto ADD COLUMN bot text;
ALTER TABLE mitte.konto ADD CONSTRAINT konto_bot CHECK (
  bot IS NULL OR (bot ~ '^[a-z][a-z0-9-]{0,31}$' AND mail LIKE 'bot:%' AND position('@' in mail)=0
    AND uid IS NOT NULL AND NOT verwaltung)
);

-- The checks in the service apply first. This guard also holds if the service has a bug.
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

-- A session belongs to exactly one private conversation or to one discussion. "kreis" contains all
-- accounts of the conversation in order, the bot only if it is a member itself. All members read
-- discussions. They therefore have no "kreis" but name the entry in the area "fragen".
CREATE TABLE mitte.bot_sitzung (
  id uuid PRIMARY KEY,
  bot integer NOT NULL REFERENCES mitte.konto(id) ON DELETE CASCADE,
  -- Bots only work in group conversations, never between two members or alone with one person.
  kreis integer[] CHECK (cardinality(kreis)>2),
  diskussion uuid,
  ausgeloest integer NOT NULL REFERENCES mitte.konto(id) ON DELETE CASCADE,
  -- ID of the message. In discussions, the number of the post, 0 for the opening post.
  ausloeser text NOT NULL,
  aktiv boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'wartet'
    CHECK (status IN ('wartet','arbeitet','rueckfrage','pausiert','fertig','fehler','beendet')),
  devin_session_id text,
  session_url text,
  links jsonb NOT NULL DEFAULT '[]',
  -- Last reply taken over and the bookmark in the provider's list.
  last_event_id text,
  lesezeichen text,
  -- Up to which message the history has been transmitted, for long texts also how far.
  -- In discussions the position counts, 1 for the opening post.
  gesendet bigint NOT NULL DEFAULT 0,
  gesendet_teil integer NOT NULL DEFAULT 0,
  gesendet_am timestamptz,
  -- Recorded before creating. After a lost response the session is looked up instead of paid for again.
  versucht bigint,
  versucht_teil integer,
  -- Every new message increases "anstoss". Everything above "bearbeitet" is open.
  anstoss integer NOT NULL DEFAULT 1,
  bearbeitet integer NOT NULL DEFAULT 0,
  naechste timestamptz DEFAULT now(),
  versuche integer NOT NULL DEFAULT 0,
  leerlauf integer NOT NULL DEFAULT 0,
  -- Only the holder of the lock may save the result of a request.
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

-- Every event of the provider appears at most once in the conversation.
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
