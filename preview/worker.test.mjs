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
