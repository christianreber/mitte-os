import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { pruefumgebung } from './pruefumgebung.mjs'
import { laden } from '../apps/staging/daten.mjs'

test('Beim Umstieg bleiben alte Hinweise lesbar. Neue Antworten und Direktnachrichten behalten ihren eigenen Lesestatus',async t=>{
  const {pool,versand}=await pruefumgebung(t)
  const schema=await readFile(new URL('../apps/staging/schema.sql',import.meta.url),'utf8')
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,persoenlich) VALUES ('kim@example.org','Kim',$1,NULL),('mia@example.org','Mia',$2,NULL)",[randomUUID(),randomUUID()])
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES ('fragen',$1,1,$2,1)",[id,{id,beitraege:[{person:'Kim'}]}])
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) VALUES (2,'antwort',$1),(1,'direkt','nachrichten')",['frage/'+id+'?kommentar=1'])
  await pool.query(schema)
  const konto=async id=>(await pool.query('SELECT persoenlich FROM mitte.konto WHERE id=$1',[id])).rows[0].persoenlich
  assert.deepEqual(await konto(2),{gelesen:{[id]:1},post:['1']})
  assert.deepEqual((await konto(1)).post,[])
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) SELECT 2,'direkt','nachrichten' FROM generate_series(1,105)")
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) VALUES (2,'antwort',$1)",['frage/'+id+'?kommentar=2'])
  await pool.query("UPDATE mitte.eintrag SET inhalt=$1 WHERE bereich='fragen'",[{id,beitraege:[{person:'Kim'},{person:'Kim'}]}])
  await pool.query(schema)
  const {profil}=await laden(pool,{id:2,name:'Mia',mail:'mia@example.org'},null,versand)
  assert.deepEqual(profil.persoenlich,{gelesen:{[id]:1},post:['1']})
  assert.equal(profil.hinweise.filter(h=>h.art==='direkt').length,5)
  assert.deepEqual(profil.hinweise.filter(h=>h.art==='antwort').map(h=>h.id),['108','1'])

  const kurz=await laden(pool,{id:2,name:'Mia',mail:'mia@example.org'},null,versand,true)
  assert.equal(kurz.konto,2)
  assert.deepEqual(kurz.post,[])
  assert.deepEqual(kurz.hinweise,[{id:'108',art:'antwort',ziel:'frage/'+id+'?kommentar=2'}])
})
