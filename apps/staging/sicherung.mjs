import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import { createHash, randomUUID } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { botBereit } from './bots.mjs'
import { karmaBereit } from './karma.mjs'
import { transaktion } from './daten.mjs'

const pruefsumme=puffer=>createHash('sha256').update(puffer).digest('base64')
// Ältere Sicherungen enthalten noch keine Bewerbungen, Termine oder Bots und bleiben einlesbar.
const spaeter=['bewerbung','bewerbungsverlauf','termin','meldung','bot_sitzung','bot_pr']
const tabellen=['konto','eintrag','bild','hinweis',...spaeter]

export function ziel(env) {
  const {MITTE_SICHERUNG_ID:accessKeyId,MITTE_SICHERUNG_SCHLUESSEL:secretAccessKey,MITTE_SICHERUNG_SPEICHER:Bucket}=env
  if (!(accessKeyId && secretAccessKey && Bucket)) throw new Error('Ziel der Datensicherung fehlt.')
  const client=new S3Client({region:'eu-central-1',credentials:{accessKeyId,secretAccessKey},
    requestHandler:{connectionTimeout:5000,requestTimeout:30000,throwOnRequestTimeout:true}})
  return async (Key,Body)=>{
    const ChecksumSHA256=pruefsumme(Body)
    const antwort=await client.send(new PutObjectCommand({Bucket,Key,Body,ChecksumSHA256,
      IfNoneMatch:'*',ServerSideEncryption:'AES256',ContentType:'application/octet-stream'}))
    if (antwort.ChecksumSHA256!==ChecksumSHA256) throw new Error('Prüfsumme der Sicherung fehlt oder stimmt nicht.')
  }
}

export function sichern(pool,speicher,schreiben) {
  return transaktion(pool,async db=>{
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
    const {rows:[{frei,tag}]}=await db.query(`SELECT pg_try_advisory_xact_lock(8746553) AS frei,
      to_char(now() AT TIME ZONE 'Europe/Berlin','YYYY-MM-DD') AS tag`)
    if (!frei || (await db.query('SELECT 1 FROM mitte.sicherung WHERE tag=$1',[tag])).rowCount) return false
    // Abgeschlossene Fälle nach Ablauf der Aufbewahrung vor dem nächsten Tagesstand entfernen.
    await db.query("DELETE FROM mitte.meldung WHERE entschieden<now()-interval '6 months'")
    const pfad='mitte/'+tag+'/'+randomUUID()+'/'
    const daten={format:1,tag,pruefsummen:{}}
    for (const t of tabellen) {
      // Der Hauptdienst sichert auch vor den Erweiterungen 013 und 014 weiter.
      if (t==='bot_sitzung' && !await botBereit(db) || t==='bot_pr' && !await karmaBereit(db)) { daten[t]=[]; continue }
      // Ersetzte Profilfotos sind im Speicher bereits gelöscht.
      const abfrage=t==='bild'?`SELECT b.* FROM mitte.bild b JOIN mitte.eintrag e ON e.bereich=b.bereich AND e.id=b.eintrag
        WHERE b.bereich<>'profil' OR b.id=e.inhalt->>'foto' OR EXISTS (
          SELECT 1 FROM mitte.meldung m WHERE m.bereich='profil' AND m.eintrag=e.id AND m.stand='offen'
            AND m.original#>>'{inhalt,foto}'=b.id)`
        // Als Text, sonst verschiebt die Zeitzone das Eingangsdatum um einen Tag.
        :t==='bewerbung'?'SELECT *,eingang::text AS eingang FROM mitte.bewerbung':'SELECT * FROM mitte.'+t
      daten[t]=(await db.query(abfrage)).rows
    }
    // Die Lesesicht kann älter sein als die gerade erworbene Sperre. Den Tag
    // deshalb vor dem ersten Upload reservieren. Sichtbar wird er erst mit COMMIT.
    await db.query('INSERT INTO mitte.sicherung(tag,pfad,dateien,eintraege) VALUES ($1,$2,$3,$4)',
      [tag,pfad,daten.bild.length,daten.eintrag.length])
    const fehlend=[]
    for (const b of daten.bild) {
      let inhalt
      try { inhalt=await speicher.lesen(b.pfad) }
      catch { /* Andere Anhänge weiterhin sichern. */ }
      if (!inhalt?.length) { fehlend.push(b.id); continue }
      await schreiben(pfad+'dateien/'+b.id,inhalt)
      daten.pruefsummen[b.id]=pruefsumme(inhalt)
    }
    if (fehlend.length) {
      await schreiben(pfad+'unvollstaendig.json.gz',gzipSync(JSON.stringify({...daten,fehlend})))
      // Die Reservierung wird zurückgenommen. Der Tageslauf versucht es erneut.
      throw new Error('Anhang fehlt. Sicherung unvollständig.')
    }
    // Erst diese Datei macht den Ordner zu einem vollständigen Wiederherstellungspunkt.
    await schreiben(pfad+'stand.json.gz',gzipSync(JSON.stringify(daten)))
    return true
  }).catch(fehler=>{
    // Genau dieser Konflikt bedeutet, dass ein anderer Lauf erfolgreich war.
    if (fehler.code==='23505' && fehler.schema==='mitte' && fehler.constraint==='sicherung_pkey') return false
    throw fehler
  })
}

