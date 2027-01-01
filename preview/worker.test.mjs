import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './worker.mjs'

test('Only the dev domain can write to the fixed isolated service',async t=>{
  const target='https://mitte-os-expo-vorschau.onrender.com'
  const site='https://dev.mitte.de'
  const seen=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,target+'/__preview/login')
    assert.equal(options.headers.get('origin'),target)
    assert.equal(options.headers.get('cookie'),'__Host-preview=ok')
    assert.equal(options.headers.get('authorization'),null)
    assert.equal(options.redirect,'manual')
    return new Response(null,{status:303,headers:{location:'/os/home'}})
  })
  const post=(host,origin)=>worker.fetch(new Request(host+'/__preview/login',{
    method:'POST', headers:{origin,cookie:'personal=1; __Host-preview=ok',authorization:'example'}
  }))
  assert.equal((await post('https://mitte.de','https://mitte.de')).status,404)
  assert.equal((await post(site,'https://mitte.de')).status,403)
  assert.equal((await post(site,'null')).status,403)
  assert.equal((await post(site,site)).status,303)
  assert.equal(seen.mock.callCount(),1)
})

test('Only the fixed production callback may submit a proof across origins',async t=>{
  const seen=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://mitte-os-expo-vorschau.onrender.com/__preview/finish')
    assert.equal(options.headers.get('Origin'),'https://mitte.de')
    assert.equal(options.headers.get('Cookie'),'__Host-preview-state=challenge')
    assert.equal(options.headers.get('X-Preview-Site'),'https://dev.mitte.de')
    return new Response(null,{status:303,headers:{location:'/os/projekte'}})
  })
  const post=(origin,path='/__preview/finish')=>worker.fetch(new Request('https://dev.mitte.de'+path,{
    method:'POST',headers:{origin,cookie:'__Host-preview-state=challenge; foreign=ignored'}
  }))
  for (const origin of ['null','https://dev.mitte.de','https://mitte.de.example.org']) {
    assert.equal((await post(origin)).status,403)
  }
  assert.equal((await post('https://mitte.de','/__preview/finish?next=x')).status,403)
  assert.equal((await post('https://mitte.de','/__preview/activate')).status,403)
  assert.equal((await post('https://mitte.de')).status,303)
  assert.equal(seen.mock.callCount(),1)
})
