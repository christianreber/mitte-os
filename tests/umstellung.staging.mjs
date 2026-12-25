import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {migrationen} from '../apps/staging/migrationen.mjs'
import {hinweisPlanen} from '../apps/staging/versandplan.mjs'
import {laden} from '../apps/staging/daten.mjs'

async function umgebung(t) {
  const u=await pruefumgebung(t)
  for (const name of ['Lea','Jona','Nora']) {
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES ($1,$2,$3)',[name+'@example.org',name,randomUUID()])
  }
  return u
}

test('Migrationen sind wiederholbar, unbekannte Prüfsummen stoppen die Freigabe',async t=>{
  const {pool}=await umgebung(t)
  assert.deepEqual(await migrationen(pool,{anwenden:true}),[])
  await pool.query("UPDATE mitte.migration SET pruefsumme='verändert'")
  await assert.rejects(migrationen(pool),/Migration verändert/)
})

test('Personen bleiben bei umbenannten Konten zugeordnet, auch bei älteren Schreibzugriffen',async t=>{
  const {pool,versand}=await umgebung(t)
  const id=randomUUID(),inhalt={id,titel:'Lea',person:'Lea',zustimmung:['Jona'],beitraege:[{person:'Nora',inhalt:'Jona'}]}
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,gegenstimmen,fassung)
    VALUES ('fragen',$1,1,$2,'{"1":["Lea"]}',1)`,[id,inhalt])
  const m=randomUUID()
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung)
    VALUES ('nachrichten',$1,1,2,$2,1)`,[m,{id:m,von:'Lea',an:'Jona',inhalt:'Lea',gelesen:['Jona']}])
  await pool.query("UPDATE mitte.konto SET name=name||' Neu'")
  const lesen=async id=>(await laden(pool,{id,mail:'konto@example.org',name:['Lea Neu','Jona Neu','Nora Neu'][id-1]},null,versand)).daten
  const daten=await lesen(1),f=daten.fragen[0]
  assert.deepEqual([f.person,...f.zustimmung,f.beitraege[0].person,...f.beitraege[0].ablehnung],['Lea Neu','Jona Neu','Nora Neu','Lea Neu'])
  assert.deepEqual([f.titel,f.beitraege[0].inhalt],['Lea','Jona'])
  assert.deepEqual(daten.nachrichten[0],{id:m,von:'Lea Neu',an:'Jona Neu',gelesen:['Jona Neu'],inhalt:'Lea'})
  assert.equal((await lesen(3)).nachrichten.length,0)
})

test('Einzelne Hinweise bleiben im OS, Nachrichten werden je Gespräch zusammengefasst',async t=>{
  const {pool,ausgang,post}=await umgebung(t)
  for (const an of [2,2,2,3]) {
    const id=randomUUID()
    await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung) VALUES ('nachrichten',$1,1,$2,$3,1)",
      [id,an,{id,inhalt:'Hallo',von:'Lea',an:an===2?'Jona':'Nora',gelesen:[]}])
    await hinweisPlanen(pool,{konto:an,art:'direkt',ziel:'nachrichten?nachricht='+id,kontext:{autor:1,nachricht:id}},true,true)
  }
  await ausgang()
  assert.equal(post.length,2)
  assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis')).rowCount,4)
  assert.equal((await pool.query("UPDATE mitte.hinweis SET ab=now() WHERE status='offen' AND ab>now()+interval '4 minutes'")).rowCount,1)
  await ausgang()
  assert.equal(post.length,3)
  assert.match(post.at(-1).text,/2 neue Nachrichten/)
  assert.match(post.at(-1).html,/2 neue Nachrichten/)
})

test('Stundenlimit zählt versandfähige Aufträge und lässt andere Auslöser unabhängig',async t=>{
  const {pool}=await umgebung(t)
  const melden=(autor,ziel)=>hinweisPlanen(pool,{konto:2,art:'erwaehnung',ziel,kontext:{autor}},true,true)
  await melden(1,'frage/a?beitrag=1')
  await melden(1,'frage/a?beitrag=2')
  await melden(1,'frage/a?beitrag=3')
  for (let i=0;i<99;i++) await melden(1,'frage/'+i)
  await melden(3,'frage/neu')
  const b=await pool.query("SELECT ausloeser FROM mitte.hinweis WHERE status='offen'")
  assert.equal(b.rows.filter(e=>e.ausloeser===1).length,100)
  assert.equal(b.rows.filter(e=>e.ausloeser===3).length,1)
  await pool.query("UPDATE mitte.hinweis SET zeit=now()-interval '61 minutes'")
  await melden(1,'frage/noch-eine')
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='offen'")).rowCount,102)
})

test('Bisherige Datenbank bleibt vor der Freigabe mit dem neuen Dienst lesbar',async t=>{
  const {pool,versand}=await umgebung(t)
  await pool.query(`DROP TRIGGER bezuege_sichern ON mitte.eintrag;
    ALTER TABLE mitte.eintrag DROP COLUMN bezuege;
    ALTER TABLE mitte.hinweis DROP COLUMN ausloeser, DROP COLUMN gespraech, DROP COLUMN sammeln_bis;
    DROP FUNCTION mitte.kontobezuege(); DROP TABLE mitte.migration`)
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,$2,1)",
    [id,{id,person:'Lea',beitraege:[{person:'Nora'}]}])
  const p={id:1,name:'Lea',mail:'lea@example.org'}
  const vorher=await laden(pool,p,null,versand)
  const offen=await migrationen(pool)
  assert.equal(offen.length,2)
  await assert.rejects(migrationen(pool,{anwenden:true,erwartet:[]}),/Freigabe/)
  await migrationen(pool,{anwenden:true,erwartet:offen})
  assert.deepEqual((await laden(pool,p,null,versand)).daten,vorher.daten)
  assert.deepEqual((await pool.query('SELECT bezuege FROM mitte.eintrag')).rows[0].bezuege,{Lea:1,Nora:3})
})
