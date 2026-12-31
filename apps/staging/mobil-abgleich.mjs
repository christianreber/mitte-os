import {z} from 'zod'
import {pruefe} from './regeln.mjs'

// Die Marke ist kein Zugangsbeleg. Nur melden, dass sich etwas geändert hat.
// Die üblichen Lesewege prüfen danach Sichtbarkeit und Mitgliedschaft erneut.
export async function marken(pool,ids,live,bewerbungen) {
  const {rows}=await pool.query(`SELECT k.id,md5(jsonb_build_array(
    (SELECT version FROM mitte.stand),k.xmin::text,
    (SELECT max(h.id) FROM mitte.hinweis h WHERE h.konto=k.id),
    CASE WHEN $3 AND k.verwaltung THEN (SELECT max(id) FROM mitte.bewerbungsverlauf) END,
    CASE WHEN $3 AND k.verwaltung THEN (SELECT jsonb_build_array(max(id),count(*)) FROM mitte.bewerbung) END,
    (SELECT string_agg(t.xmin::text||coalesce(a.xmin::text,''),',' ORDER BY t.id,a.id)
       FROM mitte.termin t LEFT JOIN mitte.aufnahme a ON a.termin=t.id
       WHERE (t.inhalt->'kreis') @> jsonb_build_array(k.id) AND coalesce((t.inhalt->>'live')::boolean,false)=$2)
    )::text)::uuid AS stand FROM mitte.konto k WHERE k.id=ANY($1::int[]) AND k.aktiv`,[ids,!!live,!!bewerbungen])
  return new Map(rows.map(r=>[r.id,r.stand]))
}

export function abgleich({pool,live,bewerbung}) {
  // Pro Dienstinstanz höchstens eine gemeinsame Abfrage je Takt. Während
  // des Wartens wird auch bei vielen Geräten keine DB-Verbindung belegt.
  const offen=new Map()
  let takt
  function naechster(id) {
    if (!offen.has(id)) offen.set(id,Promise.withResolvers())
    if (!takt) takt=setTimeout(async()=>{
      takt=null
      const gruppe=new Map(offen)
      offen.clear()
      try {
        const werte=await marken(pool,[...gruppe.keys()],live,bewerbung)
        for (const [nr,p] of gruppe) p.resolve(werte.get(nr))
      } catch (e) { for (const p of gruppe.values()) p.reject(e) }
    },1500)
    return offen.get(id).promise
  }
  return async ({url,res,profil,erneuern,json,push})=>{
    const p=url.searchParams
    pruefe(!p.size || (p.size===1 && p.has('stand')))
    const bekannt=p.get('stand')
    if (bekannt) z.guid().parse(bekannt)
    else pruefe(!p.size)
    const ende=Date.now()+18000
    let aktuell=(await marken(pool,[profil.id],live,bewerbung)).get(profil.id)
    if (bekannt && bekannt===aktuell) {
      do {
        if (res.destroyed) return
        aktuell=await naechster(profil.id)
      } while (bekannt===aktuell && Date.now()<ende)
      if (res.destroyed) return
      const neu=await erneuern()
      pruefe(neu.id===profil.id,401)
      pruefe(neu.mobil.eingewilligt,412)
    }
    pruefe(aktuell,401)
    return json({stand:aktuell,push:!!push})
  }
}
