-- Who commissioned the bot first in a conversation. "ausgeloest" changes with every message.
-- For existing sessions this person is no longer known. They stay empty and bring no karma.
-- In discussions, whoever started them counts instead.
ALTER TABLE mitte.bot_sitzung ADD COLUMN auftraggeber integer REFERENCES mitte.konto(id) ON DELETE SET NULL;

-- Every pull request of a bot appears here exactly once. The address is normalized and
-- prevents a second award, even from another session. Karma is the sum of the points.
CREATE TABLE mitte.bot_pr (
  adresse text PRIMARY KEY CHECK (adresse ~ '^https://github\.com/[a-z0-9-]+/[a-z0-9._-]+/pull/[1-9][0-9]*$'),
  sitzung uuid REFERENCES mitte.bot_sitzung(id) ON DELETE SET NULL,
  konto integer NOT NULL REFERENCES mitte.konto(id) ON DELETE CASCADE,
  stand text NOT NULL DEFAULT 'offen' CHECK (stand IN ('offen','geschlossen','gemergt')),
  -- Points and counted votes at the time of the merge. Later votes do not change the award.
  punkte integer NOT NULL DEFAULT 0 CHECK (punkte BETWEEN 0 AND 30),
  stimmen integer NOT NULL DEFAULT 0 CHECK (stimmen>=0),
  naechste timestamptz DEFAULT now(),
  angelegt timestamptz NOT NULL DEFAULT now(),
  gemergt_am timestamptz,
  CHECK ((stand='gemergt')=(gemergt_am IS NOT NULL)),
  CHECK (stand='gemergt' OR punkte=0)
);
CREATE INDEX bot_pr_faellig ON mitte.bot_pr(naechste) WHERE naechste IS NOT NULL;
CREATE INDEX bot_pr_konto ON mitte.bot_pr(konto);
CREATE INDEX bot_pr_sitzung ON mitte.bot_pr(sitzung);
ALTER TABLE mitte.bot_pr ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON mitte.bot_pr FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mitte_staging') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON mitte.bot_pr TO mitte_staging;
    CREATE POLICY anwendungsdienst ON mitte.bot_pr TO mitte_staging USING (true) WITH CHECK (true);
  END IF;
END $$;
