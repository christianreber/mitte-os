import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { auftrag, freigeben, guardDuty, Prueffehler } from '../apps/staging/virenpruefung.mjs'
import { beispielPdf } from './pdf.mjs'
import { medienformate } from '../apps/api/medien.mjs'
import { anbieter } from '../apps/staging/supabase.mjs'

const pdf={format:'application/pdf',puffer:beispielPdf()}
const video={format:'video/mp4',puffer:Buffer.from('Beispielvideo')}
const ziel={Bucket:'beispiel-pruefung',ExpectedBucketOwner:'123456789012'}
const ohneWarten=async()=>{}
const marke=Value=>({Key:'GuardDutyMalwareScanStatus',Value})

test('Staging ergänzt einmalig nur Markdown im geprüften privaten Speicher',async t=>{
  const name='mitte-staging',stand='2026-01-03T08:12:34.120Z'
  const formate=['image/png','image/jpeg','image/webp','image/avif','image/gif',
    'video/mp4','video/webm','video/quicktime','application/pdf']
  const alt={id:name,name,public:false,file_size_limit:10485760,updated_at:stand,allowed_mime_types:formate}
  let eimer,schreibvorgaenge=0
  t.mock.method(globalThis,'fetch',async(url,optionen)=>{
    const pfad=new URL(url).pathname
    if (pfad==='/storage/v1/bucket') return Response.json([eimer])
    assert.equal(pfad,'/storage/v1/bucket/'+name)
    if (optionen.method==='PUT') {
      schreibvorgaenge++
      const anfrage=JSON.parse(optionen.body)
      assert.deepEqual(anfrage,{id:name,name,public:false,file_size_limit:10485760,
        allowed_mime_types:[...formate,'text/markdown']})
      eimer={...anfrage,updated_at:'2026-01-03T09:00:00.000Z'}
      return Response.json({message:'OK'})
    }
    return Response.json(eimer)
  })
  const dienst=anbieter('https://test.example.org','lokal','beispiel')
  const oeffnen=speicherStand=>dienst.speicher({einrichten:false,speicherStand})
  for (const anders of [{public:true},{file_size_limit:1000},{updated_at:'2026-01-03T08:12:35.000Z'},
    {allowed_mime_types:formate.slice(1)},{allowed_mime_types:[...formate,'text/plain']}]) {
    eimer={...alt,...anders}
    await assert.rejects(oeffnen(stand),{status:503})
  }
  eimer=alt
  await assert.rejects(oeffnen(),{status:503})
  assert.equal(schreibvorgaenge,0)
  await oeffnen(stand)
  await oeffnen(stand)
  assert.equal(schreibvorgaenge,1)
  eimer={...eimer,allowed_mime_types:formate}
  await assert.rejects(oeffnen(stand),{status:503})
  assert.equal(schreibvorgaenge,1)
})

test('Supabase liefert die Dateigröße ausschließlich über die Objektinformationen',async t=>{
  const name='mitte-staging',eimer={id:name,public:false,allowed_mime_types:medienformate}
  let size=3145728
  const pfade=[]
  t.mock.method(globalThis,'fetch',async url=>{
    const pfad=new URL(url).pathname
    if (pfad==='/storage/v1/bucket') return Response.json([eimer])
    if (pfad==='/storage/v1/bucket/'+name) return Response.json(eimer)
    pfade.push(pfad)
    return Response.json({size})
  })
  const speicher=await anbieter('https://test.example.org','lokal','beispiel').speicher({einrichten:false})
  assert.equal(await speicher.groesse('plan'),size)
  for (size of [undefined,-1,1.5]) await assert.rejects(speicher.groesse('plan'),{status:503})
  assert.deepEqual(pfade,Array(4).fill('/storage/v1/object/info/'+name+'/plan'))
})

