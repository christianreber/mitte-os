import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {testEnvironment} from './test-environment.mjs'
import {iphone,iosTest} from './iphone.mjs'

// Load the previous business logic from a separate working copy.
// Run with the checked state from docs/iphone-data.md.
test('The previous web service can read and write after the iPhone migrations',async t=>{
  assert.ok(process.argv[2],'Pfad zur bisherigen Version fehlt')
  // The documented state is older than the rename and still has the German file name.
  const file=['data.mjs','daten.mjs'].map(name=>resolve(process.argv[2],'apps/staging',name)).find(path=>existsSync(path))
  assert.ok(file,'Datenlogik der bisherigen Version fehlt')
  const place=pathToFileURL(file)
  assert.notEqual(place.href,new URL('../apps/staging/data.mjs',import.meta.url).href)
  const old=await import(place.href)
  const u=await testEnvironment(t,0,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,iosTest())
  const uid=randomUUID(),mail='kim@example.org',name='Kim',password=randomUUID()
  const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,teilnahme) VALUES($1,$2,$3,$4) RETURNING id',[uid,mail,name,onSignIn({meinungen:revision})])
  u.konten.set(uid,password)
  u.faktoren.add(uid)
  const {aufruf: call}=await iphone(u,{mail,passwort: password})
  const route='/api/v1/tasks'
  const path=await call(route,{titel:'Übernahme prüfen',person:name},'POST',{'Idempotency-Key':randomUUID()})
  assert.equal(path.status,200)
  const fresh=await path.json()
  const profile={id,name,mail,generation:0,verwaltung:false,kennung:randomUUID()}
  await u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[profile.kennung,id])
  const load=async()=>old.laden(u.pool,profile,null,u.versand)
  const {daten: data}=await load()
  assert.equal(data.aufgaben[0].id,fresh.id)
  const value={...data.aufgaben[0],status:'arbeit'}
  await old.speichern(u.pool,profile,{aenderungen:[{bereich:'aufgaben',fassung:fresh.fassung,wert: value}],bilder:[]},u.speicher,u.versand)
  const address=route+'/'+fresh.id
  const visible=await (await call(address)).json()
  assert.equal(visible.status,'arbeit')
  assert.equal(visible.fassung,2)
  const done=await call(address+'/status',{fassung:2,status:'fertig'},'PUT',{'Idempotency-Key':randomUUID()})
  assert.equal(done.status,200)
  const end=await load()
  assert.equal(end.daten.aufgaben[0].fertig,true)
  assert.equal(end.fassungen['aufgaben/'+fresh.id],3)
})
