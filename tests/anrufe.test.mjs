import test from 'node:test'
import assert from 'node:assert/strict'
import {anrufe,anrufpfad} from '../apps/api/anrufe.mjs'

const zugang={url:'wss://mitte-test.livekit.cloud',key:'test',secret:'x'.repeat(32)}
const leute={1:{name:'Kim'},2:{name:'Max'},3:{name:'Lea'}}
const kim={id:1,name:'Kim'},max={id:2,name:'Max'},lea={id:3,name:'Lea'}

function dienst(t,uhr=false) {
  if (uhr) t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.UTC(2027,0,4,9)})
  const geschlossen=[]
  const verpasst=[]
  const direkt=anrufe(zugang,async nr=>leute[nr],{deleteRoom:async raum=>{geschlossen.push(raum)}},(von,an)=>{verpasst.push([von,an])})
  return {direkt,geschlossen,verpasst}
}

test('Ein Anruf klingelt nur bei der angerufenen Person und endet für beide',async t=>{
  const {direkt,geschlossen}=dienst(t)
  const wartet=direkt.eingehend(2,'')
  const unbeteiligt=new AbortController()
  const bleibtStill=direkt.eingehend(3,'',unbeteiligt.signal)
  const {id,status}=await direkt.starten(kim,2)
  assert.equal(status,'klingelt')
  assert.deepEqual(await wartet,{anruf:{id,von:1,name:'Kim'}})
  unbeteiligt.abort()
  assert.deepEqual(await bleibtStill,{anruf:null})

  // Der eigene Beitritt nimmt den Anruf nicht an. Erst Max verbindet beide.
  await direkt.einlass(id,kim)
  assert.equal(direkt.stand(id,1).status,'klingelt')
  const still=direkt.eingehend(2,id)
  const karte=await direkt.einlass(id,max)
  assert.deepEqual(await still,{anruf:null})
  assert.equal(direkt.stand(id,1).status,'verbunden')
  const daten=JSON.parse(Buffer.from(karte.token.split('.')[1],'base64url'))
  assert.equal(daten.video.room,'anruf-'+id)
  assert.equal(daten.sub,'mitglied-2')
  assert.ok(!daten.video.roomAdmin)
  assert.ok(daten.exp*1000<=Date.now()+121000)

  assert.equal(direkt.beenden(id,2).grund,'aufgelegt')
  assert.equal(direkt.stand(id,1).status,'beendet')
  direkt.beenden(id,1)
  assert.deepEqual(geschlossen,['anruf-'+id])
  await assert.rejects(direkt.einlass(id,kim),{status:409})
})

test('Unbeteiligte erfahren nichts über einen Anruf',async t=>{
  const {direkt}=dienst(t)
  const {id}=await direkt.starten(kim,2)
  assert.throws(()=>direkt.stand(id,3),{status:404})
  assert.throws(()=>direkt.beenden(id,3),{status:404})
  await assert.rejects(direkt.einlass(id,lea),{status:404})
  assert.equal(direkt.personen(id,3),undefined)
  assert.deepEqual(direkt.personen(id,2),[1,2])
  assert.equal(direkt.stand(id,1).status,'klingelt')
})

test('Ungültige Ziele und Konten ohne Freigabe können nicht anrufen',async t=>{
  const {direkt}=dienst(t)
  for (const an of [1,0,-2,1.5,'2',undefined]) await assert.rejects(direkt.starten(kim,an),{status:400})
  await assert.rejects(direkt.starten(kim,99),{status:404})
  await assert.rejects(direkt.starten({...kim,freigabe:true},2),{status:403})
  assert.equal(anrufe(undefined),undefined)
})

test('Besetzt, gleichzeitige Anrufe und Ablehnen',async t=>{
  const {direkt}=dienst(t)
  const {id}=await direkt.starten(kim,2)
  assert.deepEqual(await direkt.starten(lea,2),{status:'besetzt'})
  assert.deepEqual(await direkt.starten(kim,3),{status:'belegt'})
  // Max ruft im selben Moment Kim an und landet im bestehenden Anruf.
  assert.deepEqual(await direkt.starten(max,1),{id,status:'klingelt'})
  assert.equal(direkt.beenden(id,2).grund,'abgelehnt')
  assert.equal((await direkt.starten(lea,2)).status,'klingelt')
})

test('Unbeantwortete und verlassene Anrufe enden von selbst',async t=>{
  const {direkt}=dienst(t,true)
  const {id}=await direkt.starten(kim,2)
  for (let i=0;i<22;i++) {
    t.mock.timers.tick(2000)
    assert.equal(direkt.stand(id,1).status,'klingelt')
  }
  t.mock.timers.tick(1000)
  assert.equal(direkt.stand(id,2).grund,'verpasst')
  t.mock.timers.tick(60000)
  assert.throws(()=>direkt.stand(id,1),{status:404})

  // Kims Tab ist weg. Dass Max den Stand abruft, hält das Klingeln nicht aufrecht.
  const zweiter=await direkt.starten(kim,2)
  t.mock.timers.tick(10000)
  direkt.stand(zweiter.id,2)
  t.mock.timers.tick(5000)
  assert.equal(direkt.stand(zweiter.id,2).grund,'verpasst')

  const dritter=await direkt.starten(kim,2)
  await direkt.einlass(dritter.id,max)
  t.mock.timers.tick(119000)
  assert.equal(direkt.stand(dritter.id,1).status,'verbunden')
  t.mock.timers.tick(120000)
  assert.equal(direkt.stand(dritter.id,1).grund,'aufgelegt')
})

test('Nur unbeantwortete Anrufe hinterlassen einmal eine Nachricht',async t=>{
  const {direkt,verpasst}=dienst(t)
  const abgelehnt=await direkt.starten(kim,2)
  direkt.beenden(abgelehnt.id,2)
  const gesprochen=await direkt.starten(kim,2)
  await direkt.einlass(gesprochen.id,max)
  direkt.beenden(gesprochen.id,1)
  await new Promise(setImmediate)
  assert.deepEqual(verpasst,[])
  const {id}=await direkt.starten(kim,2)
  direkt.beenden(id,1)
  direkt.beenden(id,2)
  await new Promise(setImmediate)
  assert.deepEqual(verpasst,[[1,2]])
})

test('Das Warten endet nach 25 Sekunden und beim Herunterfahren',async t=>{
  const {direkt}=dienst(t,true)
  const erstes=direkt.eingehend(2,'')
  t.mock.timers.tick(25000)
  assert.deepEqual(await erstes,{anruf:null})
  const offen=direkt.eingehend(2,'')
  direkt.stoppen()
  assert.deepEqual(await offen,{anruf:null})
  await assert.rejects(direkt.starten(kim,2),{status:429})
})

test('Nur die vorgesehenen Adressen gehören zu Anrufen',()=>{
  const id='00000000-0000-4000-8000-000000000001'
  assert.equal('/api/anrufe'.match(anrufpfad)[1],undefined)
  assert.deepEqual([...('/api/anrufe/'+id+'/einlass').match(anrufpfad)].slice(1),[id,'einlass'])
  for (const weg of ['/api/anrufe/','/api/anrufe/1','/api/anrufe/'+id+'/loeschen','/api/anrufe/'+id+'/']) assert.equal(anrufpfad.test(weg),false)
})
