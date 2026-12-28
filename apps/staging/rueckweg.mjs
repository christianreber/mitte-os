import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { fusszeile, mailvorlage } from '../api/mailvorlage.mjs'
import { sitzungPruefen, transaktion } from './daten.mjs'
import { pruefe } from './regeln.mjs'

const neu=()=>randomBytes(16).toString('hex').toUpperCase().match(/.{8}/g).join('-')
const hash=code=>createHash('sha256').update(code.replace(/[\s-]/g,'').toUpperCase()).digest('hex')
const protokoll=(db,id,aktion,ziel=id)=>db.query(
  'INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',[id,aktion,String(ziel)])
const loeschen='antrag=NULL,erste=NULL,freigabe=NULL,bis=NULL'
const konto=async(db,k)=>{
  const {rows:[aktuell]}=await db.query('SELECT * FROM mitte.konto WHERE id=$1 AND generation=$2 AND aktiv FOR UPDATE',[k.id,k.generation])
  pruefe(aktuell,401)
  return aktuell
}

export function rueckwege(pool,anbieter,versand,ursprung,passkeys,begrenzen) {
  async function mail(an,titel,inhalt,verwaltung=false,geloescht=false) {
    const ziel=ursprung+(geloescht?'/':verwaltung?'/os/konto/sicherheit':'/anmelden')
    const ende=fusszeile(ursprung,'Wenn du das nicht veranlasst hast, melde dich sofort bei der MITTE-Verwaltung.','')
    const html=mailvorlage({ursprung,titel,rubrik:'Kontosicherheit',ueberschrift:titel,einleitung:inhalt,
      aktion:{ziel,label:geloescht?'Zu mitte.de':verwaltung?'Anfrage prüfen':'Zur Anmeldung'},ende})
    await versand.senden(an,titel,inhalt+'\n\n'+ziel+'\n\n'+ende.text,html)
  }
  async function melden(...inhalt) {
    try { await mail(...inhalt) } catch { console.warn('Sicherheitshinweis konnte nicht versandt werden.') }
  }
  async function stand(p) {
    const {rows:[r]}=await pool.query('SELECT cardinality(codes) AS anzahl FROM mitte.rueckweg WHERE konto=$1',[p.id])
    const anfragen=p.verwaltung?(await pool.query(`SELECT r.antrag,k.name,k.mail,r.angefragt,k.verwaltung,r.erste=$1 AS geprueft,
      r.erste IS NOT NULL AS zweite FROM mitte.rueckweg r JOIN mitte.konto k ON k.id=r.konto
      WHERE k.aktiv AND k.id<>$1 AND r.antrag IS NOT NULL AND r.angefragt>now()-interval '24 hours'
      AND r.freigabe IS NULL ORDER BY r.angefragt`,[p.id])).rows:[]
    return {anzahl:r?.anzahl||0,anfragen}
  }
  async function anfragen(k) {
    begrenzen('hilfe'+k.id,3)
    const admins=await transaktion(pool,async db=>{
      const aktuell=await konto(db,k)
      const helfer=await db.query('SELECT mail FROM mitte.konto WHERE verwaltung AND aktiv AND uid IS NOT NULL AND id<>$1',[k.id])
      if (helfer.rowCount<(aktuell.verwaltung?2:1)) return null
      const r=await db.query(`INSERT INTO mitte.rueckweg AS r(konto,antrag,angefragt) VALUES($1,$2,now())
        ON CONFLICT(konto) DO UPDATE SET antrag=$2,angefragt=now(),erste=NULL,freigabe=NULL,bis=NULL
        WHERE r.angefragt IS NULL OR r.angefragt<now()-interval '24 hours' OR
        (r.angefragt<now()-interval '15 minutes' AND (r.antrag IS NULL OR r.bis<now()))`,[k.id,randomUUID()])
      if (!r.rowCount) return []
      await protokoll(db,k.id,'zugang-angefragt')
      return helfer.rows
    })
    if (!admins) return -1
    for (const a of admins) await melden(a.mail,'Kontozugang prüfen','Ein Mitglied hat den Zugang zur Authenticator-App verloren. Prüfe die Anfrage im geschützten Kontobereich.',true)
    if (admins.length) await melden(k.mail,'Hilfe beim Anmelden angefragt','Die Verwaltung wurde um eine Identitätsprüfung gebeten. Dein Zugang wurde noch nicht geändert.')
    return admins.length
  }
  async function entscheiden(p,f) {
    const antrag=z.uuid().parse(f.antrag)
    pruefe(p.verwaltung && (f.aktion==='ablehnen' || f.geprueft===true),403)
    await transaktion(pool,async db=>{
      await sitzungPruefen(db,p)
      const {rows:[r]}=await db.query(`SELECT r.konto,r.erste,k.verwaltung,k.mail FROM mitte.rueckweg r JOIN mitte.konto k ON k.id=r.konto
        WHERE r.antrag=$1 AND r.freigabe IS NULL AND r.angefragt>now()-interval '24 hours' AND k.aktiv FOR UPDATE OF r`,[antrag])
      pruefe(r,409)
      pruefe(r.konto!==p.id && r.erste!==p.id,403)
      if (f.aktion==='ablehnen') {
        await db.query('UPDATE mitte.rueckweg SET '+loeschen+' WHERE antrag=$1',[antrag])
        await mail(r.mail,'Anfrage abgelehnt','Dein Zugang bleibt unverändert. Melde dich bei Rückfragen über einen bekannten Kontaktweg.')
      } else if (r.verwaltung && !r.erste) {
        await db.query('UPDATE mitte.rueckweg SET erste=$2 WHERE antrag=$1',[antrag,p.id])
      } else {
        if (r.verwaltung) pruefe((await db.query('SELECT 1 FROM mitte.konto WHERE id=$1 AND aktiv AND verwaltung',[r.erste])).rowCount,403)
        const code=neu()
        await db.query("UPDATE mitte.rueckweg SET freigabe=$2,bis=now()+interval '15 minutes' WHERE antrag=$1",[antrag,hash(code)])
        await mail(r.mail,'Deinen Zugang wiederherstellen','Melde dich mit deinem Passwort an und wähle „Kein Zugriff auf die App?“. Dieser Code gilt einmal für 15 Minuten und nur zum Einrichten der neuen App. Gib ihn niemandem weiter.\n\n'+code)
      }
      await protokoll(db,p.id,'zugang-'+f.aktion,r.konto)
    })
  }
  async function verwalten(p,f) {
    pruefe(['codes','freigeben','ablehnen'].includes(f?.aktion))
    begrenzen('sicherheit'+p.id,12)
    await passkeys.bestaetigen(p,f,false)
    if (f.aktion!=='codes') {
      await entscheiden(p,f)
      return stand(p)
    }
    const codes=Array.from({length:8},neu)
    await transaktion(pool,async db=>{
      await konto(db,p)
      await sitzungPruefen(db,p)
      await db.query(`INSERT INTO mitte.rueckweg(konto,codes) VALUES($1,$2)
        ON CONFLICT(konto) DO UPDATE SET codes=$2,${loeschen}`,[p.id,codes.map(hash)])
      await protokoll(db,p.id,'ersatzcodes-erneuert')
    })
    await melden(p.mail,'Neue Wiederherstellungscodes','Du hast neue Codes erstellt. Die alten Codes sind ab sofort ungültig.')
    return {codes}
  }
  // Ein bestehender Faktor bleibt beim normalen Wechsel bis zur Bestätigung erhalten.
  async function geraet(p,f) {
    begrenzen('login'+p.mail,10)
    pruefe(typeof f.passwort==='string' && f.passwort.length<=256 && (f.passkey || /^\d{6}$/.test(f.code)),403)
    if (f.passkey) await passkeys.bestaetigen(p,f,false)
    const k=await konto(pool,p)
    if (!f.passkey) pruefe(!(await pool.query('SELECT 1 FROM mitte.rueckweg WHERE konto=$1 AND wechsel IS NOT NULL',[k.id])).rowCount,409)
    const faktor=await anbieter.anmelden({...k,wechsel:!!f.passkey},f.passwort)
    if (f.passkey) return ersatz({k,faktor},null,p)
    pruefe(!faktor.uri && faktor.wechsel,403)
    return {k,faktor:await faktor.wechsel(f.code),tausch:true}
  }
  async function ersatz(v,code,p=null) {
    const {k,faktor}=v
    begrenzen('ersatz'+k.id,8)
    const id=randomUUID()
    // Die Sperre muss VOR dem ersten Eingriff beim externen Anmeldedienst bestehen.
    // Bei Unterbrechung kann mit einem weiteren Nachweis erneut begonnen werden.
    await transaktion(pool,async db=>{
      await konto(db,k)
      if (p) {
        await sitzungPruefen(db,p)
        await db.query(`INSERT INTO mitte.rueckweg(konto,wechsel) VALUES($1,$2)
          ON CONFLICT(konto) DO UPDATE SET wechsel=$2,${loeschen}`,[k.id,id])
      } else {
        const r=await db.query(`UPDATE mitte.rueckweg SET wechsel=$3,codes=array_remove(codes,$2),${loeschen}
          WHERE konto=$1 AND ($2=ANY(codes) OR (freigabe=$2 AND bis>now()))`,[k.id,hash(code),id])
        pruefe(r.rowCount,403)
      }
      await db.query('UPDATE mitte.konto SET generation=generation+1 WHERE id=$1',[k.id])
      await db.query('DELETE FROM mitte.einmal WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.sitzung WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.mcp_verbindung WHERE konto=$1',[k.id])
      await protokoll(db,k.id,'app-ersatz-begonnen')
    })
    await melden(k.mail,'Neue Authenticator-App angefordert','Die Einrichtung einer Ersatz-App hat begonnen. Deine bisherigen Sitzungen wurden beendet.')
    const neu={...k,generation:k.generation+1}
    const einrichtung=await transaktion(pool,async db=>{
      // Ein neuerer Versuch oder eine Kontosperre hat Vorrang.
      await konto(db,neu)
      return faktor.wechsel()
    })
    return {k:neu,faktor:einrichtung,tausch:true,wechsel:id,passkey:!!p}
  }
  async function abschliessen(v,code) {
    const k=v.k
    const ok=await transaktion(pool,async db=>{
      await konto(db,k)
      if (v.wechsel) pruefe((await db.query('SELECT 1 FROM mitte.rueckweg WHERE konto=$1 AND wechsel=$2',[k.id,v.wechsel])).rowCount,403)
      if (!await v.faktor.bestaetigen(code)) return false
      await db.query('UPDATE mitte.konto SET generation=generation+1 WHERE id=$1',[k.id])
      await db.query('DELETE FROM mitte.sitzung WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.mcp_verbindung WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.einmal WHERE konto=$1',[k.id])
      if (v.wechsel && !v.passkey) await db.query('DELETE FROM mitte.passkey WHERE konto=$1',[k.id])
      await db.query('DELETE FROM mitte.rueckweg WHERE konto=$1',[k.id])
      await protokoll(db,k.id,'app-gewechselt')
      return true
    })
    if (ok) await melden(k.mail,'Authenticator-App geändert','Die neue App ist aktiv. Alle Sitzungen und alten Wiederherstellungscodes sind ungültig. Erstelle unter „Sicherheit“ neue Codes.')
    return ok
  }
  return {stand,anfragen,verwalten,geraet,ersatz,abschliessen,melden}
}
