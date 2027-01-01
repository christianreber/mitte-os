import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {createServer, request} from 'node:http'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {createGateway} from './gateway.mjs'

const host='dev.mitte.de', origin='https://'+host
async function fixture(t,sso,configure) {
  const calls=[]
  const upstream=createServer((req,res)=>{
    calls.push({path:req.url,headers:req.headers})
    configure?.(req,res)
    if (req.url==='/os/expired') res.writeHead(303,{location:'/anmelden?weiter=%2Fos%2Fexpired'})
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
  const proxy=await port(createGateway(sso,'preview.onrender.com',await port(upstream)))
  const send=(path,headers={},body)=>new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:proxy,path,headers:{host,...headers},method:body?'POST':'GET'},res=>{
      let html=''
      res.on('data',chunk=>{html+=chunk})
      res.on('end',()=>resolve({status:res.statusCode,...res.headers,html}))
    })
    req.on('error',reject)
    req.end(body)
  })
  const finish=(state='local',from='https://mitte.de',body='proof=valid')=>send('/__preview/finish',{
    origin:from,cookie:'__Host-preview-state='+state,'content-type':'application/x-www-form-urlencoded'
  },body)
  return {calls,send,finish}
}

function provider() {
  let target
  return {
    begin(next){target=next;return {state:'local',challenge:randomUUID()}},
    async finish(state,proof){
      return state==='local' && proof==='valid'?{subject:'example',next:target}:null
    },
    async account(subject){
      assert.equal(subject,'example')
      return {mail:'private@example.org',password:randomUUID()}
    }
  }
}

