import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {createServer, request} from 'node:http'
import {createHash, randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {createGateway} from './gateway.mjs'

const host='dev.mitte.de', origin='https://'+host
const code=randomUUID()
const hash=createHash('sha256').update(code).digest('hex')

async function fixture(t,sso) {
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
  const proxy=await port(createGateway(hash,'preview.onrender.com',await port(upstream),sso))
  const send=(path,headers={},body)=>new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:proxy,path,headers:{host,...headers},method:body?'POST':'GET'},res=>{
      let html=''
      res.on('data',chunk=>{html+=chunk})
      res.on('end',()=>resolve({status:res.statusCode,...res.headers,html}))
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

test('The gateway binds each grant to one dev session and immediately revokes it on logout',async t=>{
  const {send,login}=await fixture(t)
  const open=async()=> (await login(code))['set-cookie'].map(c=>c.split(';')[0]).join('; ')
  const cookie=await open()
  assert.notEqual(await open(),cookie)
  assert.equal((await send('/api/stand',{cookie:cookie.replace('second','changed')})).status,401)
  assert.equal((await send('/api/stand',{cookie})).status,200)
  await send('/abmelden',{cookie,origin},'x')
  assert.equal((await send('/api/stand',{cookie})).status,401)
})

test('Dev invites are required once and cannot authorize an arbitrary external redirect',async t=>{
  let verified,created=false
  const {send,calls}=await fixture(t,{
    begin(next){return {state:'first',challenge:next}},
    async finish(state,proof){
      return state==='first' && proof==='verified'?{subject:'example',next:'/os/projekte'}:null
    },
    invite(v){verified=v;return 'second'},
    activate(state){return state==='second'?verified:null},
    async account(subject,activate){
      assert.equal(subject,'example')
      if (activate) created=true
      return created?{mail:'private@example.org',password:randomUUID()}:null
    }
  })
  const post=(path,from,state,body)=>send('/__preview/'+path,{
    origin:from,cookie:'__Host-preview-state='+state,'content-type':'application/x-www-form-urlencoded'
  },body)
  const provider='https://mitte.de'
  assert.equal((await send('/os/projekte')).location,'/?next=%2Fos%2Fprojekte')
  const welcome=await send('/?next=https%3A%2F%2Fexample.org')
  assert.ok(welcome.html.includes('value="/os/home"'))
  assert.ok(!welcome.html.includes('example.org'))
  assert.equal((await post('finish',origin,'first','proof=verified')).status,403)
  assert.equal((await post('finish',provider,'other','proof=verified')).status,400)
  const activation=await post('finish',provider,'first','proof=verified')
  assert.equal(activation.status,200)
  assert.ok(activation.html.includes('Testprofil freischalten'))
  assert.equal((await post('activate',origin,'second','code=wrong')).status,403)
  assert.equal((await post('activate',origin,'unknown','code='+code)).status,400)
  assert.equal(calls.length,0)
  assert.equal((await post('activate',origin,'second','code='+code)).location,'/os/projekte')
  assert.equal((await post('finish',provider,'first','proof=verified')).location,'/os/projekte')
  assert.equal(calls.length,4)
})
