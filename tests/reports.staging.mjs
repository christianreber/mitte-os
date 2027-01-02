import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {backUp,restore} from '../apps/staging/backup.mjs'
import {changeParticipation,onSignIn,revision} from '../apps/staging/participation.mjs'
import {checkAccess} from '../apps/staging/consent.mjs'
import {editStatusMessage,checkFile,readReports} from '../apps/staging/reports.mjs'
import {load,save,pollResult,readImage} from '../apps/staging/data.mjs'

async function environment(t,participationNora) {
  const {pool,versand: delivery}=await testEnvironment(t)
  async function person(name,administration=false,participation=onSignIn({meinungen:revision})) {
    const mail=name.toLowerCase()+'@example.org',identifier=randomUUID()
    const {rows:[{id}]}=await pool.query('INSERT INTO mitte.konto(mail,name,uid,verwaltung,teilnahme) VALUES ($1,$2,$3,$4,$5) RETURNING id',[mail,name,randomUUID(),administration,participation])
    await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[identifier,id])
    return {id,name,mail,kennung: identifier,generation:0,verwaltung: administration}
  }
  const kim=await person('Kim',true),lea=await person('Lea'),nora=await person('Nora',false,participationNora),tom=await person('Tom')
  const set=(profile,area,value,revision=0)=>save(pool,profile,
    {aenderungen:[{bereich: area,fassung: revision,wert:structuredClone(value)}],bilder:[]},{},delivery)
  const read=async profile=>(await load(pool,profile,null,delivery)).daten
  const application=(area,entry,nr=0,revision=1)=>({aktion:'melden',bereich: area,eintrag: entry,nr,fassung: revision,
    grund:'Bitte diesen Text prüfen',bestaetigt:true})
  const report=(f,p=nora)=>editStatusMessage(pool,p,f)
  const decide=(id,action='freigegeben',p=kim)=>editStatusMessage(pool,p,{aktion: action,id,begruendung:'Manuell geprüft'})
  return {pool,kim,lea,nora,tom,setzen: set,lesen: read,antrag: application,melden: report,decide}
}

