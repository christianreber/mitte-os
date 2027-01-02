import { createHash } from 'node:crypto'
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse,
  verifyRegistrationResponse } from '@simplewebauthn/server'
import { decodeAttestationObject, isoBase64URL } from '@simplewebauthn/server/helpers'
import { z } from 'zod'
import { checkSession, transaction } from './data.mjs'
import { assertThat } from './rules.mjs'

const deadline=300000
const maxCount=10
// ES256, EdDSA, and RS256. ML-DSA is still experimental in Node and is therefore left out.
const procedure=[-7,-8,-257]
const base64=length=>z.string().min(1).max(length).regex(/^[\w-]+$/)
const key=reply=>z.object({id:base64(1400),rawId:base64(1400),type:z.literal('public-key'),
  clientExtensionResults:z.looseObject({}).default({}),response:z.object(reply)})
const signInResponse=key({clientDataJSON:base64(4000),authenticatorData:base64(2000),signature:base64(2000),
  userHandle:base64(100).nullish()})
const setupResponse=key({clientDataJSON:base64(4000),attestationObject:base64(12000),
  transports:z.array(z.string().max(20)).max(10).default([])})
const label=z.string().trim().min(1).max(60)

// The device receives a fixed, random-looking ID instead of a name or address.
const accountId=uid=>createHash('sha256').update('passkey:'+uid).digest()

