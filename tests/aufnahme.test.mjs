import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {EgressInfo,EgressStatus,StartEgressRequest} from 'livekit-server-sdk'
import {aufnahmeZugang,aufnahmespeicher,aufnahmedienst} from '../apps/staging/aufnahmespeicher.mjs'
import {kiZugang,zusammenfassen} from '../apps/staging/zusammenfassung.mjs'

const env={MITTE_AUFNAHME_SPEICHER:'mitte-aufnahmen',MITTE_AUFNAHME_ID:'lesen',MITTE_AUFNAHME_SCHLUESSEL:'geheim-lesen',
  MITTE_AUFNAHME_SCHREIB_ID:'schreiben',MITTE_AUFNAHME_SCHREIB_SCHLUESSEL:'geheim-schreiben'}

test('Aufnahmen brauchen vollständige und getrennte Zugänge',()=>{
  assert.equal(aufnahmeZugang({}),undefined)
  for (const name of Object.keys(env)) assert.throws(()=>aufnahmeZugang({...env,[name]:''}),/Aufnahmen prüfen/)
  assert.throws(()=>aufnahmeZugang({...env,MITTE_AUFNAHME_SCHREIB_ID:'lesen'}),/Aufnahmen prüfen/)
  assert.deepEqual(aufnahmeZugang(env).ziel,{bucket:'mitte-aufnahmen',accessKey:'schreiben',secret:'geheim-schreiben',region:'eu-central-1'})
  assert.equal(kiZugang({}),undefined)
  assert.throws(()=>kiZugang({MITTE_KI_SCHLUESSEL:'x',MITTE_KI_ADRESSE:'https://example.org'}),/Adresse/)
})

test('LiveKit erhält nur das Schreibrecht und den genauen Dateinamen',async t=>{
  const anfragen=[]
  const server=createServer(async(req,res)=>{
    const teile=[]
    for await (const teil of req) teile.push(teil)
    anfragen.push({weg:req.url,inhalt:JSON.parse(Buffer.concat(teile).toString()||'{}')})
    const fertig=new EgressInfo({egressId:'EG_1',status:EgressStatus.EGRESS_COMPLETE,
      fileResults:[{duration:61000000000n,size:1234n}]}).toJson()
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify(req.url.endsWith('ListEgress')?{items:[fertig]}:req.url.endsWith('ListParticipants')
      ?{participants:[{identity:'mitglied-7'},{identity:'EG_1'}]}:fertig))
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const dienst=aufnahmedienst({url:'ws://127.0.0.1:'+server.address().port,key:'test',secret:'x'.repeat(32)},aufnahmeZugang(env).ziel)
  assert.deepEqual(await dienst.anwesende('raum'),[7])
  assert.equal(await dienst.starten('raum','aufnahmen/a.mp4',false),'EG_1')
  await dienst.starten('raum','aufnahmen/a.ogg',true)
  assert.deepEqual(await dienst.stand('EG_1'),{beendet:true,datei:{dauer:61,groesse:1234}})
  const [bild,ton]=anfragen.filter(a=>a.weg.endsWith('/StartEgress')).map(a=>StartEgressRequest.fromJson(a.inhalt))
  assert.equal(bild.outputs[0].config.value.filepath,'aufnahmen/a.mp4')
  assert.equal(bild.outputs[0].config.value.disableManifest,true)
  assert.equal(bild.storage.provider.value.accessKey,'schreiben')
  assert.equal(ton.source.value.audioOnly,true)
  assert.doesNotMatch(JSON.stringify(anfragen),/geheim-lesen/)
})

test('Der Speicher reicht Ausschnitte weiter und meldet fehlende Dateien',async()=>{
  const befehle=[]
  const speicher=aufnahmespeicher({bucket:'b'},{async send(b){
    befehle.push([b.constructor.name,b.input])
    if (b.input.Key==='fehlt') throw Object.assign(Error(),{$metadata:{httpStatusCode:404}})
    return {Body:'strom',ContentLength:4,ContentRange:'bytes 0-3/9'}
  }})
  assert.deepEqual(await speicher.strom('a','bytes=0-3'),{inhalt:'strom',laenge:4,bereich:'bytes 0-3/9'})
  assert.deepEqual(await speicher.strom('fehlt'),{status:404})
  await speicher.loeschen('a')
  assert.deepEqual(befehle.at(-1),['DeleteObjectCommand',{Bucket:'b',Key:'a'}])
})

test('Die KI erhält Ton ohne Namen, die Antwort wird geprüft',async()=>{
  const anfragen=[]
  let antwort={kurz:'Kurz.',entscheidungen:[],aufgaben:['Raum anfragen'],offen:[]}
  let segments=[{text:' Hallo.',start:0.4,speaker_id:'speaker_4'},{text:'Zusammen.',start:2,speaker_id:'speaker_4'},{text:'Ja.',start:65.9,speaker_id:'speaker_1'}]
  const ki=zusammenfassen('schluessel',undefined,async(url,o)=>{
    anfragen.push([url,o])
    return Response.json(url.endsWith('transcriptions')?{text:'',segments}:{choices:[{message:{content:JSON.stringify(antwort)}}]})
  })
  const r=await ki(Buffer.from('ton'))
  assert.deepEqual(r.niederschrift,[{stimme:1,ab:0,text:'Hallo. Zusammen.'},{stimme:2,ab:65,text:'Ja.'}])
  assert.deepEqual(r.aufgaben,['Raum anfragen'])
  assert.ok(anfragen.every(([url])=>url.startsWith('https://api.eu.mistral.ai/v1/')))
  assert.equal(anfragen[0][1].body.get('diarize'),'true')
  assert.match(JSON.parse(anfragen[1][1].body).messages[1].content,/^Stimme 1: Hallo/)
  antwort={kurz:''}
  await assert.rejects(ki(Buffer.from('ton')))
  segments=[]
  anfragen.length=0
  assert.match((await ki(Buffer.from('ton'))).kurz,/nichts gesprochen/)
  assert.equal(anfragen.length,1)
  const abgelehnt=zusammenfassen('schluessel',undefined,async()=>new Response('Gesprächsinhalt',{status:429}))
  await assert.rejects(abgelehnt(Buffer.from('ton')),f=>f.ki===429 && !/Gesprächsinhalt/.test(f.message))
})
