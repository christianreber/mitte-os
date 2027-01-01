import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import worker from '../apps/staging/weiterleitung.mjs'

const vertrag=JSON.parse(readFileSync(new URL('../dokumentation/api/ios-v1.yaml',import.meta.url),'utf8'))
const id='11111111-2222-4333-8444-555555555555'

test('Der Mobilvertrag legt eindeutige Operationen, Zugriffsrechte und Pflichtparameter fest',()=>{
  assert.deepEqual(vertrag.servers,[{url:'https://mitte.de/api/v1'}])
  assert.deepEqual(vertrag.security,[{Sitzung:[]}])
  const kennungen=new Set()
  for (const [weg,methoden] of Object.entries(vertrag.paths)) {
    for (const [methode,operation] of Object.entries(methoden)) {
      assert.match(methode+' '+weg,/^(get|post|put) \/[a-z0-9/{}-]+$/)
      assert.ok(operation.operationId)
      assert(!kennungen.has(operation.operationId))
      kennungen.add(operation.operationId)
      assert.equal(!!operation.requestBody,methode!=='get')
      assert.equal(operation.security?.length===0,['/app-config/ios','/auth/token','/auth/revoke'].includes(weg))
      const hat=name=>operation.parameters.some(p=>p.$ref==='#/components/parameters/'+name)
      assert.equal(hat('Build'),!['/app-config/ios','/auth/revoke'].includes(weg))
      assert.equal(hat('Vorgang'),methode!=='get' && /^\/(tasks|messages|discussions)/.test(weg))
      assert(operation.responses.default)
    }
  }
  for (const [ref] of JSON.stringify(vertrag).matchAll(/#\/components\/\w+\/\w+/g)) {
    assert(ref.split('/').slice(1).reduce((o,k)=>o[k],vertrag),ref)
  }
})

test('Alle iPhone-Operationen passieren den lokalen Worker ohne Browser-Cookies',async t=>{
  const aufrufe=[]
  t.mock.method(globalThis,'fetch',async (url,{headers,method})=>{
    aufrufe.push({pfad:new URL(url).pathname,method,headers})
    return new Response(null,{status:204,headers:{'Set-Cookie':'Test=1'}})
  })
  for (const [vorlage,methoden] of Object.entries(vertrag.paths)) {
    const pfad='/api/v1'+vorlage.replace('{id}',vorlage.startsWith('/media/')?'0123456789abcdef':id)
    const url='https://staging.mitte.de'+pfad
    for (const methode of Object.keys(methoden)) {
      const method=methode.toUpperCase()
      const headers={'X-Mitte-Build':'120',Authorization:'Bearer Test','Idempotency-Key':id,
        Cookie:'__Host-mitte-test-sitzung='+'a'.repeat(64),'X-Mitte-Profil':'Test'}
      const antwort=await worker.fetch(new Request(url,{method,headers}))
      assert.equal(antwort.status,204,method+' '+pfad)
      assert.equal(antwort.headers.get('Cache-Control'),'private, no-store')
      assert.equal(antwort.headers.get('Set-Cookie'),null)
      const weiter=aufrufe.pop()
      assert.equal(weiter.pfad,pfad)
      assert.equal(weiter.method,method)
      for (const key of ['Authorization','X-Mitte-Build','Idempotency-Key']) assert.equal(weiter.headers.get(key),headers[key])
      for (const key of ['Cookie','X-Mitte-Profil']) assert.equal(weiter.headers.get(key),null)
    }
    assert.equal((await worker.fetch(new Request(url,{method:'DELETE'}))).status,404)
    assert.equal(aufrufe.length,0)
  }
})
