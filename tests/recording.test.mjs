import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {EgressInfo,EgressStatus,StartEgressRequest} from 'livekit-server-sdk'
import {recordingAccess,recordingStorage,recordingService} from '../apps/staging/recording-storage.mjs'
import {videoPreview} from './video-preview.mjs'

const env={MITTE_AUFNAHME_SPEICHER:'mitte-aufnahmen',MITTE_AUFNAHME_ID:'lesen',MITTE_AUFNAHME_SCHLUESSEL:'geheim-lesen',
  MITTE_AUFNAHME_SCHREIB_ID:'schreiben',MITTE_AUFNAHME_SCHREIB_SCHLUESSEL:'geheim-schreiben'}

test('Recordings need complete and separate access credentials',()=>{
  assert.equal(recordingAccess({}),undefined)
  for (const name of Object.keys(env)) assert.throws(()=>recordingAccess({...env,[name]:''}),/Aufnahmen prüfen/)
  assert.throws(()=>recordingAccess({...env,MITTE_AUFNAHME_SCHREIB_ID:'lesen'}),/Aufnahmen prüfen/)
  assert.deepEqual(recordingAccess(env).ziel,{bucket:'mitte-aufnahmen',accessKey:'schreiben',secret:'geheim-schreiben',region:'eu-central-1'})
})

test('Only the explicitly started recording preview uses its own cloud credentials and separate rooms',()=>{
  const cloud={LIVEKIT_URL:'wss://test.livekit.cloud',LIVEKIT_API_KEY:'test',LIVEKIT_API_SECRET:'x'.repeat(32)}
  const local='ws://127.0.0.1:7880'
  const test={MITTE_TEST_LIVEKIT_URL:cloud.LIVEKIT_URL,MITTE_TEST_LIVEKIT_API_KEY:cloud.LIVEKIT_API_KEY,
    MITTE_TEST_LIVEKIT_API_SECRET:cloud.LIVEKIT_API_SECRET}
  const everything={...test}
  for (const [k,v] of Object.entries(env)) everything[k.replace('MITTE_','MITTE_TEST_')]=v
  assert.equal(videoPreview(everything,false).video,undefined)
  assert.equal(videoPreview({...cloud,LIVEKIT_URL:local},false).video.lokal,true)
  assert.throws(()=>videoPreview(cloud,false),/lokales LiveKit/)
  assert.throws(()=>videoPreview({...env,...cloud},true),/Testprojekt/)
  assert.throws(()=>videoPreview({...everything,MITTE_TEST_LIVEKIT_URL:local},true),/Testprojekt/)
  assert.throws(()=>videoPreview({...env,...test},true),/Testspeicher/)
  const a=videoPreview(everything,true),b=videoPreview(everything,true)
  assert.equal(a.video.url,cloud.LIVEKIT_URL)
  assert.match(a.video.raumPraefix,/^vorschau-/)
  assert.notEqual(a.video.raumPraefix,b.video.raumPraefix)
  assert.ok(a.aufnahme.dienst && a.aufnahme.speicher)
})

