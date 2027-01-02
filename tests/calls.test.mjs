import test from 'node:test'
import assert from 'node:assert/strict'
import {calls,callPath} from '../apps/api/calls.mjs'

const access={url:'wss://mitte-test.livekit.cloud',key:'test',secret:'x'.repeat(32)}
const people={1:{name:'Kim'},2:{name:'Max'},3:{name:'Lea'}}
const kim={id:1,name:'Kim'},max={id:2,name:'Max'},lea={id:3,name:'Lea'}

function service(t,clock=false) {
  if (clock) t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.UTC(2027,0,4,9)})
  const closed=[]
  const missed=[]
  const direct=calls(access,async nr=>people[nr],{deleteRoom:async room=>{closed.push(room)}},(from,to)=>{missed.push([from,to])})
  return {direkt: direct,geschlossen: closed,verpasst: missed}
}

test('A call only rings for the person called and ends for both',async t=>{
  const {direkt: direct,geschlossen: closed}=service(t)
  const waiting=direct.incoming(2,'')
  const uninvolved=new AbortController()
  const staysStill=direct.incoming(3,'',uninvolved.signal)
  const {id,status}=await direct.starten(kim,2)
  assert.equal(status,'klingelt')
  assert.deepEqual(await waiting,{anruf:{id,von:1,name:'Kim'}})
  uninvolved.abort()
  assert.deepEqual(await staysStill,{anruf:null})

  // The caller's own join does not answer the call. Only Max connects both.
  await direct.einlass(id,kim)
  assert.equal(direct.stand(id,1).status,'klingelt')
  const still=direct.incoming(2,id)
  const card=await direct.einlass(id,max)
  assert.deepEqual(await still,{anruf:null})
  assert.equal(direct.stand(id,1).status,'verbunden')
  const data=JSON.parse(Buffer.from(card.token.split('.')[1],'base64url'))
  assert.equal(data.video.room,'anruf-'+id)
  assert.equal(data.sub,'mitglied-2')
  assert.ok(!data.video.roomAdmin)
  assert.ok(data.exp*1000<=Date.now()+121000)

  assert.equal(direct.beenden(id,2).grund,'aufgelegt')
  assert.equal(direct.stand(id,1).status,'beendet')
  direct.beenden(id,1)
  assert.deepEqual(closed,['anruf-'+id])
  await assert.rejects(direct.einlass(id,kim),{status:409})
})

test('Uninvolved people learn nothing about a call',async t=>{
  const {direkt: direct}=service(t)
  const {id}=await direct.starten(kim,2)
  assert.throws(()=>direct.stand(id,3),{status:404})
  assert.throws(()=>direct.beenden(id,3),{status:404})
  await assert.rejects(direct.einlass(id,lea),{status:404})
  assert.equal(direct.personen(id,3),undefined)
  assert.deepEqual(direct.personen(id,2),[1,2])
  assert.equal(direct.stand(id,1).status,'klingelt')
})

test('Invalid targets and accounts without approval cannot call',async t=>{
  const {direkt: direct}=service(t)
  for (const to of [1,0,-2,1.5,'2',undefined]) await assert.rejects(direct.starten(kim,to),{status:400})
  await assert.rejects(direct.starten(kim,99),{status:404})
  await assert.rejects(direct.starten({...kim,freigabe:true},2),{status:403})
  assert.equal(calls(undefined),undefined)
})

test('Busy, simultaneous calls and declining',async t=>{
  const {direkt: direct}=service(t)
  const {id}=await direct.starten(kim,2)
  assert.deepEqual(await direct.starten(lea,2),{status:'besetzt'})
  assert.deepEqual(await direct.starten(kim,3),{status:'belegt'})
  // Max calls Kim at the same moment and lands in the existing call.
  assert.deepEqual(await direct.starten(max,1),{id,status:'klingelt'})
  assert.equal(direct.beenden(id,2).grund,'abgelehnt')
  assert.equal((await direct.starten(lea,2)).status,'klingelt')
})

test('Unanswered and abandoned calls end on their own',async t=>{
  const {direkt: direct}=service(t,true)
  const {id}=await direct.starten(kim,2)
  for (let i=0;i<22;i++) {
    t.mock.timers.tick(2000)
    assert.equal(direct.stand(id,1).status,'klingelt')
  }
  t.mock.timers.tick(1000)
  assert.equal(direct.stand(id,2).grund,'verpasst')
  t.mock.timers.tick(60000)
  assert.throws(()=>direct.stand(id,1),{status:404})

  // Kim's tab is gone. Max fetching the state does not keep it ringing.
  const second=await direct.starten(kim,2)
  t.mock.timers.tick(10000)
  direct.stand(second.id,2)
  t.mock.timers.tick(5000)
  assert.equal(direct.stand(second.id,2).grund,'verpasst')

  const third=await direct.starten(kim,2)
  await direct.einlass(third.id,max)
  t.mock.timers.tick(119000)
  assert.equal(direct.stand(third.id,1).status,'verbunden')
  t.mock.timers.tick(120000)
  assert.equal(direct.stand(third.id,1).grund,'aufgelegt')
})

test('Only unanswered calls leave a message, once',async t=>{
  const {direkt: direct,verpasst: missed}=service(t)
  const rejected=await direct.starten(kim,2)
  direct.beenden(rejected.id,2)
  const spoken=await direct.starten(kim,2)
  await direct.einlass(spoken.id,max)
  direct.beenden(spoken.id,1)
  await new Promise(setImmediate)
  assert.deepEqual(missed,[])
  const {id}=await direct.starten(kim,2)
  direct.beenden(id,1)
  direct.beenden(id,2)
  await new Promise(setImmediate)
  assert.deepEqual(missed,[[1,2]])
})

test('Waiting ends after 25 seconds and on shutdown',async t=>{
  const {direkt: direct}=service(t,true)
  const first=direct.incoming(2,'')
  t.mock.timers.tick(25000)
  assert.deepEqual(await first,{anruf:null})
  const isOpen=direct.incoming(2,'')
  direct.stoppen()
  assert.deepEqual(await isOpen,{anruf:null})
  await assert.rejects(direct.starten(kim,2),{status:429})
})

test('Only the intended addresses belong to calls',()=>{
  const id='00000000-0000-4000-8000-000000000001'
  assert.equal('/api/anrufe'.match(callPath)[1],undefined)
  assert.deepEqual([...('/api/anrufe/'+id+'/einlass').match(callPath)].slice(1),[id,'einlass'])
  for (const route of ['/api/anrufe/','/api/anrufe/1','/api/anrufe/'+id+'/loeschen','/api/anrufe/'+id+'/']) assert.equal(callPath.test(route),false)
})
