import { onSignIn, revision, participationFields } from './participation.mjs'
import { effective } from './consent.mjs'
import { waitTimes } from './rate-limit.mjs'
import { invitation } from '../api/invitation.mjs'
import { codeMail } from '../api/account-mails.mjs'
import { profileFields, checkProfile } from '../api/profile.mjs'
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import QRCode from 'qrcode'
import { z } from 'zod'
import { checkSession, transaction } from './data.mjs'
import { sender, acceptLink, checkLinkCode, sendLinkCode } from './invitation-link.mjs'
import { returnPaths } from './return-path.mjs'
import { passkeyAdministration } from './passkeys.mjs'
import { adapterNames, botsReady, endBotSessions, notBot, registerBot } from './bots.mjs'
import { assertThat } from './rules.mjs'
import { device, sessionDuration } from '../api/session.mjs'

const identifier=()=>randomBytes(32).toString('hex')
const hash=value=>createHash('sha256').update(value).digest('hex')
const text=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const address=z.string().trim().toLowerCase().max(254).pipe(z.email())
const name=z.string().trim().min(2).max(48).regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'-]+$/u)
// Posts of deleted accounts carry this name. Nobody should be able to sign up with it.
export const former='Ehemaliges Mitglied'
const password=z.string().min(12).max(256)
const mailField=(mail='',fixed=false,login=false)=>`<label for="username">E-Mail-Adresse</label>
  <input id="username" name="mail" type="email" autocomplete="username${login?' webauthn':''}" data-grenze="254" value="${text(mail)}" ${fixed?'readonly':'required'}>`
const passwordField=fresh=>{
  const kind=fresh?'new-password':'current-password'
  return `<label for="${kind}">${fresh?'Neues Passwort':'Passwort'}</label>
    <input id="${kind}" name="passwort" type="password" minlength="12" data-grenze="256" autocomplete="${kind}"
      ${fresh?'passwordrules="minlength: 12; maxlength: 256;" placeholder="Mindestens 12 Zeichen"':''} required>`
}
const error=statusMessage=>statusMessage?`<p id="fehler" role="alert">${text(statusMessage)}</p>`:''
const codeField=(title,statusMessage)=>`<label for="einmalcode">${title}</label>
  <input id="einmalcode" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" data-grenze="6"
    autocomplete="one-time-code" data-1p-ignore required autofocus${statusMessage?' aria-invalid="true" aria-describedby="fehler"':''}>
  ${error(statusMessage)}`
const form=(target,content,button,withImage=false,iphone='')=>`<form method="post" action="${target}"${target==='/anmelden'?' id="anmeldung"':''}${withImage?' enctype="multipart/form-data"':''}>${content}<button type="submit" class="weiter"${iphone?` name="iphone" value="${text(iphone)}"`:''}>${button}</button></form>`
const concealed=(name,value)=>`<input type="hidden" name="${name}" value="${text(value)}">`
const next=route=>/^\/os\/[a-zA-Z0-9%_/-]*(?:\?[\w=&%/-]*)?$/.test(route)?route:'/os/'
const signIn='<p class="wechsel"><a href="/anmelden">Zur Anmeldung</a></p>'

function deviceNotice(iphone) {
  return `<p>Du meldest dich in der MITTE-App für iPhone an. Sie kann dann Inhalte und private Nachrichten
    bei ${text(iphone.ursprung)} lesen und schreiben. Fahre nur fort, wenn du die App selbst geöffnet hast.</p>`
}
// The script shows the button only in browsers that support passkeys.
const passkeyButton=iphone=>`<button type="button" id="passkey-anmelden" class="knopf" hidden${iphone?' data-iphone="ja"':''}>
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="9" cy="7" r="4"/><path d="M2 20v-1a7 7 0 0 1 10-6.3"/><circle cx="18" cy="12" r="3.5"/><path d="M18 15.5V22m0-3h2"/>
  </svg>Mit Passkey anmelden</button>
  <div class="alternative">oder</div><script defer src="/os/passkey.js"></script>`
function logIn(target,mail='',statusMessage='',notice='',iphone) {
  return page('Anmelden',error(statusMessage)+(notice?`<p role="status">${text(notice)}</p>`:'')+
    (iphone?deviceNotice(iphone):'')+passkeyButton(iphone)+form('/anmelden',concealed('weiter',next(target))+mailField(mail,false,!iphone)+passwordField(false),'Weiter')+
    '<p class="wechsel"><a href="/registrieren">Für das Kernteam bewerben</a> · <a href="/passwort">Passwort vergessen?</a></p>')
}

// The stored confirmations still distinguish between registration and password change.
const purposeFor=path=>path==='/einladung'?'registrieren':'passwort'

const passwordNotice='<p>Nach der Passwortänderung bist du auf allen Geräten abgemeldet. Alle Passkeys für MITTE werden ungültig. Du brauchst dann den Code deiner Authenticator-App.</p>'

function request(path,statusMessage='',link='',from='') {
  const notice=link?`<p><strong>${text(from)}</strong> lädt dich zu MITTE OS ein. Bestätige deine E-Mail-Adresse, um mitzumachen.</p>
    <p>Die einladende Person und die Verwaltung sehen, dass du beigetreten bist. Nur die Verwaltung sieht deine E-Mail-Adresse.</p>`:
    path==='/passwort'?passwordNotice:'<p>Du brauchst eine freigegebene E-Mail-Adresse.</p>'
  return page(path==='/einladung'?'Einladung annehmen':'Passwort zurücksetzen',
    error(statusMessage)+notice+form(path,(link?concealed('link',link):'')+mailField(),'Code anfordern')+signIn+
    (path==='/einladung' && !link?'<script defer src="/os/invitation.js"></script>':''))
}

