import { konferenzZugang } from '../api/konferenz.mjs'
import { aufnahmeZugang, aufnahmedienst } from './aufnahmespeicher.mjs'
import pg from 'pg'
import { rueckblickStarten } from './rueckblick.mjs'
import { ziel, tageslauf } from './sicherung.mjs'
import { sesVersand } from '../api/versand.mjs'
import { dateiLesen, integrieren, stagingseite } from '../api/website.mjs'
import { loeschlauf } from './kontoloeschung.mjs'
import { dienst } from './dienst.mjs'
import { devinUmgebung } from '../api/devin.mjs'
import { botregister, botsAnlegen } from './bots.mjs'
import { botdienst } from './botdienst.mjs'
import { githubAbfrage } from '../api/github.mjs'
import { karmadienst } from './karma.mjs'
import { mobilKonfiguration } from './mobil.mjs'
import { anbieter } from './supabase.mjs'
import { guardDuty } from './virenpruefung.mjs'
import { adresse } from './zugang.mjs'

const env=process.env
function erforderlich(name) {
  if (!env[name]) throw new Error('Staging-Einstellung fehlt – '+name)
  return env[name]
}
const testbetrieb=env.MITTE_BETRIEB==='test'
if (env.RENDER_GIT_BRANCH!==(testbetrieb?'staging':'main')) throw new Error('Zweig und Betriebsart passen nicht zusammen.')
if (testbetrieb && Object.keys(env).some(k=>/^MITTE_(SES|SICHERUNG)_/.test(k))) {
  throw new Error('Der Testdienst darf keine Versand- oder Sicherungszugänge erhalten.')
}
const ursprung='https://'+erforderlich('RENDER_EXTERNAL_HOSTNAME')
const projekt=erforderlich('MITTE_STAGING_PROJEKT')
const datenbank=erforderlich('MITTE_STAGING_DATENBANK')
if (!URL.canParse(datenbank)) throw new Error('Datenbankadresse ungültig.')
const url=new URL(datenbank)
const direkt=url.hostname==='db.'+projekt+'.supabase.co'
const pooler=url.hostname.endsWith('.pooler.supabase.com') && url.username.endsWith('.'+projekt)
if (!/^[a-z0-9]{20}$/.test(projekt) || !['postgresql:','postgres:'].includes(url.protocol) ||
    !(direkt || pooler) || url.search || url.hash || url.pathname!=='/postgres') {
  throw new Error('Datenbank und Staging-Projekt prüfen. Die Verbindung muss ohne URL-Optionen angegeben sein.')
}
const schluessel=env.MITTE_SUPABASE_SECRET
const oeffentlich=erforderlich('MITTE_SUPABASE_PUBLIC')
const supabase=schluessel?anbieter('https://'+projekt+'.supabase.co',oeffentlich,schluessel):null
const pool=new pg.Pool({connectionString:url.href,max:5,connectionTimeoutMillis:10000,
  ssl:{rejectUnauthorized:true,...(env.MITTE_STAGING_CA?{ca:env.MITTE_STAGING_CA.replaceAll('\\n','\n')}:{})}})
pool.on('error',()=>console.error('Verbindung zur Datenbank unterbrochen'))

