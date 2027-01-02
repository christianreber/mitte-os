import {createHash,randomBytes} from 'node:crypto'
import {z} from 'zod'
import {sessionDuration} from '../api/session.mjs'
import {transaction} from './data.mjs'
import {effective} from './consent.mjs'
import {assertThat} from './rules.mjs'

const fresh=()=>randomBytes(32).toString('base64url')
const hash=value=>createHash('sha256').update(value).digest('base64url')
const token=z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const client_id=z.literal('mitte-ios')
const accessDuration=900
const code=z.strictObject({client_id,grant_type:z.literal('authorization_code'),redirect_uri:z.string(),
  code:token,code_verifier:z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/)})
const renewal=z.strictObject({client_id,grant_type:z.literal('refresh_token'),refresh_token:token})
const request=z.strictObject({client_id,response_type:z.literal('code'),redirect_uri:z.string(),
  state:z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),code_challenge:token,code_challenge_method:z.literal('S256'),build:z.string()})
const revocation=z.strictObject({token})

function fields(parameter) {
  assertThat(new Set(parameter.keys()).size===parameter.size)
  return Object.fromEntries(parameter)
}

function key() {
  return {access_token:fresh(),refresh_token:fresh(),expires_in:accessDuration,token_type:'Bearer'}
}

export function mobileAccess({pool,konto: account,ursprung: origin,testbetrieb: testMode,minimum}) {
  const callback='/api/v1/auth/callback'
  const redirect=origin+callback
  const jumpBack=(state,code)=>callback+'?'+new URLSearchParams({iss:origin,state,code})

  // Before login, the return path contains only a short-lived ticket. Browser and
  // app must not freely determine either the redirect address or the environment.
  async function begin({url,ip,weiter: next,permitted,anmeldungMerken: rememberSignIn}) {
    account.limit('mobil-start:'+ip,90)
    const f=request.parse(fields(url.searchParams))
    assertThat(f.redirect_uri===redirect)
    if (!permitted(f.build)) return
    const number=fresh()
    // The own ticket is required even with an existing web session. Do not
    // displace a running web sign-in with a GET request.
    assertThat(rememberSignIn,409)
    const start=randomBytes(32).toString('hex')
    await pool.query('DELETE FROM mitte.mobil_freigabe WHERE bis<=now()')
    await pool.query(`INSERT INTO mitte.mobil_freigabe(anfrage,ursprung,nachweis,zustand,build,bis,formular)
      VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes',$6)`,
    [hash(number),origin,f.code_challenge,f.state,f.build,hash(start)])
    rememberSignIn(start)
    return next('/anmelden?weiter='+encodeURIComponent('/os/iphone/'+number))
  }

  // A weiter parameter alone is not a device approval. The binding applies
  // only to the signed-in person and exactly one redirect.
  async function signInTarget(target,start) {
    if (!/^[a-f0-9]{64}$/.test(start) || typeof target!=='string' || !/^\/os\/iphone\/[\w-]{43}$/.test(target)) return
    const request=hash(target.slice('/os/iphone/'.length)),form=hash(start)
    const {rows:[f]}=await pool.query(`SELECT nachweis,zustand,build FROM mitte.mobil_freigabe
      WHERE anfrage=$1 AND formular=$2 AND ursprung=$3 AND sitzung IS NULL AND code IS NULL AND bis>clock_timestamp()`,
    [request,form,origin])
    if (f && Number(f.build)>=minimum()) return {...f,ziel: target,anfrage: request,formular: form,ursprung: origin}
  }

  // An expired or swapped ticket also aborts the new session.
  async function connect(db,f,session) {
    assertThat(f.ursprung===origin && Number(f.build)>=minimum(),403)
    const code=fresh()
    const r=await db.query(`UPDATE mitte.mobil_freigabe SET sitzung=$1,code=$2,formular=NULL,bis=clock_timestamp()+interval '90 seconds'
      WHERE anfrage=$3 AND formular=$4 AND ursprung=$5 AND nachweis=$6 AND zustand=$7 AND build=$8
        AND sitzung IS NULL AND code IS NULL AND bis>clock_timestamp()`,
    [session,hash(code),f.anfrage,f.formular,origin,f.nachweis,f.zustand,f.build])
    assertThat(r.rowCount===1,401)
    return jumpBack(f.zustand,code)
  }

  async function redeem(f,build) {
    assertThat(f.redirect_uri===redirect)
    return transaction(pool,async db=>{
      // One-time code, origin, PKCE, and the confirming session must all hold together.
      const {rows:[k]}=await db.query(`DELETE FROM mitte.mobil_freigabe f USING mitte.sitzung s,mitte.konto k
        WHERE f.code=$1 AND f.nachweis=$2 AND f.ursprung=$3 AND f.build=$4 AND f.bis>now()
          AND f.sitzung=s.kennung AND s.bis>now() AND k.id=s.konto AND k.aktiv
          AND (s.testbetrieb IS NULL OR s.testbetrieb=$5)
        RETURNING k.id,k.generation`,[hash(f.code),hash(f.code_verifier),origin,build,testMode])
      assertThat(k,401)
      const reply=key()
      // Independent session without a deliverable cookie. A revocation in the
      // existing web device list deletes the app keys via the foreign key.
      const identifier='ios:'+fresh()
      const r=await db.query(`INSERT INTO mitte.sitzung(kennung,konto,bis,geraet,aktiv_am,testbetrieb)
        SELECT $1,id,now()+$2*interval '1 second','MITTE für iPhone',now(),$3 FROM mitte.konto
        WHERE id=$4 AND generation=$5 AND aktiv FOR SHARE`,[identifier,sessionDuration,testMode,k.id,k.generation])
      assertThat(r.rowCount,401)
      await db.query(`INSERT INTO mitte.mobil_geraet(sitzung,ursprung,generation,zugriff,erneuerung,gueltig)
        VALUES($1,$2,$3,$4,$5,now()+$6*interval '1 second')`,
      [identifier,origin,k.generation,hash(reply.access_token),hash(reply.refresh_token),accessDuration])
      return reply
    })
  }

  const devices=`FROM mitte.mobil_geraet g JOIN mitte.sitzung s ON s.kennung=g.sitzung
    JOIN mitte.konto k ON k.id=s.konto WHERE g.ursprung=$1 AND s.testbetrieb=$2
    AND k.aktiv AND k.generation=g.generation AND s.bis>clock_timestamp()`

  async function renew(f) {
    const old=hash(f.refresh_token)
    return transaction(pool,async db=>{
      const {rows:[g]}=await db.query(`SELECT g.sitzung ${devices} AND g.erneuerung=$3 FOR UPDATE OF s,g`,
        [origin,testMode,old])
      if (!g) {
        // A reused old key ends only the affected device session. The revocation must be
        // committed before the error response.
        await db.query(`DELETE FROM mitte.sitzung s USING mitte.mobil_verbraucht v,mitte.mobil_geraet g
          WHERE v.wert=$1 AND v.sitzung=s.kennung AND g.sitzung=s.kennung AND g.ursprung=$2 AND s.testbetrieb=$3`,
        [old,origin,testMode])
        return null
      }
      const reply=key()
      await db.query('INSERT INTO mitte.mobil_verbraucht(wert,sitzung) VALUES($1,$2)',[old,g.sitzung])
      await db.query(`UPDATE mitte.mobil_geraet SET zugriff=$2,erneuerung=$3,gueltig=now()+$4*interval '1 second'
        WHERE sitzung=$1`,[g.sitzung,hash(reply.access_token),hash(reply.refresh_token),accessDuration])
      await db.query(`UPDATE mitte.sitzung SET aktiv_am=now(), bis=now()+$2*interval '1 second' WHERE kennung=$1`,
        [g.sitzung,sessionDuration])
      return reply
    })
  }

  async function swap(data,build,ip) {
    account.limit('mobil-tausch:'+ip,240)
    const f=z.discriminatedUnion('grant_type',[code,renewal]).parse(data)
    const reply=f.grant_type==='authorization_code'?await redeem(f,build):await renew(f)
    assertThat(reply,401)
    return reply
  }

  async function revoke(data,ip) {
    account.limit('mobil-widerruf:'+ip,90)
    const value=hash(revocation.parse(data).token)
    await pool.query(`DELETE FROM mitte.sitzung s USING mitte.mobil_geraet g
      WHERE s.kennung=g.sitzung AND g.ursprung=$1 AND s.testbetrieb=$2 AND
      (g.zugriff=$3 OR g.erneuerung=$3 OR EXISTS (
        SELECT 1 FROM mitte.mobil_verbraucht v WHERE v.sitzung=s.kennung AND v.wert=$3))`,[origin,testMode,value])
  }

  async function signIn(auth) {
    const value=/^Bearer ([\w-]{43})$/i.exec(auth||'')?.[1]
    assertThat(value,401)
    const {rows:[account]}=await pool.query(`SELECT k.id,k.name,k.mail,k.verwaltung,k.generation,
      k.teilnahme->'meinungen'->-1 AS entscheidung,
      COALESCE(k.persoenlich->>'stand','0') AS privat,(SELECT version FROM mitte.stand) AS version
      ${devices} AND g.zugriff=$3 AND g.gueltig>clock_timestamp()`,[origin,testMode,hash(value)])
    assertThat(account,401)
    const {entscheidung: decision,...profile}=account
    // Checksum and access check do not belong in the API response.
    Object.defineProperty(profile,'mobil',{value:{ursprung: origin,testbetrieb: testMode,zugriff:hash(value),eingewilligt:effective(decision)}})
    return profile
  }

  async function list(profile) {
    const {rows}=await pool.query(`SELECT s.nummer AS id,g.angelegt AS "createdAt",s.aktiv_am AS "lastSeen",
      g.zugriff=$4 AS current ${devices} AND k.id=$3 ORDER BY s.aktiv_am DESC`,
    [origin,testMode,profile.id,profile.mobil.zugriff])
    return {devices:rows}
  }

  async function remove(profile,number) {
    const r=await pool.query(`DELETE FROM mitte.sitzung s USING mitte.mobil_geraet g
      WHERE s.kennung=g.sitzung AND g.ursprung=$1 AND s.testbetrieb=$2 AND s.konto=$3 AND s.nummer=$4
        AND EXISTS (SELECT 1 ${devices} AND k.id=$3 AND g.zugriff=$5 AND g.gueltig>now())`,
    [origin,testMode,profile.id,z.uuid().parse(number),profile.mobil.zugriff])
    assertThat(r.rowCount===1,404)
  }

  return {beginnen: begin,anmeldeziel: signInTarget,verbinden: connect,tauschen: swap,widerrufen: revoke,anmelden: signIn,liste: list,entfernen: remove}
}
