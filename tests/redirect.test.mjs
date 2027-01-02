import test from 'node:test'
import assert from 'node:assert/strict'
import redirect from '../apps/staging/redirect.mjs'

const testPage='https://staging.mitte.de'
const call=(url,options)=>redirect.fetch(new Request(url,options))

test('The forwarding keeps protection rules and removes the server identifier',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('Test',{headers:{
    'X-Render-Origin-Server':'Render','Rndr-Id':'Test','Strict-Transport-Security':'max-age=31536000'
  }}))
  const {headers}=await call(testPage+'/os/')
  assert.equal(headers.has('X-Render-Origin-Server'),false)
  assert.equal(headers.has('Rndr-Id'),false)
  assert.equal(headers.get('Strict-Transport-Security'),'max-age=31536000')
})

test('Only versioned program files stay in the browser and go to the service without a session',async t=>{
  const cache='private, max-age=31536000, immutable'
  const path='/os/storage.js?v='+'a'.repeat(20)
  const headers={'Cache-Control':cache}
  const visit=route=>call(testPage+route,{headers:{Cookie:'__Host-mitte-test-sitzung='+'b'.repeat(64)}})
  t.mock.method(globalThis,'fetch',async(url,request)=>{
    if (url.endsWith(path)) assert.equal(request.headers.has('Cookie'),false)
    return new Response('Inhalt',{headers})
  })
  assert.equal((await visit(path)).headers.get('Cache-Control'),cache)
  for (const route of ['/os/storage.js','/os/aufgaben','/api/stand','/api/bilder/123456789abced01?v='+'a'.repeat(20)]) {
    assert.match((await visit(route)).headers.get('Cache-Control'),/no-store/)
  }
  headers['Set-Cookie']='test=1'
  assert.match((await visit(path)).headers.get('Cache-Control'),/no-store/)
})

test('The Expo export stays in the browser and pages reveal the desktop apps to the service',async t=>{
  const agent='Mozilla/5.0 MITTE/0.2 Electron/42.0'
  const seen=[]
  t.mock.method(globalThis,'fetch',async(url,{headers})=>{
    seen.push([new URL(url).pathname,headers.get('User-Agent'),headers.has('Cookie')])
    return new Response('Inhalt',{headers:{'Cache-Control':url.includes('/start')?'private, no-store':'public, max-age=31536000, immutable'}})
  })
  const visit=path=>call(testPage+path,{headers:{'User-Agent':agent,Cookie:'__Host-mitte-test-sitzung='+'b'.repeat(64)}})
  for (const path of ['/os/_expo/static/js/web/entry-0123.js','/os/assets/geist.0123.woff2']) {
    assert.equal((await visit(path)).headers.get('Cache-Control'),'private, max-age=31536000, immutable')
  }
  assert.equal((await visit('/os/start')).headers.get('Cache-Control'),'private, no-store')
  assert.match((await visit('/api/stand')).headers.get('Cache-Control'),/no-store/)
  assert.deepEqual(seen,[['/os/_expo/static/js/web/entry-0123.js',null,false],['/os/assets/geist.0123.woff2',null,false],
    ['/os/start',agent,true],['/api/stand',null,true]])
})

test('Only the test site and its session reach the test service',async t=>{
  const session='__Host-mitte-test-sitzung='+'a'.repeat(64)
  const cookie='__Host-mitte-sitzung='+'b'.repeat(64)+'; '+session
  const next=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://mitte-os-test-4ghk.onrender.com/api/stand?seit=2')
    assert.equal(options.headers.get('Origin'),new URL(url).origin)
    assert.equal(options.headers.get('Cookie'),session)
    assert.equal(options.headers.get('X-Mitte-Profil'),'1')
    assert.equal(options.headers.get('Authorization'),null)
    assert.equal(await new Response(options.body).text(),'{}')
    return new Response('{}')
  })
  const write=origin=>({method:'PUT',body:'{}',headers:{cookie,origin,'X-Mitte-Profil':'1',authorization:'Test'}})
  assert.equal((await call('https://mitte.de/api/stand',write(testPage))).status,403)
  assert.equal((await call(testPage+'/api/stand',write('https://mitte.de'))).status,403)
  assert.equal(next.mock.callCount(),0)
  const r=await call(testPage+'/api/stand?seit=2',write(testPage))
  assert.equal(r.status,200)
  assert.match(r.headers.get('Cache-Control'),/no-store/)
})

test('The forwarding keeps sign-ins on staging and never falls back to the live site on errors',async t=>{
  const headers=new Headers({Location:'/anmelden'})
  headers.append('Set-Cookie','__Host-mitte-test-anmeldung=; Secure; Path=/; Max-Age=0')
  headers.append('Set-Cookie','__Host-mitte-test-sitzung=test; Secure; Path=/; HttpOnly')
  t.mock.method(globalThis,'fetch',async ()=>new Response(null,{status:303,headers}))
  const r=await call(testPage+'/os/')
  assert.equal(r.headers.get('Location'),'/anmelden')
  assert.equal(r.headers.getSetCookie().length,2)
  headers.set('Location','//mitte.de/anmelden')
  assert.equal((await call(testPage+'/os/')).status,503)
})

