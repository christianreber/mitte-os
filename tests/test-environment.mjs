import { registration } from './profile.mjs'
import { revision } from '../apps/staging/participation.mjs'
import {migrations} from '../apps/staging/migrations.mjs'
import pg from 'pg'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { service } from '../apps/staging/service.mjs'

export async function testEnvironment(t,port=0,closed=false,testMode=false,machine='127.0.0.1',mailKey,video,testDelivery=false,localPreview=false,liveEvents=false,recording,ios,redirect,persistence) {
  const host=process.env.MITTE_TEST_SOCKET
  const windows=process.platform==='win32'
  const portTest=Number(process.env.MITTE_TEST_PORT||5432)
  // Windows has no PostgreSQL socket. Use only the dedicated local instance that was started.
  if (windows ? host!=='127.0.0.1' || portTest!==55892 || !process.env.MITTE_TEST_PASSWORT : !host?.startsWith('/')) {
    throw new Error('Eine isolierte lokale PostgreSQL-Testinstanz ist erforderlich.')
  }
  if (persistence && (!localPreview || windows || process.env.USER!=='preview' ||
      !/^\/tmp\/mitte-preview\.[A-Za-z0-9]{8}$/.test(host) || portTest!==55892)) {
    throw new Error('Persistent preview requires its own local database socket.')
  }
  const name=persistence?.name ?? 'mitte_test_'+randomUUID().replaceAll('-','')
  const connection={host,port:portTest,...(windows?
    {user:'mitte_test',password:process.env.MITTE_TEST_PASSWORT}:{user:process.env.USER})}
  const instance=new pg.Client({...connection,database:'postgres'})
  await instance.connect()
  if (persistence) await persistence.connect(instance)
  else await instance.query('CREATE DATABASE '+name)
  const pool=new pg.Pool({...connection,database:name})
  let server
  t.after(async()=>{
    await server?.postausgang.warten()
    await server?.aufnahmen?.warten()
    await pool.end()
    if (!persistence) await instance.query('DROP DATABASE '+name)
    await instance.end()
  })
  if (!persistence?.existing) {
    const schema=await readFile(new URL('../apps/staging/schema.sql',import.meta.url),'utf8')
    await pool.query(schema)
    await pool.query(schema)
  }
  await migrations(pool,{anwenden:true})
  const mails=[],accounts=new Map(),files=new Map(),factors=new Set()
  const storage=persistence?await persistence.files(pool):{
    // Only the local check database. No file goes to external services.
    async pruefen(){return 'NO_THREATS_FOUND'},
    async schreiben(b){files.set(b.pfad,b.puffer)},
    async groesse(path){return files.get(path).length},
    async lesen(path){return files.get(path)},
    async entfernen(path){files.delete(path)}
  }
  const delivery={
    erlaubt:mail=>mail.endsWith('@example.org'),
    async senden(mail,title,text,html,options){mails.push({mail,titel: title,text,html,optionen: options})}
  }
  const provider={
    async registrieren(mail,pw) {
      const uid=randomUUID()
      accounts.set(uid,pw)
      return uid
    },
    async entfernen(uid){accounts.delete(uid)},
    async passwort(uid,pw){accounts.set(uid,pw)},
    async anmelden(k,pw) {
      if (accounts.get(k.uid)!==pw) throw Object.assign(new Error(),{status:401})
      // For accounts in `faktoren`, the app counts as set up, as with Supabase.
      return {uri:factors.has(k.uid)||k.wechsel?undefined:'otpauth://totp/Test?secret=TESTWERT',
        bestaetigen:async code=>!k.wechsel && code==='123456',
        async wechsel(code) {
          if (code && code!=='123456') throw Object.assign(new Error(),{status:403})
          return {uri:'otpauth://totp/Test?secret=TESTWERT',bestaetigen:async value=>value==='123456'}
        }}
    }
  }
  const sourceOrigin='http://'+machine+':'+port
  // As in production, the address in the browser differs from the service's
  // address.
  const passkeys=port && !ios?undefined:{ursprung:testMode?'https://staging.mitte.de':'https://mitte.de',domain:'mitte.de'}
  const eventKey=testDelivery?randomUUID():undefined
  if (testDelivery) delivery.productive=()=>true
  if (localPreview && testDelivery) {
    const {eventMailbox}=await import('./event-mailbox.mjs')
    delivery.testpost=eventMailbox(mails,eventKey,()=>place)
  }
  server=service({ios,weiterleitung: redirect,aufnahme: recording,liveTermine: liveEvents,lokaleVorschau: localPreview,terminschluessel: eventKey,postschluessel: mailKey,video,testversand: testDelivery,pool,anbieter:closed?null:provider,speicher: storage,versand: delivery,ursprung: sourceOrigin,testbetrieb: testMode,passkeys})
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const place='http://'+machine+':'+server.address().port
  function browser() {
    const cookies=new Map()
    return async (route,fields,profile,origin=sourceOrigin)=>{
      const headers={cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),origin}
      let method='GET',body
      if (profile) {
        method=['/api/termine','/api/einladung','/api/einladungslink'].includes(route)?'POST':'PUT'
        headers['content-type']='application/json'
        headers['x-mitte-profil']=String(profile)
        if (fields instanceof FormData) {
          delete headers['content-type']
          body=fields
        } else if (method==='POST' && route!=='/api/termine') {
          delete headers['content-type']
          body=new URLSearchParams(fields)
        } else body=JSON.stringify(fields)
      } else if (fields==='HEAD') {
        method='HEAD'
      } else if (fields) {
        method='POST'
        // With null, an empty box can be simulated in the test.
        body=route==='/einladung/abschliessen'?registration({regeln:revision,meinungen:revision,...fields}):new URLSearchParams(fields)
      }
      const r=await fetch(place+route,{method,headers,body,redirect:'manual'})
      for (const cookie of r.headers.getSetCookie()) {
        const [name,value]=cookie.split(';')[0].split('=')
        cookies.set(name,value)
      }
      return r
    }
  }
  return {pool,ort: place,versand: delivery,post: mails,terminschluessel: eventKey,speicher: storage,dateien: files,browser,ursprung: sourceOrigin,anbieter: provider,name,faktoren: factors,ausgang:server.postausgang,aufnahmen:server.aufnahmen,konten: accounts}
}
