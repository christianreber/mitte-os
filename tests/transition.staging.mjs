import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {migrations,recordedName} from '../apps/staging/migrations.mjs'
import {maintenance} from '../apps/staging/maintenance.mjs'
import {planNotice} from '../apps/staging/delivery-plan.mjs'
import {load,save} from '../apps/staging/data.mjs'

// The state before the eighth extension. The draft is omitted in the checks along with its table.
const withoutMcpAccount=`DROP TRIGGER mcp_konto_zuordnen ON mitte.mcp_verbindung; DROP FUNCTION mitte.mcp_konto();
  ALTER TABLE mitte.mcp_verbindung DROP COLUMN konto, DROP COLUMN generation, DROP COLUMN geheimnis, ALTER COLUMN sitzung SET NOT NULL;
  ALTER TABLE mitte.mcp_verbraucht DROP COLUMN zeit`

const withoutBots='DROP TABLE mitte.bot_pr,mitte.bot_ereignis,mitte.bot_sitzung; DROP FUNCTION mitte.bot_ohne_anmeldung() CASCADE; ALTER TABLE mitte.konto DROP COLUMN bot'

async function environment(t) {
  const u=await testEnvironment(t)
  for (const name of ['Lea','Jona','Nora']) {
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,$2,$3,$4)',[name+'@example.org',name,randomUUID(),onSignIn({meinungen:revision})])
  }
  return u
}

test('The read test leaves pending migrations untouched even with a valid backup and approval',async t=>{
  const {pool}=await environment(t)
  // Recreate the complete state before the two iPhone migrations, the chat, the bots and the karma.
  const files=['011_mobile.sql','012_mobile_operations.sql','013_chat.sql','014_bots.sql','015_karma.sql']
  await pool.query('DROP TABLE mitte.reaktion,mitte.mobil_vorgang,mitte.mobil_freigabe,mitte.mobil_verbraucht,mitte.mobil_geraet; ALTER TABLE mitte.eintrag DROP COLUMN antwort_auf')
  await pool.query(withoutBots)
  await pool.query('DELETE FROM mitte.migration WHERE datei=ANY($1)',[files.map(recordedName)])
  const env={MITTE_SICHERUNG_TAG:'2026-01-01',MITTE_FREIGABE:files.join(',')}
  await assert.rejects(maintenance(pool,env,true),/Sicherung/)
  await pool.query("INSERT INTO mitte.sicherung(tag,pfad,dateien,eintraege) VALUES ($1,'probe',0,0)",[env.MITTE_SICHERUNG_TAG])
  await assert.rejects(maintenance(pool,{...env,MITTE_FREIGABE:files[0]},true),/Freigabe/)
  await maintenance(pool,env,false)
  assert.deepEqual(await migrations(pool),files)
  const tables=async()=>(await pool.query(`SELECT to_regclass('mitte.mobil_geraet') AS geraet,
    to_regclass('mitte.mobil_vorgang') AS vorgang,to_regclass('mitte.reaktion') AS reaktion,to_regclass('mitte.bot_sitzung') AS bots,to_regclass('mitte.bot_pr') AS karma`)).rows[0]
  assert.deepEqual(await tables(),{geraet:null,vorgang:null,reaktion:null,bots:null,karma:null})
  await maintenance(pool,env,true)
  assert.deepEqual(await migrations(pool),[])
  assert.deepEqual(await tables(),{geraet:'mitte.mobil_geraet',vorgang:'mitte.mobil_vorgang',reaktion:'mitte.reaktion',bots:'mitte.bot_sitzung',karma:'mitte.bot_pr'})
  // Renamed files keep their original names in the database, new ones are recorded as they are.
  const {rows}=await pool.query('SELECT datei FROM mitte.migration ORDER BY datei DESC LIMIT 5')
  assert.deepEqual(rows.map(r=>r.datei),['015_karma.sql','014_bots.sql','013_chat.sql','012_mobil_vorgaenge.sql','011_mobil.sql'])
})

