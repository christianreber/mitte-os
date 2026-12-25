import pg from 'pg'
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { migrationen } from './migrationen.mjs'
import { wiederherstellen } from './sicherung.mjs'

// Die Probe spricht nur mit einem lokalen PostgreSQL-Server. Es gibt keinen Mailversand.
const ordner=process.argv[2]
const host=process.env.MITTE_TEST_SOCKET
if (!ordner || !host?.startsWith('/')) throw new Error('Sicherungsordner und lokalen PostgreSQL-Socket angeben.')
const ziel='mitte_probe_'+randomUUID().replaceAll('-','')
const optionen={host,user:process.env.USER,port:Number(process.env.MITTE_TEST_PORT||5432)}
const admin=new pg.Client({...optionen,database:'postgres'})
await admin.connect()
try { await admin.query('CREATE DATABASE '+ziel) } finally { await admin.end() }
const pool=new pg.Pool({...optionen,database:ziel})
const dateien=join(process.cwd(),'daten',ziel)
const aufraeumen=process.argv.includes('--aufraeumen')
try {
  await mkdir(dateien,{recursive:true,mode:0o700})
  await pool.query(await readFile(new URL('schema.sql',import.meta.url),'utf8'))
  await migrationen(pool,{anwenden:true})
  const bericht=await wiederherstellen(pool,name=>readFile(join(ordner,name)),{
    schreiben:b=>writeFile(join(dateien,b.pfad),b.puffer,{flag:'wx',mode:0o600})
  })
  console.log('Probe erfolgreich',ziel,dateien,bericht)
} catch {
  console.error('Probe fehlgeschlagen.',ziel)
  process.exitCode=1
} finally {
  await pool.end()
  if (aufraeumen) {
    const lokal=new pg.Client({...optionen,database:'postgres'})
    try {
      await lokal.connect()
      await lokal.query('DROP DATABASE '+ziel)
    } finally {
      await lokal.end()
      await rm(dateien,{recursive:true,force:true})
    }
  }
}