test('Block a comment with a poll immediately, keep other people\'s replies and restore exactly the reported place',async t=>{
  const {pool,kim,lea,nora,tom,setzen: set,lesen: read,antrag: application,melden: report,decide}=await environment(t)
  const id=randomUUID(),a={id,titel:'Treffen',nummer:1,inhalt:'',erstelltVon:'Lea',kommentare:[],
    status:'offen',fertig:false,person:'',prioritaet:'normal',projekt:''}
  await set(lea,'aufgaben',a)
  const poll={titel:'Wann?',optionen:['Heute','Morgen'],mehrfach:false,ohneNamen:false,frist:null}
  const image='0123456789abcdef'
  a.kommentare.push({person:'Lea',zeit:Date.now(),inhalt:'Unsichtbar ![Bild](bild:'+image+')',umfrage: poll})
  await set(lea,'aufgaben',a,1)
  await pool.query("INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES($1,'aufgaben',$2,'image/png',$3)",[image,id,randomUUID()])
  await pollResult(pool,nora,id,{vorher:[],auswahl:[0]},'aufgaben',1)
  const target=application('aufgaben',id,1,2)
  await assert.rejects(report(target,lea),{status:403})
  const parallel=await Promise.allSettled([report(target),report(target)])
  assert.equal(parallel.filter(r=>r.status==='fulfilled').length,1)
  const testCase=parallel.find(r=>r.status==='fulfilled').value
  assert.ok(testCase.verdeckt)
  for (const p of [lea,nora,tom,kim]) assert.doesNotMatch(JSON.stringify(await read(p)),/Unsichtbar|Wann|0123456789abcdef/)
  await assert.rejects(readImage(pool,nora,image,{}),{status:404})
  await assert.rejects(pollResult(pool,nora,id,undefined,'aufgaben',1),{status:404})
  assert.deepEqual(await readReports(pool,tom),[])
  const state=async p=>(await load(pool,p,null,{erlaubt:()=>false})).profil
  const list=await readReports(pool,kim)
  assert.match(list[0].text,/Unsichtbar/)
  assert.equal(list[0].meldeperson,null)
  assert.equal((await readReports(pool,kim,false,testCase.id))[0].meldeperson,'Nora')
  assert.deepEqual((await state(kim)).pruefstellen,[{id:testCase.id,bereich:'aufgaben',eintrag:id,nr:1}])
  for (const p of [lea,tom,nora]) {
    const s=await state(p)
    assert.equal(s.pruefstellen,undefined)
    const info=s.meldeinfos['aufgaben/'+id+'/1']
    assert.equal(+new Date(info.zeit),+new Date(list[0].gemeldet))
    assert.equal(info.eigen,p===nora)
    await assert.rejects(readReports(pool,p,false,testCase.id),{status:403})
  }
  assert.equal((await checkFile(pool,kim,testCase.id,image,false)).format,'image/png')
  await assert.rejects(checkFile(pool,nora,testCase.id,image,false),{status:403})
  assert.doesNotMatch(JSON.stringify(await readReports(pool,lea)),/Unsichtbar|Nora|Bitte diesen/)
  await assert.rejects(decide(testCase.id,'entfernt',nora),{status:403})
  const fresh=(await read(tom)).aufgaben[0]
  fresh.kommentare.push({person:'Tom',zeit:Date.now(),inhalt:'Bleibt'})
  await set(tom,'aufgaben',fresh,3)
  await decide(testCase.id)
  await assert.rejects(decide(testCase.id),{status:409})
  await assert.rejects(checkFile(pool,kim,testCase.id,image,false),{status:404})
  const after=(await read(lea)).aufgaben[0]
  assert.equal(after.kommentare[0].inhalt,a.kommentare[0].inhalt)
  assert.equal(after.kommentare[1].inhalt,'Bleibt')
  assert.equal((await pollResult(pool,nora,id,undefined,'aufgaben',1)).ergebnis[0].anzahl,1)
  await assert.rejects(report({...target,fassung:5}),{status:409})
  const again=await report({...target,fassung:5},tom)
  assert.equal(again.verdeckt,false)
  assert.match((await read(nora)).aufgaben[0].kommentare[0].inhalt,/Unsichtbar/)
  await decide(again.id,'entfernt')
  assert.doesNotMatch(JSON.stringify((await read(nora)).aufgaben),/Unsichtbar|Wann/)
  assert.equal((await pool.query('SELECT 1 FROM mitte.meldung WHERE original IS NOT NULL')).rowCount,0)
})

test('Only participants can submit exactly one private message after explicit confirmation',async t=>{
  const {pool,kim,lea,nora,tom,setzen: set,lesen: read,antrag: application,melden: report,decide}=await environment(t)
  const id=randomUUID()
  for (const [key,content] of [[id,'Gemeldeter Wortlaut'],[randomUUID(),'Vertraulicher Rest']]) {
    await set(lea,'nachrichten',{id:key,von:'Lea',an:'Nora',zeit:Date.now(),inhalt: content,gelesen:[]})
  }
  const f=application('nachrichten',id)
  await assert.rejects(report(f),{status:400})
  f.privat=true
  await assert.rejects(report(f,tom),{status:404})
  await assert.rejects(report(f,kim),{status:404})
  const testCase=await report(f)
  assert.equal((await readReports(pool,kim))[0].text,'Gemeldeter Wortlaut')
  assert.equal((await readReports(pool,kim,false,testCase.id))[0].meldeperson,null)
  assert.deepEqual((await load(pool,kim,null,{erlaubt:()=>false})).profil.pruefstellen,[])
  assert.deepEqual((await read(kim)).nachrichten,[])
  assert.doesNotMatch(JSON.stringify(await read(nora)),/Gemeldeter Wortlaut/)
  await decide(testCase.id,'entfernt')
  assert.match(JSON.stringify(await read(nora)),/Vertraulicher Rest/)
  assert.doesNotMatch(JSON.stringify(await readReports(pool,kim)),/Gemeldeter Wortlaut/)
  await assert.rejects(readReports(pool,{...kim,freigabe:randomUUID()}),{status:403})
})

