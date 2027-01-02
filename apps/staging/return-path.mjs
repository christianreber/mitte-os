import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { footer, mailTemplate } from '../api/mail-template.mjs'
import { checkSession, transaction } from './data.mjs'
import { assertThat } from './rules.mjs'

const fresh=()=>randomBytes(16).toString('hex').toUpperCase().match(/.{8}/g).join('-')
const hash=code=>createHash('sha256').update(code.replace(/[\s-]/g,'').toUpperCase()).digest('hex')
const log=(db,id,action,target=id)=>db.query(
  'INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',[id,action,String(target)])
const remove='antrag=NULL,erste=NULL,freigabe=NULL,bis=NULL'
const account=async(db,k)=>{
  const {rows:[current]}=await db.query('SELECT * FROM mitte.konto WHERE id=$1 AND generation=$2 AND aktiv FOR UPDATE',[k.id,k.generation])
  assertThat(current,401)
  return current
}

export function returnPaths(pool,provider,delivery,origin,passkeys,limit) {
  async function mail(to,title,content,administration=false,deleted=false) {
    const target=origin+(deleted?'/':administration?'/os/konto/sicherheit':'/anmelden')
    const end=footer(origin,'Wenn du das nicht veranlasst hast, melde dich sofort bei der MITTE-Verwaltung.','')
    const html=mailTemplate({ursprung: origin,titel: title,rubrik:'Kontosicherheit',ueberschrift:title,einleitung:content,
      aktion:{ziel: target,label:deleted?'Zu mitte.de':administration?'Anfrage prüfen':'Zur Anmeldung'},ende: end})
    await delivery.senden(to,title,content+'\n\n'+target+'\n\n'+end.text,html)
  }
  async function report(...content) {
    try { await mail(...content) } catch { console.warn('Sicherheitshinweis konnte nicht versandt werden.') }
  }
  async function state(p) {
    const {rows:[r]}=await pool.query('SELECT cardinality(codes) AS anzahl FROM mitte.rueckweg WHERE konto=$1',[p.id])
    const requests=p.verwaltung?(await pool.query(`SELECT r.antrag,k.name,k.mail,r.angefragt,k.verwaltung,r.erste=$1 AS geprueft,
      r.erste IS NOT NULL AS zweite FROM mitte.rueckweg r JOIN mitte.konto k ON k.id=r.konto
      WHERE k.aktiv AND k.id<>$1 AND r.antrag IS NOT NULL AND r.angefragt>now()-interval '24 hours'
      AND r.freigabe IS NULL ORDER BY r.angefragt`,[p.id])).rows:[]
    return {anzahl:r?.anzahl||0,anfragen: requests}
  }
  async function requests(k) {
    limit('hilfe'+k.id,3)
    const admins=await transaction(pool,async db=>{
      const current=await account(db,k)
      const helpers=await db.query('SELECT mail FROM mitte.konto WHERE verwaltung AND aktiv AND uid IS NOT NULL AND id<>$1',[k.id])
      if (helpers.rowCount<(current.verwaltung?2:1)) return null
      const r=await db.query(`INSERT INTO mitte.rueckweg AS r(konto,antrag,angefragt) VALUES($1,$2,now())
        ON CONFLICT(konto) DO UPDATE SET antrag=$2,angefragt=now(),erste=NULL,freigabe=NULL,bis=NULL
        WHERE r.angefragt IS NULL OR r.angefragt<now()-interval '24 hours' OR
        (r.angefragt<now()-interval '15 minutes' AND (r.antrag IS NULL OR r.bis<now()))`,[k.id,randomUUID()])
      if (!r.rowCount) return []
      await log(db,k.id,'zugang-angefragt')
      return helpers.rows
    })
    if (!admins) return -1
    for (const a of admins) await report(a.mail,'Kontozugang prüfen','Ein Mitglied hat den Zugang zur Authenticator-App verloren. Prüfe die Anfrage im geschützten Kontobereich.',true)
    if (admins.length) await report(k.mail,'Hilfe beim Anmelden angefragt','Die Verwaltung wurde um eine Identitätsprüfung gebeten. Dein Zugang wurde noch nicht geändert.')
    return admins.length
  }
  async function decide(p,f) {
    const application=z.uuid().parse(f.antrag)
    assertThat(p.verwaltung && (f.aktion==='ablehnen' || f.geprueft===true),403)
    await transaction(pool,async db=>{
      await checkSession(db,p)
      const {rows:[r]}=await db.query(`SELECT r.konto,r.erste,k.verwaltung,k.mail FROM mitte.rueckweg r JOIN mitte.konto k ON k.id=r.konto
        WHERE r.antrag=$1 AND r.freigabe IS NULL AND r.angefragt>now()-interval '24 hours' AND k.aktiv FOR UPDATE OF r`,[application])
      assertThat(r,409)
      assertThat(r.konto!==p.id && r.erste!==p.id,403)
      if (f.aktion==='ablehnen') {
        await db.query('UPDATE mitte.rueckweg SET '+remove+' WHERE antrag=$1',[application])
        await mail(r.mail,'Anfrage abgelehnt','Dein Zugang bleibt unverändert. Melde dich bei Rückfragen über einen bekannten Kontaktweg.')
      } else if (r.verwaltung && !r.erste) {
        await db.query('UPDATE mitte.rueckweg SET erste=$2 WHERE antrag=$1',[application,p.id])
      } else {
        if (r.verwaltung) assertThat((await db.query('SELECT 1 FROM mitte.konto WHERE id=$1 AND aktiv AND verwaltung',[r.erste])).rowCount,403)
        const code=fresh()
        await db.query("UPDATE mitte.rueckweg SET freigabe=$2,bis=now()+interval '15 minutes' WHERE antrag=$1",[application,hash(code)])
        await mail(r.mail,'Deinen Zugang wiederherstellen','Melde dich mit deinem Passwort an und wähle „Kein Zugriff auf die App?“. Dieser Code gilt einmal für 15 Minuten und nur zum Einrichten der neuen App. Gib ihn niemandem weiter.\n\n'+code)
      }
      await log(db,p.id,'zugang-'+f.aktion,r.konto)
    })
  }
  async function manage(p,f) {
    assertThat(['codes','freigeben','ablehnen'].includes(f?.aktion))
    limit('sicherheit'+p.id,12)
    await passkeys.bestaetigen(p,f,false)
    if (f.aktion!=='codes') {
      await decide(p,f)
      return state(p)
    }
    const codes=Array.from({length:8},fresh)
    await transaction(pool,async db=>{
      await account(db,p)
      await checkSession(db,p)
      await db.query(`INSERT INTO mitte.rueckweg(konto,codes) VALUES($1,$2)
        ON CONFLICT(konto) DO UPDATE SET codes=$2,${remove}`,[p.id,codes.map(hash)])
      await log(db,p.id,'ersatzcodes-erneuert')
    })
    await report(p.mail,'Neue Wiederherstellungscodes','Du hast neue Codes erstellt. Die alten Codes sind ab sofort ungültig.')
    return {codes}
  }
  // An existing factor is kept during a normal change until confirmation.
  async function device(p,f) {
    limit('login'+p.mail,10)
    assertThat(typeof f.passwort==='string' && f.passwort.length<=256 && (f.passkey || /^\d{6}$/.test(f.code)),403)
    if (f.passkey) await passkeys.bestaetigen(p,f,false)
    const k=await account(pool,p)
    if (!f.passkey) assertThat(!(await pool.query('SELECT 1 FROM mitte.rueckweg WHERE konto=$1 AND wechsel IS NOT NULL',[k.id])).rowCount,409)
    const factor=await provider.anmelden({...k,wechsel:!!f.passkey},f.passwort)
    if (f.passkey) return replacement({k,faktor: factor},null,p)
    assertThat(!factor.uri && factor.wechsel,403)
    return {k,faktor:await factor.wechsel(f.code),tausch:true}
  }
  async function replacement(v,code,p=null) {
    const {k,faktor: factor}=v
    limit('ersatz'+k.id,8)
    const id=randomUUID()
    // The block must exist BEFORE the first action at the external auth service. If
    // interrupted, it can be restarted with another proof.
    await transaction(pool,async db=>{
      await account(db,k)
      if (p) {
        await checkSession(db,p)
        await db.query(`INSERT INTO mitte.rueckweg(konto,wechsel) VALUES($1,$2)
          ON CONFLICT(konto) DO UPDATE SET wechsel=$2,${remove}`,[k.id,id])
      } else {
        const r=await db.query(`UPDATE mitte.rueckweg SET wechsel=$3,codes=array_remove(codes,$2),${remove}
          WHERE konto=$1 AND ($2=ANY(codes) OR (freigabe=$2 AND bis>now()))`,[k.id,hash(code),id])
        assertThat(r.rowCount,403)
      }
      await db.query('UPDATE mitte.konto SET generation=generation+1 WHERE id=$1',[k.id])
      await db.query('DELETE FROM mitte.einmal WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.sitzung WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.mcp_verbindung WHERE konto=$1',[k.id])
      await log(db,k.id,'app-ersatz-begonnen')
    })
    await report(k.mail,'Neue Authenticator-App angefordert','Die Einrichtung einer Ersatz-App hat begonnen. Deine bisherigen Sitzungen wurden beendet.')
    const fresh={...k,generation:k.generation+1}
    const setup=await transaction(pool,async db=>{
      // A newer attempt or an account block takes precedence.
      await account(db,fresh)
      return factor.wechsel()
    })
    return {k:fresh,faktor:setup,tausch:true,wechsel:id,passkey:!!p}
  }
  async function complete(v,code) {
    const k=v.k
    const ok=await transaction(pool,async db=>{
      await account(db,k)
      if (v.wechsel) assertThat((await db.query('SELECT 1 FROM mitte.rueckweg WHERE konto=$1 AND wechsel=$2',[k.id,v.wechsel])).rowCount,403)
      if (!await v.faktor.bestaetigen(code)) return false
      await db.query('UPDATE mitte.konto SET generation=generation+1 WHERE id=$1',[k.id])
      await db.query('DELETE FROM mitte.sitzung WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.mcp_verbindung WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.einmal WHERE konto=$1',[k.id])
      if (v.wechsel && !v.passkey) await db.query('DELETE FROM mitte.passkey WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.rueckweg WHERE konto=$1',[k.id])
      await log(db,k.id,'app-gewechselt')
      return true
    })
    if (ok) await report(k.mail,'Authenticator-App geändert','Die neue App ist aktiv. Alle Sitzungen und alten Wiederherstellungscodes sind ungültig. Erstelle unter „Sicherheit“ neue Codes.')
    return ok
  }
  return {stand: state,anfragen: requests,verwalten: manage,geraet: device,ersatz: replacement,abschliessen: complete,melden: report}
}
