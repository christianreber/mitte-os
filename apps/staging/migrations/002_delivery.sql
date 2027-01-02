-- Nur Versandaufträge zählen. Hinweise im Posteingang bleiben vollständig.
ALTER TABLE mitte.hinweis ADD COLUMN ausloeser integer REFERENCES mitte.konto,
  ADD COLUMN gespraech text, ADD COLUMN sammeln_bis timestamptz;
CREATE INDEX versand_pro_stunde ON mitte.hinweis(ausloeser,zeit) WHERE ausloeser IS NOT NULL;
CREATE INDEX versand_pro_gespraech ON mitte.hinweis(konto,art,gespraech,sammeln_bis) WHERE gespraech IS NOT NULL;
