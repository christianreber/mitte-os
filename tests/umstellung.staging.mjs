import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {pruefumgebung} from './pruefumgebung.mjs'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {migrationen} from '../apps/staging/migrationen.mjs'
import {wartung} from '../apps/staging/wartung.mjs'
import {hinweisPlanen} from '../apps/staging/versandplan.mjs'
import {laden,speichern} from '../apps/staging/daten.mjs'

// Der Stand vor der achten Erweiterung. Der Entwurf entfällt in den Prüfungen mit seiner Tabelle.
const ohneMcpKonto=`DROP TRIGGER mcp_konto_zuordnen ON mitte.mcp_verbindung; DROP FUNCTION mitte.mcp_konto();
  ALTER TABLE mitte.mcp_verbindung DROP COLUMN konto, DROP COLUMN generation, DROP COLUMN geheimnis, ALTER COLUMN sitzung SET NOT NULL;
  ALTER TABLE mitte.mcp_verbraucht DROP COLUMN zeit`

const ohneBots='DROP TABLE mitte.bot_pr,mitte.bot_ereignis,mitte.bot_sitzung; DROP FUNCTION mitte.bot_ohne_anmeldung() CASCADE; ALTER TABLE mitte.konto DROP COLUMN bot'

async function umgebung(t) {
  const u=await pruefumgebung(t)
  for (const name of ['Lea','Jona','Nora']) {
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,$2,$3,$4)',[name+'@example.org',name,randomUUID(),beiAnmeldung({meinungen:fassung})])
  }
  return u
}

