// Integration run with the worker of the website revision under test. Both workers are called as
// functions. Their only server is the same local test instance. The normal staging service stays
// disabled for iPhone access.
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import testPath from '../apps/staging/redirect.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {testEnvironment} from './test-environment.mjs'
import {approval,iosTest} from './iphone.mjs'

const file=resolve(process.env.MITTE_WEBSITE||'sources/mitte.de/website','worker.mjs')
const {default:website}=await import(pathToFileURL(file))

for (const [worker,host,prefix] of [
  [testPath,'https://staging.mitte.de','__Host-mitte-test-'],
  [website,'https://mitte.de','__Host-mitte-']
]) test('Browser approval and iPhone access through the local worker for '+host,async t=>{
  const redirect=randomUUID()
  const u=await testEnvironment(t,0,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,iosTest(),redirect)
  assert.match(u.ort,/^http:\/\/127\.0\.0\.1:\d+$/)
  const uid=randomUUID(),mail='kim@example.org',password=randomUUID()
  u.konten.set(uid,password)
  u.faktoren.add(uid)
  await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,$2,$3,$4)',[mail,'Kim',uid,onSignIn({meinungen:revision})])

  const local=globalThis.fetch
  assert.equal((await local(u.ort+'/api/v1/app-config/ios')).status,403)
  assert.equal((await local(u.ort+'/api/v1/me',{headers:{'X-Mitte-Herkunft':randomUUID()}})).status,403)
  t.mock.method(globalThis,'fetch',async(target,{method,body,headers,redirect})=>{
    const url=new URL(target)
    if (method!=='GET') {
      assert.equal(headers.get('Origin'),url.origin)
      headers.set('Origin','http://127.0.0.1:0')
    }
    // Only the local HTTP server sets cookies without the HTTPS
    // prefix.
    if (headers.has('Cookie')) headers.set('Cookie',headers.get('Cookie').replaceAll(prefix,'mitte-'))
    return local(u.ort+url.pathname+url.search,{method,headers,body,redirect,duplex:'half'})
  })

  let returnPath
  const request=(route,options)=>worker.fetch(new Request(host+route,options),{MITTE_WEITERLEITUNG:redirect})
  function browser() {
    const cookies=new Map()
    return async (route,fields)=>{
      const headers={Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')}
      if (fields) headers.Origin=host
      const r=await request(route,{headers,method:fields?'POST':'GET',body:fields?new URLSearchParams(fields):undefined})
      for (const entry of r.headers.getSetCookie()) {
        const [name,value]=entry.split(';')[0].split('=')
        cookies.set(name.replace(/^mitte-/,prefix),value)
      }
      assert.equal(r.headers.get('Cache-Control'),'private, no-store')
      if (route.startsWith('/anmelden?weiter=') && r.status===200) assert.equal(r.headers.get('Referrer-Policy'),'strict-origin')
      if (fields && route==='/zweiter-faktor') returnPath=r.headers.get('location')
      return r
    }
  }
  const {token,b}=await approval({browser},{mail,passwort: password})
  assert.match(returnPath,/^\/api\/v1\/auth\/callback\?/)
  assert.equal((await b(returnPath)).status,200)
  const headers={'Content-Type':'application/json','X-Mitte-Build':'1'}
  const admission=await request('/api/v1/auth/token',{method:'POST',headers,body:JSON.stringify(token)})
  assert.equal(admission.status,200)
  headers.Authorization='Bearer '+(await admission.json()).access_token
  const profile=await request('/api/v1/me',{headers})
  assert.equal(profile.status,200)
  assert.equal((await profile.json()).name,'Kim')
  assert.equal(profile.headers.get('Cache-Control'),'private, no-store')
  const duplicate=new Headers(headers)
  duplicate.append('X-Mitte-Build','2')
  assert.equal((await request('/api/v1/me',{headers:duplicate})).status,400)
  const foreign=await request('/api/v1/auth/authorize',{method:'POST',headers:{Origin:'https://example.org'}})
  assert.equal(foreign.status,403)
})
