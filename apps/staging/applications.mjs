import { z } from 'zod'
import { checkSession, transaction } from './data.mjs'
import { assertThat } from './rules.mjs'
import { suggestion } from '../mcp/applications.mjs'
import { address } from './access.mjs'

// The only place that determines who may see and edit applications.
function authorized(profile) { assertThat(profile.verwaltung,403) }

const id=z.number().int().positive().max(2147483647)
const multiline=limit=>z.string().trim().max(limit)
const note=multiline(5000)
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})
const command=z.discriminatedUnion('aktion',[
  z.strictObject({aktion:z.literal('eingang'),name:z.string().trim().min(1).max(100),mail:address,
    inhalt:multiline(20000).min(1),eingang:z.iso.date().refine(day=>day<=today())}),
  z.strictObject({aktion:z.enum(['rueckfrage','antwort']),id,notiz:note.min(1)}),
  z.strictObject({aktion:z.enum(['zusage','absage']),id,notiz:note.default('')}),
  z.strictObject({aktion:z.enum(['pruefung','oeffnen','einladung','loeschen']),id})
])
// Every change is an action by the admins. The service knows no criteria.
const change={
  pruefung:{von:['eingegangen'],nach:'pruefung'},
  rueckfrage:{von:['pruefung'],nach:'rueckfrage'},
  antwort:{von:['rueckfrage'],nach:'pruefung'},
  zusage:{von:['pruefung','rueckfrage'],nach:'zugesagt'},
  absage:{von:['pruefung','rueckfrage'],nach:'abgesagt'},
  oeffnen:{von:['zugesagt','abgesagt'],nach:'pruefung'}
}

// As text, otherwise the time zone shifts the received date by one day.
const fields=`b.id,b.name,b.mail,b.eingang::text AS eingang,b.zustand,
  b.konto IS NOT NULL AS eingeladen,k.uid IS NOT NULL AS beigetreten`