test('For the second factor, only the two test cookies reach the service',async t=>{
  const code='__Host-mitte-test-anmeldung='+'a'.repeat(64)
  const passkey='__Host-mitte-test-passkey='+'b'.repeat(64)
  const foreign='__Host-mitte-passkey='+'c'.repeat(64)
  t.mock.method(globalThis,'fetch',async (target,options)=>{
    assert.equal(options.headers.get('Cookie'),code+'; '+passkey)
    return new Response(null,{status:204})
  })
  const r=await call(testPage+'/zweiter-faktor',{method:'POST',headers:{
    Origin:testPage,Cookie:[code,passkey,foreign].join('; ')
  }})
  assert.equal(r.status,204)
})
test('Only MCP routes receive their own authorization, the browser session stays separate',async t=>{
  const data={Authorization:'Bearer Beispiel',Cookie:'__Host-mitte-test-sitzung='+'d'.repeat(64),Accept:'application/json, text/event-stream'}
  const next=t.mock.method(globalThis,'fetch',async(url,{headers})=>{
    if (url.endsWith('/oauth/freigabe')) {
      assert.equal(headers.get('Authorization'),null)
      assert.ok(headers.has('Cookie'))
      return new Response(null,{status:303,headers:{Location:'https://ki.example.org/antwort?iss='+encodeURIComponent(testPage)}})
    }
    assert.ok(!headers.has('Cookie'))
    assert.equal(headers.get('Authorization'),data.Authorization)
    assert.equal(headers.get('Accept'),data.Accept)
    return Response.json({})
  })
  for (const path of ['/mcp','/oauth/token','/oauth/register','/oauth/revoke']) {
    assert.equal((await call(testPage+path,{method:'POST',headers:data})).status,200)
    assert.equal((await call(testPage+path,{method:'POST',headers:{...data,Origin:'https://fremd.example.org'}})).status,403)
  }
  for (const path of ['/.well-known/oauth-authorization-server','/.well-known/oauth-protected-resource/mcp']) {
    assert.equal((await call(testPage+path,{headers:data})).status,200)
  }
  assert.equal((await call(testPage+'/oauth/freigabe',{method:'POST',headers:data})).status,403)
  assert.equal((await call(testPage+'/oauth/freigabe',{method:'POST',headers:{...data,Origin:testPage}})).status,303)
  assert.equal(next.mock.callCount(),7)
})

test('The forwarding on staging overwrites foreign values and keeps MCP separate',async t=>{
  const value='x'.repeat(48)
  t.mock.method(globalThis,'fetch',async(url,{headers})=>{
    assert.equal(headers.get('X-Mitte-Herkunft'),value)
    assert.equal(headers.get('X-Mitte-Besucher'),'192.0.2.3')
    assert.equal(headers.has('Cookie'),false)
    assert.equal(headers.get('Authorization'),'Bearer Beispiel')
    return new Response('OK')
  })
  const r=await redirect.fetch(new Request(testPage+'/mcp',{headers:{
    'CF-Connecting-IP':'192.0.2.3','X-Mitte-Besucher':'192.0.2.4','X-Mitte-Herkunft':'falsch',
    'Cookie':'__Host-mitte-test-sitzung='+'d'.repeat(64),Authorization:'Bearer Beispiel'
  }}),{MITTE_WEITERLEITUNG:value})
  assert.equal(r.status,200)
  assert.equal(r.headers.has('X-Mitte-Herkunft'),false)
})

test('The iPhone app receives only its own credentials and never sends cookies',async t=>{
  const origin=testPage
  const cookie='__Host-mitte-test-sitzung='+'d'.repeat(64)
  const header={Cookie:cookie,Authorization:'Bearer Beispiel','X-Mitte-Build':'120',
    'Idempotency-Key':'93dd7900-f971-4df3-8540-6a36cd3578b2','X-Mitte-Profil':'8','Mcp-Method':'tools/list'}
  const path='/api/v1/tasks/921c3aea-a346-4593-b222-b9acdc52b739/status'
  const next=t.mock.method(globalThis,'fetch',async(url,{headers})=>{
    if (url.endsWith('auth/authorize')) {
      assert.equal(headers.get('Cookie'),cookie)
      assert.equal(headers.get('Authorization'),null)
      assert.equal(headers.get('X-Mitte-Build'),null)
      return new Response(null,{status:303,headers:{Location:'/api/v1/auth/callback?code=beispiel'}})
    }
    for (const name of ['Authorization','X-Mitte-Build','Idempotency-Key']) assert.equal(headers.get(name),header[name])
    for (const name of ['Cookie','X-Mitte-Profil','Mcp-Method']) assert.equal(headers.get(name),null)
    return Response.json({code:'APP_UPDATE_REQUIRED'},{status:403,headers:{'Set-Cookie':'unzulässig=1'}})
  })
  const request=(route,method,headers=header)=>call(testPage+route,{method,headers})
  const reply=await request(path,'PUT')
  assert.equal(reply.status,403)
  assert.equal((await reply.json()).code,'APP_UPDATE_REQUIRED')
  assert.equal(reply.headers.get('Set-Cookie'),null)
  assert.match(reply.headers.get('Cache-Control'),/no-store/)
  await request('/api/v1/me','GET')
  await request('/api/v1/home/read','PUT')
  await request('/api/v1/auth/token','POST')
  const browser=await request('/api/v1/auth/authorize','POST',{...header,Origin:origin})
  assert.equal(browser.headers.get('Location'),'/api/v1/auth/callback?code=beispiel')
  assert.equal((await request(path,'PUT',{...header,Origin:'https://example.org'})).status,403)
  assert.equal((await request('/api/v1/auth/authorize','POST')).status,403)
  assert.equal((await request('/api/v1/stand','GET')).status,404)
  assert.equal((await request('/api/v1/me','PUT')).status,404)
  for (const name of ['Authorization','X-Mitte-Build','Content-Type','Idempotency-Key']) {
    const duplicate=new Headers(header)
    duplicate.set(name,header[name]||'application/json')
    duplicate.append(name,duplicate.get(name))
    assert.equal((await request(path,'PUT',duplicate)).status,400)
  }
  assert.equal(next.mock.callCount(),5)
})
