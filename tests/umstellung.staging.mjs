import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {pruefumgebung} from './pruefumgebung.mjs'
import {migrationen} from '../apps/staging/migrationen.mjs'
import {hinweisPlanen} from '../apps/staging/versandplan.mjs'
import {laden,speichern} from '../apps/staging/daten.mjs'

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

async function alsLea(t) {
  const {pool,versand}=await umgebung(t)
  const profil={id:1,name:'Lea',mail:'Lea@example.org',generation:0,verwaltung:false,kennung:'pruefsitzung'}
  await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,1,now()+interval '1 hour')",[profil.kennung])
  return {pool,versand,profil}
}

test('Eine neue Zuweisung kann einen erneut vergebenen Namen verwenden',async t=>{
  const {pool,versand,profil}=await alsLea(t)
  const id=randomUUID()
  const setzen=(fassung,wert)=>speichern(pool,profil,{aenderungen:[{bereich:'aufgaben',fassung,wert}],bilder:[]},null,versand)
  const lesen=async()=>{
    const {daten,fassungen}=await laden(pool,profil,null,versand)
    return {aufgabe:daten.aufgaben.find(a=>a.id===id),fassung:fassungen['aufgaben/'+id]}
  }
  await setzen(0,{id,titel:'Handbuch',nummer:1,inhalt:'Jona',erstelltVon:'Lea',kommentare:[],
    status:'arbeit',fertig:false,person:'Jona',prioritaet:'normal',projekt:''})
  const alt=await lesen()
  assert.equal(alt.aufgabe.person,'Jona')
  await pool.query("UPDATE mitte.konto SET name='Jona Neu' WHERE id=2")
  await pool.query("UPDATE mitte.konto SET name='Jona' WHERE id=3")
  const vorher=await lesen()
  assert.equal(vorher.aufgabe.person,'Jona Neu')
  await assert.rejects(setzen(alt.fassung,{...alt.aufgabe,titel:'Alter Stand'}),{status:409})
  await setzen(vorher.fassung,{...vorher.aufgabe,person:'Jona'})
  const {aufgabe}=await lesen()
  assert.equal(aufgabe.person,'Jona')
  assert.equal(aufgabe.inhalt,'Jona')
  assert.equal((await pool.query('SELECT bezuege FROM mitte.eintrag WHERE id=$1',[id])).rows[0].bezuege.Jona,3)
  await pool.query("UPDATE mitte.konto SET name='Nora Neu' WHERE id=3")
  assert.equal((await lesen()).aufgabe.person,'Nora Neu')
})

test('Eine neue Zuweisung ändert weder die Urheberschaft noch die Rechte früherer Mitglieder',async t=>{
  const {pool,versand,profil}=await alsLea(t)
  const id=randomUUID()
  const inhalt={id,titel:'Handbuch',nummer:1,inhalt:'Jona',erstelltVon:'Jona',status:'offen',fertig:false,
    person:'',prioritaet:'normal',projekt:'',kommentare:[{person:'Jona',zeit:1,inhalt:'Jona'}]}
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('aufgaben',$1,2,$2,1)",[id,inhalt])
  await pool.query("UPDATE mitte.konto SET name='Jona Neu',aktiv=false WHERE id=2")
  await pool.query("UPDATE mitte.konto SET name='Jona' WHERE id=3")
  const {daten,fassungen}=await laden(pool,profil,null,versand)
  assert.deepEqual(daten.konten.map(k=>k.konto),[1,3])
  await assert.rejects(laden(pool,{...profil,id:2},null,versand),{status:401})
  const wert={...daten.aufgaben[0],person:'Jona'}
  const aenderung={bereich:'aufgaben',fassung:fassungen['aufgaben/'+id],wert}
  const fremd={...aenderung,wert:{...wert,erstelltVon:'Jona'}}
  await assert.rejects(speichern(pool,profil,{aenderungen:[fremd],bilder:[]},null,versand),{status:403})
  await speichern(pool,profil,{aenderungen:[aenderung],bilder:[]},null,versand)
  const [a]=(await laden(pool,profil,null,versand)).daten.aufgaben
  assert.equal(a.person,'Jona')
  assert.equal(a.erstelltVon,'Jona Neu')
  assert.deepEqual(a.kommentare,[{person:'Jona Neu',zeit:1,inhalt:'Jona'}])
  assert.deepEqual((await pool.query('SELECT bezuege FROM mitte.eintrag WHERE id=$1',[id])).rows[0].bezuege,
    {'Jona Neu':2,Jona:3})
})