test('Dev serves the public site and starts the official sign-in only on request',async t=>{
  assert.throws(()=>createGateway(),/Missing MITTE/)
  const {calls,send}=await fixture(t,provider())
  for (const path of ['/','/bibliothek/','/medien/zeichen.webp','/gestaltung.css','/datenschutz/',
    '/impressum/','/updates/','/registrieren','/teilnahme/','/api/bewerben','/os/apply.js','/api/sitzung']) {
    const site=await send(path,{cookie:'__Host-mitte-sitzung=foreign',authorization:'foreign'})
    assert.equal(site.status,200)
    assert.equal(site['set-cookie'],undefined)
    assert.equal(calls.at(-1).path,path)
    assert.equal(calls.at(-1).headers.cookie,undefined)
    assert.equal(calls.at(-1).headers.authorization,undefined)
  }
  for (const path of ['/worker.mjs','/api/bewerbungen','/api/bewerben/post','/api/stand','/mcp','/api/v1/auth/token']) {
    assert.equal((await send(path)).status,401)
  }
  assert.equal((await send('/api/bewerben/code',{origin},'x')).status,401)
  calls.length=0
  const page=await send('/anmelden')
  assert.match(page.html,/document.forms\[0\].submit/)
  assert.match(page['content-security-policy'],/script-src 'nonce-/)
  assert.equal(page.status,200)
  assert.match(page.html,/action="https:\/\/mitte.de\/os\/dev-login"/)
  assert.equal(page.html.match(/<form/g)?.length,1)
  assert.doesNotMatch(page.html,/Zugangscode|password|name="account"|Beispielkonto|name="code"/)
  assert.equal((await send('/healthz')).status,200)
  assert.equal((await send('/',{host:'mitte.de'})).status,403)
  assert.equal((await send('/',{host:'preview.onrender.com'})).status,403)
  assert.equal((await send('/api/stand')).status,401)
  assert.equal((await send('/os/projekte')).location,'/anmelden?weiter=%2Fos%2Fprojekte')
  for (const path of ['/__preview/login','/__preview/activate']) {
    assert.equal((await send(path,{origin},'account=kim&code=obsolete')).status,404)
  }
  assert.equal(calls.length,1)
})

test('Only a verified single MITTE proof creates a session on the requested dev page',async t=>{
  const {send,finish,calls}=await fixture(t,provider())
  assert.equal((await finish('local',origin)).status,403)
  assert.equal((await finish('wrong')).status,400)
  assert.equal((await finish('local',undefined,'proof=wrong')).status,400)
  assert.equal((await finish('local',undefined,'proof=valid&account=kim')).status,400)
  assert.equal(calls.length,0)
  await send('/anmelden?weiter=https%3A%2F%2Fexample.org')
  assert.equal((await finish()).location,'/os/')
  await send('/anmelden?weiter=%2Fos%2Fprojekte')
  const result=await finish()
  assert.equal(result.location,'/os/projekte')
  assert.equal(calls.length,4)
  for (const token of result['set-cookie']) {
    assert.match(token,/^__Host-preview/)
    assert.match(token,/HttpOnly/)
    assert.match(token,/Secure/)
    assert.doesNotMatch(token,/mitte-sitzung|second/)
  }
})

test('Dev grants are isolated, origin-checked and revoked immediately on logout',async t=>{
  const {calls,send,finish}=await fixture(t,provider())
  const open=async()=>{
    await send('/')
    return (await finish())['set-cookie'][0].split(';')[0]
  }
  const cookie=await open()
  assert.notEqual(await open(),cookie)
  for (const path of ['/os/download/stand','/api/v1/auth/token','/mcp','/anmelden']) {
    assert.equal((await send(path,{cookie,origin},'x')).status,404)
  }
  assert.equal((await send('/api/stand',{cookie},'x')).status,403)
  assert.equal((await send('/api/stand',{cookie,origin:'https://mitte.de'},'x')).status,403)
  assert.equal((await send('/api/stand',{cookie:cookie+'; __Host-mitte-sitzung=foreign',origin,authorization:'private'},'x')).status,200)
  assert.equal(calls.at(-1).headers.cookie,'mitte-sitzung=second')
  assert.equal(calls.at(-1).headers.authorization,undefined)
  assert.match(calls.at(-1).headers.origin,/^http:\/\/127\.0\.0\.1:/)
  const out=await send('/abmelden',{cookie,origin},'x')
  assert.ok(out['set-cookie'].every(value=>value.includes('Max-Age=0')))
  assert.equal((await send('/api/stand',{cookie})).status,401)
})

test('Dev uses the configured Expo routing on first sign-in and after old comparison links',async t=>{
  const {send,finish,calls}=await fixture(t,provider())
  await send('/anmelden')
  const result=await finish()
  assert.equal(result.location,'/os/')
  const cookie=result['set-cookie'][0].split(';')[0]
  const check=async path=>{
    const response=await send(path,{cookie,'x-mitte-web':'classic'})
    assert.equal(response.status,200)
    assert.equal(calls.at(-1).path,path)
    assert.equal(calls.at(-1).headers['x-mitte-web'],undefined)
  }
  await check('/os/')
  for (const [link,path] of [['/os/projects?ui=expo','/os/projects'],['/os/projekte?ui=web','/os/projekte']]) {
    assert.equal((await send(link)).location,path)
    assert.equal((await send(link,{cookie})).location,path)
    assert.equal((await send(path)).location,'/anmelden?weiter='+encodeURIComponent(path))
    await check(path)
    await check('/os/home')
  }
  await check('/os/projekt/neu?classic=1&aus=projekte')
})

test('A development link survives a new Dev login without carrying the old browser grant',async t=>{
  const session=randomUUID()
  const path='/os/entwicklung/'+session
  const login='/anmelden?weiter='+encodeURIComponent(path)
  const first=await fixture(t,provider())
  await first.send(login)
  const old=(await first.finish())['set-cookie'][0].split(';')[0]
  const {send,finish,calls}=await fixture(t,provider())
  assert.equal((await send(path,{cookie:old})).location,login)
  assert.equal((await send('/api/entwicklung/'+session,{cookie:old})).status,401)
  assert.equal(calls.length,0)

  await send(login)
  const result=await finish()
  assert.equal(result.location,path)
  const cookie=result['set-cookie'][0].split(';')[0]
  assert.notEqual(cookie,old)
  const api='/api/entwicklung/'+session+'?after=2'
  assert.equal((await send(api,{cookie,'x-mitte-profil':'3','x-development-actor':randomUUID(),authorization:'untrusted'})).status,200)
  assert.equal(calls.at(-1).path,api)
  assert.equal(calls.at(-1).headers['x-mitte-profil'],'3')
  assert.equal(calls.at(-1).headers['x-development-actor'],undefined)
  assert.equal(calls.at(-1).headers.authorization,undefined)
})

test('An expired upstream login cannot cause a sign-in redirect loop',async t=>{
  const {send,finish}=await fixture(t,provider())
  await send('/anmelden')
  const cookie=(await finish())['set-cookie'][0].split(';')[0]
  const next=await send('/os/expired',{cookie})
  assert.equal(next.status,303)
  assert.match((await send(next.location,{cookie})).html,/action="https:\/\/mitte.de\/os\/dev-login"/)
  assert.equal((await send('/api/stand',{cookie})).status,401)
})

test('Only fingerprinted Expo code can be cached privately after sign-in',async t=>{
  const code='/os/_expo/static/js/web/entry-'+'a'.repeat(32)+'.js'
  const css='/os/_expo/static/css/global-'+'b'.repeat(32)+'.css'
  const {send,finish}=await fixture(t,provider(),(req,res)=>{
    if (!req.url.startsWith('/os/') && req.url!=='/api/stand') return
    res.setHeader('Cache-Control','public, max-age=31536000, immutable')
    res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8')
    if (req.url.includes('cookie-')) res.setHeader('Set-Cookie','private=never')
    if (req.url.includes('missing-')) res.statusCode=404
    if (req.url.includes('html-')) res.setHeader('Content-Type','text/html')
  })
  assert.equal((await send(code))['cache-control'],'private, no-store')
  await send('/anmelden')
  const cookie=(await finish())['set-cookie'].find(value=>value.startsWith('__Host-preview=')).split(';')[0]
  for (const url of [code,css]) {
    const response=await send(url,{cookie})
    assert.equal(response.status,200)
    assert.equal(response['cache-control'],'private, max-age=31536000, immutable')
  }
  for (const url of ['/os/','/api/stand',code+'?x=1',code.replace('a'.repeat(32),'latest'),
    ...['cookie','missing','html'].map(name=>code.replace('entry',name))]) {
    assert.equal((await send(url,{cookie}))['cache-control'],'private, no-store',url)
  }
})
