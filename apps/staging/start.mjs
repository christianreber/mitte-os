import { conferenceAccess } from '../api/conference.mjs'
import { recordingAccess, recordingService } from './recording-storage.mjs'
import pg from 'pg'
import { startRecap } from './recap.mjs'
import { target, dayCycle } from './backup.mjs'
import { sesDelivery } from '../api/delivery.mjs'
import { loadFile as readFile, integrate, stagingSite } from '../api/website.mjs'
import { deletionRun } from './account-deletion.mjs'
import { service } from './service.mjs'
import { devinEnvironment } from '../api/devin.mjs'
import { botRegistry, createBots } from './bots.mjs'
import { botService } from './bot-service.mjs'
import { githubQuery } from '../api/github.mjs'
import { karmaService } from './karma.mjs'
import { mobileConfiguration } from './mobile.mjs'
import { provider } from './supabase.mjs'
import { guardDuty } from './virus-scan.mjs'
import { address } from './access.mjs'

const env=process.env
function required(name) {
  if (!env[name]) throw new Error('Staging-Einstellung fehlt – '+name)
  return env[name]
}
const testMode=env.MITTE_BETRIEB==='test'
if (env.RENDER_GIT_BRANCH!==(testMode?'staging':'main')) throw new Error('Zweig und Betriebsart passen nicht zusammen.')
if (testMode && Object.keys(env).some(k=>/^MITTE_(SES|SICHERUNG)_/.test(k))) {
  throw new Error('Der Testdienst darf keine Versand- oder Sicherungszugänge erhalten.')
}
const origin='https://'+required('RENDER_EXTERNAL_HOSTNAME')
const project=required('MITTE_STAGING_PROJEKT')
const database=required('MITTE_STAGING_DATENBANK')
if (!URL.canParse(database)) throw new Error('Datenbankadresse ungültig.')
const url=new URL(database)
const direct=url.hostname==='db.'+project+'.supabase.co'
const pooler=url.hostname.endsWith('.pooler.supabase.com') && url.username.endsWith('.'+project)
if (!/^[a-z0-9]{20}$/.test(project) || !['postgresql:','postgres:'].includes(url.protocol) ||
    !(direct || pooler) || url.search || url.hash || url.pathname!=='/postgres') {
  throw new Error('Datenbank und Staging-Projekt prüfen. Die Verbindung muss ohne URL-Optionen angegeben sein.')
}
const key=env.MITTE_SUPABASE_SECRET
const isPublic=required('MITTE_SUPABASE_PUBLIC')
const supabase=key?provider('https://'+project+'.supabase.co',isPublic,key):null
const pool=new pg.Pool({connectionString:url.href,max:5,connectionTimeoutMillis:10000,
  ssl:{rejectUnauthorized:true,...(env.MITTE_STAGING_CA?{ca:env.MITTE_STAGING_CA.replaceAll('\\n','\n')}:{})}})
pool.on('error',()=>console.error('Verbindung zur Datenbank unterbrochen'))