test('Migrations are repeatable, unknown checksums stop the approval',async t=>{
  const {pool}=await environment(t)
  assert.deepEqual(await migrations(pool,{anwenden:true}),[])
  await pool.query("UPDATE mitte.migration SET pruefsumme='verändert'")
  await assert.rejects(migrations(pool),/Migration verändert/)
})

test('People stay assigned across renamed accounts, even with older writes',async t=>{
  const {pool,versand: delivery}=await environment(t)
  const id=randomUUID(),content={id,titel:'Lea',person:'Lea',zustimmung:['Jona'],beitraege:[{person:'Nora',inhalt:'Jona'}]}
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,gegenstimmen,fassung)
    VALUES ('fragen',$1,1,$2,'{"1":["Lea"]}',1)`,[id,content])
  const m=randomUUID()
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung)
    VALUES ('nachrichten',$1,1,2,$2,1)`,[m,{id:m,von:'Lea',an:'Jona',inhalt:'Lea',gelesen:['Jona']}])
  await pool.query("UPDATE mitte.konto SET name=name||' Neu'")
  const read=async id=>(await load(pool,{id,mail:'konto@example.org',name:['Lea Neu','Jona Neu','Nora Neu'][id-1]},null,delivery)).daten
  const data=await read(1),f=data.fragen[0]
  assert.deepEqual([f.person,...f.zustimmung,f.beitraege[0].person,...f.beitraege[0].ablehnung],['Lea Neu','Jona Neu','Nora Neu','Lea Neu'])
  assert.deepEqual([f.titel,f.beitraege[0].inhalt],['Lea','Jona'])
  assert.deepEqual(data.nachrichten[0],{id:m,von:'Lea Neu',an:'Jona Neu',gelesen:['Jona Neu'],inhalt:'Lea'})
  assert.equal((await read(3)).nachrichten.length,0)
})

async function asLea(t) {
  const {pool,versand: delivery}=await environment(t)
  const profile={id:1,name:'Lea',mail:'Lea@example.org',generation:0,verwaltung:false,kennung:'pruefsitzung'}
  await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,1,now()+interval '1 hour')",[profile.kennung])
  return {pool,versand: delivery,profil: profile}
}

test('A new assignment can use a reassigned name',async t=>{
  const {pool,versand: delivery,profil: profile}=await asLea(t)
  const id=randomUUID()
  const set=(revision,value)=>save(pool,profile,{aenderungen:[{bereich:'aufgaben',fassung: revision,wert: value}],bilder:[]},null,delivery)
  const read=async()=>{
    const {daten: data,fassungen: revisions}=await load(pool,profile,null,delivery)
    return {aufgabe:data.aufgaben.find(a=>a.id===id),fassung:revisions['aufgaben/'+id]}
  }
  await set(0,{id,titel:'Handbuch',nummer:1,inhalt:'Jona',erstelltVon:'Lea',kommentare:[],
    status:'arbeit',fertig:false,person:'Jona',prioritaet:'normal',projekt:''})
  const old=await read()
  assert.equal(old.aufgabe.person,'Jona')
  await pool.query("UPDATE mitte.konto SET name='Jona Neu' WHERE id=2")
  await pool.query("UPDATE mitte.konto SET name='Jona' WHERE id=3")
  const before=await read()
  assert.equal(before.aufgabe.person,'Jona Neu')
  await assert.rejects(set(old.fassung,{...old.aufgabe,titel:'Alter Stand'}),{status:409})
  await set(before.fassung,{...before.aufgabe,person:'Jona'})
  const {aufgabe: task}=await read()
  assert.equal(task.person,'Jona')
  assert.equal(task.inhalt,'Jona')
  assert.equal((await pool.query('SELECT bezuege FROM mitte.eintrag WHERE id=$1',[id])).rows[0].bezuege.Jona,3)
  await pool.query("UPDATE mitte.konto SET name='Nora Neu' WHERE id=3")
  assert.equal((await read()).aufgabe.person,'Nora Neu')
})