export function tageslauf(pool,speicher,schreiben) {
  let lauf
  function pruefen() {
    lauf??=sichern(pool,speicher,schreiben).then(neu=>{
      if (neu) console.log('Datensicherung vollständig')
    }).catch(fehler=>console.error('Datensicherung fehlgeschlagen',
      /^[a-zA-Z0-9_]{2,44}$/.test(fehler.name)?fehler.name:'Fehler',fehler.$metadata?.httpStatusCode||''))
      .finally(()=>{lauf=null})
    return lauf
  }
  pruefen()
  const timer=setInterval(pruefen,30*60*1000)
  timer.unref()
  return ()=>clearInterval(timer)
}

export async function wiederherstellen(pool,lesen,speicher) {
  const daten=JSON.parse(gunzipSync(await lesen('stand.json.gz')).toString())
  for (const t of spaeter) daten[t]??=[]
  if (daten.format!==1 || tabellen.some(t=>!Array.isArray(daten[t]))) throw new Error('Sicherungsformat ungültig.')
  await transaktion(pool,async db=>{
    const {rows:[{name}]}=await db.query('SELECT current_database() AS name')
    if (!/^mitte_(test|probe)_[a-z0-9_]+$/.test(name)) throw new Error('Nur eine getrennte Prüfdatenbank ist zulässig.')
    await db.query('LOCK TABLE mitte.konto IN EXCLUSIVE MODE')
    if ((await db.query('SELECT 1 FROM mitte.konto LIMIT 1')).rowCount) throw new Error('Ziel ist nicht leer.')
    for (const t of tabellen) {
      // Eine Probe darf keine alten Nachrichten versenden oder Zugänge freigeben.
      if (t==='hinweis') for (const h of daten.hinweis) if (h.status==='offen') h.status='gesperrt'
      if (t==='konto') for (const k of daten.konto) { k.aktiv=false; k.generation++ }
      // Auch ein Bot nimmt nach der Wiederherstellung kein altes Gespräch von selbst auf.
      if (t==='bot_sitzung') for (const s of daten.bot_sitzung) Object.assign(s,{aktiv:false,naechste:null,sperre:null,gesperrt_bis:null})
      if (t==='bot_pr') for (const p of daten.bot_pr) p.naechste=null
      await db.query('INSERT INTO mitte.'+t+' OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::mitte.'+t+',$1)',[JSON.stringify(daten[t])])
    }
    for (const [t,f] of [['konto','id'],['eintrag','erstellt'],['hinweis','id'],['bewerbung','id'],['bewerbungsverlauf','id']]) {
      await db.query("SELECT setval(pg_get_serial_sequence('mitte."+t+"','"+f+"'),COALESCE(max("+f+"),0)+1,false) FROM mitte."+t)
    }
    await db.query(`SELECT setval('mitte.aufgabennummer',COALESCE(max((inhalt->>'nummer')::int),0)+1,false)
      FROM mitte.eintrag WHERE bereich='aufgaben'`)
    for (const b of daten.bild) {
      if (!/^[a-f0-9]{16}$/.test(b.id) || !/^[a-f0-9-]+$/.test(b.pfad)) throw new Error('Ungültiger Dateiname.')
      const puffer=await lesen('dateien/'+b.id)
      if (pruefsumme(puffer)!==daten.pruefsummen[b.id]) throw new Error('Anhang beschädigt.')
      await speicher.schreiben({...b,puffer})
    }
    await db.query('UPDATE mitte.stand SET version=version+1')
  })
  return {tag:daten.tag,konten:daten.konto.length,eintraege:daten.eintrag.length,dateien:daten.bild.length}
}
