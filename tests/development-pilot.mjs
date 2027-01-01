// Loopback-only test server. The child manager owns its database and jobs.
// Shutting down the entire launcher also stops that manager.
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import pg from 'pg'
import {startAccess} from '../apps/development/access.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'

const {MITTE_TEST_SOCKET:host,MITTE_TEST_PORT,USER:user}=process.env
if (!host?.startsWith('/') || process.env.RENDER || process.env.PREVIEW_DATA_DIR || process.env.DATABASE_URL) {
  throw new Error('Use an isolated local test cluster')
}
const port=Number(MITTE_TEST_PORT||5432)
const instance=new pg.Client({host,port,user,database:'postgres'})
await instance.connect()
const database='mitte_development_'+randomUUID().replaceAll('-','')
const dir=await mkdtemp(join(tmpdir(),'mitte-development-'))
const path=join(dir,'invites.json')
const token=randomUUID(),accessToken=randomUUID()
const probe=createServer().listen(0,'127.0.0.1')
await once(probe,'listening')
const listen=String(probe.address().port)
await new Promise(resolve=>probe.close(resolve))
let child,authority,created=false
async function finish() {
  if (child && child.exitCode===null && child.signalCode===null) {
    const ended=once(child,'exit')
    child.kill('SIGTERM')
    await ended
  }
  if (authority) await new Promise(resolve=>authority.close(resolve))
  if (created) await instance.query('DROP DATABASE '+database)
  await instance.end()
  await rm(dir,{recursive:true,force:true})
}
try {
  await instance.query('CREATE DATABASE '+database)
  created=true
  process.env.MITTE_WEB='expo'
  process.env.DEVELOPMENT_MANAGER_TOKEN=token
  process.env.DEVELOPMENT_MANAGER_URL='http://127.0.0.1:'+listen
  const {preview}=await import('./collaboration-preview.mjs')
  // Keep the ordinary collaboration fixtures untouched. This pilot alone
  // exercises five concurrent owners, plus Jonas as a negative control.
  for (const name of ['Toni','Alex']) {
    const uid=randomUUID()
    await preview.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',
      [name.toLowerCase()+'@example.org',name+' Beispiel',uid,onSignIn({meinungen:revision})])
    preview.konten.set(uid,'Mitte-Roadmap-2026!')
    preview.faktoren.add(uid)
  }
  const {rows}=await preview.pool.query('SELECT uid,name FROM mitte.konto WHERE mail=ANY($1)',[
    ['kim@example.org','max@example.org','lea@example.org','toni@example.org','alex@example.org']])
  await writeFile(path,JSON.stringify(Object.fromEntries(rows.map(row=>[row.uid,row.name]))),{mode:0o600})
  authority=await startAccess(preview.pool,accessToken)
  child=spawn(process.execPath,['apps/development/start.mjs'],{
    stdio:['ignore','inherit','inherit'],env:{
      PATH:process.env.PATH,HOME:process.env.HOME,USER:user,DOCKER_CONFIG:process.env.DOCKER_CONFIG,
      DEVELOPMENT_PG_SOCKET:host,DEVELOPMENT_PG_PORT:String(port),DEVELOPMENT_TEST_DATABASE:database,
      DEVELOPMENT_ACCESS_URL:'http://127.0.0.1:'+authority.address().port,DEVELOPMENT_ACCESS_TOKEN:accessToken,
      DEVELOPMENT_MANAGER_TOKEN:token,DEVELOPMENT_MANAGER_PORT:listen,DEVELOPMENT_INVITES:path
    }
  })
  console.log('Isolated pilot at '+preview.ort+'/os/entwicklung')
  await new Promise((resolve,reject)=>{
    child.once('error',reject)
    child.once('exit',()=>reject(new Error('Session manager stopped unexpectedly')))
    for (const signal of ['SIGINT','SIGTERM']) process.once(signal,resolve)
  })
} catch (error) {
  process.emit('SIGTERM')
  throw error
} finally {
  await finish()
}