test('LiveKit only receives write permission and the exact file name',async t=>{
  const requests=[]
  let known=true
  const server=createServer(async(req,res)=>{
    const parts=[]
    for await (const part of req) parts.push(part)
    requests.push({weg:req.url,inhalt:JSON.parse(Buffer.concat(parts).toString()||'{}')})
    const done=new EgressInfo({egressId:'EG_1',status:EgressStatus.EGRESS_COMPLETE,
      fileResults:[{duration:61000000000n,size:1234n}]}).toJson()
    res.setHeader('Content-Type','application/json')
    const start=new EgressInfo({egressId:'EG_1',status:EgressStatus.EGRESS_STARTING}).toJson()
    // This is how LiveKit responds once a finished job has dropped out of memory.
    if (!known) return res.writeHead(404).end('{"code":"not_found","msg":"egress does not exist"}')
    res.end(JSON.stringify(req.url.endsWith('ListEgress')?{items:[done]}:req.url.endsWith('ListParticipants')
      ?{participants:[{identity:'mitglied-7'},{identity:'EG_1'}]}:start))
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const service=recordingService({url:'ws://127.0.0.1:'+server.address().port,key:'test',secret:'x'.repeat(32)},recordingAccess(env).ziel)
  assert.deepEqual(await service.anwesende('raum'),[7])
  assert.deepEqual(await service.starten('raum','aufnahmen/a.mp4'),{id:'EG_1',laeuft:false})
  assert.deepEqual(await service.stand('EG_1'),{beendet:true,datei:{dauer:61,groesse:1234}})
  known=false
  assert.deepEqual(await service.stand('EG_1'),{unbekannt:true})
  const [image]=requests.filter(a=>a.weg.endsWith('/StartEgress')).map(a=>StartEgressRequest.fromJson(a.inhalt))
  assert.equal(image.outputs[0].config.value.filepath,'aufnahmen/a.mp4')
  assert.equal(image.outputs[0].config.value.disableManifest,true)
  assert.equal(image.storage.provider.value.accessKey,'schreiben')
  assert.equal(image.source.value.audioOnly,false)
  assert.equal(image.source.value.layout,'grid','Die Galerie wechselt bei einer Freigabe zur Bildschirmansicht')
  assert.equal(image.encoding.value.framerate,30)
  assert.equal(image.encoding.value.audioFrequency,48_000)
  assert.doesNotMatch(JSON.stringify(requests),/geheim-lesen/)
})

test('LiveKit Cloud reports single MP4 files even without a file list',async t=>{
  const file={duration:59711808767n,size:4532782n}
  const output=(status=EgressStatus.EGRESS_COMPLETE,value=file)=>new EgressInfo({
    egressId:'EG_2',status,result:{case:'file',value:value}
  }).toJson()
  let reply=output()
  const server=createServer((req,res)=>{
    req.resume()
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify({items:[reply]}))
  }).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const service=recordingService({url:'ws://127.0.0.1:'+server.address().port,key:'test',secret:'x'.repeat(32)},{})
  assert.deepEqual(await service.stand('EG_2'),{beendet:true,datei:{dauer:60,groesse:4532782}})
  reply=output(EgressStatus.EGRESS_ACTIVE)
  assert.deepEqual(await service.stand('EG_2'),{beendet:false,laeuft:true})
  reply=output(EgressStatus.EGRESS_ENDING)
  assert.deepEqual(await service.stand('EG_2'),{beendet:false,stoppt:true})
  reply=output(EgressStatus.EGRESS_FAILED)
  assert.deepEqual(await service.stand('EG_2'),{beendet:true})
  reply=output(EgressStatus.EGRESS_COMPLETE,{...file,size:0n})
  assert.deepEqual(await service.stand('EG_2'),{beendet:true})
})

test('The storage passes on ranges and reports missing files',async()=>{
  const commands=[]
  const storage=recordingStorage({bucket:'b'},{async send(b){
    commands.push([b.constructor.name,b.input])
    if (b.input.Key==='fehlt') throw Object.assign(Error(),{$metadata:{httpStatusCode:404}})
    if (b.input.Key==='gesperrt') throw Object.assign(Error(),{$metadata:{httpStatusCode:403}})
    return {Body:'strom',ContentLength:4,ContentRange:'bytes 0-3/9'}
  }})
  assert.deepEqual(await storage.strom('a','bytes=0-3'),{inhalt:'strom',laenge:4,bereich:'bytes 0-3/9'})
  assert.deepEqual(await storage.strom('fehlt'),{status:404})
  assert.equal(await storage.groesse('a'),9)
  assert.equal(await storage.groesse('fehlt'),0)
  await assert.rejects(storage.groesse('gesperrt'))
  await storage.loeschen('a')
  assert.deepEqual(commands.at(-1),['DeleteObjectCommand',{Bucket:'b',Key:'a'}])
})