test('A new assignment changes neither authorship nor the permissions of former members',async t=>{
  const {pool,versand: delivery,profil: profile}=await asLea(t)
  const id=randomUUID()
  const content={id,titel:'Handbuch',nummer:1,inhalt:'Jona',erstelltVon:'Jona',status:'offen',fertig:false,
    person:'',prioritaet:'normal',projekt:'',kommentare:[{person:'Jona',zeit:1,inhalt:'Jona'}]}
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('aufgaben',$1,2,$2,1)",[id,content])
  await pool.query("UPDATE mitte.konto SET name='Jona Neu',aktiv=false WHERE id=2")
  await pool.query("UPDATE mitte.konto SET name='Jona' WHERE id=3")
  const {daten: data,fassungen: revisions}=await load(pool,profile,null,delivery)
  assert.deepEqual(data.konten.map(k=>k.konto),[1,3])
  await assert.rejects(load(pool,{...profile,id:2},null,delivery),{status:401})
  const value={...data.aufgaben[0],person:'Jona'}
  const change={bereich:'aufgaben',fassung:revisions['aufgaben/'+id],wert: value}
  const foreign={...change,wert:{...value,erstelltVon:'Jona'}}
  await assert.rejects(save(pool,profile,{aenderungen:[foreign],bilder:[]},null,delivery),{status:403})
  await save(pool,profile,{aenderungen:[change],bilder:[]},null,delivery)
  const [a]=(await load(pool,profile,null,delivery)).daten.aufgaben
  assert.equal(a.person,'Jona')
  assert.equal(a.erstelltVon,'Jona Neu')
  assert.deepEqual(a.kommentare,[{person:'Jona Neu',zeit:1,inhalt:'Jona'}])
  assert.deepEqual((await pool.query('SELECT bezuege FROM mitte.eintrag WHERE id=$1',[id])).rows[0].bezuege,
    {'Jona Neu':2,Jona:3})
})

