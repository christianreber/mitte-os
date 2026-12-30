import { beiAnmeldung, fassung, teilnahmeFelder } from './teilnahme.mjs'
import { wirksam } from './einwilligung.mjs'
import { wartezeiten } from './anfrageschutz.mjs'
import { einladung } from '../api/einladung.mjs'
import { codemail } from '../api/kontomails.mjs'
import { profilFelder, profilPruefen } from '../api/profil.mjs'
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import QRCode from 'qrcode'
import { z } from 'zod'
import { sitzungPruefen, transaktion } from './daten.mjs'
import { absender, linkAnnehmen, linkcodePruefen, linkcodeSenden } from './einladungslink.mjs'
import { rueckwege } from './rueckweg.mjs'
import { passkeyVerwaltung } from './passkeys.mjs'
import { adapternamen, botBereit, botEintragen, botsitzungenBeenden, keinBot } from './bots.mjs'
import { pruefe } from './regeln.mjs'
import { geraet, sitzungsdauer } from '../api/sitzung.mjs'

const kennung=()=>randomBytes(32).toString('hex')
const hash=wert=>createHash('sha256').update(wert).digest('hex')
const text=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const adresse=z.string().trim().toLowerCase().max(254).pipe(z.email())
const name=z.string().trim().min(2).max(48).regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'-]+$/u)
// Diesen Namen tragen Beiträge gelöschter Konten. Niemand soll sich so anmelden können.
export const ehemalig='Ehemaliges Mitglied'
const passwort=z.string().min(12).max(256)
const mailfeld=(mail='',fest=false,login=false)=>`<label for="username">E-Mail-Adresse</label>
  <input id="username" name="mail" type="email" autocomplete="username${login?' webauthn':''}" data-grenze="254" value="${text(mail)}" ${fest?'readonly':'required'}>`
const kennwort=neu=>{
  const art=neu?'new-password':'current-password'
  return `<label for="${art}">${neu?'Neues Passwort':'Passwort'}</label>
    <input id="${art}" name="passwort" type="password" minlength="12" data-grenze="256" autocomplete="${art}"
      ${neu?'passwordrules="minlength: 12; maxlength: 256;" placeholder="Mindestens 12 Zeichen"':''} required>`
}
const fehler=meldung=>meldung?`<p id="fehler" role="alert">${text(meldung)}</p>`:''
const codefeld=(titel,meldung)=>`<label for="einmalcode">${titel}</label>
  <input id="einmalcode" name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" data-grenze="6"
    autocomplete="one-time-code" data-1p-ignore required autofocus${meldung?' aria-invalid="true" aria-describedby="fehler"':''}>
  ${fehler(meldung)}`
const formular=(ziel,inhalt,taste,mitBild=false)=>`<form method="post" action="${ziel}"${ziel==='/anmelden'?' id="anmeldung"':''}${mitBild?' enctype="multipart/form-data"':''}>${inhalt}<button type="submit" class="weiter">${taste}</button></form>`
const verborgen=(name,wert)=>`<input type="hidden" name="${name}" value="${text(wert)}">`
const weiter=weg=>/^\/os\/[a-zA-Z0-9%_/-]*(?:\?[\w=&%/-]*)?$/.test(weg)?weg:'/os/'
const anmeldung='<p class="wechsel"><a href="/anmelden">Zur Anmeldung</a></p>'

// Das Skript zeigt den Knopf nur in Browsern, die Passkeys unterstützen.
const passkeyknopf=`<button type="button" id="passkey-anmelden" class="knopf" hidden>
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="9" cy="7" r="4"/><path d="M2 20v-1a7 7 0 0 1 10-6.3"/><circle cx="18" cy="12" r="3.5"/><path d="M18 15.5V22m0-3h2"/>
  </svg>Mit Passkey anmelden</button>
  <div class="alternative">oder</div><script defer src="/os/passkey.js"></script>`
function anmelden(ziel,mail='',meldung='',hinweis='') {
  return seite('Anmelden',fehler(meldung)+(hinweis?`<p role="status">${text(hinweis)}</p>`:'')+passkeyknopf+formular('/anmelden',verborgen('weiter',weiter(ziel))+mailfeld(mail,false,true)+kennwort(false),'Weiter')+
    '<p class="wechsel"><a href="/registrieren">Für das Kernteam bewerben</a> · <a href="/passwort">Passwort vergessen?</a></p>')
}

// Die gespeicherten Bestätigungen unterscheiden weiterhin Registrierung und Passwortwechsel.
const zweckFuer=pfad=>pfad==='/einladung'?'registrieren':'passwort'

const passwortHinweis='<p>Nach der Passwortänderung bist du auf allen Geräten abgemeldet. Alle Passkeys für MITTE werden ungültig. Du brauchst dann den Code deiner Authenticator-App.</p>'

function anfordern(pfad,meldung='',link='',von='') {
  const hinweis=link?`<p><strong>${text(von)}</strong> lädt dich zu MITTE OS ein. Bestätige deine E-Mail-Adresse, um mitzumachen.</p>
    <p>Die einladende Person und die Verwaltung sehen, dass du beigetreten bist. Nur die Verwaltung sieht deine E-Mail-Adresse.</p>`:
    pfad==='/passwort'?passwortHinweis:'<p>Du brauchst eine freigegebene E-Mail-Adresse.</p>'
  return seite(pfad==='/einladung'?'Einladung annehmen':'Passwort zurücksetzen',
    fehler(meldung)+hinweis+formular(pfad,(link?verborgen('link',link):'')+mailfeld(),'Code anfordern')+anmeldung+
    (pfad==='/einladung' && !link?'<script defer src="/os/einladung.js"></script>':''))
}