try {
  // Erst nach Freigabe und Datenbankmigration einschalten. Staging teilt echte Daten.
  const ios=env.MITTE_IOS && !testbetrieb?mobilKonfiguration(JSON.parse(env.MITTE_IOS),'https://mitte.de'):undefined
  if (ios) {
    if (erforderlich('MITTE_WEITERLEITUNG').length<32) throw new Error('Zugang für die iPhone-Weiterleitung ist zu kurz.')
    await pool.query('SELECT g.zugriff,f.nachweis,v.wert,i.fassung FROM mitte.mobil_geraet g,mitte.mobil_freigabe f,mitte.mobil_verbraucht v,mitte.mobil_vorgang i LIMIT 0')
  }
  const startseite=await dateiLesen('/',stagingseite)
  if (!integrieren(startseite.inhalt.toString(),null,true).includes('href="/registrieren"')) {
    throw new Error('Das Kontomenü der Website fehlt.')
  }
  // Vor dem ersten Versand auch die Erweiterungen der gemeinsamen Datenbank prüfen.
  await pool.query('SELECT k.persoenlich,k.beigetreten,e.angelegt,e.erledigt_am,e.weitere,e.zusatz,e.gegenstimmen FROM mitte.konto k CROSS JOIN mitte.eintrag e LIMIT 0')
  const index=await pool.query("SELECT 1 WHERE to_regclass('mitte.ein_rueckblick') IS NOT NULL")
  if (!index.rowCount) throw Object.assign(new Error('Datenbank für Rückblicke fehlt.'),{code:'SCHEMA_FEHLT'})
  await pool.query('SELECT b.konto,v.notiz FROM mitte.bewerbung b JOIN mitte.bewerbungsverlauf v ON v.bewerbung=b.id LIMIT 0')
  await pool.query('SELECT b.profil,v.referenz,a.bis FROM mitte.bewerbung b,mitte.bewerbungsverlauf v,mitte.antwortweg a LIMIT 0')
  await pool.query('SELECT wechsel,antrag FROM mitte.rueckweg LIMIT 0')
  await pool.query('SELECT passkey_bis,passkey_abfrage FROM mitte.sitzung LIMIT 0')
  await pool.query('SELECT beitragskonto FROM mitte.konto LIMIT 0')
  await pool.query('SELECT p.ursprung,v.konto,v.geheimnis,e.zeit FROM mitte.mcp_programm p,mitte.mcp_verbindung v,mitte.mcp_verbraucht e LIMIT 0')
  const passkeys=await pool.query("SELECT 1 WHERE to_regclass('mitte.passkey') IS NOT NULL")
  if (!passkeys.rowCount) throw Object.assign(new Error('Datenbank für Passkeys fehlt.'),{code:'SCHEMA_FEHLT'})
  const pruefen=guardDuty(env)
  const speicher=await supabase?.speicher({einrichten:!testbetrieb,
    speicherStand:testbetrieb && pruefen?env.MITTE_STAGING_MARKDOWN_STAND:undefined})
  if (speicher) speicher.pruefen=pruefen
  if (!pruefen) console.warn('Virenprüfung fehlt. Neue PDFs, Videos und Markdown-Dateien sind gesperrt.')
  let beenden,versand
  const testversand=testbetrieb && env.MITTE_TESTVERSAND==='aktiv'
  if (!testbetrieb || testversand) {
    versand=sesVersand(testbetrieb?{
      MITTE_SES_ID:erforderlich('MITTE_TESTVERSAND_ID'),
      MITTE_SES_SCHLUESSEL:erforderlich('MITTE_TESTVERSAND_SCHLUESSEL'),
      MITTE_SES_MODUS:'automatisch',MITTE_SES_TESTADRESSEN:'updates@mitte.de',MITTE_TESTVERSAND:'aktiv'
    }:env)
    await versand.pruefen()
    const versandpruefung=setInterval(versand.pruefen,5*60*1000)
    versandpruefung.unref()
  }
  if (!testbetrieb) {
    const verwaltung=adresse.parse(erforderlich('MITTE_STAGING_VERWALTUNG'))
    if (!versand.erlaubt(verwaltung)) throw new Error('Die Verwaltung braucht ein freigegebenes Postfach.')
    await pool.query(`INSERT INTO mitte.konto(mail,verwaltung)
      SELECT $1,true WHERE NOT EXISTS (SELECT 1 FROM mitte.konto WHERE verwaltung)
      ON CONFLICT DO NOTHING`,[verwaltung])
    const pruefung=await pool.query('SELECT 1 FROM mitte.konto WHERE mail=$1 AND verwaltung AND aktiv',[verwaltung])
    if (!pruefung.rowCount) throw new Error('Die Verwaltung stimmt nicht mit der Datenbank überein.')
    await botsAnlegen(pool)
    if (speicher && env.MITTE_SICHERUNG_SPEICHER) beenden=tageslauf(pool,speicher,ziel(env))
    else console.warn('Datensicherung nicht eingerichtet')
  }
  // Bei einer fehlenden Freigabe den alten Dienst weiterlaufen lassen.
  await pool.query('SELECT k.teilnahme,m.stand FROM mitte.konto k,mitte.meldung m LIMIT 0')
  const liveTermine=!testbetrieb && env.MITTE_TERMINE==='aktiv'
  const video=testbetrieb || liveTermine?konferenzZugang(env):undefined
  if (testbetrieb || liveTermine) {
    await pool.query('SELECT e.umfrage,t.inhalt FROM mitte.eintrag e,mitte.termin t LIMIT 0')
    if (Object.keys(env).some(k=>k.startsWith('LIVEKIT_')) && (!video || video.lokal)) throw new Error('Videozugang prüfen.')
  }
  const terminschluessel=testversand || liveTermine?env.MITTE_TERMINPOST_GEHEIMNIS:undefined
  if (liveTermine && (!video || !terminschluessel || !pruefen)) throw new Error('Zugänge für Video, Kalender und Virenprüfung prüfen.')
  if (terminschluessel && terminschluessel.length<32) throw new Error('Empfangsschlüssel für Kalenderantworten prüfen.')
  const mitschnitte=video?aufnahmeZugang(env):undefined
  // Die Tabelle wird erst gebraucht, wenn die Zugänge hinterlegt sind.
  if (mitschnitte) await pool.query('SELECT bildspur,bereinigt_am FROM mitte.aufnahme LIMIT 0')
  const aufnahme=mitschnitte && {speicher:mitschnitte.speicher,dienst:aufnahmedienst(video,mitschnitte.ziel)}
  // Ohne Schlüssel bleibt der Bot sichtbar und antwortet mit einem Hinweis. Den Grund nie samt Wert protokollieren.
  const adapter=testbetrieb?null:botregister(devinUmgebung(env))
  for (const a of adapter?.values()??[]) if (!a.isConfigured()) console.warn(a.titel+' ist nicht eingerichtet.',a.grund)
  const bots=adapter && botdienst(pool,adapter)
  // Unabhängig vom Botdienst: Der Merge kommt oft erst, wenn die Sitzung bei Devin längst ruht.
  const karma=testbetrieb?null:karmadienst(pool,githubAbfrage(env))
  karma?.starten()
  const server=dienst({ios,bots,aufnahme,pool,liveTermine,video,terminschluessel,weiterleitung:env.MITTE_WEITERLEITUNG,postschluessel:testbetrieb?undefined:env.MITTE_POST_GEHEIMNIS,anbieter:supabase,speicher,versand,testbetrieb,testversand,anschrift:env.MITTE_ANSCHRIFT,ursprung,links:'https://mitte.de',
    // Der Browser sieht die eigene Domain, nicht die Adresse des Dienstes hinter Cloudflare.
    passkeys:{ursprung:testbetrieb?'https://staging.mitte.de':'https://mitte.de',domain:'mitte.de'}})
  const stoppen=!testbetrieb && supabase?rueckblickStarten(pool,versand,server.postausgang):null
  const loeschungen=!testbetrieb && supabase?loeschlauf(pool,supabase,speicher):null
  server.listen(Number(env.PORT||10000),'0.0.0.0',()=>console.log(supabase?'MITTE bereit':'MITTE geschlossen. Supabase-Schlüssel fehlt.'))
  process.once('SIGTERM',()=>{
    beenden?.()
    loeschungen?.()
    server.close(async()=>{
      await stoppen?.()
      await bots?.stoppen()
      await karma?.stoppen()
      await server.postausgang.warten()
      await server.aufnahmen?.warten()
      await pool.end()
    })
  })
} catch (fehler) {
  console.error('Staging kann nicht starten. Bitte prüfe die Dienstkonfiguration.',fehler.name,
    /^[A-Z0-9_]{3,48}$/.test(fehler.code)?fehler.code:'',Number(fehler.statusCode)||'')
  await pool.end()
  process.exitCode=1
}
