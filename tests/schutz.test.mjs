import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
import {besucher,protokoll,wartezeiten} from '../apps/staging/anfrageschutz.mjs'
import {startmessung} from '../apps/staging/ladezeit.mjs'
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

test('Langsamer Start trennt Datenbankwartezeit von Aufbereitung, ohne Konten und Inhalte zu protokollieren',async t=>{
  let jetzt=0
  t.mock.method(performance,'now',()=>jetzt)
  const log=t.mock.method(console,'info',()=>{})
  const db={query(){ jetzt+=700 },release(){}}
  const pool={connect(){ jetzt+=100;return db }}
  const url=new URL('https://example.org/api/stand?abgleich=1&privat=geheim')
  const messung=startmessung(url,'GET',pool,true)
  await messung.sitzung(()=>{ jetzt+=50;return {id:12} })
  const verbindung=await messung.pool.connect()
  await verbindung.query('SELECT 1')
  verbindung.release()
  jetzt+=200
  const kopf=new Map()
  messung.abschliessen({setHeader:kopf.set.bind(kopf)})
  assert.equal(kopf.get('Server-Timing'),'mitte;dur=1050, db;dur=850')
  assert.deepEqual(JSON.parse(log.mock.calls[0].arguments[0]),{
    vorgang:'Ladezeit',umgebung:'Staging',abschnitt:'Daten',server:1050,datenbank:850
  })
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

test('PNG mit Farbverläufen bleibt nach der Bereinigung klein und pixelgleich',async()=>{
  const raw={width:512,height:512,channels:3}
  const pixel=Buffer.alloc(raw.width*raw.height*3)
  for (let i=0;i<pixel.length;i+=3) {
    pixel[i]=i/3
    pixel[i+1]=Math.floor(i/3/raw.width)
    pixel[i+2]=pixel[i]+pixel[i+1]
  }
  const bild=await sharp(pixel,{raw}).png({adaptiveFiltering:true}).toBuffer()
  const sauber=await bereinigen(bild,'image/png')
  assert.ok(sauber.length<=bild.length*1.1)
  assert.deepEqual(await sharp(sauber).raw().toBuffer(),pixel)
})