function mailcode(pfad,mail,meldung='',hinweis='',link='') {
  const feld=verborgen('mail',mail)+(link?verborgen('link',link):'')
  const empfang=link?`Wenn du noch kein Konto hast, schicken wir einen sechsstelligen Code an <strong>${text(mail)}</strong>.`:
    `Gib den sechsstelligen Code für <strong>${text(mail)}</strong> ein.`
  return seite('E-Mail bestätigen',`<p>${empfang} Er gilt zehn Minuten.</p>`+
    formular(pfad,feld+codefeld('Code aus der E-Mail',meldung),'Weiter')+
    (hinweis?`<p class="wechsel" role="status">${text(hinweis)}</p>`:'')+
    `<form class="wechsel" method="post" action="${pfad}">${feld}
      <button type="submit" name="erneut" value="ja">Neuen Code anfordern</button> · ${link?
        '<button type="submit" name="wechsel" value="ja">Adresse ändern</button>':'<a href="'+pfad+'">Adresse ändern</a>'}</form>`+
    anmeldung)
}

function zugangsdaten(pfad,mail,felder={},meldung='') {
  const neu=pfad==='/einladung'
  const anzeigename=neu?`<label for="anzeigename">Anzeigename</label>
    <input id="anzeigename" name="name" autocomplete="nickname" data-1p-ignore value="${text(felder.name||'')}" minlength="2" data-grenze="48" required>`:''
  return seite(neu?'Konto erstellen':'Neues Passwort wählen',fehler(meldung)+(neu?'':passwortHinweis)+
    formular(pfad+'/abschliessen',anzeigename+(neu?profilFelder(felder,text):'')+mailfeld(mail,true)+kennwort(true)+(neu?teilnahmeFelder():''),neu?'Konto erstellen':'Passwort ändern',neu)+anmeldung)
}

function hilfe(meldung='') {
  return seite('Zugang wiederherstellen',fehler(meldung)+
    '<p>Gib einen deiner Wiederherstellungscodes oder den Freigabecode aus der E-Mail ein. Damit ersetzt du die bisherige App. Alle Sitzungen enden. Nach dem Wechsel sind alte Passkeys und Ersatzcodes ungültig.</p>'+
    formular('/zweiter-faktor','<label for="ersatz">Wiederherstellungscode</label><input id="ersatz" name="ersatz" autocomplete="one-time-code" data-1p-ignore required>','Neue App einrichten')+
    '<p>Kein Code zur Hand? Du kannst die Verwaltung um eine persönliche Prüfung bitten. Teile niemals Passwörter oder Codes.</p>'+
    formular('/zweiter-faktor',verborgen('hilfe','ja'),'Prüfung anfragen')+anmeldung)
}

async function appcode(v,meldung='',testbetrieb=false) {
  const schluessel=v.faktor.uri?new URL(v.faktor.uri).searchParams.get('secret'):null
  const manuell=schluessel?`<details class="einrichtung"><summary>Auf diesem Gerät einrichten</summary>
    <p>Lege in deiner Authenticator-App einen zeitbasierten Eintrag für MITTE an. Gib dort diesen Schlüssel ein und halte ihn geheim.</p>
    <code>${text(schluessel)}</code></details>`:''
  const bild=v.faktor.uri?`<p>Scanne den QR-Code einmal mit deiner Authenticator-App.</p>
    <img class="qr" width="220" height="220" alt="QR-Code zum Einrichten der App" src="${await QRCode.toDataURL(v.faktor.uri,{width:440})}">`:''
  return seite(v.tausch?'Neue App bestätigen':'Zweiter Faktor',bild+manuell+
    formular('/zweiter-faktor',codefeld('Code aus der App',meldung),v.tausch?'App aktivieren':'Anmelden')+
    (v.tausch||schluessel?'':testbetrieb?'<a href="https://mitte.de/anmelden">Zugang auf mitte.de wiederherstellen</a>':'<p class="wechsel"><a href="/zweiter-faktor?hilfe=1">Kein Zugriff auf die App?</a></p>')+anmeldung)
}

