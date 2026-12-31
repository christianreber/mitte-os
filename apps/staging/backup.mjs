import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import { createHash, randomUUID } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { botsReady } from './bots.mjs'
import { karmaReady } from './karma.mjs'
import { transaction } from './data.mjs'

const checksum=buffer=>createHash('sha256').update(buffer).digest('base64')
// Older backups do not contain applications, events, reactions or bots yet and remain readable.
const later=['bewerbung','bewerbungsverlauf','termin','meldung','reaktion','bot_sitzung','bot_pr']
const tables=['konto','eintrag','bild','hinweis',...later]

export function target(env) {
  const {MITTE_SICHERUNG_ID:accessKeyId,MITTE_SICHERUNG_SCHLUESSEL:secretAccessKey,MITTE_SICHERUNG_SPEICHER:Bucket}=env
  if (!(accessKeyId && secretAccessKey && Bucket)) throw new Error('Ziel der Datensicherung fehlt.')
  const client=new S3Client({region:'eu-central-1',credentials:{accessKeyId,secretAccessKey},
    requestHandler:{connectionTimeout:5000,requestTimeout:30000,throwOnRequestTimeout:true}})
  return async (Key,Body)=>{
    const ChecksumSHA256=checksum(Body)
    const reply=await client.send(new PutObjectCommand({Bucket,Key,Body,ChecksumSHA256,
      IfNoneMatch:'*',ServerSideEncryption:'AES256',ContentType:'application/octet-stream'}))
    if (reply.ChecksumSHA256!==ChecksumSHA256) throw new Error('Prüfsumme der Sicherung fehlt oder stimmt nicht.')
  }
}

export function backUp(pool,storage,write) {
  return transaction(pool,async db=>{
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
    const {rows:[{frei: free,tag: day}]}=await db.query(`SELECT pg_try_advisory_xact_lock(8746553) AS frei,
      to_char(now() AT TIME ZONE 'Europe/Berlin','YYYY-MM-DD') AS tag`)
    if (!free || (await db.query('SELECT 1 FROM mitte.sicherung WHERE tag=$1',[day])).rowCount) return false
    // Remove closed cases after the retention period has expired, before the next daily
    // snapshot.
    await db.query("DELETE FROM mitte.meldung WHERE entschieden<now()-interval '6 months'")
    const path='mitte/'+day+'/'+randomUUID()+'/'
    const data={format:1,tag: day,pruefsummen:{}}
    // Migrations 013, 014 and 015 are approved independently of this service.
    const {rows:[{chat}]}=await db.query("SELECT to_regclass('mitte.reaktion') IS NOT NULL AS chat")
    const missingTable={reaktion:!chat,bot_sitzung:!await botsReady(db),bot_pr:!await karmaReady(db)}
    for (const t of tables) {
      if (missingTable[t]) {
        data[t]=[]
        continue
      }
      // Replaced profile photos are already deleted in storage.
      const query=t==='bild'?`SELECT b.* FROM mitte.bild b JOIN mitte.eintrag e ON e.bereich=b.bereich AND e.id=b.eintrag
        WHERE b.bereich<>'profil' OR b.id=e.inhalt->>'foto' OR EXISTS (
          SELECT 1 FROM mitte.meldung m WHERE m.bereich='profil' AND m.eintrag=e.id AND m.stand='offen'
            AND m.original#>>'{inhalt,foto}'=b.id)`
        // As text, otherwise the time zone shifts the received date by one day.
        :t==='bewerbung'?'SELECT *,eingang::text AS eingang FROM mitte.bewerbung':'SELECT * FROM mitte.'+t
      data[t]=(await db.query(query)).rows
    }
    // The read view can be older than the lock just acquired. Therefore reserve
    // the day before the first upload. It only becomes visible with COMMIT.
    await db.query('INSERT INTO mitte.sicherung(tag,pfad,dateien,eintraege) VALUES ($1,$2,$3,$4)',
      [day,path,data.bild.length,data.eintrag.length])
    const missing=[]
    for (const b of data.bild) {
      let content
      try { content=await storage.lesen(b.pfad) }
      catch { /* Keep backing up other attachments. */ }
      if (!content?.length) { missing.push(b.id); continue }
      await write(path+'dateien/'+b.id,content)
      data.pruefsummen[b.id]=checksum(content)
    }
    if (missing.length) {
      await write(path+'unvollstaendig.json.gz',gzipSync(JSON.stringify({...data,fehlend: missing})))
      // The reservation is withdrawn. The daily run tries again.
      throw new Error('Anhang fehlt. Sicherung unvollständig.')
    }
    // Only this file turns the folder into a complete restore point.
    await write(path+'stand.json.gz',gzipSync(JSON.stringify(data)))
    return true
  }).catch(error=>{
    // Exactly this conflict means that another run succeeded.
    if (error.code==='23505' && error.schema==='mitte' && error.constraint==='sicherung_pkey') return false
    throw error
  })
}

