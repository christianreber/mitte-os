-- These tables are reachable only through the MITTE service.
CREATE SCHEMA IF NOT EXISTS mitte;
REVOKE ALL ON SCHEMA mitte FROM PUBLIC;
CREATE TABLE IF NOT EXISTS mitte.stand (
  id boolean PRIMARY KEY CHECK(id), version integer NOT NULL DEFAULT 0
);
INSERT INTO mitte.stand(id) VALUES (true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS mitte.sicherung (
  tag date PRIMARY KEY, abgeschlossen timestamptz NOT NULL DEFAULT now(),
  pfad text NOT NULL, dateien integer NOT NULL, eintraege integer NOT NULL
);
ALTER TABLE mitte.sicherung ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS mitte.konto (
  id serial PRIMARY KEY, mail text UNIQUE NOT NULL, name text,
  uid uuid UNIQUE, verwaltung boolean NOT NULL DEFAULT false,
  aktiv boolean NOT NULL DEFAULT true, ort text NOT NULL DEFAULT '', generation integer NOT NULL DEFAULT 0,
  CHECK ((name IS NULL) = (uid IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS anzeigename ON mitte.konto(lower(name));
-- Once-verified mapping for the public post image, independent of freely editable profile links.
ALTER TABLE mitte.konto ADD COLUMN IF NOT EXISTS beitragskonto text
  CHECK (beitragskonto ~ '^[a-z0-9-]{1,39}$');
CREATE UNIQUE INDEX IF NOT EXISTS beitragskonto_eindeutig ON mitte.konto(beitragskonto) WHERE beitragskonto IS NOT NULL;
CREATE TABLE IF NOT EXISTS mitte.sitzung (
  kennung text PRIMARY KEY, konto integer NOT NULL REFERENCES mitte.konto, bis timestamptz NOT NULL
);
-- Only the independent number is published for the device overview.
ALTER TABLE mitte.sitzung
  ADD COLUMN IF NOT EXISTS nummer uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS geraet text,
  ADD COLUMN IF NOT EXISTS aktiv_am timestamptz,
  ADD COLUMN IF NOT EXISTS testbetrieb boolean,
  ADD COLUMN IF NOT EXISTS passkey_bis timestamptz,
  ADD COLUMN IF NOT EXISTS passkey_abfrage jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS sitzungsnummer ON mitte.sitzung(nummer);
CREATE TABLE IF NOT EXISTS mitte.einmal (
  konto integer PRIMARY KEY REFERENCES mitte.konto, zweck text NOT NULL, wert text NOT NULL,
  bis timestamptz NOT NULL, versuche integer NOT NULL DEFAULT 0
);
CREATE SEQUENCE IF NOT EXISTS mitte.aufgabennummer;
CREATE TABLE IF NOT EXISTS mitte.eintrag (
  bereich text NOT NULL,
  id uuid NOT NULL, fassung integer NOT NULL, autor integer NOT NULL REFERENCES mitte.konto,
  empfang integer REFERENCES mitte.konto, inhalt jsonb NOT NULL,
  erstellt bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY(bereich,id), CHECK ((bereich='nachrichten') = (empfang IS NOT NULL))
);
ALTER TABLE mitte.eintrag
  DROP CONSTRAINT IF EXISTS eintrag_bereich_check,
  ADD CONSTRAINT eintrag_bereich_check CHECK (bereich IN
    ('projekte','aufgaben','fragen','teams','dokumente','nachrichten','feedback','profil'));
-- The first target person stays in empfang. Only groups have additional
-- recipients.
ALTER TABLE mitte.eintrag ADD COLUMN IF NOT EXISTS weitere integer[];
-- v0.1 can keep editing the previous content without overwriting new features.
ALTER TABLE mitte.eintrag ADD COLUMN IF NOT EXISTS zusatz jsonb;
-- v0.2 replaces both inhalt and zusatz. The votes against are stored
-- separately, with 0 for the question and the stable answer number for each
-- comment.
ALTER TABLE mitte.eintrag ADD COLUMN IF NOT EXISTS gegenstimmen jsonb;

-- A like from v0.2 permanently replaces the same person's vote against.
-- Even after the like is withdrawn, it must not reappear.
CREATE OR REPLACE FUNCTION mitte.alte_zustimmung() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  nr text;
  dagegen jsonb;
  beitrag jsonb;
BEGIN
  FOR nr, dagegen IN SELECT * FROM jsonb_each(NEW.gegenstimmen) LOOP
    beitrag := CASE WHEN nr='0' THEN NEW.inhalt ELSE NEW.inhalt->'beitraege'->(nr::int-1) END;
    IF beitrag->'zustimmung' IS NOT NULL THEN
      dagegen := dagegen - ARRAY(SELECT jsonb_array_elements_text(beitrag->'zustimmung'));
      NEW.gegenstimmen := CASE WHEN dagegen='[]'::jsonb THEN NEW.gegenstimmen - nr
        ELSE jsonb_set(NEW.gegenstimmen,ARRAY[nr],dagegen) END;
    END IF;
  END LOOP;
  NEW.gegenstimmen := NULLIF(NEW.gegenstimmen,'{}'::jsonb);
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER alte_zustimmung BEFORE UPDATE OF inhalt ON mitte.eintrag
  FOR EACH ROW WHEN (NEW.bereich='fragen' AND NEW.gegenstimmen IS NOT NULL
    AND OLD.gegenstimmen IS NOT DISTINCT FROM NEW.gegenstimmen)
  EXECUTE FUNCTION mitte.alte_zustimmung();
CREATE UNIQUE INDEX IF NOT EXISTS ein_profil_pro_konto ON mitte.eintrag(autor) WHERE bereich='profil';
ALTER TABLE mitte.konto ADD COLUMN IF NOT EXISTS eingeladen_am timestamptz;
ALTER TABLE mitte.konto ADD COLUMN IF NOT EXISTS eingeladen_von integer REFERENCES mitte.konto(id);
CREATE INDEX IF NOT EXISTS einladende ON mitte.konto(eingeladen_von);

-- Personal links and not yet confirmed addresses stay out of the data backup.
CREATE TABLE IF NOT EXISTS mitte.einladungslink (
  konto integer PRIMARY KEY REFERENCES mitte.konto(id),
  schluessel text NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS mitte.linkcode (
  mail text NOT NULL, einlader integer NOT NULL REFERENCES mitte.einladungslink(konto) ON DELETE CASCADE,
  wert text NOT NULL, bis timestamptz NOT NULL, versuche integer NOT NULL DEFAULT 0,
  geprueft boolean NOT NULL DEFAULT false, PRIMARY KEY(mail,einlader)
);
ALTER TABLE mitte.einladungslink ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.linkcode ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mitte.einladungslink, mitte.linkcode FROM PUBLIC;
CREATE TABLE IF NOT EXISTS mitte.bild (
  id text PRIMARY KEY, bereich text NOT NULL, eintrag uuid NOT NULL,
  format text NOT NULL, pfad text UNIQUE NOT NULL,
  FOREIGN KEY(bereich,eintrag) REFERENCES mitte.eintrag(bereich,id)
);
CREATE TABLE IF NOT EXISTS mitte.hinweis (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  konto integer NOT NULL REFERENCES mitte.konto, art text NOT NULL, ziel text NOT NULL,
  zeit timestamptz NOT NULL DEFAULT now(), status text NOT NULL DEFAULT 'vorschau',
  versuche integer NOT NULL DEFAULT 0, ab timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE mitte.hinweis ADD COLUMN IF NOT EXISTS kontext jsonb;
ALTER TABLE mitte.konto ADD COLUMN IF NOT EXISTS mailvorschau boolean DEFAULT true;
CREATE INDEX IF NOT EXISTS eingang ON mitte.hinweis(konto,id);
CREATE INDEX IF NOT EXISTS ausgang ON mitte.hinweis(ab) WHERE status='offen';
CREATE TABLE IF NOT EXISTS mitte.protokoll (
  zeit timestamptz NOT NULL DEFAULT now(), konto integer REFERENCES mitte.konto,
  aktion text NOT NULL, ziel text NOT NULL
);
-- Only public keys. The secret part never leaves the member's device.
CREATE TABLE IF NOT EXISTS mitte.passkey (
  kennung text PRIMARY KEY, nummer uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  konto integer NOT NULL REFERENCES mitte.konto, schluessel bytea NOT NULL, zaehler bigint NOT NULL,
  wege text[] NOT NULL DEFAULT '{}', synchron boolean NOT NULL, name text NOT NULL,
  erstellt timestamptz NOT NULL DEFAULT now(), benutzt timestamptz
);
REVOKE ALL ON ALL TABLES IN SCHEMA mitte FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA mitte FROM PUBLIC;
ALTER TABLE mitte.stand ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.konto ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.einmal ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.sitzung ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.eintrag ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.bild ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.hinweis ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.protokoll ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.passkey ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS bild_eintrag ON mitte.bild(bereich,eintrag);
CREATE INDEX IF NOT EXISTS eintrag_autor ON mitte.eintrag(autor);
CREATE INDEX IF NOT EXISTS eintrag_empfang ON mitte.eintrag(empfang);
CREATE INDEX IF NOT EXISTS protokoll_konto ON mitte.protokoll(konto);
CREATE INDEX IF NOT EXISTS sitzung_konto ON mitte.sitzung(konto);
CREATE INDEX IF NOT EXISTS passkey_konto ON mitte.passkey(konto);
ALTER TABLE mitte.protokoll ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY;

-- Personal settings are delivered only to one's own account. For older entries, the
-- creation time is unknown.
ALTER TABLE mitte.konto
  ADD COLUMN IF NOT EXISTS persoenlich jsonb,
  ADD COLUMN IF NOT EXISTS beigetreten timestamptz;
-- During the migration, existing posts and notices do not trigger new
-- counters. The separate read status of direct messages remains unchanged.
ALTER TABLE mitte.konto ALTER COLUMN persoenlich SET DEFAULT '{}'::jsonb;
UPDATE mitte.konto k SET persoenlich=jsonb_build_object(
  'gelesen',COALESCE((SELECT jsonb_object_agg(id::text,jsonb_array_length(inhalt->'beitraege'))
    FROM mitte.eintrag WHERE bereich='fragen' AND jsonb_array_length(inhalt->'beitraege')>0),'{}'::jsonb),
  'post',COALESCE((SELECT jsonb_agg(alt.id::text ORDER BY alt.id DESC) FROM
    (SELECT id FROM mitte.hinweis WHERE konto=k.id AND art NOT IN ('direkt','tagesrueckblick','wochenrueckblick')
      ORDER BY id DESC LIMIT 100) alt),'[]'::jsonb))
  WHERE k.uid IS NOT NULL AND k.persoenlich IS NULL;
ALTER TABLE mitte.eintrag ADD COLUMN IF NOT EXISTS angelegt timestamptz;
ALTER TABLE mitte.eintrag ALTER COLUMN angelegt SET DEFAULT now();
ALTER TABLE mitte.eintrag ADD COLUMN IF NOT EXISTS erledigt_am timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS ein_rueckblick ON mitte.hinweis(konto,art,zeit)
  WHERE art IN ('tagesrueckblick','wochenrueckblick');

-- Applications lie outside the shared state. Only the admins receive them.
CREATE TABLE IF NOT EXISTS mitte.bewerbung (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL, mail text NOT NULL, inhalt text NOT NULL, eingang date NOT NULL,
  zustand text NOT NULL DEFAULT 'eingegangen'
    CHECK (zustand IN ('eingegangen','pruefung','rueckfrage','zugesagt','abgesagt')),
  konto integer REFERENCES mitte.konto, CHECK (konto IS NULL OR zustand='zugesagt')
);
CREATE TABLE IF NOT EXISTS mitte.bewerbungsverlauf (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bewerbung integer NOT NULL REFERENCES mitte.bewerbung ON DELETE CASCADE,
  konto integer NOT NULL REFERENCES mitte.konto, zeit timestamptz NOT NULL DEFAULT now(),
  aktion text NOT NULL, notiz text NOT NULL DEFAULT ''
);
-- At most one application is open per address. After the decision, a new one is possible.
CREATE UNIQUE INDEX IF NOT EXISTS offene_bewerbung ON mitte.bewerbung(mail)
  WHERE zustand IN ('eingegangen','pruefung','rueckfrage');
CREATE INDEX IF NOT EXISTS bewerbung_konto ON mitte.bewerbung(konto);
CREATE INDEX IF NOT EXISTS verlauf_bewerbung ON mitte.bewerbungsverlauf(bewerbung,id);
CREATE INDEX IF NOT EXISTS verlauf_konto ON mitte.bewerbungsverlauf(konto);
ALTER TABLE mitte.bewerbung ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.bewerbungsverlauf ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mitte.bewerbung, mitte.bewerbungsverlauf FROM PUBLIC;
REVOKE ALL ON SEQUENCE mitte.bewerbung_id_seq, mitte.bewerbungsverlauf_id_seq FROM PUBLIC;

-- Only hashes of one-time recovery codes, separate from the content backups.
CREATE TABLE IF NOT EXISTS mitte.rueckweg (
  konto integer PRIMARY KEY REFERENCES mitte.konto,
  codes text[] NOT NULL DEFAULT '{}', wechsel uuid,
  antrag uuid UNIQUE, angefragt timestamptz, erste integer REFERENCES mitte.konto,
  freigabe text, bis timestamptz
);
ALTER TABLE mitte.rueckweg ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mitte.rueckweg FROM PUBLIC;

ALTER TABLE mitte.bewerbung ADD COLUMN IF NOT EXISTS profil jsonb;
ALTER TABLE mitte.bewerbungsverlauf ALTER COLUMN konto DROP NOT NULL;
ALTER TABLE mitte.bewerbungsverlauf ADD COLUMN IF NOT EXISTS referenz text;
CREATE UNIQUE INDEX IF NOT EXISTS eindeutige_nachricht ON mitte.bewerbungsverlauf(bewerbung,referenz);
-- The reply addresses belong neither in the visible history nor in backups.
CREATE TABLE IF NOT EXISTS mitte.antwortweg (
  wert text PRIMARY KEY, bewerbung integer NOT NULL REFERENCES mitte.bewerbung ON DELETE CASCADE,
  bis timestamptz NOT NULL DEFAULT now()+interval '30 days'
);
ALTER TABLE mitte.antwortweg ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mitte.antwortweg FROM PUBLIC;
-- MCP connections belong to the approving session. On sign-out or
-- account block, the database also removes the associated approvals.
CREATE TABLE IF NOT EXISTS mitte.mcp_programm (
  id text PRIMARY KEY, ursprung text NOT NULL, ziele text[] NOT NULL,
  verfahren text NOT NULL, geheimnis text, umfang text[] NOT NULL,
  zuletzt timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS mitte.mcp_verbindung (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programm text NOT NULL REFERENCES mitte.mcp_programm,
  sitzung text NOT NULL REFERENCES mitte.sitzung(kennung) ON DELETE CASCADE,
  ziel text NOT NULL, rechte text[] NOT NULL, nachweis text,
  code text UNIQUE, zugriff text UNIQUE, erneuerung text UNIQUE,
  gueltig timestamptz, bis timestamptz NOT NULL, erstellt timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mcp_sitzung ON mitte.mcp_verbindung(sitzung);
CREATE INDEX IF NOT EXISTS mcp_programm_id ON mitte.mcp_verbindung(programm);
CREATE TABLE IF NOT EXISTS mitte.mcp_verbraucht (
  wert text PRIMARY KEY, verbindung uuid NOT NULL REFERENCES mitte.mcp_verbindung ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS mcp_verbrauch ON mitte.mcp_verbraucht(verbindung);
ALTER TABLE mitte.mcp_programm ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.mcp_verbindung ENABLE ROW LEVEL SECURITY;
ALTER TABLE mitte.mcp_verbraucht ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mitte.mcp_programm,mitte.mcp_verbindung,mitte.mcp_verbraucht FROM PUBLIC;