export function seite(titel,inhalt,konto) {
  const online=Number.isSafeInteger(konto) && konto>0
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${titel} · MITTE</title><link rel="icon" href="/os/medien/favicon.png"><link rel="stylesheet" href="/konto.css"><script defer src="/os/eingaben.js"></script>
    ${online?'<script defer src="/os/anwesenheit.js"></script>':''}</head>
    <body class="zugang"${online?` data-konto="${konto}"`:''}><header><a class="marke" href="/"><img src="/os/medien/zeichen.webp" alt="">Mitte</a></header>
    <main><h1>${titel}</h1>${inhalt}<small>MITTE OS · Interne Testphase</small></main></body></html>`
}

export async function sperren(db,id,aktiv) {
  pruefe((await db.query('UPDATE mitte.konto SET aktiv=$2,generation=generation+1 WHERE id=$1 RETURNING id',[id,aktiv])).rowCount)
  await db.query('DELETE FROM mitte.sitzung WHERE konto=$1',[id])
  await db.query('DELETE FROM mitte.mcp_verbindung WHERE konto=$1',[id])
  await db.query('DELETE FROM mitte.einmal WHERE konto=$1',[id])
  // Nach Sperre oder Passwortwechsel gelten nur noch Passwort und zweiter Faktor.
  await db.query('DELETE FROM mitte.passkey WHERE konto=$1',[id])
  await db.query('UPDATE mitte.rueckweg SET antrag=NULL,erste=NULL,freigabe=NULL,bis=NULL WHERE konto=$1',[id])
  if (!aktiv) await db.query("UPDATE mitte.rueckweg SET codes='{}' WHERE konto=$1",[id])
  if (!aktiv) await db.query('DELETE FROM mitte.einladungslink WHERE konto=$1',[id])
  if (!aktiv) await db.query("UPDATE mitte.hinweis SET status='gesperrt' WHERE konto=$1 AND status='offen'",[id])
}

export function zugang(pool,anbieter,versand,ursprung,speicher,testbetrieb=false,webauthn={ursprung,domain:new URL(ursprung).hostname},bots) {
  const offen=new Map()
  const versuche=new Map()
  const versuchen=wartezeiten()
  function begrenzen(schluessel,maximum) {
    const jetzt=Date.now()
    for (const liste of [offen,versuche]) for (const [k,v] of liste) if (jetzt>=v.bis) liste.delete(k)
    const v=versuche.get(schluessel)??{n:0,bis:jetzt+600000}
    pruefe(versuche.size<10000 && ++v.n<=maximum,429)
    versuche.set(schluessel,v)
  }
  const passkeys=passkeyVerwaltung(pool,anbieter,webauthn,begrenzen)
  const hilfsdienst=rueckwege(pool,anbieter,versand,ursprung,passkeys,begrenzen)
  function tauschMerken(v) {
    const nr=kennung()
    offen.set(nr,{...v,bis:Date.now()+300000,versuche:0})
    return nr
  }
  async function sitzung(wert) {
    if (!wert) return null
    const {rows}=await pool.query(`SELECT k.id,k.name,k.mail,k.verwaltung,k.generation,s.kennung,
      k.teilnahme->'meinungen'->-1 AS entscheidung,
      COALESCE(k.persoenlich->>'stand','0') AS privat,
      (SELECT version FROM mitte.stand) AS version FROM mitte.sitzung s
      JOIN mitte.konto k ON k.id=s.konto WHERE s.kennung=$1 AND s.bis>now() AND k.aktiv AND ${keinBot('k.')}
      AND (s.testbetrieb IS NULL OR s.testbetrieb=$2)`,[hash(wert),testbetrieb])
    if (!rows[0]) return
    const {entscheidung,...profil}=rows[0]
    return {...profil,eingewilligt:wirksam(entscheidung)}
  }
  async function verlaengern(wert,profil,browser) {
    if (!/^[a-f0-9]{64}$/.test(wert) || !/^[1-9]\d{0,9}$/.test(profil)) return false
    // Abgelaufene oder widerrufene Sitzungen werden nie neu angelegt.
    const r=await pool.query(`UPDATE mitte.sitzung s
      SET bis=GREATEST(s.bis,now()+$3 * interval '1 second'),
        geraet=$4,aktiv_am=now(),testbetrieb=$5
      FROM mitte.konto k WHERE k.id=s.konto AND k.aktiv AND s.kennung=$1
        AND k.id::text=$2 AND s.bis>now() AND (s.testbetrieb IS NULL OR s.testbetrieb=$5)`,
      [hash(wert),profil,sitzungsdauer,geraet(browser),testbetrieb])
    return r.rowCount===1
  }
  async function sitzungen(profil) {
    // Frühere Anmeldungen ohne Zuordnung sind bis zur nächsten Nutzung nur auf
    // der Hauptseite verwaltbar. Die eigene Sitzung erscheint immer zuerst.
    const {rows}=await pool.query(`SELECT nummer,geraet,aktiv_am AS aktiv,kennung=$2 AS aktuell
      FROM mitte.sitzung WHERE konto=$1 AND bis>now()
        AND (kennung=$2 OR COALESCE(testbetrieb,false)=$3)
      ORDER BY aktuell DESC, aktiv_am DESC NULLS LAST`,[profil.id,profil.kennung,testbetrieb])
    return rows
  }
  async function beenden(profil,nummer) {
    const r=await pool.query(`DELETE FROM mitte.sitzung
      WHERE konto=$1 AND kennung<>$2 AND COALESCE(testbetrieb,false)=$3
        AND nummer=$4 AND bis>now()
        AND EXISTS (SELECT 1 FROM mitte.sitzung WHERE konto=$1 AND kennung=$2 AND bis>now())`,
      [profil.id,profil.kennung,testbetrieb,nummer])
    pruefe(r.rowCount===1,404)
  }
  async function codeSenden(mail,zweck,link) {
    const code=String(randomInt(100000,1000000))
    const senden=()=>{
      const brief=codemail(ursprung,zweck,code)
      return versand.senden(mail,brief.titel,brief.text,brief.html)
    }
    if (link) return linkcodeSenden(pool,link,mail,hash(mail+link+code),senden)
    const {rows}=await pool.query(`INSERT INTO mitte.einmal(konto,zweck,wert,bis)
      SELECT id,$2,$3,now()+interval '10 minutes' FROM mitte.konto
      WHERE aktiv AND mail=$1 AND ${keinBot()} AND (uid IS NULL)=($2='registrieren')
      ON CONFLICT(konto) DO UPDATE SET zweck=$2,wert=$3,bis=excluded.bis,versuche=0
      WHERE mitte.einmal.bis<now()+interval '9 minutes' RETURNING konto`,
      [mail,zweck,hash(mail+zweck+code)])
    if (rows.length && versand.erlaubt(mail)) await senden()
  }
  async function codePruefen(mail,zweck,code,link) {
    if (!/^[0-9]{6}$/.test(code)) return null
    return transaktion(pool,async db=>{
      const nachweis=kennung()
      if (link) return await linkcodePruefen(db,link,mail,hash(mail+link+code),hash(nachweis))?nachweis:null
      // Auch ein falscher Code zählt. Der gültige wird im selben Schritt verbraucht.
      const {rows}=await db.query(`UPDATE mitte.einmal e SET versuche=versuche+1
        FROM mitte.konto k WHERE k.id=e.konto AND k.mail=$1 AND k.aktiv AND e.zweck=$2
        AND e.bis>now() AND e.versuche<5 RETURNING e.konto,e.wert=$3 AS passt`,[mail,zweck,hash(mail+zweck+code)])
      if (!rows[0]?.passt) return null
      await db.query(`UPDATE mitte.einmal SET zweck=$2,wert=$3,bis=now()+interval '10 minutes'
        WHERE konto=$1`,[rows[0].konto,zweck+'-geprueft',hash(nachweis)])
      return nachweis
    })
  }
  async function anmeldungBeginnen(mail,pw,ziel) {
    begrenzen('login'+mail,10)
    pruefe(passwort.safeParse(pw).success,401)
    const {k,faktor}=await transaktion(pool,async db=>{
      // Während die App ersetzt wird, darf kein zweiter Vorgang eine Ersteinrichtung beginnen.
      const {rows:[k]}=await db.query('SELECT id,uid,mail,generation FROM mitte.konto WHERE mail=$1 AND aktiv AND '+keinBot()+' FOR UPDATE',[mail])
      pruefe(k?.uid,401)
      k.wechsel=(await db.query('SELECT wechsel FROM mitte.rueckweg WHERE konto=$1',[k.id])).rows[0]?.wechsel
      if (k.wechsel) pruefe(!testbetrieb,403)
      return {k,faktor:await anbieter.anmelden(k,pw)}
    })
    const nr=kennung()
    offen.set(nr,{k,faktor,weiter:weiter(ziel),bis:Date.now()+300000,versuche:0})
    return {ziel:'/zweiter-faktor',vorstufe:nr}
  }
  async function passkeyBeginnen(ip) {
    begrenzen('passkey'+ip,90)
    const optionen=await passkeys.anmeldeabfrage()
    const nr=kennung()
    offen.set(nr,{challenge:optionen.challenge,bis:Date.now()+300000})
    return {optionen,vorstufe:nr}
  }
  async function passkeyAbschliessen(vorstufe,felder,keks,browser) {
    // Jede Abfrage gilt nur für einen Versuch, auch wenn dieser scheitert.
    const v=offen.get(vorstufe)
    offen.delete(vorstufe)
    let antwort
    try { antwort=JSON.parse(felder.passkey) } catch {}
    const p=v?.bis>Date.now()?await passkeys.anmeldungPruefen(antwort,v.challenge):null
    const token=p && await sitzungAnlegen(p,keks,browser,db=>passkeys.verwenden(db,p))
    if (token) return {ziel:weiter(felder.weiter),keks:token,vorstufe:''}
    return {status:401,passkeyErledigt:true,html:anmelden(felder.weiter,'',
      'Die Anmeldung mit Passkey hat nicht geklappt. Versuche es erneut oder melde dich mit Passwort und Code an.')}
  }
  async function sitzungAnlegen(k,keks,browser,nachweis=()=>true) {
    const token=kennung()
    return transaktion(pool,async db=>{
      const r=await db.query('SELECT 1 FROM mitte.konto WHERE id=$1 AND aktiv AND generation=$2 AND '+keinBot()+' FOR UPDATE',[k.id,k.generation])
      if (!r.rowCount || !await nachweis(db)) return null
      await db.query('DELETE FROM mitte.sitzung WHERE bis<=now() OR (kennung=$1 AND (testbetrieb IS NULL OR testbetrieb=$2))',[hash(keks),testbetrieb])
      await db.query(`INSERT INTO mitte.sitzung(kennung,konto,bis,geraet,aktiv_am,testbetrieb)
        VALUES($1,$2,now()+$3 * interval '1 second',$4,now(),$5)`,[hash(token),k.id,sitzungsdauer,geraet(browser),testbetrieb])
      return token
    })
  }
  async function abschliessen(pfad,felder,nachweis) {
    const neu=pfad==='/einladung'
    const zweck=zweckFuer(pfad)+'-geprueft'
    const ablauf=()=>({status:401,html:anfordern(pfad,neu?
      'Die Bestätigung ist abgelaufen oder ungültig. Öffne deinen aktuellen Einladungslink erneut oder fordere für eine freigegebene Adresse einen neuen Code an.':
      'Die Bestätigung ist abgelaufen. Fordere einen neuen Code an.')})
    if (!nachweis) return ablauf()
    const {rows}=await pool.query(`SELECT k.mail,NULL::integer AS einlader FROM mitte.konto k JOIN mitte.einmal e ON e.konto=k.id
      WHERE k.aktiv AND e.zweck=$1 AND e.wert=$2 AND e.bis>now()
      UNION ALL SELECT mail,einlader FROM mitte.linkcode WHERE $1='registrieren-geprueft'
      AND geprueft AND wert=$2 AND bis>now()`,[zweck,hash(nachweis)])
    const mail=rows[0]?.mail
    const einlader=rows[0]?.einlader
    if (!mail || (felder && mail!==felder.mail)) return ablauf()
    if (!felder) return zugangsdaten(pfad,mail)
    const anzeige=neu?name.safeParse(felder.name):null
    const pw=passwort.safeParse(felder.passwort)
    const erneut=(status,meldung)=>({status,html:zugangsdaten(pfad,mail,felder,meldung)})
    if (neu && felder.regeln!==fassung) return erneut(400,'Bitte lies und bestätige die aktuellen Teilnahmeregeln.')
    if (neu && felder.meinungen!==fassung) return erneut(400,'Für den Arbeitsbereich ist deine ausdrückliche Einwilligung erforderlich.')
    if (neu && !anzeige.success) return erneut(400,'Wähle einen Anzeigenamen mit 2 bis 48 Zeichen. Beginne mit einem Buchstaben oder einer Zahl.')
    if (neu && anzeige.data.toLowerCase().startsWith(ehemalig.toLowerCase())) return erneut(409,'Dieser Anzeigename ist reserviert. Wähle einen anderen.')
    if (!pw.success) return erneut(400,'Dein Passwort muss 12 bis 256 Zeichen lang sein.')
    const profil=neu?await profilPruefen(felder):null
    if (profil?.fehler) return erneut(400,profil.fehler)
    if (anbieter.bekanntesPasswort) {
      try {
        if (await anbieter.bekanntesPasswort(pw.data)) return erneut(400,'Dieses Passwort ist aus einem Datenleck bekannt. Bitte wähle ein anderes.')
      } catch {
        return erneut(503,'Die Passwortprüfung ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.')
      }
    }
    const foto=neu?{id:kennung().slice(0,16),pfad:kennung(),format:'image/jpeg',puffer:profil.puffer}:null
    let hochgeladen=false
    try {
      const ok=await transaktion(pool,async db=>{
        const k=einlader?await linkAnnehmen(db,mail,einlader,hash(nachweis)):
          (await db.query('SELECT id,uid FROM mitte.konto WHERE mail=$1 AND aktiv FOR UPDATE',[mail])).rows[0]
        if (!k || Boolean(k.uid)===neu) return false
        // Nur dieser Browser darf die bestätigte Adresse einmalig für diesen Zweck verwenden.
        if (!einlader) {
          const freigabe=await db.query(`DELETE FROM mitte.einmal
            WHERE konto=$1 AND zweck=$2 AND wert=$3 AND bis>now()`,[k.id,zweck,hash(nachweis)])
          if (!freigabe.rowCount) return false
        }
        if (neu) {
          await db.query('SELECT pg_advisory_xact_lock(hashtext(lower($1)))',[anzeige.data])
          pruefe(!(await db.query('SELECT 1 FROM mitte.konto WHERE lower(name)=lower($1)',[anzeige.data])).rowCount,409)
          await speicher.schreiben(foto)
          hochgeladen=true
          // Das Profil gehört zum Konto und ist kein frei bearbeitbarer Bereich.
          const eintrag=randomUUID()
          await db.query(`INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung)
            VALUES('profil',$1,$2,$3,1)`,[eintrag,k.id,{foto:foto.id,beitrag:profil.beitrag}])
          await db.query(`INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad)
            VALUES($1,'profil',$2,$3,$4)`,[foto.id,eintrag,foto.format,foto.pfad])
          const uid=await anbieter.registrieren(mail,pw.data)
          await db.query('UPDATE mitte.konto SET uid=$2,name=$3,ort=$4,beigetreten=now(),teilnahme=$5 WHERE id=$1',[k.id,uid,anzeige.data,profil.ort,beiAnmeldung(felder)])
        } else {
          await anbieter.passwort(k.uid,pw.data)
          await sperren(db,k.id,true)
        }
        await db.query('UPDATE mitte.stand SET version=version+1')
        return true
      })
      if (!ok) return ablauf()
    } catch (e) {
      if (hochgeladen) await speicher.entfernen(foto.pfad).catch(()=>console.warn('Profilbild konnte nicht entfernt werden.'))
      if (neu && e.status===409) return erneut(409,'Dieser Anzeigename ist schon vergeben. Wähle einen anderen.')
      throw e
    }
    if (neu) {
      // Das Konto existiert bereits. Bei einer Störung bleibt die normale Anmeldung möglich.
      try {
        return {...await anmeldungBeginnen(mail,pw.data,'/os/'),nachweis:''}
      } catch {
        console.warn('Konto erstellt. Der zweite Faktor erfordert eine erneute Anmeldung.')
      }
    }
    if (!neu) await hilfsdienst.melden(mail,'Passwort geändert','Dein Passwort für MITTE wurde geändert. Alle bisherigen Sitzungen und Passkeys sind ungültig.')
    return {ziel:'/anmelden',nachweis:'',vorstufe:''}
  }
  // Ein optionaler Abschluss gehört zur selben Transaktion und läuft vor dem Versand.
  async function einladen(profil,empfang,abschluss) {
    const mail=adresse.parse(empfang)
    pruefe(versand.erlaubt(mail),422)
    begrenzen('einladung:'+profil.id,20)
    const brief=einladung(ursprung,profil.name)
    await transaktion(pool,async db=>{
      await sitzungPruefen(db,profil)
      // Mitglieder dürfen nur eigene offene Einladungen erneut versenden.
      // Über fremde Adressen gibt die Antwort keine Auskunft.
      const {rows}=await db.query(`INSERT INTO mitte.konto AS k(mail,eingeladen_von) VALUES($1,$2)
        ON CONFLICT(mail) DO UPDATE SET mail=excluded.mail WHERE k.aktiv AND k.uid IS NULL
        AND ($3 OR (k.eingeladen_von=$2 AND NOT k.verwaltung))
        RETURNING id,eingeladen_am>now()-interval '1 minute' AS gerade`,[mail,profil.id,profil.verwaltung])
      if (!profil.verwaltung && (!rows.length || rows[0].gerade)) return
      pruefe(rows.length,409)
      pruefe(!rows[0].gerade,429)
      const ziel=String(rows[0].id)
      await db.query('UPDATE mitte.konto SET eingeladen_am=now() WHERE id=$1',[ziel])
      await db.query("INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,'einladung',$2)",[profil.id,ziel])
      const weg=await abschluss?.(db,ziel)
      await versand.senden(mail,brief.titel,brief.text,brief.html,{antwort:weg?.antwort})
    })
  }
  // Bots haben keine Anmeldung. Anlegen und Sperren darf nur die Verwaltung.
  async function botVerwalten(profil,felder) {
    await transaktion(pool,async db=>{
      await db.query('SELECT version FROM mitte.stand FOR UPDATE')
      await sitzungPruefen(db,profil)
      pruefe(await botBereit(db),404)
      let id
      if (felder.aktion==='bot-anlegen') {
        const anzeige=name.parse(felder.name)
        pruefe(Object.hasOwn(adapternamen,felder.adapter))
        pruefe(!anzeige.toLowerCase().startsWith(ehemalig.toLowerCase()),409)
        await db.query('SELECT pg_advisory_xact_lock(hashtext(lower($1)))',[anzeige])
        id=await botEintragen(db,{name:anzeige,adapter:felder.adapter,beitrag:String(felder.beitrag??'').trim().slice(0,300)})
        pruefe(id,409)
      } else {
        id=Number(felder.id)
        pruefe(Number.isSafeInteger(id) && ['bot-sperren','bot-aktivieren'].includes(felder.aktion),403)
        pruefe((await db.query('SELECT 1 FROM mitte.konto WHERE id=$1 AND bot IS NOT NULL',[id])).rowCount,404)
        await sperren(db,id,felder.aktion==='bot-aktivieren')
        if (felder.aktion==='bot-sperren') await botsitzungenBeenden(db,id)
        await db.query('UPDATE mitte.stand SET version=version+1')
      }
      await db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',[profil.id,felder.aktion,String(id)])
    })
    return {ziel:'/verwaltung#bots'}
  }
  async function botbereich() {
    if (!await botBereit(pool)) return ''
    const {rows}=await pool.query('SELECT id,name,bot,aktiv FROM mitte.konto WHERE bot IS NOT NULL ORDER BY id')
    return '<h2 id="bots">Bots</h2><p>Wer einen Bot in einem Gruppengespräch oder einer Diskussion erwähnt, gibt den gesamten Verlauf an den Dienst dahinter weiter. Bots können sich nicht anmelden.</p>'+
      rows.map(k=>`<small>${text(k.name)} · Bot mit ${text(adapternamen[k.bot]??k.bot)}${!k.aktiv?' · gesperrt':bots?.bereit(k.bot)?' · eingerichtet':' · Zugang fehlt'}</small>`+
        formular('/verwaltung',verborgen('aktion',k.aktiv?'bot-sperren':'bot-aktivieren')+verborgen('id',k.id),k.aktiv?'Bot sperren':'Bot wieder freigeben')).join('')+
      formular('/verwaltung',verborgen('aktion','bot-anlegen')+
        '<label for="botname">Name des Bots</label><input id="botname" name="name" autocomplete="off" data-1p-ignore minlength="2" data-grenze="48" required>'+
        '<label for="botbeitrag">Beschreibung im Profil</label><input id="botbeitrag" name="beitrag" autocomplete="off" data-1p-ignore data-grenze="300">'+
        // Mit einem zweiten Dienst braucht es hier eine Auswahl.
        verborgen('adapter',Object.keys(adapternamen)[0]),'Bot anlegen')
  }
  async function verwaltung(profil,felder) {
    pruefe(profil?.verwaltung,403)
    if (felder) {
      if (felder.aktion?.startsWith('bot-')) return botVerwalten(profil,felder)
      const einladen=felder.aktion==='einladen'
      const mail=einladen?adresse.parse(felder.mail):null
      if (einladen) pruefe(versand.erlaubt(mail),422)
      await transaktion(pool,async db=>{
        await db.query('SELECT version FROM mitte.stand FOR UPDATE')
        await sitzungPruefen(db,profil)
        let id
        if (einladen) {
          const r=await db.query('INSERT INTO mitte.konto(mail,eingeladen_von) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',[mail,profil.id])
          pruefe(r.rowCount,409)
          id=r.rows[0].id
        } else {
          id=Number(felder.id)
          pruefe(Number.isSafeInteger(id) && id!==profil.id && ['sperren','aktivieren'].includes(felder.aktion),403)
          // Gelöschte Konten haben keine Adresse mehr und lassen sich nicht wieder freigeben.
          pruefe((await db.query("SELECT 1 FROM mitte.konto WHERE id=$1 AND mail LIKE '%@%'",[id])).rowCount,404)
          await sperren(db,id,felder.aktion==='aktivieren')
        }
        await db.query('INSERT INTO mitte.protokoll(konto,aktion,ziel) VALUES($1,$2,$3)',[profil.id,felder.aktion,String(id)])
        await db.query('UPDATE mitte.stand SET version=version+1')
      })
      return {ziel:'/verwaltung'}
    }
    const {rows}=await pool.query(`SELECT k.id,k.name,k.mail,k.aktiv,e.name AS von FROM mitte.konto k
      LEFT JOIN mitte.konto e ON k.eingeladen_von=e.id WHERE k.mail LIKE '%@%' ORDER BY k.id`)
    return seite('Zugänge',`<p><a href="/os/mitglieder">Zurück zu den Mitgliedern</a></p>
      <p>Alle Mitglieder haben einen <a href="/os/mitglieder/einladen">persönlichen Einladungslink</a>. Hier kannst du auch einzelne Adressen für die <a href="/einladung">Registrierung</a> freigeben.</p>`+
      formular('/verwaltung',verborgen('aktion','einladen')+
        '<label for="freigabe">E-Mail-Adresse</label><input id="freigabe" name="mail" type="email" autocomplete="off" data-1p-ignore data-grenze="254" required>','Adresse freigeben')+
      rows.map(k=>`<small>${text(k.name||'Eingeladen')} · ${text(k.mail)}${k.von?' · Eingeladen von '+text(k.von):''}${!k.aktiv?' · gesperrt':''}</small>`+
        (k.id===profil.id?'':formular('/verwaltung',verborgen('aktion',k.aktiv?'sperren':'aktivieren')+verborgen('id',k.id),
          k.aktiv?'Sperren':'Wieder freigeben'))).join('')+await botbereich(),profil.id)
  }

  async function bearbeiten({url,profil,felder,keks,vorstufe,passkeyAbfrage,nachweis,ip,browser}) {
    const pfad=url.pathname
    if (pfad==='/abmelden' && felder) {
      await pool.query('DELETE FROM mitte.sitzung WHERE kennung=$1 AND (testbetrieb IS NULL OR testbetrieb=$2)',[hash(keks),testbetrieb])
      offen.delete(vorstufe)
      offen.delete(passkeyAbfrage)
      return {ziel:'/',keks:'',vorstufe:'',nachweis:''}
    }
    if (pfad==='/verwaltung') return verwaltung(profil,felder)
    if (pfad==='/anmelden') {
      if (profil) return {ziel:'/os/'}
      if (!felder) return anmelden(url.searchParams.get('weiter'),'','',url.searchParams.has('geloescht')?'Dein Konto wurde gelöscht.':'')
      const mail=adresse.parse(felder.mail)
      begrenzen('ip'+ip,90)
      try {
        return await versuchen(ip+'|'+mail,()=>anmeldungBeginnen(mail,felder.passwort,felder.weiter))
      } catch (e) {
        if (![401,429].includes(e.status)) throw e
        const grund=e.sekunden?'Bitte warte noch '+e.sekunden+(e.sekunden===1?' Sekunde.':' Sekunden.'):e.status===429?'Zu viele Versuche. Bitte warte zehn Minuten.':'Prüfe deine E-Mail-Adresse und dein Passwort.'
        return {status:e.status,html:anmelden(felder.weiter,mail,grund)}
      }
    }
    if (pfad==='/zweiter-faktor') {
      if (felder?.passkey!==undefined) return passkeyAbschliessen(passkeyAbfrage,felder,keks,browser)
      const v=offen.get(vorstufe)
      if (v?.challenge || (!v && offen.get(passkeyAbfrage)?.challenge)) return {ziel:'/anmelden'}
      const neustart=()=>{
        offen.delete(vorstufe)
        const grund=!v?'Die Anmeldung wurde unterbrochen.':v.versuche>=5?'Zu viele falsche Codes.':'Die Anmeldung ist abgelaufen.'
        return {status:401,vorstufe:'',html:anmelden(v?.weiter,v?.k.mail,grund+' Bitte melde dich erneut an.')}
      }
      if (!v || v.bis<=Date.now() || v.versuche>=5) return neustart()
      if (!felder) return !testbetrieb && !v.tausch && (v.k.wechsel || url.searchParams.has('hilfe'))?hilfe():appcode(v,'',testbetrieb)
      v.versuche++
      if (felder.hilfe || felder.ersatz!==undefined) {
        pruefe(!testbetrieb && !v.tausch && !v.faktor.uri,403)
        if (felder.hilfe) {
          const neu=await hilfsdienst.anfragen(v.k)
          if (neu===-1) return seite('Persönliche Prüfung',`<p>Es gibt im Moment zu wenige unabhängige Personen für die Freigabe. Verwende einen Wiederherstellungscode oder einen bereits eingerichteten Passkey. Wenn beides fehlt, kontaktiere das MITTE-Team über einen bekannten Weg.</p>`+anmeldung)
          return seite('Persönliche Prüfung',`<p>${neu?'Die Verwaltung wurde benachrichtigt.':'Es läuft bereits eine Prüfung oder es ist keine weitere Verwaltung verfügbar. Wende dich gegebenenfalls an das Team.'} Nach Freigabe erhältst du per E-Mail einen Code für 15 Minuten. Melde dich erneut mit deinem Passwort an und wähle „Kein Zugriff auf die App?“.</p>`+anmeldung)
        }
        try {
          const tausch=await hilfsdienst.ersatz(v,felder.ersatz)
          offen.delete(vorstufe)
          return {ziel:'/zweiter-faktor',vorstufe:tauschMerken(tausch),keks:''}
        } catch (e) {
          if (e.status===429) return {status:429,html:hilfe('Zu viele Versuche. Bitte warte zehn Minuten und melde dich erneut an.')}
          if (e.status!==403) {
            offen.delete(vorstufe)
            return {status:503,html:seite('Einrichtung unterbrochen','<p>Bitte melde dich erneut an. Falls dein Code bereits verbraucht wurde, verwende einen anderen oder bitte die Verwaltung um Hilfe.</p>'+anmeldung)}
          }
          return {status:401,html:hilfe('Der Code ist ungültig oder abgelaufen. Probiere einen anderen Code.')}
        }
      }
      if (v.k.wechsel && !v.tausch) return {status:401,html:hilfe()}
      if (v.tausch) {
        if (!/^\d{6}$/.test(felder.code) || !await hilfsdienst.abschliessen(v,felder.code)) {
          return {status:401,html:await appcode(v,'Gib den aktuellen Code aus der neuen App ein.')}
        }
        offen.delete(vorstufe)
        return {keks:'',vorstufe:'',html:seite('Neue App aktiviert','<p>Melde dich erneut an und erstelle unter „Sicherheit“ neue Wiederherstellungscodes.</p>'+anmeldung)}
      }
      const passt=/^[0-9]{6}$/.test(felder.code) && await v.faktor.bestaetigen(felder.code)
      if (!offen.has(vorstufe) || v.bis<=Date.now()) return neustart()
      if (!passt) {
        if (v.versuche>=5) return neustart()
        return {status:401,html:await appcode(v,'Der Code ist falsch oder abgelaufen. Gib den aktuellen Code aus der App ein.',testbetrieb)}
      }
      offen.delete(vorstufe)
      offen.delete(passkeyAbfrage)
      const token=await sitzungAnlegen(v.k,keks,browser)
      return token?{ziel:v.weiter,keks:token,vorstufe:''}:neustart()
    }
    if (pfad==='/einladung/abschliessen' || pfad==='/passwort/abschliessen') {
      return abschliessen(pfad.split('/abschliessen')[0],felder,nachweis)
    }
    if (pfad==='/einladung' || pfad==='/passwort') {
      if (profil && !felder && pfad==='/einladung') return {ziel:'/os/'}
      if (!felder) return anfordern(pfad)
      const zweck=zweckFuer(pfad)
      const link=felder.link??''
      let von
      if (felder.link!==undefined) {
        pruefe(pfad==='/einladung')
        von=await absender(pool,link)
        if (!von) return {status:410,html:seite('Einladung nicht mehr gültig',
          '<p>Bitte die Person, die dich eingeladen hat, um ihren aktuellen Link.</p>'+anmeldung)}
        if (felder.mail===undefined || felder.wechsel) return anfordern(pfad,'',link,von.name)
      }
      const mail=adresse.parse(felder.mail)
      const eingabe=(meldung,hinweis)=>mailcode(pfad,mail,meldung,hinweis,link)
      begrenzen('ip'+ip,90)
      if (felder.code!==undefined) {
        const freigabe=await codePruefen(mail,zweck,felder.code,link)
        if (!freigabe) return {status:401,html:eingabe(
          'Dieser Code ist ungültig. Gib den Code aus der neuesten E-Mail ein oder fordere einen neuen an.')}
        return {ziel:pfad+'/abschliessen',nachweis:freigabe}
      }
      if (link && !versand.erlaubt(mail)) return {status:422,html:anfordern(pfad,
        'Zurzeit können nur freigegebene Testadressen einen Code empfangen.',link,von.name)}
      const schluessel='code:'+(link?'link':zweck)+':'+mail
      const letzter=versuche.get(schluessel)?.versand
      if (letzter && Date.now()-letzter<60000) {
        return eingabe('','Pro Minute ist nur eine E-Mail möglich. Verwende den letzten Code oder warte kurz.')
      }
      try {
        begrenzen(schluessel,5)
        if (link) begrenzen('link:'+von.id,20)
      } catch (e) {
        if (e.status!==429) throw e
        return {status:429,html:eingabe('','Bitte warte zehn Minuten, bevor du einen neuen Code anforderst.')}
      }
      const versuch=versuche.get(schluessel)
      versuch.versand=Date.now()
      try {
        await codeSenden(mail,zweck,link)
      } catch (fehler) {
        if (!link) throw fehler
        delete versuch.versand
        return {status:503,html:anfordern(pfad,'Der Code konnte nicht verschickt werden. Bitte versuche es erneut.',link,von.name)}
      }
      return eingabe('',felder.erneut?'Der neue Code kommt per E-Mail, sofern die Adresse berechtigt ist.':'')
    }
    pruefe(false,404)
  }
  return {begrenzen,hilfsdienst,tauschMerken,sitzung,sitzungen,beenden,verlaengern,bearbeiten,einladen,passkeyBeginnen,passkeys}
}