function mailCode(path,mail,statusMessage='',notice='',link='') {
  const field=concealed('mail',mail)+(link?concealed('link',link):'')
  const receiver=link?`Wenn du noch kein Konto hast, schicken wir einen sechsstelligen Code an <strong>${text(mail)}</strong>.`:
    `Gib den sechsstelligen Code für <strong>${text(mail)}</strong> ein.`
  return page('E-Mail bestätigen',`<p>${receiver} Er gilt zehn Minuten.</p>`+
    form(path,field+codeField('Code aus der E-Mail',statusMessage),'Weiter')+
    (notice?`<p class="wechsel" role="status">${text(notice)}</p>`:'')+
    `<form class="wechsel" method="post" action="${path}">${field}
      <button type="submit" name="erneut" value="ja">Neuen Code anfordern</button> · ${link?
        '<button type="submit" name="wechsel" value="ja">Adresse ändern</button>':'<a href="'+path+'">Adresse ändern</a>'}</form>`+
    signIn)
}

function credentials(path,mail,fields={},statusMessage='') {
  const fresh=path==='/einladung'
  const displayName=fresh?`<label for="anzeigename">Anzeigename</label>
    <input id="anzeigename" name="name" autocomplete="nickname" data-1p-ignore value="${text(fields.name||'')}" minlength="2" data-grenze="48" required>`:''
  return page(fresh?'Konto erstellen':'Neues Passwort wählen',error(statusMessage)+(fresh?'':passwordNotice)+
    form(path+'/abschliessen',displayName+(fresh?profileFields(fields,text):'')+mailField(mail,true)+passwordField(true)+(fresh?participationFields():''),fresh?'Konto erstellen':'Passwort ändern',fresh)+signIn)
}

function help(statusMessage='') {
  return page('Zugang wiederherstellen',error(statusMessage)+
    '<p>Gib einen deiner Wiederherstellungscodes oder den Freigabecode aus der E-Mail ein. Damit ersetzt du die bisherige App. Alle Sitzungen enden. Nach dem Wechsel sind alte Passkeys und Ersatzcodes ungültig.</p>'+
    form('/zweiter-faktor','<label for="ersatz">Wiederherstellungscode</label><input id="ersatz" name="ersatz" autocomplete="one-time-code" data-1p-ignore required>','Neue App einrichten')+
    '<p>Kein Code zur Hand? Du kannst die Verwaltung um eine persönliche Prüfung bitten. Teile niemals Passwörter oder Codes.</p>'+
    form('/zweiter-faktor',concealed('hilfe','ja'),'Prüfung anfragen')+signIn)
}

async function appcode(v,statusMessage='',testMode=false) {
  const key=v.faktor.uri?new URL(v.faktor.uri).searchParams.get('secret'):null
  const manual=key?`<details class="einrichtung"><summary>Auf diesem Gerät einrichten</summary>
    <p>Lege in deiner Authenticator-App einen zeitbasierten Eintrag für MITTE an. Gib dort diesen Schlüssel ein und halte ihn geheim.</p>
    <code>${text(key)}</code></details>`:''
  const image=v.faktor.uri?`<p>Scanne den QR-Code einmal mit deiner Authenticator-App.</p>
    <img class="qr" width="220" height="220" alt="QR-Code zum Einrichten der App" src="${await QRCode.toDataURL(v.faktor.uri,{width:440})}">`:''
  const iphone=!v.tausch && v.iphone
  if (iphone) v.freigabe=identifier()
  return page(v.tausch?'Neue App bestätigen':'Zweiter Faktor',image+manual+
    (iphone?`<p>Anmeldung als <strong>${text(v.k.mail)}</strong></p>`+deviceNotice(iphone):'')+
    form('/zweiter-faktor',codeField('Code aus der App',statusMessage),
      v.tausch?'App aktivieren':'Anmelden',false,v.freigabe)+
    (v.tausch||key?'':testMode?'<a href="https://mitte.de/anmelden">Zugang auf mitte.de wiederherstellen</a>':'<p class="wechsel"><a href="/zweiter-faktor?hilfe=1">Kein Zugriff auf die App?</a></p>')+signIn)
}