test('An affected admin sees neither the name nor the confidential report reason',async t=>{
  const {pool,kim,setzen: set,antrag: application,melden: report}=await environment(t)
  const id=randomUUID()
  await set(kim,'fragen',{id,titel:'Titel',person:'Kim',grund:'Original',zeit:Date.now(),projekt:'',entwurf:'',verlauf:[],beitraege:[]})
  const m=await report(application('fragen',id))
  assert.deepEqual(await readReports(pool,kim,false,m.id),[])
  const [testCase]=await readReports(pool,kim)
  assert.equal(testCase.betroffen,true)
  assert.equal(testCase.grund,null)
  assert.equal(testCase.meldeperson,null)
  assert.equal(testCase.text,undefined)
  assert.deepEqual((await load(pool,kim,null,{erlaubt:()=>false})).profil.pruefstellen,[])
})

test('The opening post cannot be overwritten during the check. Stale permissions do not apply',async t=>{
  const {pool,kim,lea,nora,setzen: set,lesen: read,antrag: application,melden: report,decide}=await environment(t)
  const id=randomUUID(),f={id,titel:'Sichtbarer Titel',person:'Lea',grund:'Original',zeit:Date.now(),projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  await set(lea,'fragen',f)
  const testCase=await report(application('fragen',id))
  const current=(await read(nora)).fragen[0]
  assert.doesNotMatch(JSON.stringify(current),/Sichtbarer Titel|Original/)
  await assert.rejects(set(lea,'fragen',{...current,titel:'Neuer Titel',bearbeitet:true},2))
  await pool.query('UPDATE mitte.konto SET verwaltung=false WHERE id=$1',[kim.id])
  await assert.rejects(decide(testCase.id),{status:401})
  await assert.rejects(readReports(pool,kim),{status:401})
})

test('Restoring preserves the block and the reported profile photo for the check',async t=>{
  const {pool,lea,antrag: application,melden: report}=await environment(t)
  const target=await testEnvironment(t)
  const id=randomUUID(),photo='abcdef0123456789',path=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES ('profil',$1,1,$2,$3)",
    [id,lea.id,{foto: photo,beitrag:'Beispiel'}])
  await pool.query("INSERT INTO mitte.bild(id,bereich,eintrag,format,pfad) VALUES($1,'profil',$2,'image/jpeg',$3)",
    [photo,id,path])
  const testCase=await report(application('profil',id))
  const archive=new Map()
  await backUp(pool,{lesen:async p=>{assert.equal(p,path);return Buffer.from('Beispielbild')}},
    async (name,buffer)=>archive.set(name.split('/').slice(3).join('/'),buffer))
  await restore(target.pool,name=>archive.get(name),target.speicher)
  const {rows:[r]}=await target.pool.query(`SELECT e.inhalt,m.original,b.pfad FROM mitte.meldung m
    JOIN mitte.eintrag e ON m.eintrag=e.id JOIN mitte.bild b ON b.eintrag=e.id
    WHERE m.id=$1 AND m.stand='offen' AND m.verdeckt`,[testCase.id])
  assert.equal(r.inhalt.foto,undefined)
  assert.equal(r.original.inhalt.foto,photo)
  assert.equal(r.pfad,path)
})

test('A report in the history leaves the current article revision untouched',async t=>{
  const {lea,nora,setzen: set,lesen: read,antrag: application,melden: report,decide}=await environment(t)
  const id=randomUUID(),version=title=>({id:randomUUID(),titel: title,person:'Lea',zeit:Date.now(),inhalt:'Text '+title})
  const article={id,fassungen:[version('Alt')],kommentare:[]}
  await set(lea,'dokumente',article)
  article.fassungen.push(version('Neu'))
  await set(lea,'dokumente',article,1)
  const testCase=await report(application('dokumente',id,-1,2))
  const after=(await read(nora)).dokumente[0]
  assert.equal(after.fassungen[1].titel,'Neu')
  assert.doesNotMatch(JSON.stringify(after),/Alt/)
  await decide(testCase.id)
  assert.equal((await read(nora)).dokumente[0].fassungen[0].inhalt,'Text Alt')
})

