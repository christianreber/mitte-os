import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { testEnvironment } from './test-environment.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'
import { load } from '../apps/staging/data.mjs'

test('Old notices remain readable after the switch. New replies and direct messages keep their own read status',async t=>{
  const {pool,versand: delivery}=await testEnvironment(t)
  const schema=await readFile(new URL('../apps/staging/schema.sql',import.meta.url),'utf8')
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,persoenlich,teilnahme) VALUES ('kim@example.org','Kim',$1,NULL,$3),('mia@example.org','Mia',$2,NULL,$3)",[randomUUID(),randomUUID(),onSignIn({meinungen:revision})])
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES ('fragen',$1,1,$2,1)",[id,{id,beitraege:[{person:'Kim'}]}])
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) VALUES (2,'antwort',$1),(1,'direkt','nachrichten')",['frage/'+id+'?kommentar=1'])
  await pool.query(schema)
  const account=async id=>(await pool.query('SELECT persoenlich FROM mitte.konto WHERE id=$1',[id])).rows[0].persoenlich
  assert.deepEqual(await account(2),{gelesen:{[id]:1},post:['1']})
  assert.deepEqual((await account(1)).post,[])
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) SELECT 2,'direkt','nachrichten' FROM generate_series(1,105)")
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) VALUES (2,'antwort',$1)",['frage/'+id+'?kommentar=2'])
  await pool.query("UPDATE mitte.eintrag SET inhalt=$1 WHERE bereich='fragen'",[{id,beitraege:[{person:'Kim'},{person:'Kim'}]}])
  await pool.query(schema)
  const {profil: profile}=await load(pool,{id:2,name:'Mia',mail:'mia@example.org'},null,delivery)
  assert.deepEqual(profile.persoenlich,{gelesen:{[id]:1},post:['1']})
  assert.equal(profile.hinweise.filter(h=>h.art==='direkt').length,5)
  assert.deepEqual(profile.hinweise.filter(h=>h.art==='antwort').map(h=>h.id),['108','1'])

  const short=await load(pool,{id:2,name:'Mia',mail:'mia@example.org'},null,delivery,true)
  assert.equal(short.konto,2)
  assert.deepEqual(short.post,[])
  assert.deepEqual(short.hinweise,[{id:'108',art:'antwort',ziel:'frage/'+id+'?kommentar=2'}])
})
