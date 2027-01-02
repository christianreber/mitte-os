import sharp from 'sharp'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { testEnvironment } from './test-environment.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'
import { save } from '../apps/staging/data.mjs'
import { planRecap } from '../apps/staging/recap.mjs'
import { outbox } from '../apps/staging/outbox.mjs'

const monday=new Date('2026-03-30T06:00:00Z') // 8 a.m. on the morning after the clock change.
const sunday='2026-03-29T10:00:00Z'
const old='2025-12-01T10:00:00Z'

async function environment(t) {
  const {pool,post: mails,versand: delivery,ausgang: exit,ursprung: origin}=await testEnvironment(t,0,true)
  const account=async(name,choice,joining,active=true)=>{
    const {rows:[k]}=await pool.query(`INSERT INTO mitte.konto(mail,name,uid,aktiv,persoenlich,beigetreten,teilnahme)
      VALUES($1,$2,gen_random_uuid(),$3,$4,$5,$6) RETURNING id`,
      [name+'@example.org',name,active,choice?{mail:choice}:null,joining,onSignIn({meinungen:revision})])
    return k.id
  }
  const entry=(area,title,date,remainder={},receiver=null)=>pool.query(`INSERT INTO mitte.eintrag
    (bereich,id,fassung,autor,empfang,inhalt,angelegt) VALUES($1,gen_random_uuid(),1,1,$2,$3,$4)`,
    [area,receiver,{titel: title,...remainder},date])
  const plan=(time=monday)=>planRecap(pool,delivery,time,new Date(0))
  return {pool,post: mails,versand: delivery,ausgang: exit,ursprung: origin,konto: account,eintrag: entry,planen: plan}
}

test('No retroactive recaps at the launch of v0.2 or in the first weekly letter',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry}=await environment(t)
  delivery.productive=()=>true
  await account('kim')
  await account('ida',{tag:false})
  await entry('projekte','Vor dem Start','2026-12-22T22:59:59Z')
  await entry('projekte','Erster Tag','2026-12-22T23:00:00Z')
  const plan=date=>planRecap(pool,delivery,new Date(date))
  assert.equal(await plan('2026-12-23T15:00:00Z'),0)
  assert.equal(await plan('2026-12-24T06:59:59Z'),0)
  assert.equal(await plan('2026-12-24T07:00:00Z'),1)
  assert.equal(await plan('2026-12-28T07:00:00Z'),2)
  await exit()
  assert.equal(mails.length,3)
  for (const letter of mails) {
    assert.match(letter.text,/Erster Tag/)
    assert.doesNotMatch(letter.text,/Vor dem Start/)
  }
})

