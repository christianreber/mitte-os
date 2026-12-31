import { z } from 'zod'
import { newEvent, changeEvent } from '../api/events.mjs'
import { transaction, checkSession } from './data.mjs'
import { planEventMail, planReplyMail, withoutMail } from './event-mail.mjs'
import { notBot } from './bots.mjs'
import { assertThat } from './rules.mjs'

const invited="(inhalt->'kreis') @> jsonb_build_array($1::int)"

async function readEvent(db,account,id,live,lock=false) {
  assertThat(z.uuid().safeParse(id).success,404)
  const {rows:[event]}=await db.query(`SELECT inhalt FROM mitte.termin WHERE id=$2 AND ${invited}
    ${lock?'FOR UPDATE':''}`,[account,id])
  assertThat(event && !!event.inhalt.live===live,404)
  return event.inhalt
}

// Even with name changes, only the account numbers of the original message decide.
async function reference(db,source,account,people) {
  if (!source) return {}
  const field={frage:'fragen',aufgabe:'aufgaben',wissen:'dokumente',chat:'nachrichten'}[source.art]
  assertThat(typeof field==='string' && z.uuid().safeParse(source.id).success)
  const {rows:[e]}=await db.query(`SELECT autor,empfang,weitere FROM mitte.eintrag WHERE bereich=$2 AND id=$3
    AND (empfang IS NULL OR autor=$1 OR empfang=$1 OR $1=ANY(weitere))`,[account,field,source.id])
  assertThat(e,404)
  const entry={id:source.id}
  if (field==='nachrichten') {
    const names=new Map(people.map(p=>[p.konto,p.name]))
    entry.von=names.get(e.autor)
    entry.an=[e.empfang,...(e.weitere??[])].map(id=>names.get(id))
  }
  return {[field]:[entry]}
}

// Events created before the approval still belong to test operation.
export function eventManagement(pool,live=false) {
  return {
    async raum(id) {
      if (!z.uuid().safeParse(id).success) return
      const {rows:[t]}=await pool.query('SELECT inhalt FROM mitte.termin WHERE id=$1',[id])
      if (t && !!t.inhalt.live===live) return t.inhalt
    },
    async liste(account) {
      const {rows}=await pool.query(`SELECT inhalt FROM mitte.termin WHERE ${invited} AND COALESCE((inhalt->>'live')::boolean,false)=$2`,[account,live])
      return rows.filter(t=>!t.inhalt.ausgeblendet?.includes(account)).map(t=>withoutMail(t.inhalt))
    },
    holen:async(id,account)=>withoutMail(await readEvent(pool,account,id,live)),
    schreiben(id,command,profile,perMail=false) {
      assertThat(!profile.freigabe,403)
      return transaction(pool,async db=>{
        if (id) {
          const old=await readEvent(db,profile.id,id,live,true)
          await checkSession(db,profile)
          assertThat(!(await db.query("SELECT 1 FROM mitte.meldung WHERE bereich='termine' AND eintrag=$1 AND stand='offen' AND verdeckt",[id])).rowCount,409)
          let context
          if (command?.gaeste && old.von===profile.id) {
            const {rows:members}=await db.query("SELECT id AS konto,name,'aktiv' AS status FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND "+notBot())
            const data=old.quelle?.art==='chat'?await reference(db,old.quelle,profile.id,members):{}
            context={profil: profile,daten: data,mitglieder: members}
          }
          const fresh=changeEvent(old,command,profile.id,Date.now(),context)
          if (command.aktion==='teilnahme') planReplyMail(fresh,old,profile.id)
          else if (!['antwort','ausblenden'].includes(command.aktion)) planEventMail(fresh,perMail,old)
          await db.query('UPDATE mitte.termin SET inhalt=$2 WHERE id=$1',[id,fresh])
          return withoutMail(fresh)
        }
        await checkSession(db,profile)
        const {rows}=await db.query("SELECT id AS konto,name,'aktiv' AS status FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND "+notBot())
        const source=await reference(db,command?.quelle,profile.id,rows)
        const fresh=newEvent(command,profile,source,rows)
        if (live) fresh.live=true
        planEventMail(fresh,perMail)
        const result=await db.query('INSERT INTO mitte.termin(id,inhalt) VALUES ($1,$2) ON CONFLICT DO NOTHING',[fresh.id,fresh])
        if (result.rowCount) return withoutMail(fresh)
        // Repeated submission after a network error does not overwrite any responses.
        const old=await readEvent(db,profile.id,fresh.id,live)
        assertThat(old.von===profile.id,409)
        // The app uses the operation ID even for uncertain delivery. Only
        // acknowledge the same plan. Responses do not change the plan.
        if (profile.mobil) {
          assertThat(!old.abgesagt && old.titel===fresh.titel && old.dauer===fresh.dauer && old.zeit===fresh.zeit &&
            old.ort.art===fresh.ort.art && old.ort.wert===fresh.ort.wert &&
            old.zeiten.length===fresh.zeiten.length && old.zeiten.every((z,i)=>z===fresh.zeiten[i]) &&
            old.kreis.length===fresh.kreis.length && old.kreis.every(k=>fresh.kreis.includes(k)),409)
        }
        return withoutMail(old)
      })
    }
  }
}