export function dayCycle(pool,storage,write) {
  let run
  function check() {
    run??=backUp(pool,storage,write).then(fresh=>{
      if (fresh) console.log('Datensicherung vollständig')
    }).catch(error=>console.error('Datensicherung fehlgeschlagen',
      /^[a-zA-Z0-9_]{2,44}$/.test(error.name)?error.name:'Fehler',error.$metadata?.httpStatusCode||''))
      .finally(()=>{run=null})
    return run
  }
  check()
  const timer=setInterval(check,30*60*1000)
  timer.unref()
  return ()=>clearInterval(timer)
}

export async function restore(pool,read,storage) {
  const data=JSON.parse(gunzipSync(await read('stand.json.gz')).toString())
  for (const t of later) data[t]??=[]
  if (data.format!==1 || tables.some(t=>!Array.isArray(data[t]))) throw new Error('Sicherungsformat ungültig.')
  await transaction(pool,async db=>{
    const {rows:[{name}]}=await db.query('SELECT current_database() AS name')
    if (!/^mitte_(test|probe)_[a-z0-9_]+$/.test(name)) throw new Error('Nur eine getrennte Prüfdatenbank ist zulässig.')
    await db.query('LOCK TABLE mitte.konto IN EXCLUSIVE MODE')
    if ((await db.query('SELECT 1 FROM mitte.konto LIMIT 1')).rowCount) throw new Error('Ziel ist nicht leer.')
    for (const t of tables) {
      // A rehearsal must not send old messages or grant access.
      if (t==='hinweis') for (const h of data.hinweis) if (h.status==='offen') h.status='gesperrt'
      if (t==='konto') for (const k of data.konto) { k.aktiv=false; k.generation++ }
      // After the restore, a bot does not resume an old conversation on its own either.
      if (t==='bot_sitzung') for (const s of data.bot_sitzung) Object.assign(s,{aktiv:false,naechste:null,sperre:null,gesperrt_bis:null})
      if (t==='bot_pr') for (const p of data.bot_pr) p.naechste=null
      await db.query('INSERT INTO mitte.'+t+' OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::mitte.'+t+',$1)',[JSON.stringify(data[t])])
    }
    for (const [t,f] of [['konto','id'],['eintrag','erstellt'],['hinweis','id'],['bewerbung','id'],['bewerbungsverlauf','id']]) {
      await db.query("SELECT setval(pg_get_serial_sequence('mitte."+t+"','"+f+"'),COALESCE(max("+f+"),0)+1,false) FROM mitte."+t)
    }
    await db.query(`SELECT setval('mitte.aufgabennummer',COALESCE(max((inhalt->>'nummer')::int),0)+1,false)
      FROM mitte.eintrag WHERE bereich='aufgaben'`)
    for (const b of data.bild) {
      if (!/^[a-f0-9]{16}$/.test(b.id) || !/^[a-f0-9-]+$/.test(b.pfad)) throw new Error('Ungültiger Dateiname.')
      const buffer=await read('dateien/'+b.id)
      if (checksum(buffer)!==data.pruefsummen[b.id]) throw new Error('Anhang beschädigt.')
      await storage.schreiben({...b,puffer: buffer})
    }
    await db.query('UPDATE mitte.stand SET version=version+1')
  })
  return {tag:data.tag,konten:data.konto.length,eintraege:data.eintrag.length,dateien:data.bild.length}
}
