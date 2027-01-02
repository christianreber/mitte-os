import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {load,save,pollResult} from '../apps/staging/data.mjs'

async function environment(t) {
  const {pool,versand: delivery}=await testEnvironment(t)
  async function signIn(name) {
    const mail=name+'@example.org',identifier=randomUUID()
    const {rows:[{id}]}=await pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,$2,$3,$4) RETURNING id',[mail,name,randomUUID(),onSignIn({meinungen:revision})])
    await pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[identifier,id])
    return {id,name,mail,kennung: identifier,generation:0,verwaltung:false}
  }
  return {pool,versand: delivery,anmelden: signIn,lea:await signIn('Lea'),nora:await signIn('Nora')}
}

test('Polls keep votes separate from the discussion thread, even with concurrent participation',async t=>{
  const {pool,versand: delivery,lea,nora}=await environment(t)
  const id=randomUUID(),poll={optionen:['Berlin','Hamburg'],mehrfach:true,ohneNamen:true,frist:null}
  const question={id,umfrage: poll,titel:'Wo treffen wir uns?',person:lea.name,projekt:'',grund:'Orte zur Auswahl',zeit:Date.now(),entwurf:'',verlauf:[],beitraege:[]}
  const set=(value,revision=0)=>save(pool,lea,{aenderungen:[{bereich:'fragen',fassung: revision,wert: value}],bilder:[]},null,delivery)
  await set(question)
  const read=async()=>(await load(pool,lea,null,delivery)).daten.fragen
  const before=await read()
  const vote=(profile,selection)=>pollResult(pool,profile,id,{vorher:[],auswahl: selection})
  await Promise.all([vote(lea,[1,0]),vote(nora,[1])])
  assert.deepEqual(await read(),before)
  assert.deepEqual(before[0].umfrage,poll)
  const result={beendet:false,teilnahmen:2,eigene:[1],ergebnis:[{anzahl:1},{anzahl:2}]}
  assert.deepEqual(await pollResult(pool,nora,id),result)
  await assert.rejects(vote({...nora,kennung:'abgelaufen'},[1]),{status:401})
  await assert.rejects(async()=>vote({...nora,freigabe:'App'},[1]),{status:403})
  const app={...nora,freigabe:randomUUID(),rechte:['mitte.lesen','mitte.umfragen','mitte.schreiben']}
  await assert.rejects(async()=>vote(app,[1]),{status:403})
  await assert.rejects(async()=>pollResult(pool,app,id),{status:403})
  await assert.rejects(set({...question,umfrage:{...poll,ohneNamen:false}},1),{status:403})
  await assert.rejects(set({...question,titel:'Eine ganz andere Frage?',bearbeitet:true},1),{status:403})
  await assert.rejects(set({...question,grund:'Andere Bedingungen',bearbeitet:true},1),{status:403})
  const old={...before[0],zustimmung:[lea.name]}
  delete old.umfrage
  await set(old,1)
  assert.deepEqual(await pollResult(pool,nora,id),result)
  assert.deepEqual((await read())[0].umfrage,poll)

  const isOpen=randomUUID()
  await set({...question,id:isOpen,umfrage:{...poll,ohneNamen:false}})
  await pollResult(pool,nora,isOpen,{vorher:[],auswahl:[1]})
  await pool.query("UPDATE mitte.konto SET name='Nora Neu' WHERE id=$1",[nora.id])
  assert.deepEqual((await pollResult(pool,lea,isOpen)).ergebnis[1],{anzahl:1,personen:[{konto:nora.id,name:'Nora Neu'}]})
})

const attachment={titel:'Wann treffen wir uns?',optionen:['Dienstag','Mittwoch'],mehrfach:false,ohneNamen:false,frist:null}
const choice={vorher:[],auswahl:[1]}

test('Only participants see and answer polls in one-on-one and group chats',async t=>{
  const {pool,versand: delivery,anmelden: signIn,lea,nora}=await environment(t)
  const jonas=await signIn('Jonas'),eva=await signIn('Eva')
  for (const to of [nora.name,[nora.name,jonas.name]]) {
    const id=randomUUID()
    const value={id,von:lea.name,an: to,zeit:Date.now(),gelesen:[],inhalt:attachment.titel,umfrage:attachment}
    await save(pool,lea,{aenderungen:[{bereich:'nachrichten',fassung:0,wert: value}],bilder:[]},null,delivery)
    const call=(profile,vote)=>pollResult(pool,profile,id,vote,'nachrichten')
    await call(nora,choice)
    if (Array.isArray(to)) await call(jonas,choice)
    else await assert.rejects(call(jonas),{status:404})
    await assert.rejects(call(eva),{status:404})
    await assert.rejects(call(eva,choice),{status:404})
    assert.equal((await load(pool,eva,null,delivery)).daten.nachrichten.length,0)
    const result=await call(lea)
    assert.equal(result.teilnahmen,Array.isArray(to)?2:1)
    assert.equal(result.ergebnis[1].personen[0].name,nora.name)
    const m=(await load(pool,nora,null,delivery)).daten.nachrichten.find(m=>m.id===id)
    assert.deepEqual(m.umfrage,attachment)
    assert.equal(m.stimmen,undefined)
    assert.equal((await pool.query('SELECT inhalt FROM mitte.eintrag WHERE id=$1',[id])).rows[0].inhalt.umfrage,undefined)
  }
})

test('Polls on tasks and comments stay independent, also for earlier app versions',async t=>{
  const {pool,versand: delivery,lea,nora}=await environment(t)
  const id=randomUUID()
  const register=(value,revision)=>save(pool,lea,{aenderungen:[{bereich:'aufgaben',fassung: revision,wert: value}],bilder:[]},null,delivery)
  const read=async()=>(await load(pool,lea,null,delivery)).daten.aufgaben[0]
  await register({id,titel:'Treffen',nummer:1,inhalt:'',erstelltVon:lea.name,kommentare:[],
    status:'offen',fertig:false,person:'',prioritaet:'normal',projekt:''},0)
  const comment={person:lea.name,zeit:Date.now(),inhalt:'Welche Alternative?',umfrage:{...attachment,ohneNamen:true}}
  await register({...await read(),umfrage:attachment,kommentare:[comment]},1)
  const call=(nr,vote)=>pollResult(pool,nora,id,vote,'aufgaben',nr)
  await Promise.all([call(0,choice),call(1,{vorher:[],auswahl:[0]})])
  await assert.rejects(call(2,choice),{status:404})
  const old=await read()
  old.kommentare[0].umfrage.ohneNamen=false
  await assert.rejects(register(old,2),{status:403})
  delete old.umfrage
  delete old.kommentare[0].umfrage
  old.kommentare.push({...comment,umfrage:attachment})
  await register(old,2)
  assert.equal((await call(0)).ergebnis[1].personen[0].name,nora.name)
  assert.deepEqual((await call(1)).ergebnis,[{anzahl:1},{anzahl:0}])
  assert.equal((await call(2)).teilnahmen,0)
  assert.deepEqual((await read()).kommentare.map(k=>k.umfrage.ohneNamen),[true,false])
})
