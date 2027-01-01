import { randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { transaktion, sitzungPruefen } from './daten.mjs'
import { anpassen } from '../api/persoenlich.mjs'
import { pruefe } from './regeln.mjs'
import { zugangPruefen } from './einwilligung.mjs'
import { freigabe, verwalten } from './mcp-freigabe.mjs'
import { seite } from './zugang.mjs'

const neu=()=>randomBytes(32).toString('base64url')
const hash=wert=>createHash('sha256').update(wert).digest('base64url')
// Aus demselben Schlüssel entsteht derselbe Nachfolger. Dafür braucht es zusätzlich das
// Geheimnis der Verbindung, ein abgefangener alter Schlüssel allein genügt nicht.
const ableiten=(v,art,alt)=>createHmac('sha256',v.geheimnis).update(art+':'+alt).digest('base64url')
const rechte=['mitte.lesen','mitte.schreiben','mitte.nachrichten','mitte.umfragen','mitte.releases','mitte.agenten','mitte.bewerbungen','offline_access']
const verfahren=['none','client_secret_post','client_secret_basic']
const uniq=(p)=>{
  pruefe(new Set(p.keys()).size===p.size)
  return Object.fromEntries(p)
}
function umfang(wert,erlaubt) {
  const liste=wert?wert.trim().split(/\s+/):erlaubt
  pruefe(liste.includes('mitte.lesen') && liste.every(r=>erlaubt.includes(r)))
  return [...new Set(liste)]
}

// Dynamisch angemeldete Programme sind nicht verifiziert. Die Freigabe zeigt
// deshalb die tatsächliche Rücksprungadresse, nie einen selbst gewählten Namen.
function zielGueltig(wert) {
  if (typeof wert!=='string' || wert.length>1024 || /[\s\\#]/.test(wert) || !URL.canParse(wert)) return false
  if (!/^https?:\/\/[^/]/.test(wert) || /\p{Cc}/u.test(wert)) return false
  const u=new URL(wert)
  if (['code','state','iss','error'].some(name=>u.searchParams.has(name))) return false
  return !u.username && !u.password && (u.protocol==='https:' ||
    (u.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)))
}

export const maschinenwege=new Set(['/mcp','/oauth/register','/oauth/token','/oauth/revoke',
  '/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-authorization-server'])

export function mcpZugang({pool,ursprung,konto,testbetrieb}) {
  const ressource=ursprung+'/mcp'
  const anfragen=new Map()
  let bereinigt=0
  async function bereinigen() {
    if (Date.now()-bereinigt<3600000) return
    await pool.query(`DELETE FROM mitte.mcp_verbindung v USING mitte.mcp_programm p
      WHERE p.id=v.programm AND p.ursprung=$1 AND v.bis<=now()`,[ursprung])
    await pool.query("DELETE FROM mitte.mcp_verbraucht WHERE zeit<now()-interval '90 days'")
    await pool.query(`DELETE FROM mitte.mcp_programm p WHERE ursprung=$1 AND zuletzt<now()-interval '90 days'
      AND NOT EXISTS (SELECT 1 FROM mitte.mcp_verbindung v WHERE v.programm=p.id)`,[ursprung])
    bereinigt=Date.now()
  }
  const metadaten={
    issuer:ursprung,authorization_endpoint:ursprung+'/oauth/authorize',token_endpoint:ursprung+'/oauth/token',
    registration_endpoint:ursprung+'/oauth/register',revocation_endpoint:ursprung+'/oauth/revoke',
    token_endpoint_auth_methods_supported:verfahren,revocation_endpoint_auth_methods_supported:verfahren,
    scopes_supported:rechte,grant_types_supported:['authorization_code','refresh_token'],response_types_supported:['code'],
    code_challenge_methods_supported:['S256'],authorization_response_iss_parameter_supported:true
  }
  const schutz={resource:ressource,authorization_servers:[ursprung],bearer_methods_supported:['header'],
    resource_name:'MITTE OS',scopes_supported:rechte}

  async function programm(f,auth) {
    let id=f.client_id,geheim=f.client_secret,art=geheim===undefined?'none':'client_secret_post'
    if (auth) {
      pruefe(/^Basic /i.test(auth) && !geheim)
      const daten=Buffer.from(auth.slice(6),'base64').toString().split(':')
      pruefe(daten.length===2 && (!id || id===daten[0]))
      id=daten[0]
      geheim=daten[1]
      art='client_secret_basic'
    }
    const {rows:[p]}=await pool.query('SELECT * FROM mitte.mcp_programm WHERE id=$1 AND ursprung=$2',[id,ursprung])
    pruefe(p && p.verfahren===art && (art==='none' || timingSafeEqual(Buffer.from(p.geheimnis),Buffer.from(hash(geheim)))),401)
    return p
  }

  async function eintragen(d) {
    const {redirect_uris:ziele,token_endpoint_auth_method:art='none'}=d
    pruefe(Array.isArray(ziele) && ziele.length>0 && ziele.length<=12 && ziele.every(zielGueltig))
    pruefe(verfahren.includes(art))
    const erlaubt=umfang(d.scope,rechte), id=neu(), geheim=art==='none'?null:neu()
    await bereinigen()
    await pool.query('INSERT INTO mitte.mcp_programm(id,ursprung,ziele,verfahren,geheimnis,umfang) VALUES ($1,$2,$3,$4,$5,$6)',
      [id,ursprung,ziele,art,geheim && hash(geheim),erlaubt])
    return {client_id:id,client_id_issued_at:Math.floor(Date.now()/1000),...geheim && {client_secret:geheim,client_secret_expires_at:0},
      redirect_uris:ziele,token_endpoint_auth_method:art,grant_types:metadaten.grant_types_supported,
      response_types:['code'],scope:erlaubt.join(' ')}
  }

  async function beginnen(f) {
    const {rows:[p]}=await pool.query('SELECT * FROM mitte.mcp_programm WHERE id=$1 AND ursprung=$2',[f.client_id,ursprung])
    pruefe(p && p.ziele.includes(f.redirect_uri) && f.response_type==='code')
    pruefe(f.code_challenge_method==='S256' && /^[a-zA-Z0-9_-]{43}$/.test(f.code_challenge||''))
    pruefe((f.resource===undefined || f.resource===ressource) && (f.state?.length||0)<=2048)
    await pool.query('UPDATE mitte.mcp_programm SET zuletzt=now() WHERE id=$1',[p.id])
    const nummer=neu()
    for (const [id,a] of anfragen) if (a.bis<=Date.now()) anfragen.delete(id)
    pruefe(anfragen.size<2000,429)
    anfragen.set(nummer,{nummer,programm:p.id,ziel:f.redirect_uri,umfang:umfang(f.scope,p.umfang),
      state:f.state,nachweis:f.code_challenge,bis:Date.now()+600000})
    return '/os/verbinden/'+nummer
  }

  async function bestaetigen(a,profil,f) {
    pruefe(a.kennung===profil.kennung && ['erlauben','abbrechen'].includes(f.aktion),403)
    anfragen.delete(a.nummer)
    const ziel=new URL(a.ziel)
    ziel.searchParams.set('iss',ursprung)
    if (a.state!==undefined) ziel.searchParams.set('state',a.state)
    if (f.aktion==='abbrechen') ziel.searchParams.set('error','access_denied')
    else {
      const wahl=a.umfang.filter(r=>r==='mitte.lesen' || r==='offline_access' || f[r.slice(6)]==='ja')
        .filter(r=>r!=='mitte.bewerbungen' || (!testbetrieb && profil.verwaltung))
        .filter(r=>!['mitte.releases','mitte.agenten'].includes(r) || (a.umfang.includes('mitte.schreiben') && f.schreiben==='ja'))
      const code=neu()
      await transaktion(pool,async db=>{
        const {rows:[k]}=await db.query('SELECT persoenlich FROM mitte.konto WHERE id=$1 FOR UPDATE',[profil.id])
        await sitzungPruefen(db,profil)
        await db.query(`INSERT INTO mitte.mcp_verbindung(programm,konto,generation,ziel,rechte,nachweis,code,bis)
          VALUES ($1,$2,$3,$4,$5,$6,$7,now()+interval '90 seconds')`,[a.programm,profil.id,profil.generation,a.ziel,wahl,a.nachweis,hash(code)])
        if (!testbetrieb && f.morgen==='ja') {
          const p=anpassen(k.persoenlich,{art:'mail',schalter:'morgen',aktiv:true})
          await db.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[p,profil.id])
        }
      })
      ziel.searchParams.set('code',code)
    }
    return ziel.href
  }

  // Alte Freigaben behalten die Zusage, dass Abmelden den Zugriff beendet.
  const sitzungsbindung=`LEFT JOIN mitte.sitzung s ON s.kennung=v.sitzung AND s.konto=v.konto`
  const sitzungAktiv=`(v.sitzung IS NULL OR (s.bis>now() AND COALESCE(s.testbetrieb,false)=$3))`

  async function tauschen(p,f) {
    pruefe(f.resource===undefined || f.resource===ressource)
    const start=f.grant_type==='authorization_code'
    pruefe(start || f.grant_type==='refresh_token')
    const wert=start?f.code:f.refresh_token
    pruefe(typeof wert==='string' && wert.length===43)
    const alt=hash(wert)
    return transaktion(pool,async db=>{
      const suchen=async bedingung=>(await db.query(`SELECT v.*,v.gueltig>now()+interval '59 minutes' AS gerade,
          floor(extract(epoch FROM v.gueltig-now()))::int AS rest
        FROM mitte.mcp_verbindung v JOIN mitte.konto k ON k.id=v.konto ${sitzungsbindung}
        WHERE v.programm=$1 AND ${bedingung} AND v.bis>now() AND ${sitzungAktiv}
        AND k.aktiv AND k.generation=v.generation FOR UPDATE OF v`,[p.id,alt,testbetrieb])).rows[0]
      // Die Erstausgabe ist zufällig und lässt sich mit dem Freigabecode nicht wiederholen.
      const antwort=(v,umfang,dauer)=>({access_token:start?neu():ableiten(v,'zugriff',wert),token_type:'Bearer',
        expires_in:dauer,refresh_token:start?neu():ableiten(v,'erneuerung',wert),scope:umfang.join(' ')})
      const v=await suchen(`v.${start?'code':'erneuerung'}=$2`)
      if (!v) {
        // Geht die Antwort verloren oder erneuern zwei Fenster gleichzeitig, gilt eine Minute
        // lang derselbe Nachfolger. Sobald dieser selbst erneuert wurde, endet die Nachsicht.
        const w=start?null:await suchen('v.id=(SELECT verbindung FROM mitte.mcp_verbraucht WHERE wert=$2)')
        if (w?.gerade && w.erneuerung===hash(ableiten(w,'erneuerung',wert))) {
          pruefe(umfang(f.scope,w.rechte).length===w.rechte.length)
          return antwort(w,w.rechte,w.rest)
        }
        // Ein bereits eingetauschter Schlüssel wurde erneut verwendet.
        await db.query(`DELETE FROM mitte.mcp_verbindung WHERE programm=$1 AND id IN
          (SELECT verbindung FROM mitte.mcp_verbraucht WHERE wert=$2)`,[p.id,alt])
        return null
      }
      if (start) {
        pruefe(f.redirect_uri===v.ziel && /^[A-Za-z0-9._~-]{43,128}$/.test(f.code_verifier||'') &&
          hash(f.code_verifier)===v.nachweis)
      }
      const aktiv=start?v.rechte:umfang(f.scope,v.rechte)
      const ergebnis=antwort(v,aktiv,3600)
      await db.query('INSERT INTO mitte.mcp_verbraucht(wert,verbindung) VALUES ($1,$2)',[alt,v.id])
      // Nur neu bestätigte Kontofreigaben erhalten bei jeder Erneuerung wieder 90 × 24 Stunden.
      await db.query(`UPDATE mitte.mcp_verbindung SET code=NULL,nachweis=NULL,zugriff=$2,erneuerung=$3,
        rechte=$4,gueltig=now()+interval '1 hour',bis=CASE
          WHEN sitzung IS NULL THEN now()+interval '2160 hours'
          WHEN code IS NOT NULL THEN now()+interval '31 days' ELSE bis END
        WHERE id=$1`,[v.id,hash(ergebnis.access_token),hash(ergebnis.refresh_token),aktiv])
      await db.query('UPDATE mitte.mcp_programm SET zuletzt=now() WHERE id=$1',[p.id])
      return ergebnis
    })
  }

  async function betreten(auth) {
    const token=/^Bearer ([\w-]{43})$/i.exec(auth||'')?.[1]
    if (!token) return
    const {rows:[v]}=await pool.query(`SELECT v.rechte,v.ziel,v.id AS freigabe,k.id,k.name,k.mail,k.verwaltung,k.generation,v.sitzung AS kennung
      FROM mitte.mcp_verbindung v JOIN mitte.mcp_programm p ON p.id=v.programm
      JOIN mitte.konto k ON k.id=v.konto ${sitzungsbindung}
      WHERE v.zugriff=$1 AND p.ursprung=$2 AND ${sitzungAktiv}
      AND k.aktiv AND k.generation=v.generation AND v.gueltig>now() AND v.bis>now()`,[hash(token),ursprung,testbetrieb])
    return v
  }

  async function bearbeiten({req,res,url,profil,lesen,weiter,html,mcp}) {
    const pfad=url.pathname, get=req.method==='GET'
    if (pfad.startsWith('/oauth/') && !maschinenwege.has(pfad)) {
      pruefe(get?pfad==='/oauth/authorize':['/oauth/freigabe','/oauth/trennen'].includes(pfad),405)
    }
    const json=(daten,status=200)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(daten))
    }
    // Die Formulare benötigen bei der Bestätigung den eigenen Origin-Header.
    res.setHeader('Referrer-Policy',pfad.startsWith('/os/')?'same-origin':'no-referrer')
    if (pfad.startsWith('/.well-known/')) return get?json(pfad.endsWith('authorization-server')?metadaten:schutz):json({},405)
    if (pfad==='/mcp') {
      const v=await betreten(req.headers.authorization)
      if (!v) {
        res.setHeader('WWW-Authenticate',`Bearer resource_metadata="${ursprung}/.well-known/oauth-protected-resource/mcp"`)
        return json({error:'invalid_token'},401)
      }
      if (req.method!=='POST') {
        res.setHeader('Allow','POST')
        return json({},405)
      }
      konto.begrenzen('mcp:'+v.id,600)
      // Erst authentifizieren. Während des Einlesens kann das Mitglied widerrufen.
      const inhalt=await lesen(req,1024*1024)
      try {
        await zugangPruefen(pool,v)
      } catch (e) {
        if (e.status!==412) throw e
        return json({error:'consent_required',error_description:'Bitte entscheide über die Einwilligung direkt in MITTE OS.'},412)
      }
      return mcp(v,ursprung,inhalt)
    }
    if (pfad==='/oauth/authorize' && get) {
      konto.begrenzen('mcp-beginn',600)
      return weiter(await beginnen(uniq(url.searchParams)))
    }
    if (maschinenwege.has(pfad)) {
      if (req.method!=='POST') return json({},405)
      const art=req.headers['content-type']?.split(';')[0]
      const neu=pfad==='/oauth/register'
      konto.begrenzen(neu?'mcp-registrieren':'mcp-token',neu?180:1800)
      let fehler='invalid_request'
      try {
        pruefe(art===(neu?'application/json':'application/x-www-form-urlencoded'))
        const daten=await lesen(req,16384)
        if (neu) return json(await eintragen(JSON.parse(daten)),201)
        const f=uniq(new URLSearchParams(daten))
        fehler='invalid_client'
        const p=await programm(f,req.headers.authorization)
        if (pfad==='/oauth/revoke') {
          // Auch nach einer verlorenen Antwort kann die App die Verbindung noch trennen.
          if (f.token) await pool.query(`DELETE FROM mitte.mcp_verbindung WHERE programm=$1 AND
            (zugriff=$2 OR erneuerung=$2 OR id IN (SELECT verbindung FROM mitte.mcp_verbraucht WHERE wert=$2))`,
            [p.id,hash(f.token)])
          return json({})
        }
        fehler='invalid_grant'
        const token=await tauschen(p,f)
        return token?json(token):json({error:fehler},400)
      } catch(e) {
        if (e.code || e.status===413) throw e
        return json({error:fehler},e.status===401?401:400)
      }
    }
    const verwaltung=pfad==='/os/verbindungen'
    if (get && !profil) return weiter('/anmelden?weiter='+encodeURIComponent(pfad))
    pruefe(profil,401)
    if (verwaltung && get) {
      const {rows}=await pool.query(`SELECT v.id,v.ziel,v.rechte,least(v.bis,s.bis) AS bis,
        v.sitzung IS NOT NULL AS gebunden FROM mitte.mcp_verbindung v
        JOIN mitte.mcp_programm p ON p.id=v.programm ${sitzungsbindung}
        WHERE v.konto=$1 AND v.generation=$4 AND p.ursprung=$2 AND v.bis>now() AND v.code IS NULL
        AND ${sitzungAktiv} ORDER BY v.erstellt DESC`,[profil.id,ursprung,testbetrieb,profil.generation])
      return html(verwalten(rows,ursprung,profil.id))
    }
    if (!get) pruefe(req.method==='POST' && req.headers['content-type']?.split(';')[0]==='application/x-www-form-urlencoded')
    const f=get?{}:uniq(new URLSearchParams(await lesen(req,4096)))
    if (pfad==='/oauth/trennen' && !get) {
      pruefe(/^[0-9a-f-]{36}$/.test(f.id))
      await pool.query(`DELETE FROM mitte.mcp_verbindung v USING mitte.mcp_programm p
        WHERE v.konto=$1 AND p.id=v.programm AND p.ursprung=$2 AND v.id::text=$3`,[profil.id,ursprung,f.id])
      return weiter('/os/verbindungen')
    }
    const a=anfragen.get(get?pfad.split('/').at(-1):f.nummer)
    if (!a || a.bis<=Date.now()) return html(seite('Freigabe abgelaufen','<p>Starte die Verbindung in deiner KI-App erneut.</p>'),400)
    if (!get) {
      pruefe(pfad==='/oauth/freigabe')
      return weiter(await bestaetigen(a,profil,f))
    }
    pruefe(!a.kennung || a.kennung===profil.kennung,403)
    a.kennung=profil.kennung
    const {rows:[k]}=await pool.query("SELECT persoenlich->'mail' AS mail FROM mitte.konto WHERE id=$1",[profil.id])
    // Nach dem POST darf nur die angezeigte App die Antwort erhalten.
    const csp=res.getHeader('Content-Security-Policy')
    res.setHeader('Content-Security-Policy',csp.replace("form-action 'self'","form-action 'self' "+new URL(a.ziel).origin))
    return html(freigabe(a,profil,k.mail,testbetrieb))
  }
  return bearbeiten
}
