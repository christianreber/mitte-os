import { z } from 'zod'
import { neuerTermin, terminAendern } from '../api/termine.mjs'
import { transaktion, sitzungPruefen } from './daten.mjs'
import { planeTerminpost, ohnePost } from './terminpost.mjs'
import { pruefe } from './regeln.mjs'

const eingeladen="(inhalt->'kreis') @> jsonb_build_array($1::int)"

async function terminLesen(db,konto,id,sperren=false) {
  pruefe(z.uuid().safeParse(id).success,404)
  const {rows:[termin]}=await db.query(`SELECT inhalt FROM mitte.termin WHERE id=$2 AND ${eingeladen}
    ${sperren?'FOR UPDATE':''}`,[konto,id])
  pruefe(termin,404)
  return termin.inhalt
}

// Auch bei Namenswechseln entscheiden nur die Kontonummern der ursprünglichen Nachricht.
async function bezug(db,quelle,konto,personen) {
  if (!quelle) return {}
  const feld={frage:'fragen',aufgabe:'aufgaben',wissen:'dokumente',chat:'nachrichten'}[quelle.art]
  pruefe(typeof feld==='string' && z.uuid().safeParse(quelle.id).success)
  const {rows:[e]}=await db.query(`SELECT autor,empfang,weitere FROM mitte.eintrag WHERE bereich=$2 AND id=$3
    AND (empfang IS NULL OR autor=$1 OR empfang=$1 OR $1=ANY(weitere))`,[konto,feld,quelle.id])
  pruefe(e,404)
  const eintrag={id:quelle.id}
  if (feld==='nachrichten') {
    const namen=new Map(personen.map(p=>[p.konto,p.name]))
    eintrag.von=namen.get(e.autor)
    eintrag.an=[e.empfang,...(e.weitere??[])].map(id=>namen.get(id))
  }
  return {[feld]:[eintrag]}
}

export function terminverwaltung(pool) {
  return {
    async liste(konto) {
      const {rows}=await pool.query(`SELECT inhalt FROM mitte.termin WHERE ${eingeladen}`,[konto])
      return rows.map(t=>ohnePost(t.inhalt))
    },
    holen:async(id,konto)=>ohnePost(await terminLesen(pool,konto,id)),
    schreiben(id,befehl,profil,perMail=false) {
      pruefe(!profil.freigabe,403)
      return transaktion(pool,async db=>{
        if (id) {
          const alt=await terminLesen(db,profil.id,id,true)
          await sitzungPruefen(db,profil)
          const neu=terminAendern(alt,befehl,profil.id)
          if (befehl.aktion!=='antwort') planeTerminpost(neu,perMail)
          await db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[id,neu])
          return ohnePost(neu)
        }
        await sitzungPruefen(db,profil)
        const {rows}=await db.query("SELECT id AS konto,name,'aktiv' AS status FROM mitte.konto WHERE aktiv AND uid IS NOT NULL")
        const quelle=await bezug(db,befehl?.quelle,profil.id,rows)
        const neu=neuerTermin(befehl,profil,quelle,rows)
        planeTerminpost(neu,perMail)
        const ergebnis=await db.query('INSERT INTO mitte.termin(id,inhalt) VALUES ($1,$2) ON CONFLICT DO NOTHING',[neu.id,neu])
        if (ergebnis.rowCount) return ohnePost(neu)
        // Wiederholtes Abschicken nach einem Netzfehler überschreibt keine Antworten.
        const alt=await terminLesen(db,profil.id,neu.id)
        pruefe(alt.von===profil.id,409)
        return ohnePost(alt)
      })
    }
  }
}