export function page(title,content,account) {
  const online=Number.isSafeInteger(account) && account>0
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title} · MITTE</title><link rel="icon" href="/os/media/favicon.png"><link rel="stylesheet" href="/konto.css"><script defer src="/os/inputs.js"></script>
    ${online?'<script defer src="/os/presence.js"></script>':''}</head>
    <body class="zugang"${online?` data-konto="${account}"`:''}><header><a class="marke" href="/"><img src="/os/media/logo.webp" alt="">Mitte</a></header>
    <main><h1>${title}</h1>${content}<small>MITTE OS · Interne Testphase</small></main></body></html>`
}

export async function lock(db,id,active) {
  assertThat((await db.query('UPDATE mitte.konto SET aktiv=$2,generation=generation+1 WHERE id=$1 RETURNING id',[id,active])).rowCount)
  await db.query('DELETE FROM mitte.sitzung WHERE konto=$1',[id])
  await db.query('DELETE FROM mitte.mcp_verbindung WHERE konto=$1',[id])
  await db.query('DELETE FROM mitte.einmal WHERE konto=$1',[id])
  // After a block or password change, only password and second factor still
  // apply.
  await db.query('DELETE FROM mitte.passkey WHERE konto=$1',[id])
  await db.query('UPDATE mitte.rueckweg SET antrag=NULL,erste=NULL,freigabe=NULL,bis=NULL WHERE konto=$1',[id])
  if (!active) await db.query("UPDATE mitte.rueckweg SET codes='{}' WHERE konto=$1",[id])
  if (!active) await db.query('DELETE FROM mitte.einladungslink WHERE konto=$1',[id])
  if (!active) await db.query("UPDATE mitte.hinweis SET status='gesperrt' WHERE konto=$1 AND status='offen'",[id])
}

export function access(pool,provider,delivery,origin,storage,testMode=false,webauthn={ursprung: origin,domain:new URL(origin).hostname},bots) {
  const isOpen=new Map()
  function webSignInRunning(preliminary) {
    const v=isOpen.get(preliminary)
    return v?.bis>Date.now() && !v.iphone
  }
  const attempts=new Map()
  const attempt=waitTimes()
  function limit(key,maximum) {
    const now=Date.now()
    for (const list of [isOpen,attempts]) for (const [k,v] of list) if (now>=v.bis) list.delete(k)
    const v=attempts.get(key)??{n:0,bis:now+600000}
    assertThat(attempts.size<10000 && ++v.n<=maximum,429)
    attempts.set(key,v)
  }
  const passkeys=passkeyAdministration(pool,provider,webauthn,limit)
  const helperService=returnPaths(pool,provider,delivery,origin,passkeys,limit)
  function rememberSwap(v) {
    const nr=identifier()
    isOpen.set(nr,{...v,bis:Date.now()+300000,versuche:0})
    return nr
  }
  async function session(value) {
    if (!value) return null
    const {rows}=await pool.query(`SELECT k.id,k.name,k.mail,k.verwaltung,k.generation,s.kennung,
      k.teilnahme->'meinungen'->-1 AS entscheidung,
      COALESCE(k.persoenlich->>'stand','0') AS privat,
      (SELECT version FROM mitte.stand) AS version FROM mitte.sitzung s
      JOIN mitte.konto k ON k.id=s.konto WHERE s.kennung=$1 AND s.bis>now() AND k.aktiv AND ${notBot('k.')}
      AND (s.testbetrieb IS NULL OR s.testbetrieb=$2)`,[hash(value),testMode])
    if (!rows[0]) return
    const {entscheidung: decision,...profile}=rows[0]
    return {...profile,eingewilligt:effective(decision)}
  }
  async function extend(value,profile,browser) {
    if (!/^[a-f0-9]{64}$/.test(value) || !/^[1-9]\d{0,9}$/.test(profile)) return false
    // Expired or revoked sessions are never recreated.
    const r=await pool.query(`UPDATE mitte.sitzung s
      SET bis=GREATEST(s.bis,now()+$3 * interval '1 second'),
        geraet=$4,aktiv_am=now(),testbetrieb=$5
      FROM mitte.konto k WHERE k.id=s.konto AND k.aktiv AND s.kennung=$1
        AND k.id::text=$2 AND s.bis>now() AND (s.testbetrieb IS NULL OR s.testbetrieb=$5)`,
      [hash(value),profile,sessionDuration,device(browser),testMode])
    return r.rowCount===1
  }
  async function sessions(profile) {
    // Earlier sign-ins without a mapping can only be managed on the main site
    // until their next use. One's own session always appears first.
    const {rows}=await pool.query(`SELECT nummer,geraet,aktiv_am AS aktiv,kennung=$2 AS aktuell
      FROM mitte.sitzung WHERE konto=$1 AND bis>now()
        AND (kennung=$2 OR COALESCE(testbetrieb,false)=$3)
      ORDER BY aktuell DESC, aktiv_am DESC NULLS LAST`,[profile.id,profile.kennung,testMode])
    return rows
  }
  async function finish(profile,number) {
    const r=await pool.query(`DELETE FROM mitte.sitzung
      WHERE konto=$1 AND kennung<>$2 AND COALESCE(testbetrieb,false)=$3
        AND nummer=$4 AND bis>now()
        AND EXISTS (SELECT 1 FROM mitte.sitzung WHERE konto=$1 AND kennung=$2 AND bis>now())`,
      [profile.id,profile.kennung,testMode,number])
    assertThat(r.rowCount===1,404)
  }
  async function sendCode(mail,purpose,link) {
    const code=String(randomInt(100000,1000000))
    const send=()=>{
      const letter=codeMail(origin,purpose,code)
      return delivery.senden(mail,letter.titel,letter.text,letter.html)
    }
    if (link) return sendLinkCode(pool,link,mail,hash(mail+link+code),send)
    const {rows}=await pool.query(`INSERT INTO mitte.einmal(konto,zweck,wert,bis)
      SELECT id,$2,$3,now()+interval '10 minutes' FROM mitte.konto
      WHERE aktiv AND mail=$1 AND ${notBot()} AND (uid IS NULL)=($2='registrieren')
      ON CONFLICT(konto) DO UPDATE SET zweck=$2,wert=$3,bis=excluded.bis,versuche=0
      WHERE mitte.einmal.bis<now()+interval '9 minutes' RETURNING konto`,
      [mail,purpose,hash(mail+purpose+code)])
    if (rows.length && delivery.erlaubt(mail)) await send()
  }
  async function checkCode(mail,purpose,code,link) {
    if (!/^[0-9]{6}$/.test(code)) return null
    return transaction(pool,async db=>{
      const proof=identifier()
      if (link) return await checkLinkCode(db,link,mail,hash(mail+link+code),hash(proof))?proof:null
      // A wrong code counts too. The valid one is consumed in the same step.
      const {rows}=await db.query(`UPDATE mitte.einmal e SET versuche=versuche+1
        FROM mitte.konto k WHERE k.id=e.konto AND k.mail=$1 AND k.aktiv AND e.zweck=$2
        AND e.bis>now() AND e.versuche<5 RETURNING e.konto,e.wert=$3 AS passt`,[mail,purpose,hash(mail+purpose+code)])
      if (!rows[0]?.passt) return null
      await db.query(`UPDATE mitte.einmal SET zweck=$2,wert=$3,bis=now()+interval '10 minutes'
        WHERE konto=$1`,[rows[0].konto,purpose+'-geprueft',hash(proof)])
      return proof
    })
  }
  async function beginSignIn(mail,pw,target,iphone) {
    limit('login'+mail,10)
    assertThat(password.safeParse(pw).success,401)
    const {k,faktor: factor}=await transaction(pool,async db=>{
      // While the app is being replaced, no second operation may start an initial setup.
      const {rows:[k]}=await db.query('SELECT id,uid,mail,generation FROM mitte.konto WHERE mail=$1 AND aktiv AND '+notBot()+' FOR UPDATE',[mail])
      assertThat(k?.uid,401)
      k.wechsel=(await db.query('SELECT wechsel FROM mitte.rueckweg WHERE konto=$1',[k.id])).rows[0]?.wechsel
      if (k.wechsel) assertThat(!testMode,403)
      return {k,faktor:await provider.anmelden(k,pw)}
    })
    const nr=identifier()
    isOpen.set(nr,{k,faktor: factor,iphone,weiter:next(target),bis:Date.now()+300000,versuche:0})
    return {ziel:'/zweiter-faktor',vorstufe:nr}
  }
  async function beginPasskey(ip,iphone,start) {
    limit('passkey'+ip,90)
    const options=await passkeys.signInQuery()
    const nr=identifier()
    isOpen.set(nr,{challenge:options.challenge,bis:Date.now()+300000,iphone,anfang:iphone?start:null})
    return {optionen: options,vorstufe:nr}
  }
  async function completePasskey(preliminary,fields,cookie,browser,mobile,start) {
    // Every challenge is valid for only one attempt, even if it fails.
    const v=isOpen.get(preliminary)
    isOpen.delete(preliminary)
    let reply
    try { reply=JSON.parse(fields.passkey) } catch {}
    const p=v?.bis>Date.now()?await passkeys.checkSignIn(reply,v.challenge):null
    const iphone=v?.iphone && v.anfang===start && v.iphone.ziel===fields.weiter && fields.iphone==='verbinden'?v.iphone:null
    if (v?.iphone || fields.iphone!==undefined || fields.weiter?.startsWith('/os/iphone/')) assertThat(iphone,401)
    const session=p && await createSession(p,cookie,browser,{ziel:next(fields.weiter),mobil: mobile,iphone,nachweis:db=>passkeys.verwenden(db,p)})
    if (session) return session
    return {status:401,passkeyErledigt:true,html:logIn(fields.weiter,'',
      'Die Anmeldung mit Passkey hat nicht geklappt. Versuche es erneut oder melde dich mit Passwort und Code an.',
      '',await mobile?.anmeldeziel(fields.weiter,start))}
  }
  async function createSession(k,cookie,browser,{ziel: target,mobil: mobile,iphone,nachweis: proof=()=>true}) {
    const token=identifier()
    // An existing web session stays with the previous person. In this
    // case, a short-lived proof without a cookie is enough for the
    // redirect.
    const separated=!!(iphone && cookie)
    return transaction(pool,async db=>{
      const r=await db.query('SELECT 1 FROM mitte.konto WHERE id=$1 AND aktiv AND generation=$2 AND '+notBot()+' FOR UPDATE',[k.id,k.generation])
      if (!r.rowCount || !await proof(db)) return null
      await db.query('DELETE FROM mitte.sitzung WHERE bis<=now() OR (kennung=$1 AND (testbetrieb IS NULL OR testbetrieb=$2))',[separated?null:hash(cookie),testMode])
      await db.query(`INSERT INTO mitte.sitzung(kennung,konto,bis,geraet,aktiv_am,testbetrieb)
        VALUES($1,$2,now()+$3 * interval '1 second',$4,now(),$5)`,[hash(token),k.id,separated?90:sessionDuration,device(browser),testMode])
      if (iphone) {
        assertThat(mobile && iphone.ziel===target,401)
        target=await mobile.verbinden(db,iphone,hash(token))
      }
      return {ziel: target,keks:separated?undefined:token,vorstufe:'',passkeyErledigt:true}
    })
  }
  async function complete(path,fields,proof) {
    const fresh=path==='/einladung'
    const purpose=purposeFor(path)+'-geprueft'
    const expiry=()=>({status:401,html:request(path,fresh?
      'Die Bestätigung ist abgelaufen oder ungültig. Öffne deinen aktuellen Einladungslink erneut oder fordere für eine freigegebene Adresse einen neuen Code an.':
      'Die Bestätigung ist abgelaufen. Fordere einen neuen Code an.')})
    if (!proof) return expiry()
    const {rows}=await pool.query(`SELECT k.mail,NULL::integer AS einlader FROM mitte.konto k JOIN mitte.einmal e ON e.konto=k.id
      WHERE k.aktiv AND e.zweck=$1 AND e.wert=$2 AND e.bis>now()
      UNION ALL SELECT mail,einlader FROM mitte.linkcode WHERE $1='registrieren-geprueft'
      AND geprueft AND wert=$2 AND bis>now()`,[purpose,hash(proof)])
    const mail=rows[0]?.mail
    const inviter=rows[0]?.einlader
    if (!mail || (fields && mail!==fields.mail)) return expiry()
    if (!fields) return credentials(path,mail)
    const display=fresh?name.safeParse(fields.name):null
    const pw=password.safeParse(fields.passwort)
    const again=(status,statusMessage)=>({status,html:credentials(path,mail,fields,statusMessage)})
    if (fresh && fields.regeln!==revision) return again(400,'Bitte lies und bestätige die aktuellen Teilnahmeregeln.')
    if (fresh && fields.meinungen!==revision) return again(400,'Für den Arbeitsbereich ist deine ausdrückliche Einwilligung erforderlich.')
    if (fresh && !display.success) return again(400,'Wähle einen Anzeigenamen mit 2 bis 48 Zeichen. Beginne mit einem Buchstaben oder einer Zahl.')
    if (fresh && display.data.toLowerCase().startsWith(former.toLowerCase())) return again(409,'Dieser Anzeigename ist reserviert. Wähle einen anderen.')
    if (!pw.success) return again(400,'Dein Passwort muss 12 bis 256 Zeichen lang sein.')
    const profile=fresh?await checkProfile(fields):null
    if (profile?.fehler) return again(400,profile.fehler)
    if (provider.bekanntesPasswort) {
      try {
        if (await provider.bekanntesPasswort(pw.data)) return again(400,'Dieses Passwort ist aus einem Datenleck bekannt. Bitte wähle ein anderes.')
      } catch {
        return again(503,'Die Passwortprüfung ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.')
      }
    }
    const photo=fresh?{id:identifier().slice(0,16),pfad:identifier(),format:'image/jpeg',puffer:profile.puffer}:null
    let uploaded=false
    try {
      const ok=await transaction(pool,async db=>{
        const k=inviter?await acceptLink(db,mail,inviter,hash(proof)):
          (await db.query('SELECT id,uid FROM mitte.konto WHERE mail=$1 AND aktiv FOR UPDATE',[mail])).rows[0]
        if (!k || Boolean(k.uid)===fresh) return false
        // Only this browser may use the confirmed address once for this purpose.
        if (!inviter) {
          const approval=await db.query(`DELETE FROM mitte.einmal
            WHERE konto=$1 AND zweck=$2 AND wert=$3 AND bis>now()`,[k.id,purpose,hash(proof)])
          if (!approval.rowCount) return false
        }
        if (fresh) {
          await db.query('SELECT pg_advisory_xact_lock(hashtext(lower($1)))',[display.data])
          assertThat(!(await db.query('SELECT 1 FROM mitte.konto WHERE lower(name)=lower($1)',[display.data])).rowCount,409)
          await storage.schreiben(photo)
          uploaded=true
          // The profile belongs to the account and is not a freely editable
          // area.
          const entry=randomUUID()
          await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung)
            VALUES('profil',$1,$2,$3,1)`,[entry,k.id,{foto:photo.id,beitrag:profile.beitrag}])
          await db.query(`INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad)
            VALUES($1,'profil',$2,$3,$4)`,[photo.id,entry,photo.format,photo.pfad])
          const uid=await provider.registrieren(mail,pw.data)
          await db.query('UPDATE mitte.konto SET uid=$2,name=$3,ort=$4,beigetreten=now(),teilnahme=$5 WHERE id=$1',[k.id,uid,display.data,profile.ort,onSignIn(fields)])
        } else {
          await provider.passwort(k.uid,pw.data)
          await lock(db,k.id,true)
        }
        await db.query('UPDATE mitte.stand SET version=version+1')
        return true
      })
      if (!ok) return expiry()
    } catch (e) {
      if (uploaded) await storage.entfernen(photo.pfad).catch(()=>console.warn('Profilbild konnte nicht entfernt werden.'))
      if (fresh && e.status===409) return again(409,'Dieser Anzeigename ist schon vergeben. Wähle einen anderen.')
      throw e
    }
    if (fresh) {
      // The account already exists. In case of a disruption, the normal sign-in remains
      // possible.
      try {
        return {...await beginSignIn(mail,pw.data,'/os/'),nachweis:''}
      } catch {
        console.warn('Konto erstellt. Der zweite Faktor erfordert eine erneute Anmeldung.')
      }
    }
    if (!fresh) await helperService.melden(mail,'Passwort geändert','Dein Passwort für MITTE wurde geändert. Alle bisherigen Sitzungen und Passkeys sind ungültig.')
    return {ziel:'/anmelden',nachweis:'',vorstufe:''}
  }
  // An optional completion step belongs to the same transaction and runs before
  // sending.
  async function invite(profile,receiver,completion) {
    const mail=address.parse(receiver)
    assertThat(delivery.erlaubt(mail),422)
    limit('einladung:'+profile.id,20)
    const letter=invitation(origin,profile.name)
    await transaction(pool,async db=>{
      await checkSession(db,profile)
      // Members may only resend their own open invitations. The response
      // reveals nothing about other people's addresses.
      const {rows}=await db.query(`INSERT INTO mitte.konto AS k(mail,eingeladen_von) VALUES($1,$2)
        ON CONFLICT(mail) DO UPDATE SET mail=excluded.mail WHERE k.aktiv AND k.uid IS NULL
        AND ($3 OR (k.eingeladen_von=$2 AND NOT k.verwaltung))
        RETURNING id,eingeladen_am>now()-interval '1 minute' AS gerade`,[mail,profile.id,profile.verwaltung])
      if (!profile.verwaltung && (!rows.length || rows[0].gerade)) return
      assertThat(rows.length,409)
      assertThat(!rows[0].gerade,429)
      const target=String(rows[0].id)
      await db.query('UPDATE mitte.konto SET eingeladen_am=now() WHERE id=$1',[target])
      await db.query("INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,'einladung',$2)",[profile.id,target])
      const route=await completion?.(db,target)
      await delivery.senden(mail,letter.titel,letter.text,letter.html,{antwort:route?.antwort})
    })
  }
  // Bots have no sign-in. Only the admins may create and block them.
  async function manageBot(profile,fields) {
    await transaction(pool,async db=>{
      await db.query('SELECT version FROM mitte.stand FOR UPDATE')
      await checkSession(db,profile)
      assertThat(await botsReady(db),404)
      let id
      if (fields.aktion==='bot-anlegen') {
        const display=name.parse(fields.name)
        assertThat(Object.hasOwn(adapterNames,fields.adapter))
        assertThat(!display.toLowerCase().startsWith(former.toLowerCase()),409)
        await db.query('SELECT pg_advisory_xact_lock(hashtext(lower($1)))',[display])
        id=await registerBot(db,{name:display,adapter:fields.adapter,description:String(fields.beitrag??'').trim().slice(0,300)})
        assertThat(id,409)
      } else {
        id=Number(fields.id)
        assertThat(Number.isSafeInteger(id) && ['bot-sperren','bot-aktivieren'].includes(fields.aktion),403)
        assertThat((await db.query('SELECT 1 FROM mitte.konto WHERE id=$1 AND bot IS NOT NULL',[id])).rowCount,404)
        await lock(db,id,fields.aktion==='bot-aktivieren')
        if (fields.aktion==='bot-sperren') await endBotSessions(db,id)
        await db.query('UPDATE mitte.stand SET version=version+1')
      }
      await db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',[profile.id,fields.aktion,String(id)])
    })
    return {ziel:'/verwaltung#bots'}
  }
  async function botSection() {
    if (!await botsReady(pool)) return ''
    const {rows}=await pool.query('SELECT id,name,bot,aktiv FROM mitte.konto WHERE bot IS NOT NULL ORDER BY id')
    return '<h2 id="bots">Bots</h2><p>Wer einen Bot in einem Gruppengespräch oder einer Diskussion erwähnt, gibt den gesamten Verlauf an den Dienst dahinter weiter. Bots können sich nicht anmelden.</p>'+
      rows.map(k=>`<small>${text(k.name)} · Bot mit ${text(adapterNames[k.bot]??k.bot)}${!k.aktiv?' · gesperrt':bots?.isReady(k.bot)?' · eingerichtet':' · Zugang fehlt'}</small>`+
        form('/verwaltung',concealed('aktion',k.aktiv?'bot-sperren':'bot-aktivieren')+concealed('id',k.id),k.aktiv?'Bot sperren':'Bot wieder freigeben')).join('')+
      form('/verwaltung',concealed('aktion','bot-anlegen')+
        '<label for="botname">Name des Bots</label><input id="botname" name="name" autocomplete="off" data-1p-ignore minlength="2" data-grenze="48" required>'+
        '<label for="botbeitrag">Beschreibung im Profil</label><input id="botbeitrag" name="beitrag" autocomplete="off" data-1p-ignore data-grenze="300">'+
        // A second provider needs a selection here.
        concealed('adapter',Object.keys(adapterNames)[0]),'Bot anlegen')
  }
  async function administration(profile,fields) {
    assertThat(profile?.verwaltung,403)
    if (fields) {
      if (fields.aktion?.startsWith('bot-')) return manageBot(profile,fields)
      const invite=fields.aktion==='einladen'
      const mail=invite?address.parse(fields.mail):null
      if (invite) assertThat(delivery.erlaubt(mail),422)
      await transaction(pool,async db=>{
        await db.query('SELECT version FROM mitte.stand FOR UPDATE')
        await checkSession(db,profile)
        let id
        if (invite) {
          const r=await db.query('INSERT INTO mitte.konto(mail,eingeladen_von) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',[mail,profile.id])
          assertThat(r.rowCount,409)
          id=r.rows[0].id
        } else {
          id=Number(fields.id)
          assertThat(Number.isSafeInteger(id) && id!==profile.id && ['sperren','aktivieren'].includes(fields.aktion),403)
          // Deleted accounts no longer have an address and cannot be re-enabled.
          assertThat((await db.query("SELECT 1 FROM mitte.konto WHERE id=$1 AND mail LIKE '%@%'",[id])).rowCount,404)
          await lock(db,id,fields.aktion==='aktivieren')
        }
        await db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',[profile.id,fields.aktion,String(id)])
        await db.query('UPDATE mitte.stand SET version=version+1')
      })
      return {ziel:'/verwaltung'}
    }
    const {rows}=await pool.query(`SELECT k.id,k.name,k.mail,k.aktiv,e.name AS von FROM mitte.konto k
      LEFT JOIN mitte.konto e ON k.eingeladen_von=e.id WHERE k.mail LIKE '%@%' ORDER BY k.id`)
    return page('Zugänge',`<p><a href="/os/mitglieder">Zurück zu den Mitgliedern</a></p>
      <p>Alle Mitglieder haben einen <a href="/os/mitglieder/einladen">persönlichen Einladungslink</a>. Hier kannst du auch einzelne Adressen für die <a href="/einladung">Registrierung</a> freigeben.</p>`+
      form('/verwaltung',concealed('aktion','einladen')+
        '<label for="freigabe">E-Mail-Adresse</label><input id="freigabe" name="mail" type="email" autocomplete="off" data-1p-ignore data-grenze="254" required>','Adresse freigeben')+
      rows.map(k=>`<small>${text(k.name||'Eingeladen')} · ${text(k.mail)}${k.von?' · Eingeladen von '+text(k.von):''}${!k.aktiv?' · gesperrt':''}</small>`+
        (k.id===profile.id?'':form('/verwaltung',concealed('aktion',k.aktiv?'sperren':'aktivieren')+concealed('id',k.id),
          k.aktiv?'Sperren':'Wieder freigeben'))).join('')+await botSection(),profile.id)
  }

  async function edit({url,profil: profile,felder: fields,keks: cookie,vorstufe: preliminary,passkeyAbfrage: passkeyQuery,nachweis: proof,ip,browser,mobil: mobile}) {
    const path=url.pathname
    if (path==='/abmelden' && fields) {
      await pool.query('DELETE FROM mitte.sitzung WHERE kennung=$1 AND (testbetrieb IS NULL OR testbetrieb=$2)',[hash(cookie),testMode])
      isOpen.delete(preliminary)
      isOpen.delete(passkeyQuery)
      return {ziel:'/',keks:'',vorstufe:'',nachweis:''}
    }
    if (path==='/verwaltung') return administration(profile,fields)
    if (path==='/anmelden') {
      const target=fields?fields.weiter:url.searchParams.get('weiter')
      const iphone=await mobile?.anmeldeziel(target,preliminary)
      if (target?.startsWith('/os/iphone/')) assertThat(iphone,401)
      if (profile && !iphone) return {ziel:'/os/'}
      if (!fields) return logIn(target,'','',url.searchParams.has('geloescht')?'Dein Konto wurde gelöscht.':'',iphone)
      const mail=address.parse(fields.mail)
      limit('ip'+ip,90)
      try {
        return await attempt(ip+'|'+mail,()=>beginSignIn(mail,fields.passwort,target,iphone))
      } catch (e) {
        if (![401,429].includes(e.status)) throw e
        const reason=e.sekunden?'Bitte warte noch '+e.sekunden+(e.sekunden===1?' Sekunde.':' Sekunden.'):e.status===429?'Zu viele Versuche. Bitte warte zehn Minuten.':'Prüfe deine E-Mail-Adresse und dein Passwort.'
        return {status:e.status,html:logIn(target,mail,reason,'',iphone)}
      }
    }
    if (path==='/zweiter-faktor') {
      if (fields?.passkey!==undefined) return completePasskey(passkeyQuery,fields,cookie,browser,mobile,preliminary)
      const v=isOpen.get(preliminary)
      if (v?.challenge || (!v && isOpen.get(passkeyQuery)?.challenge)) return {ziel:'/anmelden'}
      const restart=()=>{
        isOpen.delete(preliminary)
        const reason=!v?'Die Anmeldung wurde unterbrochen.':v.versuche>=5?'Zu viele falsche Codes.':'Die Anmeldung ist abgelaufen.'
        return {status:401,vorstufe:'',html:logIn(v?.weiter,v?.k.mail,reason+' Bitte melde dich erneut an.')}
      }
      if (!v || v.bis<=Date.now() || v.versuche>=5) return restart()
      if (!fields) return !testMode && !v.tausch && (v.k.wechsel || url.searchParams.has('hilfe'))?help():appcode(v,'',testMode)
      v.versuche++
      if (fields.hilfe || fields.ersatz!==undefined) {
        assertThat(!testMode && !v.tausch && !v.faktor.uri,403)
        if (fields.hilfe) {
          const fresh=await helperService.anfragen(v.k)
          if (fresh===-1) return page('Persönliche Prüfung',`<p>Es gibt im Moment zu wenige unabhängige Personen für die Freigabe. Verwende einen Wiederherstellungscode oder einen bereits eingerichteten Passkey. Wenn beides fehlt, kontaktiere das MITTE-Team über einen bekannten Weg.</p>`+signIn)
          return page('Persönliche Prüfung',`<p>${fresh?'Die Verwaltung wurde benachrichtigt.':'Es läuft bereits eine Prüfung oder es ist keine weitere Verwaltung verfügbar. Wende dich gegebenenfalls an das Team.'} Nach Freigabe erhältst du per E-Mail einen Code für 15 Minuten. Melde dich erneut mit deinem Passwort an und wähle „Kein Zugriff auf die App?“.</p>`+signIn)
        }
        try {
          const swap=await helperService.ersatz(v,fields.ersatz)
          isOpen.delete(preliminary)
          return {ziel:'/zweiter-faktor',vorstufe:rememberSwap(swap),keks:''}
        } catch (e) {
          if (e.status===429) return {status:429,html:help('Zu viele Versuche. Bitte warte zehn Minuten und melde dich erneut an.')}
          if (e.status!==403) {
            isOpen.delete(preliminary)
            return {status:503,html:page('Einrichtung unterbrochen','<p>Bitte melde dich erneut an. Falls dein Code bereits verbraucht wurde, verwende einen anderen oder bitte die Verwaltung um Hilfe.</p>'+signIn)}
          }
          return {status:401,html:help('Der Code ist ungültig oder abgelaufen. Probiere einen anderen Code.')}
        }
      }
      if (v.k.wechsel && !v.tausch) return {status:401,html:help()}
      if (v.tausch) {
        if (!/^\d{6}$/.test(fields.code) || !await helperService.abschliessen(v,fields.code)) {
          return {status:401,html:await appcode(v,'Gib den aktuellen Code aus der neuen App ein.')}
        }
        isOpen.delete(preliminary)
        return {keks:'',vorstufe:'',html:page('Neue App aktiviert','<p>Melde dich erneut an und erstelle unter „Sicherheit“ neue Wiederherstellungscodes.</p>'+signIn)}
      }
      if (v.iphone) assertThat(v.freigabe && fields.iphone===v.freigabe,403)
      const matches=/^[0-9]{6}$/.test(fields.code) && await v.faktor.bestaetigen(fields.code)
      if (!isOpen.has(preliminary) || v.bis<=Date.now()) return restart()
      if (!matches) {
        if (v.versuche>=5) return restart()
        return {status:401,html:await appcode(v,'Der Code ist falsch oder abgelaufen. Gib den aktuellen Code aus der App ein.',testMode)}
      }
      isOpen.delete(preliminary)
      isOpen.delete(passkeyQuery)
      return await createSession(v.k,cookie,browser,{ziel:v.weiter,mobil: mobile,iphone:v.iphone})??restart()
    }
    if (path==='/einladung/abschliessen' || path==='/passwort/abschliessen') {
      return complete(path.split('/abschliessen')[0],fields,proof)
    }
    if (path==='/einladung' || path==='/passwort') {
      if (profile && !fields && path==='/einladung') return {ziel:'/os/'}
      if (!fields) return request(path)
      const purpose=purposeFor(path)
      const link=fields.link??''
      let from
      if (fields.link!==undefined) {
        assertThat(path==='/einladung')
        from=await sender(pool,link)
        if (!from) return {status:410,html:page('Einladung nicht mehr gültig',
          '<p>Bitte die Person, die dich eingeladen hat, um ihren aktuellen Link.</p>'+signIn)}
        if (fields.mail===undefined || fields.wechsel) return request(path,'',link,from.name)
      }
      const mail=address.parse(fields.mail)
      const input=(statusMessage,notice)=>mailCode(path,mail,statusMessage,notice,link)
      limit('ip'+ip,90)
      if (fields.code!==undefined) {
        const approval=await checkCode(mail,purpose,fields.code,link)
        if (!approval) return {status:401,html:input(
          'Dieser Code ist ungültig. Gib den Code aus der neuesten E-Mail ein oder fordere einen neuen an.')}
        return {ziel:path+'/abschliessen',nachweis:approval}
      }
      if (link && !delivery.erlaubt(mail)) return {status:422,html:request(path,
        'Zurzeit können nur freigegebene Testadressen einen Code empfangen.',link,from.name)}
      const key='code:'+(link?'link':purpose)+':'+mail
      const last=attempts.get(key)?.versand
      if (last && Date.now()-last<60000) {
        return input('','Pro Minute ist nur eine E-Mail möglich. Verwende den letzten Code oder warte kurz.')
      }
      try {
        limit(key,5)
        if (link) limit('link:'+from.id,20)
      } catch (e) {
        if (e.status!==429) throw e
        return {status:429,html:input('','Bitte warte zehn Minuten, bevor du einen neuen Code anforderst.')}
      }
      const attempt=attempts.get(key)
      attempt.versand=Date.now()
      try {
        await sendCode(mail,purpose,link)
      } catch (error) {
        if (!link) throw error
        delete attempt.versand
        return {status:503,html:request(path,'Der Code konnte nicht verschickt werden. Bitte versuche es erneut.',link,from.name)}
      }
      return input('',fields.erneut?'Der neue Code kommt per E-Mail, sofern die Adresse berechtigt ist.':'')
    }
    assertThat(false,404)
  }
  return {limit,hilfsdienst: helperService,rememberSwap,sitzung: session,sitzungen: sessions,beenden: finish,extend,bearbeiten: edit,einladen: invite,beginPasskey,passkeys,webSignInRunning}
}
