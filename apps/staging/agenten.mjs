import { z } from 'zod'
import { Auftragsfehler, veraltet } from '../api/agenten.mjs'

const sichtbar=`NOT EXISTS (SELECT FROM mitte.meldung m WHERE m.bereich='aufgaben' AND m.eintrag=a.aufgabe
  AND m.nr IN (0,(a.daten->>'nr')::int) AND m.verdeckt AND m.stand='offen')`

// Die vorherige Version kennt die Tabelle noch nicht.
export async function auftraegeLoeschen(db,id,nr) {
  if ((await db.query("SELECT to_regclass('mitte.agentenauftrag') AS t")).rows[0].t) {
    await db.query("DELETE FROM mitte.agentenauftrag WHERE aufgabe=$1 AND ($2::int=0 OR (daten->>'nr')::int=$2)",[id,nr])
  }
}

// Die beiden Dienste teilen sich die Datenbank, aber keine persönlichen Läufe.
export function auftragsablage(pool,testbetrieb) {
  return {
    async anlegen(db,konto,a) {
      if ((await db.query("SELECT 1 FROM mitte.meldung WHERE bereich='aufgaben' AND eintrag=$1 AND nr=0 AND verdeckt AND stand='offen'",[a.aufgabe])).rowCount)
        throw new Auftragsfehler('Die Aufgabe ist zur Prüfung gesperrt.')
      await db.query(`UPDATE mitte.agentenauftrag SET aktiv=false
        WHERE konto=$1 AND testbetrieb=$2 AND aktiv AND zeit<$3`,[konto,testbetrieb,veraltet()])
      const ergebnis=await db.query(`INSERT INTO mitte.agentenauftrag(kennung,konto,testbetrieb,aufgabe,aktiv,zeit,daten)
        VALUES ($1,$2,$3,$4,true,$5,$6) ON CONFLICT DO NOTHING`,[a.kennung,konto,testbetrieb,a.aufgabe,a.zeit,a])
      if (!ergebnis.rowCount) throw new Auftragsfehler('Dieser Auftrag ist bereits gespeichert oder für die Aufgabe läuft noch ein Agent.')
    },
    async erlaubt(konto,a) {
      const r=await pool.query(`SELECT 1 FROM mitte.agentenauftrag a
        WHERE konto=$1 AND testbetrieb=$2 AND kennung=$3 AND aktiv=$4 AND ${sichtbar}`,[konto,testbetrieb,a.kennung,a.aktiv])
      return r.rowCount===1
    },
    async aktualisieren(konto,a) {
      await pool.query(`UPDATE mitte.agentenauftrag SET aktiv=$4,daten=$5
        WHERE konto=$1 AND testbetrieb=$2 AND kennung=$3`,[konto,testbetrieb,a.kennung,a.aktiv,a])
    },
    async holen(konto,aufgabe,kennung) {
      if (!z.uuid().safeParse(aufgabe).success) throw Object.assign(new Error(),{status:400})
      const {rows}=await pool.query(`SELECT CASE WHEN $4::uuid IS NULL THEN daten-'patch'-'medien' ELSE daten END AS daten
        FROM mitte.agentenauftrag a
        WHERE konto=$1 AND testbetrieb=$2 AND aufgabe=$3 AND ($4::uuid IS NULL OR kennung=$4)
          AND ${sichtbar}
        ORDER BY zeit DESC LIMIT 20`,[konto,testbetrieb,aufgabe,kennung])
      return rows.map(r=>r.daten)
    }
  }
}
