import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
import {besucher,protokoll,wartezeiten} from '../apps/staging/anfrageschutz.mjs'
import {bekanntesPasswort} from '../apps/staging/passwortschutz.mjs'
import {bereinigen} from '../apps/staging/bildschutz.mjs'
import {zeitVergeben,bisherigeZeiten} from '../apps/staging/zeitangaben.mjs'

test('Nur der bestätigte Dienst darf die Besucheradresse übergeben',()=>{
  const intern='x'.repeat(36),req={headers:{'x-mitte-besucher':'192.0.2.1'},socket:{remoteAddress:'127.0.0.1'}}
  assert.equal(besucher(req),'127.0.0.1')
  assert.throws(()=>besucher(req,intern),{status:403})
  req.headers['x-mitte-herkunft']=intern
  assert.equal(besucher(req,intern),'192.0.2.1')
  req.headers['x-mitte-besucher']='keine Adresse'
  assert.equal(besucher(req,intern),'127.0.0.1')
})

test('Fehlerprotokoll enthält weder Adresse noch Nachricht oder beliebige Klassennamen',t=>{
  const log=t.mock.method(console,'error',()=>{})
  const referenz=protokoll({url:'/api/stand?privat=ja',method:'PUT'},{name:'privat',message:'privat'},false)
  assert.deepEqual(JSON.parse(log.mock.calls[0].arguments[0]),{referenz,umgebung:'Produktion',vorgang:'Speichern',art:'Fehler',status:503})
})

test('Fehlversuche betreffen nur das jeweilige Paar aus Besucher und Adresse',async t=>{
  const login=wartezeiten(),fehler=async()=>{throw Object.assign(new Error(),{status:401})}
  let zeit=100000
  t.mock.method(Date,'now',()=>zeit)
  for(let i=0;i<3;i++) await assert.rejects(login('a',fehler),{status:401})
  await assert.rejects(login('a',fehler),{status:429,sekunden:2})
  assert.equal(await login('b',async()=>true),true)
  zeit+=2000
  await assert.rejects(login('a',fehler),{status:401})
  await assert.rejects(login('a',fehler),{status:429,sekunden:4})
  zeit+=4000
  assert.equal(await login('a',async()=>true),true)
})

test('Die Datenleckprüfung sendet nur einen Präfix und ignoriert Füllwerte',async()=>{
  const wort='erfundene Testeingabe'
  const wert=createHash('sha1').update(wort).digest('hex').toUpperCase()
  for (const n of [0,1]) {
    const treffer=await bekanntesPasswort(wort,async(url,o)=>{
      assert.equal(url,'https://api.pwnedpasswords.com/range/'+wert.slice(0,5))
      assert.equal(o.headers['Add-Padding'],'true')
      assert.equal(o.body,undefined)
      return new Response(wert.slice(5)+':'+n+'\r\n')
    })
    assert.equal(treffer,!!n)
  }
  await assert.rejects(bekanntesPasswort(wort,async()=>new Response('unbekannt')))
})

test('Erstellungszeit kommt vom Server, Textkorrekturen behalten ihr Datum',()=>{
  const alt={zeit:20,beitraege:[{zeit:20}]}
  const neu={zeit:100,beitraege:[{zeit:1},{zeit:300}]}
  bisherigeZeiten(neu,alt)
  zeitVergeben(neu,alt,900)
  assert.deepEqual(neu,{zeit:900,beitraege:[{zeit:20},{zeit:900}]})
  const m={zeit:Date.UTC(2090,1)}
  zeitVergeben(m,undefined,900)
  assert.equal(m.zeit,900)
})

test('Bildmetadaten werden entfernt und die Ausrichtung wird erhalten',async()=>{
  const bild=await sharp({create:{width:10,height:20,channels:3,background:'red'}})
    .withMetadata({orientation:6}).jpeg().toBuffer()
  const m=await sharp(await bereinigen(bild,'image/jpeg')).metadata()
  assert.deepEqual([m.width,m.height,m.exif,m.iptc,m.xmp],[20,10,undefined,undefined,undefined])
})