test('Nur ein eigener Prüfzugang ist zulässig. Ohne ihn bleiben PDFs und Videos gesperrt.',async()=>{
  assert.equal(guardDuty({}),null)
  const env={MITTE_PRUEFUNG_ID:'beispiel',MITTE_PRUEFUNG_SCHLUESSEL:'nur-im-test',
    MITTE_PRUEFUNG_KONTO:ziel.ExpectedBucketOwner,MITTE_PRUEFUNG_SPEICHER:ziel.Bucket}
  assert.equal(typeof guardDuty(env),'function')
  for (const anders of [{MITTE_PRUEFUNG_KONTO:''},{MITTE_PRUEFUNG_ID:''},
    {MITTE_SES_ID:'beispiel'},{MITTE_SICHERUNG_SPEICHER:ziel.Bucket}]) {
    assert.throws(()=>guardDuty({...env,...anders}))
  }
  await freigeben([{format:'image/png'}],null)
  await assert.rejects(freigeben([pdf],null),{grund:'fehlt'})
  await assert.rejects(freigeben([video],null),{grund:'fehlt'})
})

test('Das Ergebnis gehört zur zufälligen Prüfkopie. Nur die vorgesehene Marke zählt.',async()=>{
  const aufrufe=[]
  const client={async send(befehl) {
    aufrufe.push(befehl)
    if (aufrufe.length===1) return {ChecksumSHA256:befehl.input.ChecksumSHA256}
    if (aufrufe.length===2) return {TagSet:[{Key:'fremd',Value:'NO_THREATS_FOUND'}]}
    return {TagSet:[marke('NO_THREATS_FOUND')]}
  }}
  await freigeben([pdf],auftrag(client,ziel,ohneWarten))
  assert.deepEqual(aufrufe.map(b=>b.constructor.name),
    ['PutObjectCommand','GetObjectTaggingCommand','GetObjectTaggingCommand','DeleteObjectCommand'])
  const {Key}=aufrufe[0].input
  assert.match(Key,/^eingang\/[0-9a-f-]{36}$/)
  assert.deepEqual(aufrufe[0].input,{...ziel,Key,Body:pdf.puffer,ServerSideEncryption:'AES256',
    IfNoneMatch:'*',ContentType:'application/octet-stream',
    ChecksumSHA256:createHash('sha256').update(pdf.puffer).digest('base64')})
  for (const b of aufrufe.slice(1)) assert.deepEqual(b.input,{...ziel,Key})
})

test('Fund, unklarer Zustand und technische Fehler sperren den Beitrag und räumen die Kopie auf',async()=>{
  for (const [status,grund] of [['THREATS_FOUND','fund'],['UNSUPPORTED','format'],['FAILED'],['ACCESS_DENIED'],
    ['NEU'],['doppelt'],['Netzfehler'],['falsche Prüfsumme'],['Zeit abgelaufen']]) {
    const geloescht=[]
    const client={async send(befehl,optionen) {
      if (befehl.input.Body) return {ChecksumSHA256:status==='falsche Prüfsumme'?'falsch':befehl.input.ChecksumSHA256}
      if (befehl.constructor.name==='DeleteObjectCommand') {
        assert.ok(!optionen.abortSignal.aborted)
        return geloescht.push(befehl.input.Key)
      }
      if (status==='Netzfehler') throw new Error('Verbindung unterbrochen')
      if (status==='Zeit abgelaufen') return {TagSet:[]}
      if (status==='doppelt') return {TagSet:[marke('NO_THREATS_FOUND'),marke('THREATS_FOUND')]}
      return {TagSet:[marke(status)]}
    }}
    const ablauf=status==='Zeit abgelaufen'
    const pruefen=auftrag(client,ziel,ablauf?undefined:ohneWarten)
    await assert.rejects(freigeben([pdf],pruefen,ablauf?15:2000),{grund:grund||'unterbrochen'},status)
    assert.equal(geloescht.length,1,status)
  }
})

test('Parallele Prüfungen werden bei einem Fund gemeinsam abgebrochen, Bilder bleiben lokal',async()=>{
  let abgebrochen=false
  const geprueft=[]
  await assert.rejects(freigeben([pdf,{format:'image/png'},video],async(puffer,signal)=>{
    geprueft.push(puffer)
    if (puffer===video.puffer) return 'THREATS_FOUND'
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{
      abgebrochen=true
      reject(signal.reason)
    },{once:true}))
  }),Prueffehler)
  assert.deepEqual(geprueft,[pdf.puffer,video.puffer])
  assert.ok(abgebrochen)
})
