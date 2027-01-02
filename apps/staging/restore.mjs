import pg from 'pg'
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { migrations } from './migrations.mjs'
import { restore } from './backup.mjs'

// The rehearsal talks only to a local PostgreSQL server. No mail is sent.
const folder=process.argv[2]
const host=process.env.MITTE_TEST_SOCKET
if (!folder || !host?.startsWith('/')) throw new Error('Sicherungsordner und lokalen PostgreSQL-Socket angeben.')
const target='mitte_probe_'+randomUUID().replaceAll('-','')
const options={host,user:process.env.USER,port:Number(process.env.MITTE_TEST_PORT||5432)}
const admin=new pg.Client({...options,database:'postgres'})
await admin.connect()
try { await admin.query('CREATE DATABASE '+target) } finally { await admin.end() }
const pool=new pg.Pool({...options,database:target})
const files=join(process.cwd(),'daten',target)
const cleanUp=process.argv.includes('--aufraeumen')
try {
  await mkdir(files,{recursive:true,mode:0o700})
  await pool.query(await readFile(new URL('schema.sql',import.meta.url),'utf8'))
  await migrations(pool,{anwenden:true})
  const report=await restore(pool,name=>readFile(join(folder,name)),{
    schreiben:b=>writeFile(join(files,b.pfad),b.puffer,{flag:'wx',mode:0o600})
  })
  console.log('Probe erfolgreich',target,files,report)
} catch {
  console.error('Probe fehlgeschlagen.',target)
  process.exitCode=1
} finally {
  await pool.end()
  if (cleanUp) {
    const local=new pg.Client({...options,database:'postgres'})
    try {
      await local.connect()
      await local.query('DROP DATABASE '+target)
    } finally {
      await local.end()
      await rm(files,{recursive:true,force:true})
    }
  }
}