test('Berlin Monday, both recaps by default, full week and parallel starts',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,ursprung: origin,konto: account,eintrag: entry,planen: plan}=await environment(t)
  await account('kim')
  const ida=await account('ida',{tag:false})
  await account('mia',{woche:false})
  await account('jonas',{tag:false,woche:false},sunday)
  await account('inaktiv',{tag:true,woche:true},sunday,false)
  await account('falsch',{tag:'true',woche:1})
  const time=Date.parse(sunday)
  await entry('nachrichten','Geheime Nachricht',sunday,{inhalt:'Nur für Ida'},ida)
  await entry('fragen','Frage <b>mit HTML</b>','2026-03-28T23:00:00Z',{grund:'Private Notiz'})
  await entry('fragen','Nur wöchentlich','2026-03-28T22:59:59Z')
  await entry('fragen','Erst morgen','2026-03-29T22:00:00Z')
  await entry('fragen','Wieder aktiv',old,{beitraege:[{zeit: time,inhalt:'Antworttext'},{zeit:time+1}]})
  await entry('fragen','Antwort zurückgezogen',old,{beitraege:[{zeit: time}]})
  await pool.query("UPDATE mitte.eintrag SET geloescht='{1}' WHERE inhalt->>'titel'='Antwort zurückgezogen'")
  await entry('fragen','Alter Beitrag',old,{zeit: time,beitraege:[{zeit:Date.parse(old),bearbeitet:true}]})
  await entry('fragen','Geschlossen',old,{verlauf:[{zeit: time,ergebnis:'Erst mobil testen'}]})
  await entry('projekte','Neues Projekt',sunday)
  await entry('aufgaben','Übersetzung gesucht',old,{hilfe:{zeit: time},status:'offen'})
  await entry('aufgaben','Schon erledigt',sunday,{hilfe:{zeit: time},status:'fertig'})
  assert.equal(await plan(),0)
  delivery.productive=()=>true
  assert.equal(await plan(new Date(+monday-1)),0)
  const count=await Promise.all([plan(),plan()])
  assert.equal(count[0]+count[1],3)
  await Promise.all([exit(),outbox(pool,delivery,origin)()])
  assert.equal(await plan(),0)
  assert.equal(mails.length,3)
  for (const letter of mails) assert.doesNotMatch(letter.text,/Antwort zurückgezogen/)
  const day=mails.find(b=>b.titel==='Gestern bei MITTE')
  assert.equal(day.mail,'mia@example.org')
  assert.deepEqual(mails.map(b=>b.mail).sort(),['ida','kim','mia'].map(n=>n+'@example.org'))
  assert.match(day.html,/Frage &lt;b&gt;mit HTML&lt;\/b&gt;/)
  assert.equal(day.text.match(/Wieder aktiv/g)?.length,1)
  assert.match(day.text,/Erst mobil testen/)
  assert.match(day.text,/Neues Projekt/)
  assert.doesNotMatch(day.text,/Nur wöchentlich|Übersetzung gesucht|Neu dabei/)
  const week=mails.filter(b=>b.titel==='Diese Woche bei MITTE')
  assert.equal(week.length,2)
  for (const letter of week) {
    assert.match(letter.text,/Erst mobil testen/)
    assert.match(letter.text,/Wieder aktiv/)
    assert.match(letter.text,/Nur wöchentlich/)
    assert.match(letter.text,/Übersetzung gesucht/)
    assert.match(letter.html,/jonas/)
    assert.match(letter.text,/\/os\/neuigkeiten/)
  }
  for (const letter of mails) {
    assert.doesNotMatch(letter.html+letter.text,/Geheime Nachricht|Nur für Ida|Private Notiz|Alter Beitrag|Antworttext|Schon erledigt|inaktiv|Erst morgen/)
    assert.match(letter.html,/\/os\/konto\/benachrichtigungen/)
    assert.ok(letter.optionen.hinweis)
  }
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status<>'versandt' OR kontext IS NOT NULL")).rowCount,0)
})

test('A later weekly subscription does not trigger a second overview after the Monday mail',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry,planen: plan}=await environment(t)
  delivery.productive=()=>true
  const kim=await account('kim',{woche:false},old)
  await entry('projekte','Vom Sonntag',sunday)
  assert.equal(await plan(),1)
  await exit()
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[{mail:{woche:true}},kim])
  const later=new Date(+monday+1800000)
  assert.deepEqual(await Promise.all([plan(later),plan(later)]),[0,0])
  await exit()
  assert.deepEqual(mails.map(b=>b.titel),['Gestern bei MITTE'])
  await entry('projekte','Neue Woche',monday)
  assert.equal(await plan(new Date(+monday+7*86400000)),1)
  await exit()
  assert.equal(mails.at(-1).titel,'Diese Woche bei MITTE')
})

test('On Mondays the weekly letter replaces the daily recap, also extended, after a restart and without a gap',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry,planen: plan}=await environment(t)
  delivery.productive=()=>true
  const kim=await account('kim',{},old)
  await account('ida',{morgen:true},old)
  // New replies to older introductions appear only in the daily recap.
  await entry('fragen','Hallo von Kim',old,{beitraege:[{zeit:Date.parse(sunday)}]})
  await pool.query("UPDATE mitte.eintrag SET zusatz=$1",[{vorstellung:true}])
  assert.equal(await plan(),1)
  await exit()
  assert.deepEqual(mails.map(b=>[b.mail,b.titel]),[['kim@example.org','Gestern bei MITTE']])
  await pool.query('DELETE FROM mitte.hinweis')
  mails.length=0
  await entry('projekte','Vom Sonntag',sunday)
  assert.equal(await plan(),2)
  await exit()
  // A later check on the same day does not send the replaced daily recap afterwards.
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[{mail:{woche:false}},kim])
  assert.equal(await plan(new Date(+monday+1800000)),0)
  assert.deepEqual(mails.map(b=>b.titel),['Diese Woche bei MITTE','Diese Woche bei MITTE'])
  for (const letter of mails) assert.match(letter.text,/Vom Sonntag/)
  await entry('projekte','Vom Montag','2026-03-30T10:00:00Z')
  assert.equal(await plan(new Date('2026-03-31T06:00:00Z')),2)
})

