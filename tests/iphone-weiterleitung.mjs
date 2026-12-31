// Integrationslauf mit dem Worker der zu prüfenden Website-Fassung.
// Beide Worker werden als Funktionen aufgerufen. Ihr einziger Server ist dieselbe lokale Testinstanz.
// Der normale Staging-Dienst bleibt ausgeschaltet für iPhone-Zugänge.
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import testweg from '../apps/staging/weiterleitung.mjs'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {pruefumgebung} from './pruefumgebung.mjs'
import {freigabe,iosTest} from './iphone.mjs'

const datei=resolve(process.env.MITTE_WEBSITE||'quellen/mitte.de/website','worker.mjs')
const {default:website}=await import(pathToFileURL(datei))

for (const [worker,host,praefix] of [
  [testweg,'https://staging.mitte.de','__Host-mitte-test-'],
  [website,'https://mitte.de','__Host-mitte-']
]) test('Browser-Freigabe und iPhone-Zugang durch den lokalen Worker für '+host,async t=>{
  const weiterleitung=randomUUID()
  const u=await pruefumgebung(t,0,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,iosTest(),weiterleitung)
  assert.match(u.ort,/^http:\/\/127\.0\.0\.1:\d+$/)
  const uid=randomUUID(),mail='kim@example.org',passwort=randomUUID()
  u.konten.set(uid,passwort)
  u.faktoren.add(uid)
  await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,$2,$3,$4)',[mail,'Kim',uid,beiAnmeldung({meinungen:fassung})])

  const lokal=globalThis.fetch
  assert.equal((await lokal(u.ort+'/api/v1/app-config/ios')).status,403)
  assert.equal((await lokal(u.ort+'/api/v1/me',{headers:{'X-Mitte-Herkunft':randomUUID()}})).status,403)
  t.mock.method(globalThis,'fetch',async(ziel,{method,body,headers,redirect})=>{
    const url=new URL(ziel)
    if (method!=='GET') {
      assert.equal(headers.get('Origin'),url.origin)
      headers.set('Origin','http://127.0.0.1:0')
    }
    // Nur der lokale HTTP-Server setzt Cookies ohne HTTPS-Präfix.
    if (headers.has('Cookie')) headers.set('Cookie',headers.get('Cookie').replaceAll(praefix,'mitte-'))
    return lokal(u.ort+url.pathname+url.search,{method,headers,body,redirect,duplex:'half'})
  })

  let rueckweg
  const anfrage=(weg,optionen)=>worker.fetch(new Request(host+weg,optionen),{MITTE_WEITERLEITUNG:weiterleitung})
  function browser() {
    const cookies=new Map()
    return async (weg,felder)=>{
      const headers={Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')}
      if (felder) headers.Origin=host
      const r=await anfrage(weg,{headers,method:felder?'POST':'GET',body:felder?new URLSearchParams(felder):undefined})
      for (const eintrag of r.headers.getSetCookie()) {
        const [name,wert]=eintrag.split(';')[0].split('=')
        cookies.set(name.replace(/^mitte-/,praefix),wert)
      }
      assert.equal(r.headers.get('Cache-Control'),'private, no-store')
      if (weg.startsWith('/anmelden?weiter=') && r.status===200) assert.equal(r.headers.get('Referrer-Policy'),'strict-origin')
      if (felder && weg==='/zweiter-faktor') rueckweg=r.headers.get('location')
      return r
    }
  }
  const {token,b}=await freigabe({browser},{mail,passwort})
  assert.match(rueckweg,/^\/api\/v1\/auth\/callback\?/)
  assert.equal((await b(rueckweg)).status,200)
  const headers={'Content-Type':'application/json','X-Mitte-Build':'1'}
  const einlass=await anfrage('/api/v1/auth/token',{method:'POST',headers,body:JSON.stringify(token)})
  assert.equal(einlass.status,200)
  headers.Authorization='Bearer '+(await einlass.json()).access_token
  const profil=await anfrage('/api/v1/me',{headers})
  assert.equal(profil.status,200)
  assert.equal((await profil.json()).name,'Kim')
  assert.equal(profil.headers.get('Cache-Control'),'private, no-store')
  const doppelt=new Headers(headers)
  doppelt.append('X-Mitte-Build','2')
  assert.equal((await anfrage('/api/v1/me',{headers:doppelt})).status,400)
  const fremd=await anfrage('/api/v1/auth/authorize',{method:'POST',headers:{Origin:'https://example.org'}})
  assert.equal(fremd.status,403)
})
