import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as weiter} from 'node:timers/promises'
import {bildschirmTeilen} from '../apps/web/bildschirmfreigabe.js'

test('Direktanrufe und das Beenden einer Freigabe bleiben bei LiveKit',async()=>{
  const aufrufe=[]
  const ich={setScreenShareEnabled(...werte){aufrufe.push(werte)}}
  await bildschirmTeilen(ich,false)
  ich.isScreenShareEnabled=true
  await bildschirmTeilen(ich,true)
  assert.deepEqual(aufrufe,[[true],[false]])
})

test('Ohne Einzelbildzugriff bleibt die Bildschirmfreigabe möglich',async()=>{
  const ich={async setScreenShareEnabled(aktiv,quelle,optionen){
    assert.equal(aktiv,true)
    assert.equal(optionen.screenShareEncoding.maxFramerate,30)
    assert.equal(optionen.simulcast,false)
    return {track:{setProcessor(){assert.fail('Kein Bildpuffer verfügbar')}}}
  }}
  await bildschirmTeilen(ich,true)
})

test('Bei Rückstau nur das letzte fällige Bild senden, bei Stopp alle Bilder freigeben',async t=>{
  let eingang,puffer,jetzt=0
  const gesendet=[],geschlossen=[]
  const spur=new EventTarget()
  const bild=nr=>eingang.enqueue({nr,close:()=>geschlossen.push(nr)})
  t.mock.method(performance,'now',()=>jetzt)
  t.mock.timers.enable({apis:['setTimeout']})
  globalThis.MediaStreamTrackProcessor=class {
    readable=new ReadableStream({start(c){eingang=c}})
  }
  globalThis.MediaStreamTrackGenerator=class {
    writable=new WritableStream({write(b){gesendet.push(b.nr)}})
    stop(){this.beendet=true}
  }
  t.after(()=>{
    delete globalThis.MediaStreamTrackProcessor
    delete globalThis.MediaStreamTrackGenerator
  })
  const track={async setProcessor(p){puffer=p;await p.init({track:spur,localTrack:this})}}
  await bildschirmTeilen({setScreenShareEnabled:async()=>({track})},true)
  bild(1)
  await weiter()
  jetzt=30
  bild(2)
  await weiter()
  assert.deepEqual(gesendet,[])
  // Ein im Hintergrund liegender Tab führt den Timer verspätet aus.
  jetzt=130
  t.mock.timers.tick(130)
  await weiter()
  assert.deepEqual(gesendet,[2])
  bild(3)
  await weiter()
  spur.dispatchEvent(new Event('mute'))
  bild(4)
  await weiter()
  await puffer.destroy()
  jetzt=500
  t.mock.timers.tick(370)
  await weiter()
  assert.deepEqual(gesendet,[2])
  assert.deepEqual(geschlossen,[1,2,3,4])
  assert.ok(puffer.processedTrack.beendet)
})

test('Wenn der Browser die Einzelbilder verweigert, bleibt die Originalspur erhalten',async t=>{
  let beendet=false
  globalThis.MediaStreamTrackGenerator=class {stop(){beendet=true}}
  globalThis.MediaStreamTrackProcessor=class {constructor(){throw Error('Kein Zugriff')}}
  t.after(()=>{
    delete globalThis.MediaStreamTrackProcessor
    delete globalThis.MediaStreamTrackGenerator
  })
  const track={
    setProcessor:p=>p.init({track:{}}),
    getProcessor:()=>undefined,
    stop:()=>assert.fail('Originalspur wurde gestoppt')
  }
  await bildschirmTeilen({setScreenShareEnabled:async()=>({track})},true)
  assert.ok(beendet)
})
