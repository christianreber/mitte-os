import {randomUUID} from 'node:crypto'
import {kalender,terminbrief} from '../api/termine.mjs'
import {transaktion} from './daten.mjs'

// Nur die jüngste Einladung je Termin zählt. Antworten ändern die Warteschlange nicht.
// Termine ohne ausdrücklichen Versandauftrag bleiben auch nach der Freischaltung still.
export function planeTerminpost(termin,aktiv) {
  delete termin.post
  if (aktiv) termin.post={offen:termin.kreis.filter(id=>id!==termin.von),ab:Date.now(),versuch:0}
}

export function ohnePost({post,...termin}) {
  return termin
}

async function beanspruchen(pool) {
  return transaktion(pool,async db=>{
    const {rows:[zeile]}=await db.query(`SELECT inhalt FROM mitte.termin
      WHERE inhalt ? 'post' AND (inhalt#>>'{post,ab}')::bigint<=$1
      ORDER BY (inhalt#>>'{post,ab}')::bigint LIMIT 1 FOR UPDATE SKIP LOCKED`,[Date.now()])
    if (!zeile) return
    const t=zeile.inhalt
    const post=t.post
    post.kennung=randomUUID()
    post.ab=Date.now()+180000
    post.versuch++
    await db.query("UPDATE mitte.termin SET inhalt=jsonb_set(inhalt,'{post}',$2) WHERE id=$1",[t.id,JSON.stringify(post)])
    const [ziel]=post.offen
    const {rows:[gast]}=await db.query(`SELECT g.mail,v.name
      FROM mitte.konto g JOIN mitte.konto v ON v.id=$2
      WHERE g.id=$1 AND g.aktiv AND g.uid IS NOT NULL AND v.aktiv AND v.uid IS NOT NULL
      AND COALESCE(g.persoenlich#>'{mail,termin}','true'::jsonb)='true'::jsonb`,[ziel,t.von])
    return {t,gast:t.kreis.includes(ziel) && ziel!==t.von && gast}
  })
}

export function terminpost(pool,versand,basis) {
  let lauf,erneut
  async function leeren() {
    do {
      erneut=false
      if (!versand.produktiv()) return
      const eintrag=await beanspruchen(pool)
      if (!eintrag) continue
      erneut=true
      const {t,gast}=eintrag
      const post=t.post
      let fehlgeschlagen=false
      const aktuell=t.abgesagt || (t.zeit?t.zeit+t.dauer*60000:t.zeiten.at(-1))>Date.now()
      if (gast && aktuell && versand.erlaubt(gast.mail)) {
        try {
          const brief=terminbrief(t,basis,gast.name)
          await versand.senden(gast.mail,brief.titel,brief.text,brief.html,{
            hinweis:true,kalender:t.zeit?kalender(t,basis,gast.mail):undefined
          })
        } catch {
          fehlgeschlagen=true
          console.error('Terminmail konnte nicht zugestellt werden.',post.versuch)
        }
      }
      post.ab=Date.now()
      if (fehlgeschlagen && post.versuch<5) post.ab+=30000*post.versuch
      else {post.offen.shift();post.versuch=0}
      // Weder parallele Antworten noch eine neue Terminversion überschreiben.
      await pool.query(`UPDATE mitte.termin SET inhalt=CASE WHEN $3::jsonb IS NULL
        THEN inhalt-'post' ELSE jsonb_set(inhalt,'{post}',$3::jsonb) END
        WHERE id=$1 AND inhalt#>>'{post,kennung}'=$2`,
        [t.id,post.kennung,post.offen.length?JSON.stringify(post):null])
    } while (erneut)
  }
  function anstossen() {
    erneut=true
    lauf??=leeren().catch(()=>console.error('Terminpost vorübergehend nicht erreichbar.')).finally(()=>{lauf=null})
    return lauf
  }
  anstossen.warten=()=>lauf
  return anstossen
}