test('Only missing settings inherit the default, invalid values block delivery',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry,planen: plan}=await environment(t)
  delivery.productive=()=>true
  await account('kim',{woche:false})
  const ida=await account('ida')
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[{stand:1},ida])
  await account('leer',{})
  for (const [i,value] of [null,[],true,{mail:null},{mail:'true'},{mail:[]},{mail:{tag:null,woche:0}}].entries()) {
    const id=await account('fehler'+i)
    await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[JSON.stringify(value),id])
  }
  await entry('fragen','Frage',sunday)
  await entry('aufgaben','Gesucht',sunday,{hilfe:{zeit:Date.parse(sunday)},status:'offen'})
  assert.equal(await plan(),3)
  await exit()
  assert.deepEqual(mails.map(b=>b.mail).sort(),['ida','kim','leer'].map(n=>n+'@example.org'))
  assert.equal(mails.find(b=>b.mail==='kim@example.org').titel,'Gestern bei MITTE')
})

test('No empty letters and no delivery after unsubscribing, even on a retried send',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry,planen: plan}=await environment(t)
  delivery.productive=()=>true
  await account('kim',{tag:true,woche:false})
  await account('ida',{tag:false,woche:true})
  await entry('nachrichten','Direktnachricht',sunday,{},2)
  assert.equal(await plan(),0)
  await entry('fragen','Nachtrag',sunday)
  assert.equal(await plan(),2)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=1',[{mail:{tag:false}}])
  const send=delivery.senden
  delivery.senden=async()=>{throw new Error('Zustellung fehlgeschlagen')}
  await exit()
  delivery.senden=send
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='offen'")).rowCount,1)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1',[{mail:{woche:false}}])
  await pool.query('UPDATE mitte.hinweis SET ab=now()')
  await exit()
  assert.equal(mails.length,0)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='gesperrt'")).rowCount,2)
})

test('Before sending, the current approval and the current setting apply',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry,planen: plan}=await environment(t)
  delivery.productive=()=>true
  await account('kim',{woche:false})
  await entry('projekte','Projekt',sunday)
  assert.equal(await plan(),1)
  await pool.query('UPDATE mitte.konto SET persoenlich=$1',[{mail:{tag:'true'}}])
  await exit()
  await pool.query('UPDATE mitte.konto SET persoenlich=NULL')
  await entry('projekte','Weiteres Projekt',monday)
  assert.equal(await plan(new Date('2026-03-31T06:00:00Z')),1)
  delivery.productive=()=>false
  await exit()
  assert.equal(mails.length,0)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='gesperrt'")).rowCount,2)
})

test('Even an already queued instant mail respects the current selection',async t=>{
  const {pool,post: mails,ausgang: exit,konto: account}=await environment(t)
  const receiver=await account('kim',{antwort:true})
  const author=await account('ida')
  await pool.query(`INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext)
    VALUES ($1,'antwort','fragen','offen',$2)`,[receiver,{autor: author,typ:'antwort',objekt:'Diskussion',titel:'Beispiel'}])
  await pool.query(`INSERT INTO mitte.hinweis(konto,art,ziel,status,kontext)
    VALUES ($1,'diskussion','frage/neu','offen',$2)`,[receiver,{autor: author,typ:'diskussion',objekt:'Diskussion',titel:'Beispiel'}])
  await pool.query('UPDATE mitte.konto SET persoenlich=$1 WHERE id=$2',[{mail:{antwort:false,diskussion:false}},receiver])
  await exit()
  assert.equal(mails.length,0)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='gesperrt'")).rowCount,2)
})

test('The long Sunday counts with both edge hours, on weekdays the weekly letter is skipped',async t=>{
  const {post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry,planen: plan}=await environment(t)
  delivery.productive=()=>true
  await account('kim',{tag:true,woche:false})
  await account('ida',{tag:false,woche:true})
  await entry('projekte','Erste Stunde','2026-10-24T22:10:00Z')
  await entry('projekte','Letzte Stunde','2026-10-25T22:50:00Z')
  await entry('projekte','Montag','2026-10-25T23:10:00Z')
  assert.equal(await plan(new Date('2026-10-26T07:00:00Z')),2)
  assert.equal(await plan(new Date('2026-10-27T07:00:00Z')),1)
  await exit()
  assert.equal(mails.length,3)
  assert.match(mails[0].text,/Erste Stunde/)
  assert.match(mails[0].text,/Letzte Stunde/)
  assert.doesNotMatch(mails[0].text,/Montag/)
  assert.match(mails[2].text,/Montag/)
})

