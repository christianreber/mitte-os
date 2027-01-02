-- Ältere Clients benötigen weiter Namen. Die Zuordnung entsteht ausschließlich
-- auf dem Server, auch bei Schreibzugriffen der vorherigen Version.
ALTER TABLE mitte.eintrag ADD COLUMN bezuege jsonb;
CREATE FUNCTION mitte.kontobezuege() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, mitte AS $$
DECLARE namen jsonb;
BEGIN
  IF NEW.bereich='profil' THEN RETURN NEW; END IF;
  SELECT jsonb_object_agg(name, id) INTO namen FROM mitte.konto WHERE name IN (
    SELECT jsonb_array_elements_text(jsonb_path_query_array(NEW.inhalt, ('$.**.'||feld||'[*]')::jsonpath))
      FROM unnest(ARRAY['person','erstelltVon','mitglieder','zustimmung','ablehnung','gelesen','von','an']) AS feld
    UNION ALL SELECT NEW.zusatz#>>'{hilfe,kontakt}'
    UNION ALL SELECT jsonb_array_elements_text(jsonb_path_query_array(NEW.gegenstimmen,'$.*[*]'))
  );
  -- Auch ältere Oberflächen können bei einer Korrektur den bisherigen Namen senden.
  IF TG_OP='UPDATE' THEN
    NEW.bezuege=coalesce(namen,'{}') || coalesce(OLD.bezuege,'{}');
  ELSE
    NEW.bezuege=coalesce(namen,'{}');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bezuege_sichern BEFORE INSERT OR UPDATE OF inhalt,zusatz,gegenstimmen
  ON mitte.eintrag FOR EACH ROW EXECUTE FUNCTION mitte.kontobezuege();
UPDATE mitte.eintrag SET inhalt=inhalt WHERE bereich<>'profil';
