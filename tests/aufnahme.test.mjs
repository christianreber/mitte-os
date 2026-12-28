import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {EgressInfo,EgressStatus,StartEgressRequest} from 'livekit-server-sdk'
import {aufnahmeZugang,aufnahmespeicher,aufnahmedienst} from '../apps/staging/aufnahmespeicher.mjs'
import {videoVorschau} from './video-vorschau.mjs'

const env={MITTE_AUFNAHME_SPEICHER:'mitte-aufnahmen',MITTE_AUFNAHME_ID:'lesen',MITTE_AUFNAHME_SCHLUESSEL:'geheim-lesen',
  MITTE_AUFNAHME_SCHREIB_ID:'schreiben',MITTE_AUFNAHME_SCHREIB_SCHLUESSEL:'geheim-schreiben'}

test('Aufnahmen brauchen vollständige und getrennte Zugänge',()=>{
  assert.equal(aufnahmeZugang({}),undefined)
  for (const name of Object.keys(env)) assert.throws(()=>aufnahmeZugang({...env,[name]:''}),/Aufnahmen prüfen/)
  assert.throws(()=>aufnahmeZugang({...env,MITTE_AUFNAHME_SCHREIB_ID:'lesen'}),/Aufnahmen prüfen/)
  assert.deepEqual(aufnahmeZugang(env).ziel,{bucket:'mitte-aufnahmen',accessKey:'schreiben',secret:'geheim-schreiben',region:'eu-central-1'})
})

test('Nur die ausdrücklich gestartete Aufnahmevorschau nutzt eigene Cloud-Zugänge und getrennte Räume',()=>{
  const cloud={LIVEKIT_URL:'wss://test.livekit.cloud',LIVEKIT_API_KEY:'test',LIVEKIT_API_SECRET:'x'.repeat(32)}
  const lokal='ws://127.0.0.1:7880'
  const test={MITTE_TEST_LIVEKIT_URL:cloud.LIVEKIT_URL,MITTE_TEST_LIVEKIT_API_KEY:cloud.LIVEKIT_API_KEY,
    MITTE_TEST_LIVEKIT_API_SECRET:cloud.LIVEKIT_API_SECRET}
  const alles={...test}
  for (const [k,v] of Object.entries(env)) alles[k.replace('MITTE_','MITTE_TEST_')]=v
  assert.equal(videoVorschau(alles,false).video,undefined)
  assert.equal(videoVorschau({...cloud,LIVEKIT_URL:lokal},false).video.lokal,true)
  assert.throws(()=>videoVorschau(cloud,false),/lokales LiveKit/)
  assert.throws(()=>videoVorschau({...env,...cloud},true),/Testprojekt/)
  assert.throws(()=>videoVorschau({...alles,MITTE_TEST_LIVEKIT_URL:lokal},true),/Testprojekt/)
  assert.throws(()=>videoVorschau({...env,...test},true),/Testspeicher/)
  const a=videoVorschau(alles,true),b=videoVorschau(alles,true)
  assert.equal(a.video.url,cloud.LIVEKIT_URL)
  assert.match(a.video.raumPraefix,/^vorschau-/)
  assert.notEqual(a.video.raumPraefix,b.video.raumPraefix)
  assert.ok(a.aufnahme.dienst && a.aufnahme.speicher)
})