test('A reassigned name opens neither old messages nor their notices',async t=>{
  const {pool,versand: delivery,profil: profile}=await asLea(t)
  const send=async author=>{
    const id=randomUUID()
    await pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung)
      VALUES ('nachrichten',$1,$2,1,$3,1)`,[id,author,{id,von:'Jona',an:'Lea',inhalt:'Hallo',gelesen:[]}])
    return id
  }
  const old=await send(2)
  await pool.query("UPDATE mitte.konto SET name='Jona Neu',aktiv=false WHERE id=2")
  await pool.query("UPDATE mitte.konto SET name='Jona' WHERE id=3")
  const fresh=await send(3)
  const {daten: data}=await load(pool,profile,null,delivery)
  assert.deepEqual(data.nachrichten.map(m=>[m.id,m.von]),[[old,'Jona Neu'],[fresh,'Jona']])
  const {post: mails}=await load(pool,profile,null,delivery,true)
  assert.deepEqual(mails.map(m=>m.id),[fresh])
  const jona=await load(pool,{id:3,name:'Jona',mail:'Nora@example.org'},null,delivery)
  assert.deepEqual(jona.daten.nachrichten.map(m=>m.id),[fresh])
})

test('Names changed before the migration stay unambiguous with older writes',async t=>{
  const {pool,profil: profile,versand: delivery}=await asLea(t)
  await pool.query(withoutBots)
  await pool.query(withoutMcpAccount)
  await pool.query(`ALTER TABLE mitte.konto DROP COLUMN teilnahme; ALTER TABLE mitte.eintrag DROP COLUMN antwort_auf; DROP TABLE mitte.reaktion,mitte.mobil_vorgang,mitte.mobil_freigabe,mitte.mobil_verbraucht,mitte.mobil_geraet,mitte.meldung,mitte.bewerbungsentwurf,mitte.aufnahme,mitte.termin; DROP TRIGGER namenswechsel ON mitte.konto;
    DROP FUNCTION mitte.namenswechsel();
    DROP TRIGGER bezuege_sichern ON mitte.eintrag;
    DROP FUNCTION mitte.kontobezuege();
    ALTER TABLE mitte.eintrag DROP COLUMN bezuege;
    DELETE FROM mitte.migration WHERE datei>='003_name_change.sql'`)
  await pool.query(await readFile(new URL('../apps/staging/migrations/001_account_references.sql',import.meta.url),'utf8'))
  const id=randomUUID(),second=randomUUID()
  for (const [key,person] of [[id,'Jona'],[second,'Lea']]) {
    await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,$2,1)",
      [key,{id:key,person,titel:'Jona',beitraege:[]}])
  }
  const read=()=>load(pool,profile,null,delivery)
  const old=await read()
  await pool.query("UPDATE mitte.konto SET name='Jona Neu' WHERE id=2")
  await pool.query("UPDATE mitte.konto SET name='Jona' WHERE id=3")
  await migrations(pool,{anwenden:true,erwartet:['003_name_change.sql','004_polls.sql','005_events.sql','006_application_draft.sql','007_deleted_comments.sql','008_mcp_account.sql','009_recordings.sql','010_reports.sql','011_mobile.sql','012_mobile_operations.sql','013_chat.sql','014_bots.sql','015_karma.sql']})
  const state=await read()
  assert.ok(state.version>old.version)
  assert.equal(state.fassungen['fragen/'+id],2)
  assert.equal(state.fassungen['fragen/'+second],1)
  await pool.query("UPDATE mitte.eintrag SET inhalt=inhalt, fassung=fassung+1 WHERE id=$1",[id])
  await pool.query("UPDATE mitte.konto SET name='Jona Anders' WHERE id=2")
  const after=await read()
  assert.equal(after.fassungen['fragen/'+id],4)
  assert.equal(after.daten.fragen.find(f=>f.id===id).person,'Jona Anders')
  assert.equal(after.fassungen['fragen/'+second],1)
})

test('Individual notices stay in the OS, messages are summarized per conversation',async t=>{
  const {pool,ausgang: exit,post: mails}=await environment(t)
  for (const to of [2,2,2,3]) {
    const id=randomUUID()
    await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung) VALUES ('nachrichten',$1,1,$2,$3,1)",
      [id,to,{id,inhalt:'Hallo',von:'Lea',an:to===2?'Jona':'Nora',gelesen:[]}])
    await planNotice(pool,{konto:to,art:'direkt',ziel:'nachrichten?nachricht='+id,kontext:{autor:1,nachricht:id}},true,true)
  }
  await exit()
  assert.equal(mails.length,2)
  assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis')).rowCount,4)
  assert.equal((await pool.query("UPDATE mitte.hinweis SET ab=now() WHERE status='offen' AND ab>now()+interval '4 minutes'")).rowCount,1)
  await exit()
  assert.equal(mails.length,3)
  assert.match(mails.at(-1).text,/2 neue Nachrichten/)
  assert.match(mails.at(-1).html,/2 neue Nachrichten/)
})

test('Replies and task changes go out immediately at first and then together at most every 30 minutes',async t=>{
  const {pool,ausgang: exit,post: mails}=await environment(t)
  const [a,b,x]=Array.from({length:3},randomUUID)
  const reply=(topic,nr,author=1)=>planNotice(pool,{konto:2,art:'antwort',ziel:'frage/'+topic+'?kommentar='+nr,
    kontext:{autor: author,typ:'antwort',objekt:'Diskussion',titel:topic===a?'Thema a':'Thema b',text:'Antwort '+nr}},true,true)
  const task=()=>planNotice(pool,{konto:2,art:'aufgabe',ziel:'aufgabe/'+x,
    kontext:{autor:1,typ:'aufgabe',objekt:'Aufgabe MIT-07',titel:'Links prüfen',wechsel:[['Status','Offen','Erledigt']],angaben:[]}},true,true)
  const fastForward=()=>pool.query("UPDATE mitte.hinweis SET ab=ab-interval '30 minutes',sammeln_bis=sammeln_bis-interval '30 minutes'")
  await reply(a,1)
  await exit()
  assert.equal(mails.length,1)
  assert.match(mails[0].text,/Antwort 1/)
  await reply(a,2)
  await reply(b,1,3)
  await task()
  await exit()
  assert.equal(mails.length,1)
  assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis WHERE konto=2')).rowCount,4)
  await fastForward()
  await exit()
  assert.equal(mails.length,2)
  assert.equal(mails[1].titel,'Neues zu 3 Themen')
  for (const part of ['Antwort 2','Thema b','Nora','Status · Offen → Erledigt']) assert.ok(mails[1].text.includes(part))
  // The next period begins after a digest mail. A single news item keeps its template.
  await reply(a,3)
  await exit()
  assert.equal(mails.length,2)
  await fastForward()
  await exit()
  assert.equal(mails.length,3)
  assert.match(mails[2].html,/Zur Antwort/)
  // Read or unsubscribed in the meantime
  await reply(a,4)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=2',[{gelesen:{[a]:4}}])
  await fastForward()
  await exit()
  assert.equal(mails.length,3)
  await reply(a,5)
  await reply(a,6)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=2',[{mail:{antwort:false}}])
  await fastForward()
  await exit()
  assert.equal(mails.length,3)
  // After a quiet period, the next news item arrives immediately again. Other people are independent.
  await pool.query("UPDATE mitte.konto SET persoenlich='{}' WHERE id=2")
  await fastForward()
  await reply(a,7)
  await exit()
  assert.equal(mails.length,4)
  await planNotice(pool,{konto:3,art:'antwort',ziel:'frage/'+a+'?kommentar=7',
    kontext:{autor:1,typ:'antwort',objekt:'Diskussion',titel:'Thema a',text:'Antwort 7'}},true,true)
  await exit()
  assert.equal(mails.length,5)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status NOT IN ('offen') AND kontext IS NOT NULL")).rowCount,0)
})

test('From a batch, only what is still subscribed and unread at send time arrives',async t=>{
  const {pool,ausgang: exit,post: mails}=await environment(t)
  const [a,x]=Array.from({length:2},randomUUID)
  const comment=nr=>planNotice(pool,{konto:2,art:'antwort',ziel:'aufgabe/'+x+'?kommentar='+nr,
    kontext:{autor:1,typ:'kommentar',objekt:'Aufgabe MIT-07',titel:'Links prüfen',text:'Kommentar '+nr}},true,true)
  const status=()=>planNotice(pool,{konto:2,art:'aufgabe',ziel:'aufgabe/'+x,
    kontext:{autor:1,typ:'aufgabe',objekt:'Aufgabe MIT-07',titel:'Links prüfen',wechsel:[['Status','Offen','Erledigt']],angaben:[]}},true,true)
  const reply=nr=>planNotice(pool,{konto:2,art:'antwort',ziel:'frage/'+a+'?kommentar='+nr,
    kontext:{autor:1,typ:'antwort',objekt:'Diskussion',titel:'Thema a',text:'Antwort '+nr}},true,true)
  const later=async personal=>{
    await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=2',[personal])
    await pool.query("UPDATE mitte.hinweis SET ab=ab-interval '30 minutes',sammeln_bis=sammeln_bis-interval '30 minutes'")
    const before=mails.length
    await exit()
    assert.equal(mails.length,before+1)
    return mails.at(-1).text
  }
  await comment(1)
  await exit()
  await comment(2)
  await status()
  let text=await later({mail:{antwort:false}})
  assert.match(text,/Erledigt/)
  assert.doesNotMatch(text,/Kommentar 2/)
  await comment(3)
  await status()
  text=await later({mail:{aufgabe:false}})
  assert.match(text,/Kommentar 3/)
  assert.ok(text.includes('aufgabe/'+x+'?kommentar=3'))
  assert.doesNotMatch(text,/Erledigt/)
  await reply(4)
  await reply(5)
  text=await later({gelesen:{[a]:4}})
  assert.match(text,/Antwort 5/)
  assert.ok(text.includes('frage/'+a+'?kommentar=5'))
  assert.doesNotMatch(text,/Antwort 4|2 neue/)
})

test('The digest mail quotes comments corrected in the meantime in their current revision',async t=>{
  const {pool,ausgang: exit,post: mails}=await environment(t)
  const id=randomUUID()
  const comments=['Erster','Zweiter','Alte Fassung'].map(content=>({person:'Kim',zeit:1,inhalt: content}))
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES('dokumente',$1,1,1,$2)",[id,{kommentare: comments}])
  for (const [i,k] of comments.entries()) await planNotice(pool,{konto:2,art:'artikel',ziel:'wissen/'+id+'/kommentare?kommentar='+(i+1),
    kontext:{autor:1,typ:'kommentar',objekt:'Dokumentation',titel:'Ablauf',text:k.inhalt}},true,true)
  comments[2].inhalt='**Neue** Fassung'
  await pool.query('UPDATE mitte.eintrag SET inhalt=$2 WHERE id=$1',[id,{kommentare: comments}])
  await pool.query('UPDATE mitte.hinweis SET ab=now()')
  await exit()
  assert.equal(mails.length,2)
  assert.match(mails[1].text,/2 neue Kommentare/)
  assert.match(mails[1].text,/„Neue Fassung“/)
  assert.doesNotMatch(mails[1].text,/Alte Fassung/)
})

test('The hourly limit counts sendable jobs and leaves other triggers independent',async t=>{
  const {pool}=await environment(t)
  const report=(author,target)=>planNotice(pool,{konto:2,art:'erwaehnung',ziel: target,kontext:{autor: author}},true,true)
  await report(1,'frage/a?beitrag=1')
  await report(1,'frage/a?beitrag=2')
  await report(1,'frage/a?beitrag=3')
  for (let i=0;i<99;i++) await report(1,'frage/'+i)
  await report(3,'frage/neu')
  const b=await pool.query("SELECT ausloeser FROM mitte.hinweis WHERE status='offen'")
  assert.equal(b.rows.filter(e=>e.ausloeser===1).length,100)
  assert.equal(b.rows.filter(e=>e.ausloeser===3).length,1)
  await pool.query("UPDATE mitte.hinweis SET zeit=now()-interval '61 minutes'")
  await report(1,'frage/noch-eine')
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='offen'")).rowCount,102)
})

test('The previous database stays readable with the new service before approval',async t=>{
  const {pool,versand: delivery}=await environment(t)
  await pool.query(withoutBots)
  await pool.query(withoutMcpAccount)
  await pool.query(`ALTER TABLE mitte.konto DROP COLUMN teilnahme; ALTER TABLE mitte.eintrag DROP COLUMN antwort_auf; DROP TABLE mitte.reaktion,mitte.mobil_vorgang,mitte.mobil_freigabe,mitte.mobil_verbraucht,mitte.mobil_geraet,mitte.meldung,mitte.bewerbungsentwurf,mitte.aufnahme,mitte.termin; DROP TRIGGER namenswechsel ON mitte.konto;
    DROP FUNCTION mitte.namenswechsel();
    DROP TRIGGER bezuege_sichern ON mitte.eintrag;
    ALTER TABLE mitte.eintrag DROP COLUMN bezuege, DROP COLUMN umfrage, DROP COLUMN geloescht;
    ALTER TABLE mitte.hinweis DROP COLUMN ausloeser, DROP COLUMN gespraech, DROP COLUMN sammeln_bis;
    DROP FUNCTION mitte.kontobezuege(); DROP TABLE mitte.migration`)
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,1,$2,1)",
    [id,{id,person:'Lea',beitraege:[{person:'Nora'}]}])
  const p={id:1,name:'Lea',mail:'lea@example.org'}
  const before=await load(pool,p,null,delivery)
  const isOpen=await migrations(pool)
  assert.deepEqual(isOpen,['001_account_references.sql','002_delivery.sql','003_name_change.sql','004_polls.sql','005_events.sql','006_application_draft.sql','007_deleted_comments.sql','008_mcp_account.sql','009_recordings.sql','010_reports.sql','011_mobile.sql','012_mobile_operations.sql','013_chat.sql','014_bots.sql','015_karma.sql'])
  await assert.rejects(migrations(pool,{anwenden:true,erwartet:[]}),/Freigabe/)
  await migrations(pool,{anwenden:true,erwartet:isOpen})
  assert.deepEqual((await load(pool,p,null,delivery)).daten,before.daten)
  assert.deepEqual((await pool.query('SELECT bezuege FROM mitte.eintrag')).rows[0].bezuege,{Lea:1,Nora:3})
})