test('Der Lesetest lässt offene Migrationen selbst mit gültiger Sicherung und Freigabe unangetastet',async t=>{
  const {pool}=await umgebung(t)
  // Den lückenlosen Stand vor den iPhone-Migrationen und den Bots nachbilden.
  const dateien=['011_mobil.sql','012_mobil_vorgaenge.sql','013_bots.sql','014_karma.sql']
  await pool.query('DROP TABLE mitte.mobil_vorgang,mitte.mobil_freigabe,mitte.mobil_verbraucht,mitte.mobil_geraet')
  await pool.query(ohneBots)
  await pool.query('DELETE FROM mitte.migration WHERE datei=ANY($1)',[dateien])
  const env={MITTE_SICHERUNG_TAG:'2026-01-01',MITTE_FREIGABE:dateien.join(',')}
  await assert.rejects(wartung(pool,env,true),/Sicherung/)
  await pool.query("INSERT INTO mitte.sicherung(tag,pfad,dateien,eintraege) VALUES ($1,'probe',0,0)",[env.MITTE_SICHERUNG_TAG])
  await assert.rejects(wartung(pool,{...env,MITTE_FREIGABE:dateien[0]},true),/Freigabe/)
  await wartung(pool,env,false)
  assert.deepEqual(await migrationen(pool),dateien)
  const tabellen=async()=>(await pool.query(`SELECT to_regclass('mitte.mobil_geraet') AS geraet,
    to_regclass('mitte.mobil_vorgang') AS vorgang,to_regclass('mitte.bot_sitzung') AS bots`)).rows[0]
  assert.deepEqual(await tabellen(),{geraet:null,vorgang:null,bots:null})
  await wartung(pool,env,true)
  assert.deepEqual(await migrationen(pool),[])
  assert.deepEqual(await tabellen(),{geraet:'mitte.mobil_geraet',vorgang:'mitte.mobil_vorgang',bots:'mitte.bot_sitzung'})
})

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
  await pool.query(ohneBots)
  await pool.query(ohneMcpKonto)
  await pool.query(`ALTER TABLE mitte.konto DROP COLUMN teilnahme; DROP TABLE mitte.mobil_vorgang,mitte.mobil_freigabe,mitte.mobil_verbraucht,mitte.mobil_geraet,mitte.meldung,mitte.bewerbungsentwurf,mitte.aufnahme,mitte.termin; DROP TRIGGER namenswechsel ON mitte.konto;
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
  await migrationen(pool,{anwenden:true,erwartet:['003_namenswechsel.sql','004_umfragen.sql','005_termine.sql','006_bewerbungsentwurf.sql','007_geloeschte_kommentare.sql','008_mcp_konto.sql','009_aufnahmen.sql','010_meldungen.sql','011_mobil.sql','012_mobil_vorgaenge.sql','013_bots.sql','014_karma.sql']})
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

test('Antworten und Aufgabenänderungen gehen zuerst sofort und danach höchstens alle 30 Minuten gemeinsam raus',async t=>{
  const {pool,ausgang,post}=await umgebung(t)
  const [a,b,x]=Array.from({length:3},randomUUID)
  const antwort=(thema,nr,autor=1)=>hinweisPlanen(pool,{konto:2,art:'antwort',ziel:'frage/'+thema+'?kommentar='+nr,
    kontext:{autor,typ:'antwort',objekt:'Diskussion',titel:thema===a?'Thema a':'Thema b',text:'Antwort '+nr}},true,true)
  const aufgabe=()=>hinweisPlanen(pool,{konto:2,art:'aufgabe',ziel:'aufgabe/'+x,
    kontext:{autor:1,typ:'aufgabe',objekt:'Aufgabe MIT-07',titel:'Links prüfen',wechsel:[['Status','Offen','Erledigt']],angaben:[]}},true,true)
  const vorspulen=()=>pool.query("UPDATE mitte.hinweis SET ab=ab-interval '30 minutes',sammeln_bis=sammeln_bis-interval '30 minutes'")
  await antwort(a,1)
  await ausgang()
  assert.equal(post.length,1)
  assert.match(post[0].text,/Antwort 1/)
  await antwort(a,2)
  await antwort(b,1,3)
  await aufgabe()
  await ausgang()
  assert.equal(post.length,1)
  assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis WHERE konto=2')).rowCount,4)
  await vorspulen()
  await ausgang()
  assert.equal(post.length,2)
  assert.equal(post[1].titel,'Neues zu 3 Themen')
  for (const teil of ['Antwort 2','Thema b','Nora','Status · Offen → Erledigt']) assert.ok(post[1].text.includes(teil))
  // Nach einer Sammelmail beginnt der nächste Zeitraum. Eine einzelne Neuigkeit behält ihre Vorlage.
  await antwort(a,3)
  await ausgang()
  assert.equal(post.length,2)
  await vorspulen()
  await ausgang()
  assert.equal(post.length,3)
  assert.match(post[2].html,/Zur Antwort/)
  // Inzwischen gelesen oder abbestellt
  await antwort(a,4)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=2',[{gelesen:{[a]:4}}])
  await vorspulen()
  await ausgang()
  assert.equal(post.length,3)
  await antwort(a,5)
  await antwort(a,6)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=2',[{mail:{antwort:false}}])
  await vorspulen()
  await ausgang()
  assert.equal(post.length,3)
  // Nach einer ruhigen Phase kommt die nächste Neuigkeit wieder sofort. Andere Personen sind unabhängig.
  await pool.query("UPDATE mitte.konto SET persoenlich='{}' WHERE id=2")
  await vorspulen()
  await antwort(a,7)
  await ausgang()
  assert.equal(post.length,4)
  await hinweisPlanen(pool,{konto:3,art:'antwort',ziel:'frage/'+a+'?kommentar=7',
    kontext:{autor:1,typ:'antwort',objekt:'Diskussion',titel:'Thema a',text:'Antwort 7'}},true,true)
  await ausgang()
  assert.equal(post.length,5)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status NOT IN ('offen') AND kontext IS NOT NULL")).rowCount,0)
})

test('Aus einer Sammlung kommt nur an, was beim Versand noch abonniert und ungelesen ist',async t=>{
  const {pool,ausgang,post}=await umgebung(t)
  const [a,x]=Array.from({length:2},randomUUID)
  const kommentar=nr=>hinweisPlanen(pool,{konto:2,art:'antwort',ziel:'aufgabe/'+x+'?kommentar='+nr,
    kontext:{autor:1,typ:'kommentar',objekt:'Aufgabe MIT-07',titel:'Links prüfen',text:'Kommentar '+nr}},true,true)
  const status=()=>hinweisPlanen(pool,{konto:2,art:'aufgabe',ziel:'aufgabe/'+x,
    kontext:{autor:1,typ:'aufgabe',objekt:'Aufgabe MIT-07',titel:'Links prüfen',wechsel:[['Status','Offen','Erledigt']],angaben:[]}},true,true)
  const antwort=nr=>hinweisPlanen(pool,{konto:2,art:'antwort',ziel:'frage/'+a+'?kommentar='+nr,
    kontext:{autor:1,typ:'antwort',objekt:'Diskussion',titel:'Thema a',text:'Antwort '+nr}},true,true)
  const spaeter=async persoenlich=>{
    await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=2',[persoenlich])
    await pool.query("UPDATE mitte.hinweis SET ab=ab-interval '30 minutes',sammeln_bis=sammeln_bis-interval '30 minutes'")
    const vorher=post.length
    await ausgang()
    assert.equal(post.length,vorher+1)
    return post.at(-1).text
  }
  await kommentar(1)
  await ausgang()
  await kommentar(2)
  await status()
  let text=await spaeter({mail:{antwort:false}})
  assert.match(text,/Erledigt/)
  assert.doesNotMatch(text,/Kommentar 2/)
  await kommentar(3)
  await status()
  text=await spaeter({mail:{aufgabe:false}})
  assert.match(text,/Kommentar 3/)
  assert.ok(text.includes('aufgabe/'+x+'?kommentar=3'))
  assert.doesNotMatch(text,/Erledigt/)
  await antwort(4)
  await antwort(5)
  text=await spaeter({gelesen:{[a]:4}})
  assert.match(text,/Antwort 5/)
  assert.ok(text.includes('frage/'+a+'?kommentar=5'))
  assert.doesNotMatch(text,/Antwort 4|2 neue/)
})

test('Die Sammelmail zitiert inzwischen korrigierte Kommentare in der aktuellen Fassung',async t=>{
  const {pool,ausgang,post}=await umgebung(t)
  const id=randomUUID()
  const kommentare=['Erster','Zweiter','Alte Fassung'].map(inhalt=>({person:'Kim',zeit:1,inhalt}))
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES('dokumente',$1,1,1,$2)",[id,{kommentare}])
  for (const [i,k] of kommentare.entries()) await hinweisPlanen(pool,{konto:2,art:'artikel',ziel:'wissen/'+id+'/kommentare?kommentar='+(i+1),
    kontext:{autor:1,typ:'kommentar',objekt:'Dokumentation',titel:'Ablauf',text:k.inhalt}},true,true)
  kommentare[2].inhalt='**Neue** Fassung'
  await pool.query('UPDATE mitte.eintrag SET inhalt=$2 WHERE id=$1',[id,{kommentare}])
  await pool.query('UPDATE mitte.hinweis SET ab=now()')
  await ausgang()
  assert.equal(post.length,2)
  assert.match(post[1].text,/2 neue Kommentare/)
  assert.match(post[1].text,/„Neue Fassung“/)
  assert.doesNotMatch(post[1].text,/Alte Fassung/)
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
  await pool.query(ohneBots)
  await pool.query(ohneMcpKonto)
  await pool.query(`ALTER TABLE mitte.konto DROP COLUMN teilnahme; DROP TABLE mitte.mobil_vorgang,mitte.mobil_freigabe,mitte.mobil_verbraucht,mitte.mobil_geraet,mitte.meldung,mitte.bewerbungsentwurf,mitte.aufnahme,mitte.termin; DROP TRIGGER namenswechsel ON mitte.konto;
    DROP FUNCTION mitte.namenswechsel();
    DROP TRIGGER bezuege_sichern ON mitte.eintrag;
    ALTER TABLE mitte.eintrag DROP COLUMN bezuege, DROP COLUMN umfrage, DROP COLUMN geloescht;
    ALTER TABLE mitte.hinweis DROP COLUMN ausloeser, DROP COLUMN gespraech, DROP COLUMN sammeln_bis;
    DROP FUNCTION mitte.kontobezuege(); DROP TABLE mitte.migration`)
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,$2,1)",
    [id,{id,person:'Lea',beitraege:[{person:'Nora'}]}])
  const p={id:1,name:'Lea',mail:'lea@example.org'}
  const vorher=await laden(pool,p,null,versand)
  const offen=await migrationen(pool)
  assert.deepEqual(offen,['001_kontobezuege.sql','002_versand.sql','003_namenswechsel.sql','004_umfragen.sql','005_termine.sql','006_bewerbungsentwurf.sql','007_geloeschte_kommentare.sql','008_mcp_konto.sql','009_aufnahmen.sql','010_meldungen.sql','011_mobil.sql','012_mobil_vorgaenge.sql','013_bots.sql','014_karma.sql'])
  await assert.rejects(migrationen(pool,{anwenden:true,erwartet:[]}),/Freigabe/)
  await migrationen(pool,{anwenden:true,erwartet:offen})
  assert.deepEqual((await laden(pool,p,null,versand)).daten,vorher.daten)
  assert.deepEqual((await pool.query('SELECT bezuege FROM mitte.eintrag')).rows[0].bezuege,{Lea:1,Nora:3})
})