test('Only a real completion appears in the recap, reopening cancels it',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,planen: plan}=await environment(t)
  delivery.productive=()=>true
  const id=await account('kim',{tag:true,woche:false})
  const profile={id,name:'kim',generation:0,verwaltung:false,kennung:'pruefsitzung'}
  await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[profile.kennung,id])
  const a={id:randomUUID(),titel:'Handbuch',nummer:1,inhalt:'',erstelltVon:'kim',kommentare:[],
    person:'',prioritaet:'normal',projekt:''}
  const status=async(revision,done)=>{
    const value={...a,fertig: done,status:done?'fertig':'offen'}
    await save(pool,profile,{aenderungen:[{bereich:'aufgaben',fassung: revision,wert: value}],bilder:[]},null,delivery)
    return (await pool.query('SELECT erledigt_am FROM mitte.eintrag WHERE id=$1',[a.id])).rows[0].erledigt_am
  }
  assert.equal(await status(0,false),null)
  assert.ok(await status(1,true) instanceof Date)
  await pool.query('UPDATE mitte.eintrag SET erledigt_am=$1',[sunday])
  a.kommentare.push({zeit:Date.now(),person:'kim',inhalt:'Danke!'})
  assert.equal(+(await status(2,true)),Date.parse(sunday))
  assert.equal(await plan(),1)
  await exit()
  assert.match(mails[0].text,/Das haben wir geschafft\nHandbuch/)
  assert.equal(await status(3,false),null)
  assert.ok(await status(4,true) instanceof Date)
  await pool.query('UPDATE mitte.eintrag SET erledigt_am=NULL')
  assert.equal(await status(5,true),null)
})
test('The optional morning overview bundles four categories and replaces the daily mail even with parallel scheduling',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry,planen: plan}=await environment(t)
  delivery.productive=()=>true
  const day='2026-12-24T11:00:00Z',tomorrow=new Date('2026-12-25T07:00:00Z')
  const id=await account('kim',{morgen:true})
  await account('kai',{tag:false,woche:false},day)
  await account('inaktiv',{tag:false},day,false)
  await entry('fragen','Hallo, ich bin Kai',day)
  await pool.query("UPDATE mitte.eintrag SET zusatz=$1 WHERE bereich='fragen'",[{vorstellung:true}])
  await entry('fragen','Mithelfen?',day)
  await entry('nachrichten','Nicht zeigen',day,{},id)
  assert.equal(await plan(new Date(+tomorrow-1)),0)
  assert.deepEqual((await Promise.all([plan(tomorrow),plan(tomorrow)])).sort(),[0,1])
  await exit()
  assert.equal(mails.length,1)
  const letter=mails[0]
  assert.match(letter.text,/Neue Mitglieder\nkai/)
  assert.match(letter.text,/Neue Vorstellungen\nHallo, ich bin Kai/)
  assert.match(letter.text,/Neue Diskussionen\nMithelfen\?/)
  assert.match(letter.text,/Neue Funktionen\n.*Passkeys/)
  assert.doesNotMatch(letter.text,/inaktiv|Nicht zeigen|Aktuelle Diskussionen/)
  assert.equal(letter.text.match(/Hallo, ich bin Kai/g).length,1)
  assert.match(letter.html,/\/os\/neuigkeiten/)
})

test('Report members only once, skip revoked opt-in and empty days',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,planen: plan}=await environment(t)
  delivery.productive=()=>true
  await account('kim',{morgen:true,woche:false})
  await account('kai',{tag:false,woche:false},sunday)
  assert.equal(await plan(),1)
  assert.equal(await plan(new Date(+monday+86400000)),0)
  await pool.query("UPDATE mitte.konto SET persoenlich=$1 WHERE name='kim'",[{mail:{morgen:false}}])
  await exit()
  assert.equal(mails.length,0)
})