test('Private events need their own approval and are only checked in their service',async t=>{
  const {pool,kim,lea,nora,tom,antrag: application,melden: report,decide}=await environment(t)
  const id=randomUUID(),event={id,kreis:[lea.id,nora.id],titel:'Vertraulicher Termin',ort:{art:'link',wert:'https://example.org/'},
    version:0,von:lea.id,antworten:{},zeiten:[Date.now()+3600000]}
  await pool.query('INSERT INTO mitte.termin(id,inhalt) VALUES($1,$2)',[id,event])
  const f={...application('termine',id,0,0),privat:true}
  await assert.rejects(report(f,tom),{status:404})
  await assert.rejects(editStatusMessage(pool,nora,f,true),{status:404})
  const testCase=await report(f)
  assert.deepEqual(await readReports(pool,kim,true),[])
  const read=async()=>(await pool.query('SELECT inhalt FROM mitte.termin WHERE id=$1',[id])).rows[0].inhalt
  assert.doesNotMatch(JSON.stringify(await read()),/Vertraulicher|example.org/)
  await decide(testCase.id)
  assert.deepEqual((await read()).ort,event.ort)
})

test('The reporting path checks limits, roles and sessions',async t=>{
  const {kim,lea,nora,setzen: set,antrag: application,melden: report,decide}=await environment(t)
  for (let n=0;n<7;n++) {
    const id=randomUUID()
    await set(lea,'fragen',{id,titel:'Frage '+n,grund:'Schutz',person:'Lea',zeit:Date.now(),projekt:'',entwurf:'',verlauf:[],beitraege:[]})
    const f=application('fragen',id)
    if (!n) {
      const testCase=await report(f,kim)
      await assert.rejects(decide(testCase.id),{status:403})
      await assert.rejects(report(f,{...nora,kennung:randomUUID()}),{status:401})
      await assert.rejects(report({...f,bestaetigt:false}))
      await assert.rejects(report({...f,aktion:'entfernt'}))
    } else if (n===6) await assert.rejects(report(f),{status:429})
    else await report(f)
  }
  await assert.rejects(report(application('fragen',randomUUID())),{status:404})
})

test('A revocation appears only to admins and cannot be acknowledged with a stale state',async t=>{
  const {pool,kim,nora,tom}=await environment(t,null)
  const f={fassung: revision,aktiv:true,bisher:null}
  const a=await changeParticipation(pool,nora,f)
  const w=await changeParticipation(pool,nora,{...f,aktiv:false,bisher:a.zeit})
  const state=async p=>(await load(pool,p,null,{erlaubt:()=>false})).profil
  assert.equal((await state(tom)).widerrufe,undefined)
  assert.equal((await state(kim)).widerrufe[0].id,nora.id)
  const b={aktion:'widerruf-geprueft',konto:nora.id,zeit:w.zeit,bestaetigt:true}
  await assert.rejects(changeParticipation(pool,kim,{...b,bestaetigt:false}),{name:'ZodError'})
  await assert.rejects(changeParticipation(pool,tom,b),{status:403})
  await changeParticipation(pool,kim,b)
  await assert.rejects(changeParticipation(pool,kim,b),{status:409})
  assert.deepEqual((await state(kim)).widerrufe,[])
})

