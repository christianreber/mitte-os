import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {deletedTargets,outbox} from '../apps/staging/outbox.mjs'
import {readImage,load,save,pollResult} from '../apps/staging/data.mjs'
import deletions from '../apps/web/deleted.js'

async function environment(t) {
  const {pool}=await testEnvironment(t)
  const files=new Map(),mails=[]
  const storage={async pruefen(){return 'NO_THREATS_FOUND'},async schreiben(b){files.set(b.pfad,b.puffer)},
    async lesen(path){return files.get(path)},async entfernen(path){files.delete(path)}}
  const delivery={erlaubt:()=>true,async senden(mail,title,text){mails.push({mail,titel: title,text})}}
  async function signIn(name,administration=false) {
    const mail=name.toLowerCase()+'@example.org',identifier=randomUUID()
    const {rows:[{id}]}=await pool.query('INSERT INTO mitte.konto(mail,name,uid,verwaltung,teilnahme) VALUES ($1,$2,$3,$4,$5) RETURNING id',[mail,name,randomUUID(),administration,onSignIn({meinungen:revision})])
    await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[identifier,id])
    return {id,name,mail,kennung: identifier,generation:0,verwaltung: administration}
  }
  const set=(profile,area,value,revision=0,images=[])=>
    save(pool,profile,{aenderungen:[{bereich: area,fassung: revision,wert:structuredClone(value)}],bilder: images},storage,delivery)
  const read=async(profile,area)=>(await load(pool,profile,null,delivery)).daten[area][0]
  const exit=outbox(pool,delivery,'https://example.org',storage)
  return {pool,speicher: storage,post: mails,setzen: set,lesen: read,ausgang:async()=>{exit();await exit.warten()},
    kim:await signIn('Kim',true),lea:await signIn('Lea'),nora:await signIn('Nora')}
}
const task=person=>({id:randomUUID(),titel:'Treffen',nummer:1,inhalt:'',erstelltVon:person,kommentare:[],
  status:'offen',fertig:false,person:'',prioritaet:'normal',projekt:''})

test('Text, poll and attachment go with the comment. The remaining comments keep their number',async t=>{
  const {pool,speicher: storage,setzen: set,lesen: read,kim,lea,nora}=await environment(t)
  const a=task(lea.name)
  await set(lea,'aufgaben',a)
  const poll={titel:'Wann?',optionen:['Heute','Morgen'],mehrfach:false,ohneNamen:false,frist:null}
  const id='0123456789abcdef',time=Date.now()
  const content=(await sharp({create:{width:4,height:4,channels:3,background:'red'}}).png().toBuffer()).toString('base64')
  a.kommentare=[{person:lea.name,zeit: time,inhalt:'Privates Foto ![Foto](bild:'+id+')',umfrage: poll},{person:lea.name,zeit: time,inhalt:'Bleibt',umfrage: poll}]
  const write=storage.schreiben
  let uploaded=false
  storage.schreiben=async b=>{uploaded=true;await write(b)}
  await pool.query('UPDATE mitte.konto SET teilnahme=NULL WHERE id=$1',[lea.id])
  await assert.rejects(set(lea,'aufgaben',a,1,[{id,format:'image/png',inhalt: content}]),{status:412})
  assert.equal(uploaded,false)
  await pool.query('UPDATE mitte.konto SET teilnahme=$2 WHERE id=$1',[lea.id,onSignIn({meinungen:revision})])
  await set(lea,'aufgaben',a,1,[{id,format:'image/png',inhalt: content}])
  assert.ok(uploaded)
  for (const nr of [1,2]) await pollResult(pool,nora,a.id,{vorher:[],auswahl:[nr-1]},'aufgaben',nr)
  assert.equal((await readImage(pool,nora,id,storage)).format,'image/png')

  const old=await read(lea,'aufgaben')
  const fresh={...old,kommentare:[deletions.leeren(old.kommentare[0]),old.kommentare[1]]}
  await assert.rejects(set(nora,'aufgaben',fresh,2),{status:403})
  await set(kim,'aufgaben',fresh,2)
  assert.deepEqual(await read(nora,'aufgaben'),fresh)
  const {rows:[line]}=await pool.query('SELECT to_jsonb(e)::text AS alles,umfrage FROM mitte.eintrag e WHERE id=$1',[a.id])
  assert.doesNotMatch(line.alles,/Privates Foto|0123456789abcdef/)
  assert.deepEqual(Object.keys(line.umfrage.antworten),['2'])
  assert.deepEqual(Object.keys(line.umfrage.antwortstimmen),['2'])
  await assert.rejects(pollResult(pool,nora,a.id,undefined,'aufgaben',1),{status:404})
  assert.equal((await pollResult(pool,nora,a.id,undefined,'aufgaben',2)).ergebnis[1].anzahl,1)
  await assert.rejects(readImage(pool,lea,id,storage),{status:404})
  assert.deepEqual((await pool.query('SELECT konto,aktion,ziel FROM mitte.protokoll')).rows,
    [{konto:kim.id,aktion:'Kommentar gelöscht',ziel:'aufgaben/'+a.id+'?kommentar=1'}])

  // The last poll of your own leaves no empty shell. Your own deletions are not in the log.
  await set(lea,'aufgaben',{...fresh,kommentare:[fresh.kommentare[0],deletions.leeren(fresh.kommentare[1])]},3)
  assert.equal((await pool.query('SELECT umfrage FROM mitte.eintrag WHERE id=$1',[a.id])).rows[0].umfrage,null)
  assert.equal((await pool.query('SELECT 1 FROM mitte.protokoll')).rowCount,1)
})