test('The weekly letter links introductions before profiles and embeds photos only when sending',async t=>{
  const {pool,post: mails,versand: delivery,ursprung: origin,konto: account,eintrag: entry,planen: plan}=await environment(t)
  delivery.productive=()=>true
  await account('kim',{tag:false},old)
  await account('ida',{morgen:true},old)
  const still={tag:false,woche:false}
  const kai=await account('kai',still,sunday)
  const lea=await account('lea',still,old)
  const max=await account('max',still,sunday)
  const eva=await account('eva',still,sunday)
  const tom=await account('tom',still,sunday,false)
  const introduction=async(author,date,reply=false)=>{
    const id=randomUUID()
    await pool.query(`INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt,angelegt,zusatz)
      VALUES('fragen',$1,1,$2,$3,$4,'{"vorstellung":true}')`,[id,author,
      {titel:'Persönlicher Titel',grund:'Persönliche Angaben',beitraege:reply?[{zeit:Date.parse(sunday)}]:[]},date])
    return id
  }
  const duplicate=await introduction(kai,'2026-03-26T14:00:00Z')
  const without=await introduction(kai,'2026-03-27T14:00:00Z')
  // A deleted reply does not count.
  await pool.query(`UPDATE mitte.eintrag SET geloescht='{1}',inhalt=jsonb_set(inhalt,'{beitraege}','[{"zeit":1}]') WHERE id=$1`,[without])
  const withParts=await introduction(lea,sunday,true)
  await introduction(tom,sunday)
  await introduction(eva,sunday)
  const profile=randomUUID()
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt)
    VALUES('profil',$1,1,$2,'{"foto":"bild"}')`,[profile,kai])
  await pool.query(`INSERT INTO mitte.bild VALUES('bild','profil',$1,'image/jpeg','privater-pfad')`,[profile])
  for (let i=0;i<6;i++) await entry('fragen','Frage '+i,sunday)
  await entry('fragen','Beteiligung',old,{beitraege:[{zeit:Date.parse(sunday)-1}]})
  await plan()
  const {rows:[job]}=await pool.query("SELECT kontext FROM mitte.hinweis WHERE art='wochenrueckblick'")
  assert.doesNotMatch(JSON.stringify(job),/privater-pfad|Persönlich|kai/)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[eva])
  await pool.query('UPDATE mitte.konto SET name=$1 WHERE id=$2',['Kai & Co',kai])
  let retrievals=0
  const storage={lesen:async path=>{
    assert.equal(path,'privater-pfad')
    retrievals++
    return sharp({create:{width:160,height:120,channels:3,background:'red'}}).png().toBuffer()
  }}
  await outbox(pool,delivery,origin,storage)()
  assert.equal(retrievals,1)
  const week=mails.filter(p=>p.titel==='Diese Woche bei MITTE')
  assert.equal(week.length,2)
  for (const {html,text,optionen: options} of week) {
    assert.match(html,/Kai &amp; Co/)
    assert.match(html,/cid:profil-1@mitte.de/)
    assert.equal(options.fotos.length,1)
    assert.equal((await sharp(options.fotos[0]).metadata()).width,88)
    assert.match(text,/Neu dabei · Noch ohne Antwort/)
    assert.match(text,/lea · Vorstellung lesen/)
    assert.ok(text.indexOf('Kai & Co')<text.indexOf('lea'))
    assert.match(text,/Beteiligung/)
    assert.ok(text.includes('/os/mitglieder/'+max))
    assert.ok(!text.includes('/os/mitglieder/'+kai))
    for (const part of [text,html]) {
      assert.ok(part.includes('/os/frage/'+without+'/vorstellungen'))
      assert.ok(part.includes('/os/frage/'+withParts+'/vorstellungen'))
      assert.ok(!part.includes(duplicate))
      assert.doesNotMatch(part,/privater-pfad|Persönlich|tom|eva/)
    }
  }
})

test('A preview stays with the admin account and leaves Monday free',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry}=await environment(t)
  delivery.productive=()=>true
  const admin=await account('kim',{tag:false},old)
  const other=await account('ida',{tag:false},old)
  await pool.query('UPDATE mitte.konto SET verwaltung=true WHERE id=$1',[admin])
  await entry('projekte','Vor der Woche','2026-12-22T11:00:00Z')
  await entry('projekte','Schon da','2026-12-24T11:00:00Z')
  await entry('projekte','Später','2026-12-27T11:00:00Z')
  const request=()=>pool.query(`INSERT INTO mitte.hinweis(konto,art,ziel,zeit,status,kontext)
    SELECT id,'wochenrueckblick','','2026-12-25T12:00:00Z','offen','{"wochenvorschau":true}'
    FROM mitte.konto WHERE id=ANY($1::int[]) ON CONFLICT DO NOTHING`,[[admin,other]])
  await Promise.all([request(),request()])
  await exit()
  assert.equal(mails.length,1)
  assert.equal(mails[0].mail,'kim@example.org')
  assert.equal(mails[0].titel,'[Vorschau] Diese Woche bei MITTE')
  assert.match(mails[0].text,/Schon da/)
  assert.doesNotMatch(mails[0].text,/Vor der Woche|Später/)
  assert.equal(await planRecap(pool,delivery,new Date('2026-12-28T07:00:00Z')),2)
  await exit()
  assert.equal(mails.length,3)
  for (const b of mails.slice(1)) assert.match(b.text,/Später/)
  for (const letter of mails) {
    for (const revision of [letter.html,letter.text]) {
      assert.match(revision,/Neu in MITTE OS/)
      if (letter===mails[0]) {
        assert.match(revision,/Gruppenchats mit mehreren Mitgliedern starten/)
        assert.doesNotMatch(revision,/Passkey|Mac und Windows|MITTE Video/)
      } else {
        assert.match(revision,/Mac und Windows/)
        assert.match(revision,/MITTE Video/)
        assert.doesNotMatch(revision,/Gruppenchats mit mehreren Mitgliedern starten/)
      }
      assert.equal(revision.split('/os/neuigkeiten').length,2)
    }
  }
})

test('The weekly letter explains the selection and separates tasks from released features',async t=>{
  const {pool,post: mails,versand: delivery,ausgang: exit,konto: account,eintrag: entry,planen: plan}=await environment(t)
  delivery.productive=()=>true
  await account('kim',{tag:false},old)
  const time=Date.parse(sunday)
  await entry('fragen','Die meisten Antworten',old,{beitraege:[{zeit: time},{zeit:time+1}]})
  await entry('fragen','Jüngere Antwort',old,{beitraege:[{zeit:time+3}]})
  await entry('fragen','Ältere Antwort',old,{beitraege:[{zeit:time+2}]})
  for (let i=0;i<8;i++) await entry('fragen','Neue Frage '+i,new Date(time+i))
  await entry('fragen','Nur alte Antworten',old,{beitraege:[{zeit:Date.parse(old)}]})
  await pool.query(`INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt,erledigt_am)
    SELECT 'aufgaben',gen_random_uuid(),1,1,jsonb_build_object('titel','Testauftrag '||i,'status','fertig'),
      $1::timestamptz+i*interval '1 minute' FROM generate_series(1,16) i`,[sunday])
  assert.equal(await plan(),1)
  await exit()
  for (const revision of [mails[0].html,mails[0].text]) {
    assert.match(revision,/11 aktive[n]? Diskussionen/)
    assert.match(revision,/meisten neuen Antworten/)
    assert.match(revision,/2 Antworten/)
    assert.match(revision,/1 Antwort\b/)
    assert.ok(revision.indexOf('Die meisten Antworten')<revision.indexOf('Jüngere Antwort'))
    assert.ok(revision.indexOf('Jüngere Antwort')<revision.indexOf('Ältere Antwort'))
    assert.match(revision,/Neue Frage 6/)
    assert.match(revision,/Erledigte Aufgaben/)
    assert.match(revision,/16 Aufgaben/)
    assert.match(revision,/Testauftrag 12/)
    assert.ok(revision.indexOf('Testauftrag 16')<revision.indexOf('Testauftrag 12'))
    assert.doesNotMatch(revision,/Nur alte Antworten|Neue Frage 5|Testauftrag 11|Neu in MITTE OS|\(5 von/)
  }
})

test('If the send status is unclear, the preview is not sent again',async t=>{
  const {pool,versand: delivery,ausgang: exit,konto: account,eintrag: entry}=await environment(t)
  delivery.productive=()=>true
  const id=await account('kim',{tag:false},old)
  await pool.query('UPDATE mitte.konto SET verwaltung=true WHERE id=$1',[id])
  await entry('projekte','Projekt','2026-12-24T11:00:00Z')
  await pool.query(`INSERT INTO mitte.hinweis(konto,art,ziel,zeit,status,kontext)
    VALUES($1,'wochenrueckblick','','2026-12-25T15:00:00Z','offen','{"wochenvorschau":true}')`,[id])
  let attempts=0
  delivery.senden=async()=>{attempts++;throw new Error('Verbindung abgebrochen')}
  await exit()
  await pool.query('UPDATE mitte.hinweis SET ab=now()')
  await exit()
  assert.equal(attempts,1)
  assert.equal((await pool.query('SELECT status FROM mitte.hinweis')).rows[0].status,'fehlgeschlagen')
})