try {
  // Enable only after approval and database migration. Staging shares real data.
  const ios=env.MITTE_IOS && !testMode?mobileConfiguration(JSON.parse(env.MITTE_IOS),'https://mitte.de'):undefined
  if (ios) {
    if (required('MITTE_WEITERLEITUNG').length<32) throw new Error('Zugang für die iPhone-Weiterleitung ist zu kurz.')
    await pool.query('SELECT g.zugriff,f.nachweis,v.wert,i.fassung FROM mitte.mobil_geraet g,mitte.mobil_freigabe f,mitte.mobil_verbraucht v,mitte.mobil_vorgang i LIMIT 0')
  }
  const homePage=await readFile('/',stagingSite)
  if (!integrate(homePage.inhalt.toString(),null,true).includes('href="/registrieren"')) {
    throw new Error('Das Kontomenü der Website fehlt.')
  }
  // Before the first send, also check the extensions of the shared database.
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
  const check=guardDuty(env)
  const storage=await supabase?.speicher({einrichten:!testMode,
    speicherStand:testMode && check?env.MITTE_STAGING_MARKDOWN_STAND:undefined})
  if (storage) storage.pruefen=check
  if (!check) console.warn('Virenprüfung fehlt. Neue PDFs, Videos und Markdown-Dateien sind gesperrt.')
  let finish,delivery
  const testDelivery=testMode && env.MITTE_TESTVERSAND==='aktiv'
  if (!testMode || testDelivery) {
    delivery=sesDelivery(testMode?{
      MITTE_SES_ID:required('MITTE_TESTVERSAND_ID'),
      MITTE_SES_SCHLUESSEL:required('MITTE_TESTVERSAND_SCHLUESSEL'),
      MITTE_SES_MODUS:'automatisch',MITTE_SES_TESTADRESSEN:'updates@mitte.de',MITTE_TESTVERSAND:'aktiv'
    }:env)
    await delivery.pruefen()
    const deliveryCheck=setInterval(delivery.pruefen,5*60*1000)
    deliveryCheck.unref()
  }
  if (!testMode) {
    const administration=address.parse(required('MITTE_STAGING_VERWALTUNG'))
    if (!delivery.erlaubt(administration)) throw new Error('Die Verwaltung braucht ein freigegebenes Postfach.')
    await pool.query(`INSERT INTO mitte.konto(mail,verwaltung)
      SELECT $1,true WHERE NOT EXISTS (SELECT 1 FROM mitte.konto WHERE verwaltung)
      ON CONFLICT DO NOTHING`,[administration])
    const check=await pool.query('SELECT 1 FROM mitte.konto WHERE mail=$1 AND verwaltung AND aktiv',[administration])
    if (!check.rowCount) throw new Error('Die Verwaltung stimmt nicht mit der Datenbank überein.')
    await createBots(pool)
    if (storage && env.MITTE_SICHERUNG_SPEICHER) finish=dayCycle(pool,storage,target(env))
    else console.warn('Datensicherung nicht eingerichtet')
  }
  // If an approval is missing, keep the old service running.
  await pool.query('SELECT k.teilnahme,m.stand FROM mitte.konto k,mitte.meldung m LIMIT 0')
  const liveEvents=!testMode && env.MITTE_TERMINE==='aktiv'
  const video=testMode || liveEvents?conferenceAccess(env):undefined
  if (testMode || liveEvents) {
    await pool.query('SELECT e.umfrage,t.inhalt FROM mitte.eintrag e,mitte.termin t LIMIT 0')
    if (Object.keys(env).some(k=>k.startsWith('LIVEKIT_')) && (!video || video.lokal)) throw new Error('Videozugang prüfen.')
  }
  const eventKey=testDelivery || liveEvents?env.MITTE_TERMINPOST_GEHEIMNIS:undefined
  if (liveEvents && (!video || !eventKey || !check)) throw new Error('Zugänge für Video, Kalender und Virenprüfung prüfen.')
  if (eventKey && eventKey.length<32) throw new Error('Empfangsschlüssel für Kalenderantworten prüfen.')
  const captures=video?recordingAccess(env):undefined
  // The table is only needed once the accesses are configured.
  if (captures) await pool.query('SELECT bildspur,bereinigt_am FROM mitte.aufnahme LIMIT 0')
  const recording=captures && {speicher:captures.speicher,dienst:recordingService(video,captures.ziel)}
  // Without a key, the bot stays visible and answers with a notice. Never log the reason with its value.
  const adapters=testMode?null:botRegistry(devinEnvironment(env))
  for (const a of adapters?.values()??[]) if (!a.isConfigured()) console.warn(a.title+' ist nicht eingerichtet.',a.reason)
  const bots=adapters && botService(pool,adapters)
  // Independent of the bot service: the merge often comes long after the session at Devin has gone quiet.
  const karma=testMode?null:karmaService(pool,githubQuery(env),{onReply:circle=>bots.announce(circle)})
  karma?.start()
  const server=service({ios,bots,aufnahme: recording,pool,liveTermine: liveEvents,video,terminschluessel: eventKey,weiterleitung:env.MITTE_WEITERLEITUNG,postschluessel:testMode?undefined:env.MITTE_POST_GEHEIMNIS,anbieter:supabase,speicher: storage,versand: delivery,testbetrieb: testMode,testversand: testDelivery,anschrift:env.MITTE_ANSCHRIFT,ursprung: origin,links:'https://mitte.de',
    // The browser sees its own domain, not the address of the service behind Cloudflare.
    passkeys:{ursprung:testMode?'https://staging.mitte.de':'https://mitte.de',domain:'mitte.de'}})
  const stop=!testMode && supabase?startRecap(pool,delivery,server.postausgang):null
  const deletions=!testMode && supabase?deletionRun(pool,supabase,storage):null
  server.listen(Number(env.PORT||10000),'0.0.0.0',()=>console.log(supabase?'MITTE bereit':'MITTE geschlossen. Supabase-Schlüssel fehlt.'))
  process.once('SIGTERM',()=>{
    finish?.()
    deletions?.()
    server.close(async()=>{
      await stop?.()
      await bots?.stop()
      await karma?.stop()
      await server.postausgang.warten()
      await server.aufnahmen?.warten()
      await pool.end()
    })
  })
} catch (error) {
  console.error('Staging kann nicht starten. Bitte prüfe die Dienstkonfiguration.',error.name,
    /^[A-Z0-9_]{3,48}$/.test(error.code)?error.code:'',Number(error.statusCode)||'')
  await pool.end()
  process.exitCode=1
}
