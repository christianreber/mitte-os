import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { job, approve, guardDuty, CheckError } from '../apps/staging/virus-scan.mjs'
import { examplePdf } from './pdf.mjs'
import { mediaFormats } from '../apps/api/media.mjs'
import { provider } from '../apps/staging/supabase.mjs'

const pdf={format:'application/pdf',puffer:examplePdf()}
const video={format:'video/mp4',puffer:Buffer.from('Beispielvideo')}
const target={Bucket:'beispiel-pruefung',ExpectedBucketOwner:'123456789012'}
const withoutWaiting=async()=>{}
const marker=Value=>({Key:'GuardDutyMalwareScanStatus',Value})

test('Staging adds only Markdown once in the checked private storage',async t=>{
  const name='mitte-staging',state='2026-01-03T08:12:34.120Z'
  const formats=['image/png','image/jpeg','image/webp','image/avif','image/gif',
    'video/mp4','video/webm','video/quicktime','application/pdf']
  const old={id:name,name,public:false,file_size_limit:10485760,updated_at:state,allowed_mime_types:formats}
  let bucket,writes=0
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const path=new URL(url).pathname
    if (path==='/storage/v1/bucket') return Response.json([bucket])
    assert.equal(path,'/storage/v1/bucket/'+name)
    if (options.method==='PUT') {
      writes++
      const request=JSON.parse(options.body)
      assert.deepEqual(request,{id:name,name,public:false,file_size_limit:10485760,
        allowed_mime_types:[...formats,'text/markdown']})
      bucket={...request,updated_at:'2026-01-03T09:00:00.000Z'}
      return Response.json({message:'OK'})
    }
    return Response.json(bucket)
  })
  const service=provider('https://test.example.org','lokal','beispiel')
  const openEntry=storageState=>service.speicher({einrichten:false,speicherStand: storageState})
  for (const different of [{public:true},{file_size_limit:1000},{updated_at:'2026-01-03T08:12:35.000Z'},
    {allowed_mime_types:formats.slice(1)},{allowed_mime_types:[...formats,'text/plain']}]) {
    bucket={...old,...different}
    await assert.rejects(openEntry(state),{status:503})
  }
  bucket=old
  await assert.rejects(openEntry(),{status:503})
  assert.equal(writes,0)
  await openEntry(state)
  await openEntry(state)
  assert.equal(writes,1)
  bucket={...bucket,allowed_mime_types:formats}
  await assert.rejects(openEntry(state),{status:503})
  assert.equal(writes,1)
})

test('Supabase reports the file size from the object information only',async t=>{
  const name='mitte-staging',bucket={id:name,public:false,allowed_mime_types:mediaFormats}
  let size=3145728
  const paths=[]
  t.mock.method(globalThis,'fetch',async url=>{
    const path=new URL(url).pathname
    if (path==='/storage/v1/bucket') return Response.json([bucket])
    if (path==='/storage/v1/bucket/'+name) return Response.json(bucket)
    paths.push(path)
    return Response.json({size})
  })
  const storage=await provider('https://test.example.org','lokal','beispiel').speicher({einrichten:false})
  assert.equal(await storage.groesse('plan'),size)
  for (size of [undefined,-1,1.5]) await assert.rejects(storage.groesse('plan'),{status:503})
  assert.deepEqual(paths,Array(4).fill('/storage/v1/object/info/'+name+'/plan'))
})

test('Only a dedicated check credential is allowed. Without it, PDFs and videos stay blocked.',async()=>{
  assert.equal(guardDuty({}),null)
  const env={MITTE_PRUEFUNG_ID:'beispiel',MITTE_PRUEFUNG_SCHLUESSEL:'nur-im-test',
    MITTE_PRUEFUNG_KONTO:target.ExpectedBucketOwner,MITTE_PRUEFUNG_SPEICHER:target.Bucket}
  assert.equal(typeof guardDuty(env),'function')
  for (const different of [{MITTE_PRUEFUNG_KONTO:''},{MITTE_PRUEFUNG_ID:''},
    {MITTE_SES_ID:'beispiel'},{MITTE_SICHERUNG_SPEICHER:target.Bucket}]) {
    assert.throws(()=>guardDuty({...env,...different}))
  }
  await approve([{format:'image/png'}],null)
  await assert.rejects(approve([pdf],null),{grund:'fehlt'})
  await assert.rejects(approve([video],null),{grund:'fehlt'})
})

test('The result belongs to the random check copy. Only the intended marker counts.',async()=>{
  const calls=[]
  const client={async send(command) {
    calls.push(command)
    if (calls.length===1) return {ChecksumSHA256:command.input.ChecksumSHA256}
    if (calls.length===2) return {TagSet:[{Key:'fremd',Value:'NO_THREATS_FOUND'}]}
    return {TagSet:[marker('NO_THREATS_FOUND')]}
  }}
  await approve([pdf],job(client,target,withoutWaiting))
  assert.deepEqual(calls.map(b=>b.constructor.name),
    ['PutObjectCommand','GetObjectTaggingCommand','GetObjectTaggingCommand','DeleteObjectCommand'])
  const {Key}=calls[0].input
  assert.match(Key,/^eingang\/[0-9a-f-]{36}$/)
  assert.deepEqual(calls[0].input,{...target,Key,Body:pdf.puffer,ServerSideEncryption:'AES256',
    IfNoneMatch:'*',ContentType:'application/octet-stream',
    ChecksumSHA256:createHash('sha256').update(pdf.puffer).digest('base64')})
  for (const b of calls.slice(1)) assert.deepEqual(b.input,{...target,Key})
})

test('A detection, an unclear state and technical errors block the post and clean up the copy',async()=>{
  for (const [status,reason] of [['THREATS_FOUND','fund'],['UNSUPPORTED','format'],['FAILED'],['ACCESS_DENIED'],
    ['NEU'],['doppelt'],['Netzfehler'],['falsche Prüfsumme'],['Zeit abgelaufen']]) {
    const deleted=[]
    const client={async send(command,options) {
      if (command.input.Body) return {ChecksumSHA256:status==='falsche Prüfsumme'?'falsch':command.input.ChecksumSHA256}
      if (command.constructor.name==='DeleteObjectCommand') {
        assert.ok(!options.abortSignal.aborted)
        return deleted.push(command.input.Key)
      }
      if (status==='Netzfehler') throw new Error('Verbindung unterbrochen')
      if (status==='Zeit abgelaufen') return {TagSet:[]}
      if (status==='doppelt') return {TagSet:[marker('NO_THREATS_FOUND'),marker('THREATS_FOUND')]}
      return {TagSet:[marker(status)]}
    }}
    const expiry=status==='Zeit abgelaufen'
    const check=job(client,target,expiry?undefined:withoutWaiting)
    await assert.rejects(approve([pdf],check,expiry?15:2000),{grund:reason||'unterbrochen'},status)
    assert.equal(deleted.length,1,status)
  }
})

test('Parallel checks are aborted together on a detection, images stay local',async()=>{
  let aborted=false
  const checked=[]
  await assert.rejects(approve([pdf,{format:'image/png'},video],async(buffer,signal)=>{
    checked.push(buffer)
    if (buffer===video.puffer) return 'THREATS_FOUND'
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{
      aborted=true
      reject(signal.reason)
    },{once:true}))
  }),CheckError)
  assert.deepEqual(checked,[pdf.puffer,video.puffer])
  assert.ok(aborted)
})