test('LiveKit erhält nur das Schreibrecht und den genauen Dateinamen',async t=>{
  const anfragen=[]
  let bekannt=true
  const server=createServer(async(req,res)=>{
    const teile=[]
    for await (const teil of req) teile.push(teil)
    anfragen.push({weg:req.url,inhalt:JSON.parse(Buffer.concat(teile).toString()||'{}')})
    const fertig=new EgressInfo({egressId:'EG_1',status:EgressStatus.EGRESS_COMPLETE,
      fileResults:[{duration:61000000000n,size:1234n}]}).toJson()
    res.setHeader('Content-Type','application/json')
    const start=new EgressInfo({egressId:'EG_1',status:EgressStatus.EGRESS_STARTING}).toJson()
    // So antwortet LiveKit, sobald ein beendeter Vorgang aus dem Speicher gefallen ist.
    if (!bekannt) return res.writeHead(404).end('{"code":"not_found","msg":"egress does not exist"}')
    res.end(JSON.stringify(req.url.endsWith('ListEgress')?{items:[fertig]}:req.url.endsWith('ListParticipants')
      ?{participants:[{identity:'mitglied-7'},{identity:'EG_1'}]}:start))
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const dienst=aufnahmedienst({url:'ws://127.0.0.1:'+server.address().port,key:'test',secret:'x'.repeat(32)},aufnahmeZugang(env).ziel)
  assert.deepEqual(await dienst.anwesende('raum'),[7])
  assert.deepEqual(await dienst.starten('raum','aufnahmen/a.mp4'),{id:'EG_1',laeuft:false})
  assert.deepEqual(await dienst.stand('EG_1'),{beendet:true,datei:{dauer:61,groesse:1234}})
  bekannt=false
  assert.deepEqual(await dienst.stand('EG_1'),{unbekannt:true})
  const [bild]=anfragen.filter(a=>a.weg.endsWith('/StartEgress')).map(a=>StartEgressRequest.fromJson(a.inhalt))
  assert.equal(bild.outputs[0].config.value.filepath,'aufnahmen/a.mp4')
  assert.equal(bild.outputs[0].config.value.disableManifest,true)
  assert.equal(bild.storage.provider.value.accessKey,'schreiben')
  assert.equal(bild.source.value.audioOnly,false)
  assert.equal(bild.source.value.layout,'grid','Die Galerie wechselt bei einer Freigabe zur Bildschirmansicht')
  assert.equal(bild.encoding.value.framerate,30)
  assert.equal(bild.encoding.value.audioFrequency,48_000)
  assert.doesNotMatch(JSON.stringify(anfragen),/geheim-lesen/)
})

test('LiveKit Cloud meldet einzelne MP4-Dateien auch ohne Dateiliste',async t=>{
  const datei={duration:59711808767n,size:4532782n}
  const ausgabe=(status=EgressStatus.EGRESS_COMPLETE,wert=datei)=>new EgressInfo({
    egressId:'EG_2',status,result:{case:'file',value:wert}
  }).toJson()
  let antwort=ausgabe()
  const server=createServer((req,res)=>{
    req.resume()
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify({items:[antwort]}))
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const dienst=aufnahmedienst({url:'ws://127.0.0.1:'+server.address().port,key:'test',secret:'x'.repeat(32)},{})
  assert.deepEqual(await dienst.stand('EG_2'),{beendet:true,datei:{dauer:60,groesse:4532782}})
  antwort=ausgabe(EgressStatus.EGRESS_ACTIVE)
  assert.deepEqual(await dienst.stand('EG_2'),{beendet:false,laeuft:true})
  antwort=ausgabe(EgressStatus.EGRESS_ENDING)
  assert.deepEqual(await dienst.stand('EG_2'),{beendet:false,stoppt:true})
  antwort=ausgabe(EgressStatus.EGRESS_FAILED)
  assert.deepEqual(await dienst.stand('EG_2'),{beendet:true})
  antwort=ausgabe(EgressStatus.EGRESS_COMPLETE,{...datei,size:0n})
  assert.deepEqual(await dienst.stand('EG_2'),{beendet:true})
})

test('Der Speicher reicht Ausschnitte weiter und meldet fehlende Dateien',async()=>{
  const befehle=[]
  const speicher=aufnahmespeicher({bucket:'b'},{async send(b){
    befehle.push([b.constructor.name,b.input])
    if (b.input.Key==='fehlt') throw Object.assign(Error(),{$metadata:{httpStatusCode:404}})
    if (b.input.Key==='gesperrt') throw Object.assign(Error(),{$metadata:{httpStatusCode:403}})
    return {Body:'strom',ContentLength:4,ContentRange:'bytes 0-3/9'}
  }})
  assert.deepEqual(await speicher.strom('a','bytes=0-3'),{inhalt:'strom',laenge:4,bereich:'bytes 0-3/9'})
  assert.deepEqual(await speicher.strom('fehlt'),{status:404})
  assert.equal(await speicher.groesse('a'),9)
  assert.equal(await speicher.groesse('fehlt'),0)
  await assert.rejects(speicher.groesse('gesperrt'))
  await speicher.loeschen('a')
  assert.deepEqual(befehle.at(-1),['DeleteObjectCommand',{Bucket:'b',Key:'a'}])
})
