import {keinBot} from './bots.mjs'
import { z } from 'zod'
import { neuerTermin, terminAendern } from '../api/termine.mjs'
import { transaktion, sitzungPruefen } from './daten.mjs'
import { planeTerminpost, planeAntwortpost, ohnePost } from './terminpost.mjs'
import { pruefe } from './regeln.mjs'

const eingeladen="(inhalt->'kreis') @> jsonb_build_array($1::int)"

async function terminLesen(db,konto,id,live,sperren=false) {
  pruefe(z.uuid().safeParse(id).success,404)
  const {rows:[termin]}=await db.query(`SELECT inhalt FROM mitte.termin WHERE id=$2 AND ${eingeladen}
    ${sperren?'FOR UPDATE':''}`,[konto,id])
  pruefe(termin && !!termin.inhalt.live===live,404)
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

// Vor der Freigabe erstellte Termine gehören weiterhin zum Testbetrieb.
export function terminverwaltung(pool,live=false) {
  return {
    async raum(id) {
      if (!z.uuid().safeParse(id).success) return
      const {rows:[t]}=await pool.query('SELECT inhalt FROM mitte.termin WHERE id=$1',[id])
      if (t && !!t.inhalt.live===live) return t.inhalt
    },
    async liste(konto) {
      const {rows}=await pool.query(`SELECT inhalt FROM mitte.termin WHERE ${eingeladen} AND COALESCE((inhalt->>'live')::boolean,false)=$2`,[konto,live])
      return rows.filter(t=>!t.inhalt.ausgeblendet?.includes(konto)).map(t=>ohnePost(t.inhalt))
    },
    holen:async(id,konto)=>ohnePost(await terminLesen(pool,konto,id,live)),
    schreiben(id,befehl,profil,perMail=false) {
      pruefe(!profil.freigabe,403)
      return transaktion(pool,async db=>{
        if (id) {
          const alt=await terminLesen(db,profil.id,id,live,true)
          await sitzungPruefen(db,profil)
          pruefe(!(await db.query("SELECT 1 FROM mitte.meldung WHERE bereich='termine' AND eintrag=$1 AND stand='offen' AND verdeckt",[id])).rowCount,409)
          let kontext
          if (befehl?.gaeste && alt.von===profil.id) {
            const {rows:mitglieder}=await db.query("SELECT id AS konto,name,'aktiv' AS status FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND "+keinBot())
            const daten=alt.quelle?.art==='chat'?await bezug(db,alt.quelle,profil.id,mitglieder):{}
            kontext={profil,daten,mitglieder}
          }
          const neu=terminAendern(alt,befehl,profil.id,Date.now(),kontext)
          if (befehl.aktion==='teilnahme') planeAntwortpost(neu,alt,profil.id)
          else if (!['antwort','ausblenden'].includes(befehl.aktion)) planeTerminpost(neu,perMail,alt)
          await db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[id,neu])
          return ohnePost(neu)
        }
        await sitzungPruefen(db,profil)
        const {rows}=await db.query("SELECT id AS konto,name,'aktiv' AS status FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND "+keinBot())
        const quelle=await bezug(db,befehl?.quelle,profil.id,rows)
        const neu=neuerTermin(befehl,profil,quelle,rows)
        if (live) neu.live=true
        planeTerminpost(neu,perMail)
        const ergebnis=await db.query('INSERT INTO mitte.termin(id,inhalt) VALUES ($1,$2) ON CONFLICT DO NOTHING',[neu.id,neu])
        if (ergebnis.rowCount) return ohnePost(neu)
        // Wiederholtes Abschicken nach einem Netzfehler überschreibt keine Antworten.
        const alt=await terminLesen(db,profil.id,neu.id,live)
        pruefe(alt.von===profil.id,409)
        // Die App verwendet die Vorgangskennung auch bei unsicherer Zustellung.
        // Nur den gleichen Plan quittieren. Antworten ändern den Plan nicht.
        if (profil.mobil) {
          pruefe(!alt.abgesagt && alt.titel===neu.titel && alt.dauer===neu.dauer && alt.zeit===neu.zeit &&
            alt.ort.art===neu.ort.art && alt.ort.wert===neu.ort.wert &&
            alt.zeiten.length===neu.zeiten.length && alt.zeiten.every((z,i)=>z===neu.zeiten[i]) &&
            alt.kreis.length===neu.kreis.length && alt.kreis.every(k=>neu.kreis.includes(k)),409)
        }
        return ohnePost(alt)
      })
    }
  }
}