test('Ein wieder vergebener Name öffnet weder alte Nachrichten noch deren Hinweise',async t=>{
  const {pool,versand,profil}=await alsLea(t)
  const senden=async autor=>{
    const id=randomUUID()
    await pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung)
      VALUES ('nachrichten',$1,$2,1,$3,1)`,[id,autor,{id,von:'Jona',an:'Lea',inhalt:'Hallo',gelesen:[]}])
    return id
  }
  const alt=await senden(2)
  await pool.query("UPDATE mitte.konto SET name='Jona Neu',aktiv=false WHERE id=2")
  await pool.query("UPDATE mitte.konto SET name='Jona' WHERE id=3")
  const neu=await senden(3)
  const {daten}=await laden(pool,profil,null,versand)
  assert.deepEqual(daten.nachrichten.map(m=>[m.id,m.von]),[[alt,'Jona Neu'],[neu,'Jona']])
  const {post}=await laden(pool,profil,null,versand,true)
  assert.deepEqual(post.map(m=>m.id),[neu])
  const jona=await laden(pool,{id:3,name:'Jona',mail:'Nora@example.org'},null,versand)
  assert.deepEqual(jona.daten.nachrichten.map(m=>m.id),[neu])
})

test('Schon vor der Umstellung geänderte Namen bleiben bei älteren Schreibzugriffen eindeutig',async t=>{
  const {pool,profil,versand}=await alsLea(t)
  await pool.query(`DROP TABLE mitte.beschlussvorlage; DROP TABLE mitte.termin; DROP TRIGGER namenswechsel ON mitte.konto;
    DROP FUNCTION mitte.namenswechsel();
    DROP TRIGGER bezuege_sichern ON mitte.eintrag;
    DROP FUNCTION mitte.kontobezuege();
    ALTER TABLE mitte.eintrag DROP COLUMN bezuege;
    DELETE FROM mitte.migration WHERE datei>='003_namenswechsel.sql'`)
  await pool.query(await readFile(new URL('../apps/staging/migrationen/001_kontobezuege.sql',import.meta.url),'utf8'))
  const id=randomUUID(),zweite=randomUUID()
  for (const [schluessel,person] of [[id,'Jona'],[zweite,'Lea']]) {
    await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,$2,1)",
      [schluessel,{id:schluessel,person,titel:'Jona',beitraege:[]}])
  }
  const lesen=()=>laden(pool,profil,null,versand)
  const alt=await lesen()
  await pool.query("UPDATE mitte.konto SET name='Jona Neu' WHERE id=2")
  await pool.query("UPDATE mitte.konto SET name='Jona' WHERE id=3")
  await migrationen(pool,{anwenden:true,erwartet:['003_namenswechsel.sql','004_umfragen.sql','005_termine.sql','006_beschlussvorlagen.sql']})
  const stand=await lesen()
  assert.ok(stand.version>alt.version)
  assert.equal(stand.fassungen['fragen/'+id],2)
  assert.equal(stand.fassungen['fragen/'+zweite],1)
  await pool.query("UPDATE mitte.eintrag SET inhalt=inhalt, fassung=fassung+1 WHERE id=$1",[id])
  await pool.query("UPDATE mitte.konto SET name='Jona Anders' WHERE id=2")
  const danach=await lesen()
  assert.equal(danach.fassungen['fragen/'+id],4)
  assert.equal(danach.daten.fragen.find(f=>f.id===id).person,'Jona Anders')
  assert.equal(danach.fassungen['fragen/'+zweite],1)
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
  await pool.query(`DROP TABLE mitte.beschlussvorlage; DROP TABLE mitte.termin; DROP TRIGGER namenswechsel ON mitte.konto;
    DROP FUNCTION mitte.namenswechsel();
    DROP TRIGGER bezuege_sichern ON mitte.eintrag;
    ALTER TABLE mitte.eintrag DROP COLUMN bezuege, DROP COLUMN umfrage;
    ALTER TABLE mitte.hinweis DROP COLUMN ausloeser, DROP COLUMN gespraech, DROP COLUMN sammeln_bis;
    DROP FUNCTION mitte.kontobezuege(); DROP TABLE mitte.migration`)
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,$2,1)",
    [id,{id,person:'Lea',beitraege:[{person:'Nora'}]}])
  const p={id:1,name:'Lea',mail:'lea@example.org'}
  const vorher=await laden(pool,p,null,versand)
  const offen=await migrationen(pool)
  assert.deepEqual(offen,['001_kontobezuege.sql','002_versand.sql','003_namenswechsel.sql','004_umfragen.sql','005_termine.sql','006_beschlussvorlagen.sql'])
  await assert.rejects(migrationen(pool,{anwenden:true,erwartet:[]}),/Freigabe/)
  await migrationen(pool,{anwenden:true,erwartet:offen})
  assert.deepEqual((await laden(pool,p,null,versand)).daten,vorher.daten)
  assert.deepEqual((await pool.query('SELECT bezuege FROM mitte.eintrag')).rows[0].bezuege,{Lea:1,Nora:3})
})
