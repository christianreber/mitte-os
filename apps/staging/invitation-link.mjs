import { randomBytes } from 'node:crypto'
import { checkSession, transaction } from './data.mjs'
import { assertThat } from './rules.mjs'

// Only the signed-in member can retrieve or replace their own link.
export async function ownLink(pool,profile,origin,replace) {
  return transaction(pool,async db=>{
    const account=await db.query(`SELECT id FROM mitte.konto WHERE id=$1 AND generation=$2
      AND aktiv AND uid IS NOT NULL FOR UPDATE`,[profile.id,profile.generation])
    assertThat(account.rowCount,401)
    await checkSession(db,profile)
    if (replace!==null) {
      // Deleting also invalidates sign-ins already started. An old tab must not replace a new link.
      const deleted=await db.query('DELETE FROM mitte.einladungslink WHERE konto=$1 AND schluessel=$2',[profile.id,replace])
      assertThat(deleted.rowCount,409)
    }
    const existing=await db.query('SELECT schluessel FROM mitte.einladungslink WHERE konto=$1',[profile.id])
    const key=existing.rows[0]?.schluessel || randomBytes(24).toString('base64url')
    if (!existing.rowCount) {
      await db.query('INSERT INTO mitte.einladungslink(konto,schluessel) VALUES ($1,$2)',[profile.id,key])
    }
    const {rows}=await db.query(`SELECT k.name, e.name AS von FROM mitte.konto k
      JOIN mitte.konto e ON k.eingeladen_von=e.id
      WHERE k.aktiv AND k.uid IS NOT NULL AND ($2 OR e.id=$1) ORDER BY k.id DESC`,[profile.id,profile.verwaltung])
    return {link:origin+'/einladung#'+key,einladungen:rows}
  })
}

export async function sender(db,link) {
  if (!/^[\w-]{32}$/.test(link)) return null
  const {rows}=await db.query(`SELECT k.id,k.name FROM mitte.einladungslink l JOIN mitte.konto k ON k.id=l.konto
    WHERE l.schluessel=$1 AND k.aktiv AND k.uid IS NOT NULL`,[link])
  return rows[0]
}

// A new account may only be created after the email address is confirmed.
export async function sendLinkCode(pool,link,mail,value,send) {
  return transaction(pool,async db=>{
    await db.query('DELETE FROM mitte.linkcode WHERE bis<=now()')
    const r=await db.query(`INSERT INTO mitte.linkcode AS c(mail,einlader,wert,bis)
      SELECT $1,l.konto,$3,now()+interval '10 minutes' FROM mitte.einladungslink l
      JOIN mitte.konto k ON k.id=l.konto WHERE l.schluessel=$2 AND k.aktiv AND k.uid IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM mitte.konto WHERE mail=$1 AND (uid IS NOT NULL OR NOT aktiv OR verwaltung))
      ON CONFLICT(mail,einlader) DO UPDATE SET wert=$3,bis=excluded.bis,versuche=0,geprueft=false
      WHERE c.bis<now()+interval '9 minutes'`,[mail,link,value])
    if (r.rowCount) await send()
  })
}

export async function checkLinkCode(db,link,mail,value,proof) {
  const {rows}=await db.query(`UPDATE mitte.linkcode c SET versuche=versuche+1
    FROM mitte.einladungslink l JOIN mitte.konto k ON l.konto=k.id
    WHERE c.mail=$1 AND c.einlader=l.konto AND l.schluessel=$2 AND k.aktiv
    AND NOT c.geprueft AND c.bis>now() AND c.versuche<5 RETURNING c.wert=$3 AS passt,c.einlader`,[mail,link,value])
  if (!rows[0]?.passt) return false
  await db.query(`UPDATE mitte.linkcode SET geprueft=true,wert=$3,bis=now()+interval '10 minutes'
    WHERE mail=$1 AND einlader=$2`,[mail,rows[0].einlader,proof])
  return true
}

export async function acceptLink(db,mail,inviter,proof) {
  // Link changes and blocks use the same account lock as the final check.
  const active=await db.query('SELECT id FROM mitte.konto WHERE id=$1 AND aktiv AND uid IS NOT NULL FOR SHARE',[inviter])
  if (!active.rowCount) return null
  const receipt=await db.query(`DELETE FROM mitte.linkcode WHERE mail=$1 AND einlader=$2
    AND geprueft AND wert=$3 AND bis>now()`,[mail,inviter,proof])
  if (!receipt.rowCount) return null
  // A mail invitation that is still open may also be accepted by link.
  const {rows}=await db.query(`INSERT INTO mitte.konto AS k(mail,eingeladen_von,eingeladen_am)
    VALUES ($1,$2,now()) ON CONFLICT(mail) DO UPDATE SET eingeladen_von=$2,eingeladen_am=now()
    WHERE k.uid IS NULL AND k.aktiv AND NOT k.verwaltung RETURNING id,uid`,[mail,inviter])
  if (!rows.length) return null
  await db.query('DELETE FROM mitte.einmal WHERE konto=$1',[rows[0].id])
  await db.query("INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,'einladungslink',$2)",[inviter,String(rows[0].id)])
  return rows[0]
}