export function applications(pool,invite,mails) {
  const hold=(db,profile,application,action,note='')=>db.query(
    'INSERT INTO mitte.bewerbungsverlauf(bewerbung,konto,aktion,notiz) VALUES($1,$2,$3,$4)',[application,profile.id,action,note])

  async function list(profile,db=pool) {
    authorized(profile)
    return (await db.query(`SELECT ${fields} FROM mitte.bewerbung b LEFT JOIN mitte.konto k ON k.id=b.konto
      ORDER BY b.eingang DESC,b.id DESC`)).rows
  }
  async function withHistory(db,profile,value) {
    authorized(profile)
    const number=id.parse(Number(value))
    const {rows:[application]}=await db.query(`SELECT ${fields},b.inhalt,b.profil,
      to_regclass('mitte.bewerbungsentwurf') IS NOT NULL AS entwuerfe FROM mitte.bewerbung b
      LEFT JOIN mitte.konto k ON k.id=b.konto WHERE b.id=$1`,[number])
    assertThat(application,404)
    const {rows}=await db.query(`SELECT v.zeit,v.aktion,v.notiz,k.name AS person FROM mitte.bewerbungsverlauf v
      LEFT JOIN mitte.konto k ON k.id=v.konto WHERE v.bewerbung=$1 ORDER BY v.id`,[number])
    return {...application,verlauf:rows.map(v=>({...v,person:v.person??application.name}))}
  }

  async function single(profile,value) {
    const {entwuerfe: drafts,...application}=await withHistory(pool,profile,value)
    const result={...application,direkt:mails.direkt}
    // Before the separate approval of the migration, manual editing remains available.
    if (!drafts) return result
    const {rows:[draft]}=await pool.query(`SELECT e.id,e.art,e.nachricht,e.app,e.bis FROM mitte.bewerbungsentwurf e
      LEFT JOIN mitte.sitzung s ON s.kennung=e.sitzung LEFT JOIN mitte.mcp_verbindung v ON v.id=e.freigabe
      WHERE e.bewerbung=$1 AND e.konto=$2 AND e.stand=$3 AND e.mail=$4 AND e.bis>now()
      AND (e.sitzung IS NULL OR (s.konto=e.konto AND s.bis>now()))
      AND (e.freigabe IS NULL OR (v.konto=e.konto AND v.generation=$5 AND v.gueltig>now() AND v.bis>now()
        AND v.rechte @> ARRAY['mitte.bewerbungen','mitte.schreiben']))`,
      [application.id,profile.id,application.verlauf.length,application.mail,profile.generation])
    return {...result,entwurf: draft}
  }

  async function mcp(p,number,data,local) {
    authorized(p)
    const web=!!p.freigabe
    assertThat(web?p.rechte.includes('mitte.bewerbungen'):!!local,403)
    const app=web?new URL(p.ziel).host:'Lokal · '+z.string().trim().min(1).max(80).regex(/^[^\p{C}]+$/u).parse(local)
    return transaction(pool,async db=>{
      await checkSession(db,p)
      const log=(action,target)=>db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',
        [p.id,action,JSON.stringify({app,freigabe:p.freigabe,...target})])
      if (data===undefined) {
        if (!number) {
          await log('bewerbung-mcp-lesen',{})
          return (await list(p,db)).map(({id,name,eingang: inbox,zustand: status})=>({id,name,eingang: inbox,zustand: status}))
        }
        // Only these details go to the app. Draft, confirmation ID, and photo stay local.
        const {id,name,mail,eingang: inbox,zustand: status,inhalt: content,verlauf: history}=await withHistory(db,p,number)
        await log('bewerbung-mcp-lesen',{id})
        return {id,name,mail,eingang: inbox,zustand: status,inhalt: content,verlauf: history,stand:history.length}
      }
      assertThat(!web || p.rechte.includes('mitte.schreiben'),403)
      const f=suggestion.parse(data)
      const {rows:[b]}=await db.query('SELECT mail,zustand FROM mitte.bewerbung WHERE id=$1 FOR UPDATE',[f.id])
      assertThat(b,404)
      assertThat(['pruefung','rueckfrage'].includes(b.zustand),409)
      const {rows:[state]}=await db.query('SELECT count(*)::int AS zahl FROM mitte.bewerbungsverlauf WHERE bewerbung=$1',[f.id])
      assertThat(state.zahl===f.stand,409)
      await db.query('DELETE FROM mitte.bewerbungsentwurf WHERE bis<=now() OR (bewerbung=$1 AND konto=$2)',[f.id,p.id])
      const {rows:[e]}=await db.query(`INSERT INTO mitte.bewerbungsentwurf(bewerbung,konto,sitzung,freigabe,app,stand,mail,art,nachricht)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,bis`,[f.id,p.id,p.kennung,p.freigabe,app,f.stand,b.mail,f.art,f.nachricht])
      await log('bewerbung-mcp-entwurf',{id:f.id,art:f.art,entwurf:e.id})
      return {id:f.id,art:f.art,bis:e.bis}
    })
  }

  async function confirm(db,p,f) {
    const {rows:[e]}=await db.query(`DELETE FROM mitte.bewerbungsentwurf WHERE id=$1 AND konto=$2 AND bewerbung=$3
      AND bis>clock_timestamp() RETURNING *`,[f.entwurf,p.id,f.id])
    assertThat(e,409)
    if (f.aktion==='verwerfen') return
    try {
      await checkSession(db,{...p,kennung:e.sitzung,freigabe:e.freigabe,rechte:['mitte.bewerbungen','mitte.schreiben']})
    } catch (error) {
      // Only the app's session can have expired here. The browser login remains valid.
      if (error.status===401) assertThat(false,409)
      throw error
    }
    return e
  }

  async function sendInvitation(profile,number) {
    const {rows:[application]}=await pool.query('SELECT mail,zustand FROM mitte.bewerbung WHERE id=$1',[number])
    assertThat(application,404)
    assertThat(application.zustand==='zugesagt',409)
    // Invitation and history apply together. If sending fails, neither happens.
    await invite(profile,application.mail,async (db,account)=>{
      const r=await db.query("UPDATE mitte.bewerbung SET konto=$2 WHERE id=$1 AND zustand='zugesagt'",[number,account])
      assertThat(r.rowCount,409)
      await hold(db,profile,number,'einladung')
      if (mails.direkt) return mails.weg(db,number)
    })
  }

  async function run(profile,value) {
    authorized(profile)
    if (['bestaetigen','verwerfen'].includes(value?.aktion)) {
      const f=z.strictObject({aktion:z.enum(['bestaetigen','verwerfen']),id,entwurf:z.uuid()}).parse(value)
      return mails.entwurf(profile,f,db=>confirm(db,profile,f))
    }
    if (value?.aktion==='senden') return mails.senden(profile,value)
    const b=command.parse(value)
    if (b.aktion==='einladung') {
      await sendInvitation(profile,b.id)
      return {id:b.id}
    }
    return transaction(pool,async db=>{
      await checkSession(db,profile)
      if (b.aktion==='eingang') {
        const {rows:[fresh]}=await db.query(`INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang) VALUES($1,$2,$3,$4)
          RETURNING id`,[b.name,b.mail,b.inhalt,b.eingang])
        await hold(db,profile,fresh.id,'eingang')
        return fresh
      }
      if (b.aktion==='loeschen') {
        assertThat((await db.query('DELETE FROM mitte.bewerbung WHERE id=$1',[b.id])).rowCount,404)
        // Only the number remains as a record, no details about the
        // person.
        await db.query("INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,'bewerbung-loeschen',$2)",[profile.id,String(b.id)])
        return {id:b.id}
      }
      const {rows:[old]}=await db.query('SELECT zustand,konto FROM mitte.bewerbung WHERE id=$1 FOR UPDATE',[b.id])
      assertThat(old,404)
      const {von: from,nach: after}=change[b.aktion]
      // After the invitation is sent, the decision is final.
      assertThat(from.includes(old.zustand) && !old.konto,409)
      await db.query('UPDATE mitte.bewerbung SET zustand=$2 WHERE id=$1',[b.id,after])
      await hold(db,profile,b.id,b.aktion,b.notiz)
      return {id:b.id}
    })
  }
  return {liste: list,single,run,mcp}
}
