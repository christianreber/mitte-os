import { registrierung } from './profil.mjs'
import { fassung } from '../apps/staging/teilnahme.mjs'
import {migrationen} from '../apps/staging/migrationen.mjs'
import pg from 'pg'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { dienst } from '../apps/staging/dienst.mjs'

export function pruefumgebung(t,port,geschlossen,testbetrieb,rechner,postschluessel,video,testversand,lokaleVorschau,liveTermine,aufnahme,ios,weiterleitung) {
  return pruefdienst(t,{port,geschlossen,testbetrieb,rechner,postschluessel,video,testversand,lokaleVorschau,liveTermine,aufnahme,ios,weiterleitung})
}

export async function pruefdienst(t,{port=0,geschlossen=false,testbetrieb=false,rechner='127.0.0.1',postschluessel,video,
    testversand=false,lokaleVorschau=false,liveTermine=false,aufnahme,ios,weiterleitung,boat}) {
  const host=process.env.MITTE_TEST_SOCKET
  const windows=process.platform==='win32'
  const portTest=Number(process.env.MITTE_TEST_PORT||5432)
  // Windows hat keinen PostgreSQL-Socket. Nur die eigens gestartete lokale Instanz verwenden.
  if (windows ? host!=='127.0.0.1' || portTest!==55892 || !process.env.MITTE_TEST_PASSWORT : !host?.startsWith('/')) {
    throw new Error('Eine isolierte lokale PostgreSQL-Testinstanz ist erforderlich.')
  }
  const name='mitte_test_'+randomUUID().replaceAll('-','')
  const verbindung={host,port:portTest,...(windows?
    {user:'mitte_test',password:process.env.MITTE_TEST_PASSWORT}:{user:process.env.USER})}
  const instanz=new pg.Client({...verbindung,database:'postgres'})
  await instanz.connect()
  await instanz.query('CREATE DATABASE '+name)
  const pool=new pg.Pool({...verbindung,database:name})
  let server
  t.after(async()=>{
    await server?.postausgang.warten()
    await server?.aufnahmen?.warten()
    await pool.end()
    await instanz.query('DROP DATABASE '+name)
    await instanz.end()
  })
  const schema=await readFile(new URL('../apps/staging/schema.sql',import.meta.url),'utf8')
  await pool.query(schema)
  await pool.query(schema)
  await migrationen(pool,{anwenden:true})
  const post=[],konten=new Map(),dateien=new Map(),faktoren=new Set()
  const speicher={
    // Nur die lokale Prüfdatenbank. Keine Datei geht an externe Dienste.
    async pruefen(){return 'NO_THREATS_FOUND'},
    async schreiben(b){dateien.set(b.pfad,b.puffer)},
    async lesen(pfad){return dateien.get(pfad)},
    async entfernen(pfad){dateien.delete(pfad)}
  }
  const versand={
    erlaubt:mail=>mail.endsWith('@example.org'),
    async senden(mail,titel,text,html,optionen){post.push({mail,titel,text,html,optionen})}
  }
  const anbieter={
    async registrieren(mail,pw) {
      const uid=randomUUID()
      konten.set(uid,pw)
      return uid
    },
    async entfernen(uid){konten.delete(uid)},
    async passwort(uid,pw){konten.set(uid,pw)},
    async anmelden(k,pw) {
      if (konten.get(k.uid)!==pw) throw Object.assign(new Error(),{status:401})
      // Für Konten in `faktoren` gilt die App wie bei Supabase als eingerichtet.
      return {uri:faktoren.has(k.uid)||k.wechsel?undefined:'otpauth://totp/Test?secret=TESTWERT',
        bestaetigen:async code=>!k.wechsel && code==='123456',
        async wechsel(code) {
          if (code && code!=='123456') throw Object.assign(new Error(),{status:403})
          return {uri:'otpauth://totp/Test?secret=TESTWERT',bestaetigen:async wert=>wert==='123456'}
        }}
    }
  }
  const ursprung='http://'+rechner+':'+port
  // Wie im Betrieb unterscheidet sich die Adresse im Browser von der des Dienstes.
  const passkeys=port && !ios?undefined:{ursprung:testbetrieb?'https://staging.mitte.de':'https://mitte.de',domain:'mitte.de'}
  const terminschluessel=testversand?randomUUID():undefined
  if (testversand) versand.produktiv=()=>true
  if (lokaleVorschau && testversand) {
    const {terminpostfach}=await import('./terminpostfach.mjs')
    versand.testpost=terminpostfach(post,terminschluessel,()=>ort)
  }
  server=dienst({ios,boat,weiterleitung,aufnahme,liveTermine,lokaleVorschau,terminschluessel,postschluessel,video,testversand,pool,anbieter:geschlossen?null:anbieter,speicher,versand,ursprung,testbetrieb,passkeys})
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const ort='http://'+rechner+':'+server.address().port
  function browser() {
    const cookies=new Map()
    return async (weg,felder,profil,origin=ursprung)=>{
      const headers={cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),origin}
      let method='GET',body
      if (profil) {
        method=['/api/termine','/api/einladung','/api/einladungslink'].includes(weg)?'POST':'PUT'
        headers['content-type']='application/json'
        headers['x-mitte-profil']=String(profil)
        if (felder instanceof FormData) {
          delete headers['content-type']
          body=felder
        } else if (method==='POST' && weg!=='/api/termine') {
          delete headers['content-type']
          body=new URLSearchParams(felder)
        } else body=JSON.stringify(felder)
      } else if (felder) {
        method='POST'
        // Mit null lässt sich im Test ein leeres Kästchen simulieren.
        body=weg==='/einladung/abschliessen'?registrierung({regeln:fassung,meinungen:fassung,...felder}):new URLSearchParams(felder)
      }
      const r=await fetch(ort+weg,{method,headers,body,redirect:'manual'})
      for (const keks of r.headers.getSetCookie()) {
        const [name,wert]=keks.split(';')[0].split('=')
        cookies.set(name,wert)
      }
      return r
    }
  }
  return {pool,ort,versand,post,terminschluessel,speicher,dateien,browser,ursprung,anbieter,name,faktoren,ausgang:server.postausgang,aufnahmen:server.aufnahmen,konten}
}
