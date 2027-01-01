import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import worker from '../apps/staging/redirect.mjs'

const contract=JSON.parse(readFileSync(new URL('../docs/api/ios-v1.yaml',import.meta.url),'utf8'))
const id='11111111-2222-4333-8444-555555555555'
test('The mobile API contract specifies unique operations, access rules and valid references',()=>{
  assert.deepEqual(contract.servers,[{url:'https://mitte.de/api/v1'}])
  assert.deepEqual(contract.security,[{Sitzung:[]}])
  const identifiers=new Set()
  for (const [route,methods] of Object.entries(contract.paths)) {
    for (const [method,operation] of Object.entries(methods)) {
      assert.match(method+' '+route,/^(get|post|put) \/[a-z0-9/{}-]+$/)
      assert.ok(operation.operationId)
      assert(!identifiers.has(operation.operationId))
      identifiers.add(operation.operationId)
      assert.equal(!!operation.requestBody,method!=='get')
      assert.equal(operation.security?.length===0,['/app-config/ios','/auth/token','/auth/revoke'].includes(route))
      const has=name=>operation.parameters.some(p=>p.$ref==='#/components/parameters/'+name)
      assert.equal(has('Build'),!['/app-config/ios','/auth/revoke'].includes(route))
      assert.equal(has('Vorgang'),method!=='get' && /^\/(tasks|messages|discussions)/.test(route))
      assert(operation.responses.default)
    }
  }
  for (const [ref] of JSON.stringify(contract).matchAll(/#\/components\/\w+\/\w+/g)) {
    assert(ref.split('/').slice(1).reduce((o,k)=>o[k],contract),ref)
  }
})

test('All iPhone operations pass through the local worker without browser cookies',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async (url,{headers,method})=>{
    calls.push({pfad:new URL(url).pathname,method,headers})
    return new Response(null,{status:204,headers:{'Set-Cookie':'Test=1'}})
  })
  for (const [template,methods] of Object.entries(contract.paths)) {
    const path='/api/v1'+template.replace('{id}',template.startsWith('/media/')?'0123456789abcdef':id)
    const url='https://staging.mitte.de'+path
    for (const requestMethod of Object.keys(methods)) {
      const method=requestMethod.toUpperCase()
      const headers={'X-Mitte-Build':'120',Authorization:'Bearer Test','Idempotency-Key':id,
        Cookie:'__Host-mitte-test-sitzung='+'a'.repeat(64),'X-Mitte-Profil':'Test'}
      const reply=await worker.fetch(new Request(url,{method,headers}))
      assert.equal(reply.status,204,method+' '+path)
      assert.equal(reply.headers.get('Cache-Control'),'private, no-store')
      assert.equal(reply.headers.get('Set-Cookie'),null)
      const next=calls.pop()
      assert.equal(next.pfad,path)
      assert.equal(next.method,method)
      for (const key of ['Authorization','X-Mitte-Build','Idempotency-Key']) assert.equal(next.headers.get(key),headers[key])
      for (const key of ['Cookie','X-Mitte-Profil']) assert.equal(next.headers.get(key),null)
    }
    assert.equal((await worker.fetch(new Request(url,{method:'DELETE'}))).status,404)
    assert.equal(calls.length,0)
  }
})
