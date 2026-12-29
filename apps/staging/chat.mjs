import {sitzungPruefen,transaktion} from './daten.mjs'
import {pruefe} from './regeln.mjs'

const beteiligte="ARRAY[autor,empfang]||coalesce(weitere,'{}')"

// Ein Gespräch gehört genau diesem Personenkreis, wie in lesestand.js.
export function chatdaten(pool) {
  async function kreis(profil,nachricht) {
    const {rows:[m]}=await pool.query(`SELECT ${beteiligte} AS konten FROM mitte.eintrag
      WHERE bereich='nachrichten' AND id=$2 AND $1=ANY(${beteiligte})`,[profil.id,nachricht])
    pruefe(m,404)
    return m.konten
  }
  async function lesen(konten) {
    const {rows:[e]}=await pool.query(`WITH gespraech AS (
        SELECT id,fassung FROM mitte.eintrag WHERE bereich='nachrichten'
          AND autor=ANY($1::int[]) AND empfang=ANY($1::int[])
          AND ${beteiligte} @> $1::int[] AND ${beteiligte} <@ $1::int[]),
      gruppiert AS (
        SELECT r.nachricht,r.zeichen,json_agg(r.konto ORDER BY r.zeit,r.konto) AS konten,min(r.zeit) AS zuerst
        FROM mitte.reaktion r JOIN gespraech g ON g.id=r.nachricht GROUP BY r.nachricht,r.zeichen)
      SELECT (SELECT count(*)||'-'||coalesce(sum(fassung),0) FROM gespraech) AS verlauf,
        (SELECT coalesce(json_object_agg(nachricht,liste),'{}') FROM (
          SELECT nachricht,json_agg(json_build_array(zeichen,konten) ORDER BY zuerst,zeichen) AS liste
          FROM gruppiert GROUP BY nachricht ORDER BY nachricht) n) AS reaktionen`,[konten])
    return e
  }
  function setzen(profil,{nachricht,zeichen,aktiv}) {
    return transaktion(pool,async db=>{
      await sitzungPruefen(db,profil)
      if (!aktiv) {
        return db.query('DELETE FROM mitte.reaktion WHERE nachricht=$1 AND konto=$2 AND zeichen=$3',[nachricht,profil.id,zeichen])
      }
      return db.query('INSERT INTO mitte.reaktion(nachricht,konto,zeichen) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [nachricht,profil.id,zeichen])
    })
  }
  // Erst nach dem Speichern aufrufen. Ohne Nachrichten in der Änderung entsteht keine Abfrage.
  async function kreise(aenderungen) {
    const ids=(aenderungen??[]).filter(a=>a.bereich==='nachrichten').map(a=>a.wert.id)
    if (!ids.length) return []
    return (await pool.query(`SELECT DISTINCT ${beteiligte} AS konten FROM mitte.eintrag
      WHERE bereich='nachrichten' AND id=ANY($1::uuid[])`,[ids])).rows.map(m=>m.konten)
  }
  return {kreis,lesen,setzen,kreise}
}
