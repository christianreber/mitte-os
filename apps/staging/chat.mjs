import {checkSession,transaction} from './data.mjs'
import {assertThat} from './rules.mjs'

// A bot replying as a guest does not belong to the people in the conversation.
const participants="(CASE WHEN zusatz->>'bot'='gast' THEN ARRAY[empfang] ELSE ARRAY[autor,empfang] END||coalesce(weitere,'{}'))"

// A conversation belongs to exactly this set of people, as in read-state.js.
export function chatData(pool) {
  async function circle(profile,message) {
    const {rows:[m]}=await pool.query(`SELECT ${participants} AS konten FROM mitte.eintrag
      WHERE bereich='nachrichten' AND id=$2 AND $1=ANY(${participants})`,[profile.id,message])
    assertThat(m,404)
    return m.konten
  }
  async function read(accounts) {
    const {rows:[state]}=await pool.query(`WITH gespraech AS (
        SELECT id,fassung FROM mitte.eintrag WHERE bereich='nachrichten'
          AND empfang=ANY($1::int[])
          AND ${participants} @> $1::int[] AND ${participants} <@ $1::int[]),
      gruppiert AS (
        SELECT r.nachricht,r.zeichen,json_agg(r.konto ORDER BY r.zeit,r.konto) AS konten,min(r.zeit) AS zuerst
        FROM mitte.reaktion r JOIN gespraech g ON g.id=r.nachricht GROUP BY r.nachricht,r.zeichen)
      SELECT (SELECT count(*)||'-'||coalesce(sum(fassung),0) FROM gespraech) AS verlauf,
        (SELECT coalesce(json_object_agg(nachricht,liste),'{}') FROM (
          SELECT nachricht,json_agg(json_build_array(zeichen,konten) ORDER BY zuerst,zeichen) AS liste
          FROM gruppiert GROUP BY nachricht ORDER BY nachricht) n) AS reaktionen`,[accounts])
    return state
  }
  function set(profile,{nachricht: message,zeichen: emoji,aktiv: active}) {
    return transaction(pool,async db=>{
      await checkSession(db,profile,true)
      if (!active) {
        return db.query('DELETE FROM mitte.reaktion WHERE nachricht=$1 AND konto=$2 AND zeichen=$3',[message,profile.id,emoji])
      }
      return db.query('INSERT INTO mitte.reaktion(nachricht,konto,zeichen) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [message,profile.id,emoji])
    })
  }
  // Call only after saving. Without messages in the change there is no query.
  async function circles(changes) {
    const ids=(changes??[]).filter(a=>a.bereich==='nachrichten').map(a=>a.wert.id)
    if (!ids.length) return []
    return (await pool.query(`SELECT DISTINCT ${participants} AS konten FROM mitte.eintrag
      WHERE bereich='nachrichten' AND id=ANY($1::uuid[])`,[ids])).rows.map(m=>m.konten)
  }
  return {circle,read,set,circles}
}