test('An image used in another discussion stays visible after deletion',async t=>{
  const {pool,speicher: storage,setzen: set,lea,nora}=await environment(t)
  const a=task(lea.name),id='fedcba9876543210',image='![Foto](bild:'+id+')'
  const content=(await sharp({create:{width:4,height:4,channels:3,background:'blue'}}).png().toBuffer()).toString('base64')
  await set(lea,'aufgaben',a)
  a.kommentare=[{person:lea.name,zeit:Date.now(),inhalt:image}]
  await set(lea,'aufgaben',a,1,[{id,format:'image/png',inhalt: content}])
  await set(nora,'aufgaben',{...task(nora.name),inhalt:image})
  a.kommentare=[deletions.leeren(a.kommentare[0])]
  await set(lea,'aufgaben',a,2)
  assert.equal((await readImage(pool,nora,id,storage)).format,'image/png')
})

test('Emails not yet sent do not quote a deleted comment',async t=>{
  const {pool,post: mails,ausgang: exit,setzen: set,kim,lea}=await environment(t)
  const a=task(lea.name)
  await set(lea,'aufgaben',a)
  const comment=content=>({person:kim.name,zeit:Date.now(),inhalt: content})
  a.kommentare=[comment('Versehentlich geschrieben'),comment('Bleibt stehen')]
  await set(kim,'aufgaben',a,1)
  a.kommentare[0]=deletions.leeren(a.kommentare[0])
  await set(kim,'aufgaben',a,2)
  await exit()
  assert.equal(mails.length,0)
  await pool.query("UPDATE mitte.hinweis SET ab=now() WHERE status='offen'")
  await exit()
  assert.equal(mails.length,1)
  assert.match(mails[0].text,/Bleibt stehen/)
  assert.doesNotMatch(mails[0].text,/Versehentlich/)
})

for (const all of [false,true]) test(all?'Vollständig gelöschte Sammlung entfällt':'Nur der verbliebene Kommentar bestimmt Auszug und Link',async t=>{
  const {pool,post: mails,ausgang: exit,setzen: set,kim,lea}=await environment(t)
  const a=task(lea.name)
  await set(lea,'aufgaben',a)
  for (const content of ['Sofort','Zweiter Beitrag','Dritter Beitrag']) {
    a.kommentare.push({person:kim.name,zeit:Date.now(),inhalt: content})
    await set(kim,'aufgaben',a,a.kommentare.length)
    await exit()
  }
  assert.equal(mails.length,1)
  a.kommentare[2]=deletions.leeren(a.kommentare[2])
  if (all) a.kommentare[1]=deletions.leeren(a.kommentare[1])
  await set(kim,'aufgaben',a,4)
  await pool.query("UPDATE mitte.hinweis SET ab=now() WHERE status='offen'")
  await exit()
  assert.equal(mails.length,all?1:2)
  if (!all) {
    assert.match(mails[1].text,/Zweiter Beitrag/)
    assert.match(mails[1].text,/\?kommentar=2/)
    assert.doesNotMatch(mails[1].text,/Dritter Beitrag|gelöscht|kommentar=3/)
  }
})

