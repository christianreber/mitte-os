import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { once } from 'node:events'
import { service } from '../apps/staging/service.mjs'

test('The service checks the domain and the matching origin before sign-in',async t=>{
  const origin='https://betrieb.example.org'
  const previous='https://staging.example.org'
  const server=service({ursprung: origin})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  function requests(target,origin) {
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port:server.address().port,path:'/anmelden',method:'POST',
        headers:{Host:new URL(target).host,...(origin?{Origin:origin}:{})}},res=>{
        res.resume()
        resolve(res.statusCode)
      })
      req.on('error',reject)
      req.end()
    })
  }
  // Without a configured sign-in, a valid request is followed by the closed beta.
  assert.equal(await requests(origin,origin),503)
  assert.equal(await requests(previous,previous),403)
  assert.equal(await requests(origin,previous),403)
  assert.equal(await requests(previous,origin),403)
  assert.equal(await requests(origin),403)
  assert.equal(await requests('https://fremd.example.org',origin),403)
})
