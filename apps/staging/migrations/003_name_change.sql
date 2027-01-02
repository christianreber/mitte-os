-- Die App löst vor dem Speichern alle Personenfelder über die Kontokennungen
-- auf. Bei einer neuen Fassung zählt daher die aktuelle Vergabe der Namen.
CREATE OR REPLACE FUNCTION mitte.kontobezuege() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, mitte AS $$
DECLARE namen jsonb;
BEGIN
  IF NEW.bereich='profil' THEN RETURN NEW; END IF;
  SELECT coalesce(jsonb_object_agg(name, id),'{}') INTO namen FROM mitte.konto WHERE name IN (
    SELECT jsonb_array_elements_text(jsonb_path_query_array(NEW.inhalt, ('$.**.'||feld||'[*]')::jsonpath))
      FROM unnest(ARRAY['person','erstelltVon','mitglieder','zustimmung','ablehnung','gelesen','von','an']) AS feld
    UNION ALL SELECT NEW.zusatz#>>'{hilfe,kontakt}'
    UNION ALL SELECT jsonb_array_elements_text(jsonb_path_query_array(NEW.gegenstimmen,'$.*[*]'))
  );
  IF TG_OP='INSERT' THEN
    -- Eine Sicherung kann noch die früheren Namen enthalten.
    NEW.bezuege=namen || coalesce(NEW.bezuege,'{}');
  ELSIF NEW.fassung=OLD.fassung OR current_setting('mitte.aktuelle_namen',true) IS DISTINCT FROM 'ja' THEN
    -- Ältere Dienste und Teilkorrekturen können noch frühere Namen liefern.
    NEW.bezuege=namen || coalesce(OLD.bezuege,'{}');
  ELSE
    NEW.bezuege=namen;
  END IF;
  RETURN NEW;
END $$;

-- Alte Fenster müssen betroffene Einträge neu laden, bevor sie schreiben.
-- Auch nach mehreren Namenswechseln zählt die Kennung, nicht der letzte Name.
CREATE FUNCTION mitte.namenswechsel() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, mitte AS $$
BEGIN
  UPDATE mitte.stand SET version=version+1;
  UPDATE mitte.eintrag SET fassung=fassung+1
    WHERE EXISTS (SELECT 1 FROM jsonb_each(bezuege) b WHERE b.value=to_jsonb(OLD.id));
  RETURN NEW;
END $$;
CREATE TRIGGER namenswechsel AFTER UPDATE OF name ON mitte.konto
  FOR EACH ROW WHEN (OLD.name IS NOT NULL AND NEW.name IS DISTINCT FROM OLD.name)
  EXECUTE FUNCTION mitte.namenswechsel();

-- Auch vor dieser Umstellung umbenannte Konten können noch in offenen
-- Fenstern stehen. Inhalte und vorhandene Kennungen bleiben unangetastet.
WITH betroffen AS (
  UPDATE mitte.eintrag SET fassung=fassung+1
    WHERE EXISTS (SELECT 1 FROM jsonb_each(bezuege) b
      JOIN mitte.konto k ON b.value=to_jsonb(k.id)
      WHERE b.key IS DISTINCT FROM k.name)
    RETURNING 1
)
UPDATE mitte.stand SET version=version+1 WHERE EXISTS (SELECT 1 FROM betroffen);
