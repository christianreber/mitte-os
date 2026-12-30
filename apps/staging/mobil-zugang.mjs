import {createHash,randomBytes} from 'node:crypto'
import {z} from 'zod'
import {sitzungsdauer} from '../api/sitzung.mjs'
import {sitzungPruefen,transaktion} from './daten.mjs'
import {wirksam} from './einwilligung.mjs'
import {pruefe} from './regeln.mjs'
import {seite} from './zugang.mjs'

const neu=()=>randomBytes(32).toString('base64url')
const hash=wert=>createHash('sha256').update(wert).digest('base64url')
const token=z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const client_id=z.literal('mitte-ios')
const zugangsdauer=900
const code=z.strictObject({client_id,grant_type:z.literal('authorization_code'),redirect_uri:z.string(),
  code:token,code_verifier:z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/)})
const erneuerung=z.strictObject({client_id,grant_type:z.literal('refresh_token'),refresh_token:token})
const anfrage=z.strictObject({client_id,response_type:z.literal('code'),redirect_uri:z.string(),
  state:z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),code_challenge:token,code_challenge_method:z.literal('S256'),build:z.string()})
const wahl=z.strictObject({formular:token,aktion:z.enum(['erlauben','abbrechen'])})
const widerruf=z.strictObject({token})
const text=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')

function felder(parameter) {
  pruefe(new Set(parameter.keys()).size===parameter.size)
  return Object.fromEntries(parameter)
}

function schluessel() {
  return {access_token:neu(),refresh_token:neu(),expires_in:zugangsdauer,token_type:'Bearer'}
}