test('Deleted stays deleted, even if the previous version saves the entry afterwards',async t=>{
  const {pool,setzen: set,lesen: read,lea,nora}=await environment(t)
  const post={person:lea.name,zeit:Date.now(),inhalt:'Weg damit',anzahl:0,zustimmung:[]}
  const f={id:randomUUID(),titel:'Hallo',person:lea.name,zeit:Date.now(),grund:'',projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  await set(lea,'fragen',f)
  f.beitraege=[post]
  await set(lea,'fragen',f,1)
  await set(nora,'fragen',{...f,beitraege:[{...post,ablehnung:[nora.name]}]},2)
  const empty=deletions.leeren(post)
  await set(lea,'fragen',{...f,beitraege:[empty]},3)
  const {rows:[e]}=await pool.query('SELECT inhalt,zusatz,gegenstimmen,geloescht FROM mitte.eintrag WHERE id=$1',[f.id])
  const {geloescht:_,...known}=empty
  assert.deepEqual(e,{inhalt:{...f,zeit:e.inhalt.zeit,beitraege:[{...known,zeit:e.inhalt.beitraege[0].zeit}]},zusatz:null,gegenstimmen:null,geloescht:[1]})
  // The previous version replaces content and extra data entirely from the fields it knows.
  e.inhalt.beitraege.push({...post,person:nora.name,inhalt:'Antwort aus der alten App'})
  await pool.query('UPDATE mitte.eintrag SET inhalt=$2,zusatz=NULL,fassung=fassung+1 WHERE id=$1',[f.id,e.inhalt])
  const {beitraege: posts}=await read(lea,'fragen')
  assert.deepEqual(posts.map(b=>!!b.geloescht),[true,false])
  // A correction of the notice in the previous version does not undo the deletion either.
  Object.assign(e.inhalt.beitraege[0],{inhalt:'Doch wieder da',zustimmung:[nora.name]})
  await pool.query('UPDATE mitte.eintrag SET inhalt=$2,zusatz=$3,fassung=fassung+1 WHERE id=$1',[f.id,e.inhalt,{bearbeitet:[0]}])
  assert.deepEqual((await read(nora,'fragen')).beitraege,posts)
})

test('A comment with the wording of the notice does not count as deleted',async t=>{
  const {pool,setzen: set,lesen: read,kim,lea,nora}=await environment(t)
  const poll={titel:'Wann?',optionen:['Heute','Morgen'],mehrfach:false,ohneNamen:false,frist:null}
  const a=task(lea.name)
  await set(lea,'aufgaben',a)
  a.kommentare=[{person:lea.name,zeit:Date.now(),inhalt:deletions.wortlaut,umfrage: poll}]
  await set(lea,'aufgaben',a,1)
  await pollResult(pool,nora,a.id,{vorher:[],auswahl:[1]},'aufgaben',1)
  const target='aufgabe/'+a.id+'?kommentar=1'
  const before=await read(nora,'aufgaben')
  assert.equal(before.kommentare[0].geloescht,undefined)
  assert.deepEqual(before.kommentare[0].umfrage,poll)
  assert.equal((await pollResult(pool,nora,a.id,undefined,'aufgaben',1)).ergebnis[1].anzahl,1)
  assert.equal((await deletedTargets(pool,[target])).size,0)

  await set(kim,'aufgaben',{...before,kommentare:[deletions.leeren(before.kommentare[0])]},2)
  assert.equal((await read(nora,'aufgaben')).kommentare[0].geloescht,true)
  await assert.rejects(pollResult(pool,nora,a.id,undefined,'aufgaben',1),{status:404})
  assert.equal((await pool.query('SELECT umfrage FROM mitte.eintrag WHERE id=$1',[a.id])).rows[0].umfrage,null)
  assert.deepEqual([...await deletedTargets(pool,[target,'aufgabe/'+a.id+'?kommentar=2','aufgabe/'+a.id,'termin/'+a.id])],[target])
})
