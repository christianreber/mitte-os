-- KI-Apps gehören zum Konto. Abmelden im Browser beendet ihre Freigabe nicht mehr.
-- Die Generation des Kontos beendet sie bei Passwortwechsel, Ersatz der Authenticator-App und Sperre.
ALTER TABLE mitte.mcp_verbindung
  ADD COLUMN konto integer REFERENCES mitte.konto ON DELETE CASCADE,
  ADD COLUMN generation integer,
  -- Zusammen mit dem alten Schlüssel ergibt sich daraus bei einer Wiederholung derselbe neue.
  ADD COLUMN geheimnis text NOT NULL DEFAULT gen_random_uuid()::text||gen_random_uuid()::text,
  ALTER COLUMN sitzung DROP NOT NULL;
UPDATE mitte.mcp_verbindung v SET konto=k.id,generation=k.generation
  FROM mitte.sitzung s JOIN mitte.konto k ON k.id=s.konto WHERE s.kennung=v.sitzung;
-- Die vorherige Anwendung kennt nur die Sitzung und bleibt bis zum Wechsel aktiv.
CREATE FUNCTION mitte.mcp_konto() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, mitte AS $$
BEGIN
  IF NEW.konto IS NULL THEN
    SELECT k.id,k.generation INTO NEW.konto,NEW.generation
      FROM mitte.sitzung s JOIN mitte.konto k ON k.id=s.konto WHERE s.kennung=NEW.sitzung;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER mcp_konto_zuordnen BEFORE INSERT ON mitte.mcp_verbindung
  FOR EACH ROW EXECUTE FUNCTION mitte.mcp_konto();
ALTER TABLE mitte.mcp_verbindung ALTER COLUMN konto SET NOT NULL, ALTER COLUMN generation SET NOT NULL;
CREATE INDEX mcp_konto_id ON mitte.mcp_verbindung(konto);
-- Verbindungen enden bei laufender Nutzung nicht mehr. Alte Prüfwerte lassen sich nach Alter entfernen.
ALTER TABLE mitte.mcp_verbraucht ADD COLUMN zeit timestamptz NOT NULL DEFAULT now();
ALTER TABLE mitte.bewerbungsentwurf ALTER COLUMN sitzung DROP NOT NULL,
  ADD CONSTRAINT entwurf_herkunft CHECK (sitzung IS NOT NULL OR freigabe IS NOT NULL);
