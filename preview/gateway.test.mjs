import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {createServer, request} from 'node:http'
import {createHash, randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {createGateway} from './gateway.mjs'

const host='dev.mitte.de', origin='https://'+host
const code=randomUUID()
const hash=createHash('sha256').update(code).digest('hex')

async function fixture(t) {
  const calls=[]
  const upstream=createServer((req,res)=>{
    calls.push({path:req.url,headers:req.headers})
    if (req.url==='/anmelden') res.writeHead(303,{'Set-Cookie':'mitte-anmeldung=first; HttpOnly; Path=/'})
    if (req.url==='/zweiter-faktor') {
      assert.equal(req.headers.cookie,'mitte-anmeldung=first')
      res.writeHead(303,{'Set-Cookie':'mitte-sitzung=second; HttpOnly; SameSite=Lax; Path=/'})
    }
    res.end('Bereit')
  })
  const port=async server=>{
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>server.close())
    return server.address().port
  }
  const proxy=await port(createGateway(hash,'preview.onrender.com',await port(upstream)))
  const send=(path,headers={},body)=>new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:proxy,path,headers:{host,...headers},method:body?'POST':'GET'},res=>{
      res.resume()
      res.on('end',()=>resolve({status:res.statusCode,...res.headers}))
    })
    req.on('error',reject)
    req.end(body)
  })
  const login=(password,account='kim')=>send('/__preview/login',{origin,'content-type':'application/x-www-form-urlencoded'},new URLSearchParams({code:password,account}).toString())
  return {calls,send,login}
}

test('A missing key cannot expose the test environment',()=>{
  assert.throws(()=>createGateway(''))
  assert.throws(()=>createGateway(undefined))
})
test('Keep the fixture private before sign-in and check the origin before proxying',async t=>{
  const {calls,send,login}=await fixture(t)
  assert.equal((await send('/')).status,200)
  assert.equal((await send('/',{host:'mitte.de'})).status,403)
  assert.equal((await send('/api/stand')).status,401)
  assert.equal((await send('/os/home')).location,'/')
  assert.equal((await send('/__preview/login',{origin:'https://mitte.de'},'code='+code)).status,403)
  assert.equal((await login('wrong')).status,403)
  assert.equal((await login(code,'anonymous')).status,403)
  assert.equal(calls.length,0)
  assert.equal((await send('/healthz')).status,200)
})
test('Isolate cookies, prevent cross-site writes and disable downloads and external APIs',async t=>{
  const {calls,send,login}=await fixture(t)
  const result=await login(code)
  assert.equal(result.location,'/os/home')
  const cookies=result['set-cookie']
  for (const token of cookies) {
    assert.match(token,/^__Host-/)
    assert.match(token,/HttpOnly/)
    assert.match(token,/Secure/)
    assert.ok(!token.includes(code))
  }
  const cookie=cookies.map(token=>token.split(';')[0]).join('; ')+'; external=private'
  for (const path of ['/os/download/stand','/api/v1/auth/token','/mcp','/anmelden']) {
    assert.equal((await send(path,{cookie,origin},'x')).status,404)
  }
  assert.equal((await send('/api/stand',{cookie},'x')).status,403)
  assert.equal((await send('/api/stand',{cookie,origin:'https://mitte.de'},'x')).status,403)
  assert.equal((await send('/api/stand',{cookie,origin,authorization:'private'},'x')).status,200)
  assert.equal(calls.length,3)
  assert.equal(calls[2].headers.cookie,'mitte-sitzung=second')
  assert.equal(calls[2].headers.authorization,undefined)
  assert.match(calls[2].headers.origin,/^http:\/\/127\.0\.0\.1:/)
  const out=await send('/abmelden',{cookie,origin},'x')
  assert.ok(out['set-cookie'].every(value=>value.includes('Max-Age=0')))
})
