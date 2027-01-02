import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { localService } from '../apps/api/service.mjs'
import { service } from '../apps/staging/service.mjs'
import { securityHeader, mailPreview } from '../apps/api/security-header.mjs'

test('Sign-in and workspace use the same protection rules',async t=>{
  for (const server of [localService(':memory:'),service({ursprung:'http://127.0.0.1'})]) {
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>server.close())
    for (const path of ['/anmelden','/os/','/api/stand','/api/einladung','/os/mitte.js']) {
      const {headers}=await fetch('http://127.0.0.1:'+server.address().port+path,{redirect:'manual'})
      assert.equal(headers.has('Strict-Transport-Security'),false)
      assert.equal(headers.get('Permissions-Policy'),'camera=(), microphone=(), geolocation=(), payment=()')
      assert.equal(headers.get('Cross-Origin-Opener-Policy'),'same-origin')
      assert.equal(headers.get('Cross-Origin-Resource-Policy'),'same-origin')
      assert.equal(headers.get('X-Frame-Options'),'DENY')
      const rules=headers.get('Content-Security-Policy')
      assert.match(rules,/frame-ancestors 'none'/)
      assert.match(rules,/style-src 'self'/)
      assert.doesNotMatch(rules,/unsafe-inline|youtube/)
    }
  }
})

test('The public film and the mail preview each get the matching approvals',()=>{
  const header=new Headers()
  const res={setHeader:(name,value)=>header.set(name,value)}
  securityHeader(res,'/',true)
  assert.equal(header.get('Strict-Transport-Security'),'max-age=31536000')
  assert.match(header.get('Content-Security-Policy'),/frame-src https:\/\/www\.youtube-nocookie\.com/)
  securityHeader(res,'/medien/mitte-os.png',true)
  assert.equal(header.get('Cross-Origin-Resource-Policy'),'cross-origin')
  securityHeader(res,'/api/bilder/1234567890123456',true)
  assert.equal(header.get('Cross-Origin-Resource-Policy'),'same-origin')
  assert.doesNotMatch(header.get('Content-Security-Policy'),/youtube|unsafe-inline/)
  mailPreview(res)
  assert.match(header.get('Content-Security-Policy'),/style-src 'self' 'unsafe-inline'; script-src 'none'/)
})