test('Old consent and previous notices do not open the workspace',async t=>{
  const old={aktiv:true,fassung:'veraltet',zeit:new Date().toISOString()}
  const participation={meinungen:[old],hinweis:{zeit:old.zeit}}
  const {pool,nora,setzen: set}=await environment(t,participation)
  const state=async()=>(await pool.query('SELECT teilnahme FROM mitte.konto WHERE id=$1',[nora.id])).rows[0].teilnahme
  const choice={fassung: revision,aktiv:true,bisher:old.zeit}
  const question={id:randomUUID(),person:nora.name,titel:'Ort',grund:'Wo?',zeit:Date.now(),projekt:'',entwurf:'',verlauf:[],beitraege:[]}
  const oldProfile={...nora,ohneMeinung:true,sachlichSeit:old.zeit}
  await assert.rejects(set(oldProfile,'fragen',question),{status:412})
  // A web request already in progress must not get through, even without political input.
  const task={id:randomUUID(),titel:'Test',nummer:1,inhalt:'',erstelltVon:'Nora',kommentare:[],
    status:'offen',fertig:false,person:'',prioritaet:'normal',projekt:''}
  await assert.rejects(set({...nora,eingewilligt:true},'aufgaben',task),{status:412})
  await assert.rejects(changeParticipation(pool,{...nora,freigabe:randomUUID()},choice),{status:403})
  await assert.rejects(changeParticipation(pool,nora,{...choice,fassung:old.fassung}),{name:'ZodError'})
  await assert.rejects(changeParticipation(pool,nora,{...choice,bisher:null}),{status:409})
  assert.deepEqual(await state(),participation)
  const yes=await changeParticipation(pool,nora,choice)
  assert.deepEqual((await state()).meinungen,[old,yes])
  await assert.rejects(changeParticipation(pool,nora,choice),{status:409})
  await set(nora,'fragen',question)
})

test('An existing account needs its own yes. Revocation also blocks the other session immediately',async t=>{
  const {pool,browser,konten: accounts,faktoren: factors}=await testEnvironment(t)
  const mail='nora@example.org',uid=randomUUID(),password=randomUUID()
  const {rows:[account]}=await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,'Nora',$2,NULL) RETURNING id",[mail,uid])
  accounts.set(uid,password)
  factors.add(uid)
  const signIn=async()=>{
    const b=browser()
    assert.equal((await b('/anmelden',{mail,passwort: password})).headers.get('location'),'/zweiter-faktor')
    assert.equal((await b('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
    return b
  }
  const a=await signIn(),b=await signIn()
  const state=async()=>(await pool.query('SELECT teilnahme FROM mitte.konto WHERE id=$1',[account.id])).rows[0].teilnahme
  const locked=async()=>{
    const r=await a('/api/stand')
    assert.equal(r.status,412)
    assert.deepEqual(await r.json(),{nurKonto:{id:account.id,mail,verwaltung:false,testbetrieb:false}})
    assert.equal((await a('/api/termine')).status,412)
    assert.equal((await a('/api/sitzungen')).status,200)
  }
  const id=randomUUID(),question={id,person:'Nora',titel:'Ort',grund:'Wo?',zeit:Date.now(),projekt:'',entwurf:'',verlauf:[],beitraege:[],
    umfrage:{optionen:['Hamburg','Berlin'],mehrfach:false,ohneNamen:true,frist:null}}
  const save=()=>a('/api/stand',{ohneMeinung:true,aenderungen:[{bereich:'fragen',fassung:0,wert:question}],bilder:[]},account.id)
  const vote=(selection,before=[])=>a('/api/umfragen/'+id,{auswahl: selection,vorher: before},account.id)
  const decide=(active,previous)=>b('/api/teilnahme',{fassung: revision,aktiv: active,bisher: previous},account.id)
  await locked()
  assert.equal((await save()).status,412)
  assert.equal(await state(),null)
  const yes=await decide(true,null)
  assert.equal(yes.status,200)
  const agreement=await yes.json()
  assert.equal((await save()).status,200)
  assert.equal((await vote([1])).status,200)
  const no=await decide(false,agreement.zeit)
  assert.equal(no.status,200)
  const revocation=await no.json()
  await locked()
  await assert.rejects(checkAccess(pool,{...account,eingewilligt:true}),{status:412})
  assert.equal((await a('/api/umfragen/'+id)).status,412)
  assert.equal((await vote([0],[1])).status,412)
  assert.equal((await vote([],[1])).status,412)
  const again=await decide(true,revocation.zeit)
  assert.equal(again.status,200)
  assert.deepEqual((await (await a('/api/umfragen/'+id)).json()).eigene,[1])
  assert.deepEqual((await (await vote([],[1])).json()).eigene,[])
  const current=await state()
  assert.deepEqual(current.meinungen,[agreement,revocation,await again.json()])
  assert.equal(current.offen,revocation.zeit)
})
