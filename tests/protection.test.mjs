import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
import {visitor,log as protocolLog,waitTimes} from '../apps/staging/rate-limit.mjs'
import {knownPassword} from '../apps/staging/password-protection.mjs'
import {purge} from '../apps/staging/image-protection.mjs'
import {assignTime,previousTimes} from '../apps/staging/time-labels.mjs'

test('Only the verified service may pass the visitor address',()=>{
  const internal='x'.repeat(36),req={headers:{'x-mitte-besucher':'192.0.2.1'},socket:{remoteAddress:'127.0.0.1'}}
  assert.equal(visitor(req),'127.0.0.1')
  assert.throws(()=>visitor(req,internal),{status:403})
  req.headers['x-mitte-herkunft']=internal
  assert.equal(visitor(req,internal),'192.0.2.1')
  req.headers['x-mitte-besucher']='keine Adresse'
  assert.equal(visitor(req,internal),'127.0.0.1')
})

test('The error log contains neither address nor message nor arbitrary class names',t=>{
  const log=t.mock.method(console,'error',()=>{})
  const reference=protocolLog({url:'/api/stand?privat=ja',method:'PUT'},{name:'privat',message:'privat'},false)
  assert.deepEqual(JSON.parse(log.mock.calls[0].arguments[0]),{referenz: reference,umgebung:'Produktion',vorgang:'Speichern',art:'Fehler',status:503})
})

test('Failed attempts affect only the respective pair of visitor and address',async t=>{
  const login=waitTimes(),error=async()=>{throw Object.assign(new Error(),{status:401})}
  let time=100000
  t.mock.method(Date,'now',()=>time)
  for(let i=0;i<3;i++) await assert.rejects(login('a',error),{status:401})
  await assert.rejects(login('a',error),{status:429,sekunden:2})
  assert.equal(await login('b',async()=>true),true)
  time+=2000
  await assert.rejects(login('a',error),{status:401})
  await assert.rejects(login('a',error),{status:429,sekunden:4})
  time+=4000
  assert.equal(await login('a',async()=>true),true)
})

test('The data breach check sends only a prefix and ignores padding values',async()=>{
  const word='erfundene Testeingabe'
  const value=createHash('sha1').update(word).digest('hex').toUpperCase()
  for (const n of [0,1]) {
    const match=await knownPassword(word,async(url,o)=>{
      assert.equal(url,'https://api.pwnedpasswords.com/range/'+value.slice(0,5))
      assert.equal(o.headers['Add-Padding'],'true')
      assert.equal(o.body,undefined)
      return new Response(value.slice(5)+':'+n+'\r\n')
    })
    assert.equal(match,!!n)
  }
  await assert.rejects(knownPassword(word,async()=>new Response('unbekannt')))
})

test('Creation time comes from the server, text corrections keep their date',()=>{
  const old={zeit:20,beitraege:[{zeit:20}]}
  const fresh={zeit:100,beitraege:[{zeit:1},{zeit:300}]}
  previousTimes(fresh,old)
  assignTime(fresh,old,900)
  assert.deepEqual(fresh,{zeit:900,beitraege:[{zeit:20},{zeit:900}]})
  const m={zeit:Date.UTC(2090,1)}
  assignTime(m,undefined,900)
  assert.equal(m.zeit,900)
})

test('Image metadata is removed and orientation is preserved',async()=>{
  const image=await sharp({create:{width:10,height:20,channels:3,background:'red'}})
    .withMetadata({orientation:6}).jpeg().toBuffer()
  const m=await sharp(await purge(image,'image/jpeg')).metadata()
  assert.deepEqual([m.width,m.height,m.exif,m.iptc,m.xmp],[20,10,undefined,undefined,undefined])
})

test('A PNG with gradients stays small and pixel-identical after cleanup',async()=>{
  const raw={width:512,height:512,channels:3}
  const pixel=Buffer.alloc(raw.width*raw.height*3)
  for (let i=0;i<pixel.length;i+=3) {
    pixel[i]=i/3
    pixel[i+1]=Math.floor(i/3/raw.width)
    pixel[i+2]=pixel[i]+pixel[i+1]
  }
  const image=await sharp(pixel,{raw}).png({adaptiveFiltering:true}).toBuffer()
  const clean=await purge(image,'image/png')
  assert.ok(clean.length<=image.length*1.1)
  assert.deepEqual(await sharp(clean).raw().toBuffer(),pixel)
})