export function mobilZugang({pool,konto,ursprung,testbetrieb,minimum}) {
  const callback='/api/v1/auth/callback'
  const redirect=ursprung+callback
  const ruecksprung=(state,code)=>callback+'?'+new URLSearchParams({iss:ursprung,state,...(code?{code}:{error:'access_denied'})})

  // Vor dem Login enthält der Rückweg nur ein kurzlebiges Ticket. Browser und App
  // dürfen weder die Rücksprungadresse noch die Umgebung frei bestimmen.
  async function beginnen({url,ip,weiter,zulaessig,anmeldungMerken}) {
    konto.begrenzen('mobil-start:'+ip,90)
    const f=anfrage.parse(felder(url.searchParams))
    pruefe(f.redirect_uri===redirect)
    if (!zulaessig(f.build)) return
    const nummer=neu()
    // Nur ein frischer Browser darf die Freigabe mit dem Anmelden verbinden.
    // Eine bereits laufende Webanmeldung bleibt von diesem Einstieg unberührt.
    const anfang=anmeldungMerken?randomBytes(32).toString('hex'):null
    await pool.query('DELETE FROM mitte.mobil_freigabe WHERE bis<=now()')
    await pool.query(`INSERT INTO mitte.mobil_freigabe(anfrage,ursprung,nachweis,zustand,build,bis,formular)
      VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes',$6)`,
    [hash(nummer),ursprung,f.code_challenge,f.state,f.build,anfang?hash(anfang):null])
    if (anfang) anmeldungMerken(anfang)
    return weiter('/os/iphone/'+nummer)
  }

  // Ein weiter-Parameter allein ist keine Gerätefreigabe. Die Bindung gilt
  // nur bis zur Erteilung des ersten Codes oder zur separaten Bestätigung.
  async function anmeldeziel(ziel,anfang) {
    if (!/^[a-f0-9]{64}$/.test(anfang) || typeof ziel!=='string' || !/^\/os\/iphone\/[\w-]{43}$/.test(ziel)) return
    const anfrage=hash(ziel.slice('/os/iphone/'.length)),formular=hash(anfang)
    const {rows:[f]}=await pool.query(`SELECT nachweis,zustand,build FROM mitte.mobil_freigabe
      WHERE anfrage=$1 AND formular=$2 AND ursprung=$3 AND sitzung IS NULL AND code IS NULL AND bis>clock_timestamp()`,
    [anfrage,formular,ursprung])
    if (f && Number(f.build)>=minimum()) return {...f,ziel,anfrage,formular,ursprung}
  }

  // Im selben Vorgang wie die frische, geprüfte Browsersitzung. Bei einem
  // zwischenzeitlich geänderten Ticket entscheidet wieder die bisherige Seite.
  async function verbinden(db,f,sitzung) {
    if (f.ursprung!==ursprung || Number(f.build)<minimum()) return
    const code=neu()
    const r=await db.query(`UPDATE mitte.mobil_freigabe SET sitzung=$1,code=$2,formular=NULL,bis=clock_timestamp()+interval '90 seconds'
      WHERE anfrage=$3 AND formular=$4 AND ursprung=$5 AND nachweis=$6 AND zustand=$7 AND build=$8
        AND sitzung IS NULL AND code IS NULL AND bis>clock_timestamp()`,
    [sitzung,hash(code),f.anfrage,f.formular,ursprung,f.nachweis,f.zustand,f.build])
    if (r.rowCount===1) return ruecksprung(f.zustand,code)
  }

  async function anzeigen({pfad,keks,weiter,html,zulaessig}) {
    const nummer=pfad.slice('/os/iphone/'.length)
    pruefe(token.safeParse(nummer).success,404)
    const profil=await konto.sitzung(keks)
    if (!profil) return weiter('/anmelden?weiter='+encodeURIComponent(pfad))
    const formular=neu()
    const {rows:[f]}=await pool.query(`UPDATE mitte.mobil_freigabe SET sitzung=$1,formular=$2
      WHERE anfrage=$3 AND ursprung=$4 AND bis>now() AND code IS NULL AND (sitzung IS NULL OR sitzung=$1)
      RETURNING build`,[profil.kennung,hash(formular),hash(nummer),ursprung])
    pruefe(f,401)
    if (!zulaessig(f.build)) return
    return html(seite('Mit dem iPhone verbinden',`<p>Du bist als <strong>${text(profil.name)}</strong> angemeldet.</p>
      <p>Mit deiner Freigabe kann MITTE auf diesem iPhone Inhalte und private Nachrichten bei ${text(ursprung)} lesen und schreiben.</p>
      ${profil.eingewilligt?'':'<p>Für den Arbeitsbereich fehlt noch deine Einwilligung zur Verarbeitung deiner politischen Meinungen. Du kannst dein iPhone schon verbinden und die Einwilligung später in MITTE OS im Browser erteilen.</p>'}
      <p>Bestätige nur eine Anmeldung, die du selbst in der MITTE-App begonnen hast.
      Unter „Sicherheit“ kannst du das iPhone später abmelden.</p>
      <form method="post" action="/api/v1/auth/authorize">
      <input type="hidden" name="formular" value="${formular}">
      <button type="submit" class="weiter" name="aktion" value="erlauben">iPhone verbinden</button>
      <button type="submit" name="aktion" value="abbrechen">Abbrechen</button></form>`))
  }

  async function bestaetigen({req,headers,lesen,keks,weiter,zulaessig}) {
    pruefe(headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded',415)
    const profil=await konto.sitzung(keks)
    pruefe(profil,401)
    const f=wahl.parse(felder(new URLSearchParams(await lesen(req,1024))))
    const start=f.aktion==='erlauben'?neu():null
    const a=await transaktion(pool,async db=>{
      await sitzungPruefen(db,profil)
      const where='WHERE formular=$1 AND sitzung=$2 AND ursprung=$3 AND bis>now() RETURNING zustand,build'
      const werte=[hash(f.formular),profil.kennung,ursprung]
      const r=start
        ?await db.query(`UPDATE mitte.mobil_freigabe SET code=$4,formular=NULL,bis=now()+interval '90 seconds' ${where}`,
          [...werte,hash(start)])
        :await db.query('DELETE FROM mitte.mobil_freigabe '+where,werte)
      pruefe(r.rowCount===1,403)
      return r.rows[0]
    })
    if (!zulaessig(a.build)) return
    return weiter(ruecksprung(a.zustand,start))
  }

  async function einloesen(f,build) {
    pruefe(f.redirect_uri===redirect)
    return transaktion(pool,async db=>{
      // Einmalcode, Ursprung, PKCE und die bestätigende Sitzung müssen gemeinsam gelten.
      const {rows:[k]}=await db.query(`DELETE FROM mitte.mobil_freigabe f USING mitte.sitzung s,mitte.konto k
        WHERE f.code=$1 AND f.nachweis=$2 AND f.ursprung=$3 AND f.build=$4 AND f.bis>now()
          AND f.sitzung=s.kennung AND s.bis>now() AND k.id=s.konto AND k.aktiv
          AND (s.testbetrieb IS NULL OR s.testbetrieb=$5)
        RETURNING k.id,k.generation`,[hash(f.code),hash(f.code_verifier),ursprung,build,testbetrieb])
      pruefe(k,401)
      const antwort=schluessel()
      // Unabhängige Sitzung ohne auslieferbares Cookie. Ein Widerruf in der
      // bestehenden Web-Geräteliste löscht die App-Schlüssel über den Fremdschlüssel.
      const kennung='ios:'+neu()
      const r=await db.query(`INSERT INTO mitte.sitzung(kennung,konto,bis,geraet,aktiv_am,testbetrieb)
        SELECT $1,id,now()+$2*interval '1 second','MITTE für iPhone',now(),$3 FROM mitte.konto
        WHERE id=$4 AND generation=$5 AND aktiv FOR SHARE`,[kennung,sitzungsdauer,testbetrieb,k.id,k.generation])
      pruefe(r.rowCount,401)
      await db.query(`INSERT INTO mitte.mobil_geraet(sitzung,ursprung,generation,zugriff,erneuerung,gueltig)
        VALUES($1,$2,$3,$4,$5,now()+$6*interval '1 second')`,
      [kennung,ursprung,k.generation,hash(antwort.access_token),hash(antwort.refresh_token),zugangsdauer])
      return antwort
    })
  }

  const geraete=`FROM mitte.mobil_geraet g JOIN mitte.sitzung s ON s.kennung=g.sitzung
    JOIN mitte.konto k ON k.id=s.konto WHERE g.ursprung=$1 AND s.testbetrieb=$2
    AND k.aktiv AND k.generation=g.generation AND s.bis>clock_timestamp()`

  async function erneuern(f) {
    const alt=hash(f.refresh_token)
    return transaktion(pool,async db=>{
      const {rows:[g]}=await db.query(`SELECT g.sitzung ${geraete} AND g.erneuerung=$3 FOR UPDATE OF s,g`,
        [ursprung,testbetrieb,alt])
      if (!g) {
        // Ein erneut benutzter alter Schlüssel beendet nur die betroffene Gerätesitzung.
        // Der Widerruf muss vor der Fehlerantwort festgeschrieben werden.
        await db.query(`DELETE FROM mitte.sitzung s USING mitte.mobil_verbraucht v,mitte.mobil_geraet g
          WHERE v.wert=$1 AND v.sitzung=s.kennung AND g.sitzung=s.kennung AND g.ursprung=$2 AND s.testbetrieb=$3`,
        [alt,ursprung,testbetrieb])
        return null
      }
      const antwort=schluessel()
      await db.query('INSERT INTO mitte.mobil_verbraucht(wert,sitzung) VALUES($1,$2)',[alt,g.sitzung])
      await db.query(`UPDATE mitte.mobil_geraet SET zugriff=$2,erneuerung=$3,gueltig=now()+$4*interval '1 second'
        WHERE sitzung=$1`,[g.sitzung,hash(antwort.access_token),hash(antwort.refresh_token),zugangsdauer])
      await db.query(`UPDATE mitte.sitzung SET aktiv_am=now(), bis=now()+$2*interval '1 second' WHERE kennung=$1`,
        [g.sitzung,sitzungsdauer])
      return antwort
    })
  }

  async function tauschen(daten,build,ip) {
    konto.begrenzen('mobil-tausch:'+ip,240)
    const f=z.discriminatedUnion('grant_type',[code,erneuerung]).parse(daten)
    const antwort=f.grant_type==='authorization_code'?await einloesen(f,build):await erneuern(f)
    pruefe(antwort,401)
    return antwort
  }

  async function widerrufen(daten,ip) {
    konto.begrenzen('mobil-widerruf:'+ip,90)
    const wert=hash(widerruf.parse(daten).token)
    await pool.query(`DELETE FROM mitte.sitzung s USING mitte.mobil_geraet g
      WHERE s.kennung=g.sitzung AND g.ursprung=$1 AND s.testbetrieb=$2 AND
      (g.zugriff=$3 OR g.erneuerung=$3 OR EXISTS (
        SELECT 1 FROM mitte.mobil_verbraucht v WHERE v.sitzung=s.kennung AND v.wert=$3))`,[ursprung,testbetrieb,wert])
  }

  async function anmelden(auth) {
    const wert=/^Bearer ([\w-]{43})$/i.exec(auth||'')?.[1]
    pruefe(wert,401)
    const {rows:[konto]}=await pool.query(`SELECT k.id,k.name,k.mail,k.verwaltung,k.generation,
      k.teilnahme->'meinungen'->-1 AS entscheidung,
      COALESCE(k.persoenlich->>'stand','0') AS privat,(SELECT version FROM mitte.stand) AS version
      ${geraete} AND g.zugriff=$3 AND g.gueltig>clock_timestamp()`,[ursprung,testbetrieb,hash(wert)])
    pruefe(konto,401)
    const {entscheidung,...profil}=konto
    // Prüfsumme und Zugangsprüfung gehören nicht in die API-Antwort.
    Object.defineProperty(profil,'mobil',{value:{ursprung,testbetrieb,zugriff:hash(wert),eingewilligt:wirksam(entscheidung)}})
    return profil
  }

  async function liste(profil) {
    const {rows}=await pool.query(`SELECT s.nummer AS id,g.angelegt AS "createdAt",s.aktiv_am AS "lastSeen",
      g.zugriff=$4 AS current ${geraete} AND k.id=$3 ORDER BY s.aktiv_am DESC`,
    [ursprung,testbetrieb,profil.id,profil.mobil.zugriff])
    return {devices:rows}
  }

  async function entfernen(profil,nummer) {
    const r=await pool.query(`DELETE FROM mitte.sitzung s USING mitte.mobil_geraet g
      WHERE s.kennung=g.sitzung AND g.ursprung=$1 AND s.testbetrieb=$2 AND s.konto=$3 AND s.nummer=$4
        AND EXISTS (SELECT 1 ${geraete} AND k.id=$3 AND g.zugriff=$5 AND g.gueltig>now())`,
    [ursprung,testbetrieb,profil.id,z.uuid().parse(nummer),profil.mobil.zugriff])
    pruefe(r.rowCount===1,404)
  }

  return {beginnen,anmeldeziel,verbinden,anzeigen,bestaetigen,tauschen,widerrufen,anmelden,liste,entfernen}
}