export function passkeyAdministration(pool,provider,{ursprung: origin,domain},limit) {
  // Confirmation and challenge belong to the session and survive a service switch.
  async function remember(profile,kind,challenge) {
    const r=await pool.query(`UPDATE mitte.sitzung SET passkey_abfrage=$3
      WHERE kennung=$1 AND konto=$2 AND bis>clock_timestamp()`,
    [profile.kennung,profile.id,{art: kind,challenge,bis:Date.now()+deadline}])
    assertThat(r.rowCount,401)
  }
  // Lock and take in one step. Even with two windows, only the first attempt counts.
  async function redeem(profile,kind) {
    const {rows:[before]}=await pool.query(`WITH vorher AS (
      SELECT kennung,passkey_abfrage FROM mitte.sitzung
      WHERE kennung=$1 AND konto=$2 AND bis>clock_timestamp() AND passkey_abfrage IS NOT NULL FOR UPDATE
    ) UPDATE mitte.sitzung s SET passkey_abfrage=NULL FROM vorher WHERE s.kennung=vorher.kennung
      RETURNING vorher.passkey_abfrage AS abfrage`,[profile.kennung,profile.id])
    const query=before?.abfrage
    return query?.art===kind && query.bis>Date.now()?query.challenge:null
  }
  async function fresh(profile) {
    const {rows:[session]}=await pool.query(`SELECT passkey_bis FROM mitte.sitzung
      WHERE kennung=$1 AND konto=$2 AND bis>clock_timestamp() AND passkey_bis>$3`,
    [profile.kennung,profile.id,new Date(Date.now())])
    assertThat(session,403)
    return session.passkey_bis.getTime()
  }
  const existing=async(db,id)=>(await db.query(
    'SELECT kennung AS id,wege AS transports FROM mitte.passkey WHERE konto=$1',[id])).rows

  function signInQuery(allowed) {
    return generateAuthenticationOptions({rpID:domain,userVerification:'required',timeout:deadline,allowCredentials:allowed})
  }
  // Returns the passkey together with the account only for a fully valid
  // response.
  async function checkSignIn(value,challenge,account=null) {
    const reply=signInResponse.safeParse(value).data
    if (!reply || !challenge) return null
    const {rows:[p]}=await pool.query(`SELECT p.kennung,p.schluessel,p.zaehler,k.id,k.uid,k.generation
      FROM mitte.passkey p JOIN mitte.konto k ON k.id=p.konto
      WHERE p.kennung=$1 AND k.aktiv AND ($2::integer IS NULL OR k.id=$2)`,[reply.id,account])
    if (!p) return null
    // Without a given account, the device itself must say which account the passkey belongs to.
    const detail=reply.response.userHandle
    if (detail?detail!==accountId(p.uid).toString('base64url'):account===null) return null
    const counter=Number(p.zaehler)
    try {
      const {verified,authenticationInfo:fresh}=await verifyAuthenticationResponse({response:reply,
        expectedChallenge:challenge,expectedOrigin:origin,expectedRPID:domain,requireUserVerification:true,
        credential:{id:p.kennung,publicKey:new Uint8Array(p.schluessel),counter:counter}})
      return verified && fresh.userVerified?{...p,zaehler: counter,neuerZaehler:fresh.newCounter}:null
    } catch { return null }
  }
  // Passkeys removed in the meantime or submitted twice fail here.
  async function use(db,p) {
    const r=await db.query(`UPDATE mitte.passkey SET zaehler=$3,benutzt=now()
      WHERE kennung=$1 AND konto=$2 AND zaehler=$4`,[p.kennung,p.id,p.neuerZaehler,p.zaehler])
    return r.rowCount===1
  }
  async function guarded(profile,work) {
    return transaction(pool,async db=>{
      const {rows:[k]}=await db.query('SELECT uid FROM mitte.konto WHERE id=$1 FOR UPDATE',[profile.id])
      await checkSession(db,profile)
      return work(db,k)
    })
  }
  const noteDown=(db,profile,action,number)=>
    db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',[profile.id,action,number])

  async function list(profile) {
    const {rows}=await pool.query(`SELECT nummer,name,synchron,erstellt,benutzt FROM mitte.passkey
      WHERE konto=$1 ORDER BY erstellt,nummer`,[profile.id])
    return rows
  }
  async function check(profile) {
    limit('passkey-abfrage'+profile.id,30)
    const allowed=await existing(pool,profile.id)
    assertThat(allowed.length,404)
    const options=await signInQuery(allowed)
    await remember(profile,'bestaetigen',options.challenge)
    return options
  }
  async function withPassword(profile,fields) {
    limit('login'+profile.mail,10)
    const {passwort: password,code}=fields
    if (typeof password!=='string' || password.length>256 || !/^[0-9]{6}$/.test(code)) return false
    const {rows:[k]}=await pool.query('SELECT id,uid,mail FROM mitte.konto WHERE id=$1 AND aktiv AND generation=$2 AND NOT EXISTS (SELECT 1 FROM mitte.rueckweg WHERE konto=$1 AND wechsel IS NOT NULL)',
      [profile.id,profile.generation])
    if (!k?.uid) return false
    try {
      const factor=await provider.anmelden(k,password)
      // Without a confirmed second factor, the password alone does not count as
      // confirmation.
      return !factor.uri && await factor.bestaetigen(code)
    } catch (e) {
      if (e.status===401) return false
      throw e
    }
  }
  async function confirm(profile,fields,rememberForPasskey=true) {
    if (fields?.passkey) {
      const p=await checkSignIn(fields.passkey,await redeem(profile,'bestaetigen'),profile.id)
      assertThat(p && await guarded(profile,db=>use(db,p)),403)
    } else assertThat(await withPassword(profile,fields??{}),403)
    if (rememberForPasskey) {
      const r=await pool.query(`UPDATE mitte.sitzung SET passkey_bis=$3,passkey_abfrage=NULL
        WHERE kennung=$1 AND konto=$2 AND bis>clock_timestamp()`,
      [profile.kennung,profile.id,new Date(Date.now()+deadline)])
      assertThat(r.rowCount,401)
    }
  }
  async function prepare(profile) {
    const until=await fresh(profile)
    const [{rows:[k]},previous]=await Promise.all([
      pool.query('SELECT uid FROM mitte.konto WHERE id=$1',[profile.id]),existing(pool,profile.id)])
    assertThat(previous.length<maxCount,409)
    const options=await generateRegistrationOptions({rpName:'MITTE',rpID:domain,
      supportedAlgorithmIDs:procedure,userID:new Uint8Array(accountId(k.uid)),userName:profile.mail,
      userDisplayName:profile.name||profile.mail,attestationType:'none',excludeCredentials:previous,timeout:deadline,
      authenticatorSelection:{residentKey:'required',userVerification:'required'}})
    await remember(profile,'einrichten',options.challenge)
    options.timeout=until-Date.now()
    assertThat(options.timeout>0,403)
    return options
  }
  async function setUp(profile,value) {
    await fresh(profile)
    const challenge=await redeem(profile,'einrichten')
    const reply=setupResponse.parse(value)
    assertThat(challenge)
    let added
    try {
      // Manufacturer attestations are not required. Verifying them could fetch external
      // addresses.
      const proof=decodeAttestationObject(isoBase64URL.toBuffer(reply.response.attestationObject))
      const kind=proof.get('fmt')
      assertThat(kind==='none' || (kind==='packed' && !proof.get('attStmt').get('x5c')))
      const result=await verifyRegistrationResponse({response:reply,expectedChallenge:challenge,
        expectedOrigin:origin,expectedRPID:domain,requireUserVerification:true,supportedAlgorithmIDs:procedure})
      if (result.verified) added=result.registrationInfo
    } catch {}
    assertThat(added?.userVerified)
    return guarded(profile,async db=>{
      assertThat((await existing(db,profile.id)).length<maxCount,409)
      const {rows:[p]}=await db.query(`INSERT INTO mitte.passkey(kennung,konto,schluessel,zaehler,wege,synchron,name)
        VALUES($1,$2,$3,$4,$5,$6,COALESCE((SELECT geraet FROM mitte.sitzung WHERE kennung=$7),'Passkey')) RETURNING nummer`,
      [added.credential.id,profile.id,Buffer.from(added.credential.publicKey),added.credential.counter,
        reply.response.transports,added.credentialDeviceType==='multiDevice',profile.kennung])
      await noteDown(db,profile,'passkey-eingerichtet',p.nummer)
      return p
    })
  }
  async function name(profile,number,name) {
    const fresh=label.parse(name)
    await guarded(profile,async db=>{
      const r=await db.query('UPDATE mitte.passkey SET name=$3 WHERE konto=$1 AND nummer=$2',[profile.id,number,fresh])
      assertThat(r.rowCount,404)
    })
  }
  async function remove(profile,number) {
    await fresh(profile)
    await guarded(profile,async db=>{
      const r=await db.query('DELETE FROM mitte.passkey WHERE konto=$1 AND nummer=$2',[profile.id,number])
      assertThat(r.rowCount,404)
      await noteDown(db,profile,'passkey-entfernt',number)
    })
  }
  return {signInQuery,checkSignIn,verwenden: use,liste: list,pruefung: check,bestaetigen: confirm,vorbereiten: prepare,einrichten: setUp,benennen: name,entfernen: remove}
}
