import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { developmentGateway } from '../apps/staging/development.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'
import { testEnvironment } from './test-environment.mjs'

const path='/api/entwicklung'
const detail=path+'/'+randomUUID()
const token=randomBytes(32).toString('base64url')

test('The pilot is off by default and only accepts a dedicated loopback endpoint',()=>{
  assert.equal(developmentGateway(null,{}),null)
  const options={DEVELOPMENT_MANAGER_TOKEN:token}
  for (const origin of [undefined,'https://mitte.de','https://staging.mitte.de','http://127.0.0.1:1000@localhost',
    'http://127.0.0.1:4329/other','http://127.0.0.1:65536','http://127.0.0.1:0']) {
    assert.throws(()=>developmentGateway(null,{...options,DEVELOPMENT_MANAGER_URL:origin}),/Invalid/)
  }
  assert.throws(()=>developmentGateway(null,{DEVELOPMENT_MANAGER_URL:'http://127.0.0.1:4329'}),/Invalid/)
})

async function fixture(t,{preview=true,staging=false,enabled=true}={}) {
  const calls=[]
  const allowed=new Set()
  const manager=createServer(async(req,res)=>{
    let body=''
    for await (const part of req) body+=part
    calls.push({url:req.url,headers:req.headers,method:req.method,body})
    const granted=allowed.has(req.headers['x-development-actor'])
    res.writeHead(granted?200:403,{'Content-Type':'application/json','Set-Cookie':'untrusted=1'})
    res.end(JSON.stringify({allowed:granted}))
  })
  manager.listen(0,'127.0.0.1')
  await once(manager,'listening')
  t.after(()=>manager.close())
  const before={...process.env}
  let u
  try {
    if (enabled) {
      process.env.DEVELOPMENT_MANAGER_TOKEN=token
      process.env.DEVELOPMENT_MANAGER_URL='http://127.0.0.1:'+manager.address().port
    } else {
      delete process.env.DEVELOPMENT_MANAGER_URL
      delete process.env.DEVELOPMENT_MANAGER_TOKEN
    }
    u=await testEnvironment(t,0,false,staging,'127.0.0.1',undefined,undefined,true,preview)
  } finally {
    for (const key of ['DEVELOPMENT_MANAGER_TOKEN','DEVELOPMENT_MANAGER_URL']) {
      if (before[key]===undefined) delete process.env[key]
      else process.env[key]=before[key]
    }
  }
  async function signIn(name,consent=true) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org'
    const {rows:[{id}]}=await u.pool.query(`INSERT INTO mitte.konto(mail,name,uid,teilnahme)
      VALUES($1,$2,$3,$4) RETURNING id`,[mail,name,uid,consent?onSignIn({meinungen:revision}):null])
    u.konten.set(uid,uid)
    u.faktoren.add(uid)
    const b=u.browser()
    assert.equal((await b('/anmelden',{mail,passwort:uid})).status,303)
    const signed=await b('/zweiter-faktor',{code:'123456'})
    assert.equal(signed.status,303)
    const cookie=signed.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
    const send=(route=path,extra={},body,method=body?'POST':'GET')=>fetch(u.ort+route,{
      redirect:'manual',body,method,
      headers:{cookie,origin:u.ursprung,'x-mitte-profil':String(id),'content-type':'application/json',...extra}
    })
    return {send,uid,id}
  }
  return {calls,allowed,signIn,pool:u.pool}
}

test('Manager variables do not enable regular services, staging or a disabled preview',async t=>{
  for (const options of [{preview:false},{staging:true},{enabled:false}]) {
    const {calls,signIn}=await fixture(t,options)
    const {send}=await signIn('Kim')
    assert.equal((await send()).status,404)
    assert.equal((await send(path,{},'{}')).status,404)
    assert.equal((await (await send('/api/stand')).json()).profil.development,undefined)
    assert.equal(calls.length,0)
  }
})

test('Only the consented preview account can reach the manager under its assigned UID',async t=>{
  const {allowed,calls,signIn,pool}=await fixture(t)
  const kim=await signIn('Kim'),lea=await signIn('Lea'),tom=await signIn('Tom',false)
  allowed.add(kim.uid)
  allowed.add(tom.uid)
  const forged={authorization:'Bearer client','x-development-actor':kim.uid}
  assert.equal((await kim.send(path,{cookie:''})).status,401)
  assert.equal((await kim.send(path,{'x-mitte-profil':''})).status,401)
  assert.equal((await lea.send(detail,{'x-mitte-profil':String(kim.id)})).status,401)
  assert.equal((await tom.send(detail)).status,412)
  assert.equal((await tom.send(path,{},'{}')).status,412)
  assert.equal((await kim.send(path,{origin:'https://mitte.de'},'{}')).status,403)
  assert.equal((await kim.send(path,{origin:'https://staging.mitte.de'})).status,403)
  assert.equal((await kim.send(path,{'content-type':'text/plain'},'{}')).status,415)
  assert.equal((await kim.send(path,{},'{}','PUT')).status,405)
  assert.equal((await kim.send(path+'/access')).status,404)
  assert.equal((await kim.send(path+'?actor='+lea.uid)).status,400)
  assert.equal((await kim.send(detail+'?after=1&after=2')).status,400)
  assert.equal((await kim.send(path+'?image=mobile')).status,400)
  assert.equal((await kim.send(detail+'?image=unknown')).status,400)
  assert.equal((await kim.send(detail+'?image=mobile&after=0')).status,400)
  assert.equal((await kim.send(detail+'?image=desktop',{},'{}')).status,400)
  assert.equal((await kim.send(detail+'?image=desktop',{'x-mitte-profil':''})).status,401)
  assert.equal((await kim.send(path,{},'x'.repeat(65537))).status,413)
  assert.equal(calls.length,0)

  for (const device of ['mobile','desktop']) {
    const image=detail+'?image='+device
    const response=await kim.send(image)
    assert.equal(response.status,200)
    assert.match(response.headers.get('cache-control'),/no-store/)
    assert.equal(calls.at(-1).url,image)
    assert.equal(calls.at(-1).headers['x-development-actor'],kim.uid)
  }
  assert.equal((await lea.send(detail,forged)).status,403)
  assert.equal(calls.at(-1).headers['x-development-actor'],lea.uid)
  const body=JSON.stringify({operationId:randomUUID(),prompt:'Ausgangscommit anzeigen'})
  const result=await kim.send(path,forged,body)
  assert.equal(result.status,200)
  assert.equal(result.headers.get('set-cookie'),null)
  assert.match(result.headers.get('cache-control'),/no-store/)
  const call=calls.at(-1)
  assert.equal(call.method,'POST')
  assert.equal(call.body,body)
  assert.equal(call.headers.authorization,'Bearer '+token)
  assert.equal(call.headers['x-development-actor'],kim.uid)
  assert.equal(call.headers['x-mitte-profil'],undefined)
  assert.equal(call.headers.cookie,undefined)
  assert.equal((await kim.send(detail+'?after=2')).status,200)
  assert.equal(calls.at(-1).url,detail+'?after=2')
  assert.equal(calls.at(-1).method,'GET')

  allowed.delete(kim.uid)
  assert.equal((await kim.send(detail)).status,403)
  assert.equal((await kim.send(detail,{},body)).status,403)
  const count=calls.length
  await pool.query('UPDATE mitte.konto SET teilnahme=NULL WHERE id=$1',[kim.id])
  assert.equal((await kim.send(detail)).status,412)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[kim.id])
  assert.equal((await kim.send(detail)).status,401)
  assert.equal(calls.length,count)
})
