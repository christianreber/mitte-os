import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {generateKeyPairSync,sign} from 'node:crypto'
import {appDownloads} from '../apps/api/app-download.mjs'
import {directory} from '../apps/desktop/update.cjs'
import {kanal as channel,liste as list} from '../apps/desktop/windows-beta.cjs'
import {localService} from '../apps/api/service.mjs'
import {service} from '../apps/staging/service.mjs'

const base='https://github.com/christianreber/mitte-os/releases/download/'
const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
const key=publicKey.export({format:'der',type:'spki'}).toString('base64')
const pkg={sha512:Buffer.alloc(64,7).toString('base64'),size:123}
function beta(nr) {
  const content=JSON.stringify({kanal: channel,version:'1.2.'+nr,mitteVersion:'1.2.0.'+nr,beta:nr,x64:pkg,arm64:pkg})
  return JSON.stringify({inhalt: content,signatur:sign('sha256',Buffer.from(content),privateKey).toString('base64')})
}
function approval(chip,nr) {
  const releaseName='1.2.0.'+nr
  const path=base+'windows-v'+releaseName+'/Mitte-'+releaseName+'-'+chip+'.exe'
  return JSON.stringify({version:'1.2.'+nr,releaseName,path,files:[{url:path,...pkg}],sha512:pkg.sha512})
}

async function start(t,read) {
  const download=appDownloads(read,key)
  const server=createServer((req,res)=>download(req.url,req.method,res))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  return (target,method='GET')=>fetch('http://127.0.0.1:'+server.address().port+'/os/download/'+target,{method,redirect:'manual'})
}

test('The same four links follow the update lists and switch together to the signed Windows installer',async t=>{
  let nr,requests=0,time=0
  t.mock.method(Date,'now',()=>time)
  const load=await start(t,url=>{
    requests++
    if (url===list) return beta(nr)
    for (const chip of ['arm64','x64']) {
      if (url===base+'mac-aktuell/mitte-mac-'+chip+'.json') {
        return JSON.stringify(directory('1.2.'+nr,chip,'a'.repeat(64),100,'1.2.0.'+nr))
      }
      if (url===base+'windows-aktuell/windows-'+chip+'.yml') return nr<4?null:approval(chip,nr)
    }
    throw new Error('Unbekannte Quelle')
  })
  for (nr=2;nr<=5;nr++) {
    time+=31000
    const version='1.2.0.'+nr
    const state=await Promise.all([load('stand'),load('stand')])
    for (const r of state) assert.deepEqual(await r.json(),{mac:version,windows:{version,beta:nr<4}})
    for (const chip of ['arm64','x64']) {
      const mac=await load('mac-'+chip)
      assert.match(mac.headers.get('cache-control'),/no-store/)
      const pc=await load('windows-'+chip)
      const target=base+'windows-v'+version+(nr<4?'-beta.'+nr:'')+'/Mitte-'+version+'-'+chip+'.exe'
      assert.ok((await pc.text()).includes('content="0;url='+target+'"'))
      assert.ok((await mac.text()).includes('content="0;url='+base+'mac-v'+version+'/Mitte-'+version+'-'+chip+'.dmg"'))
    }
    const launcher=await load('windows')
    if (nr<4) assert.equal(launcher.status,404)
    else assert.ok((await launcher.text()).includes(base+'windows-v'+version+'/Mitte-Installieren.exe'))
  }
  assert.equal(requests,18,'Gleichzeitige und wiederholte Abrufe verwenden dieselben Listen')
  nr=2
  time+=31000
  assert.equal((await load('windows-x64')).status,503,'Kein Rückfall in eine Beta bei fehlendem Freigabekanal')
})

test('Incomplete, foreign and tampered targets are rejected. The Mac stays available independently.',async t=>{
  for (const error of ['Signatur','Fehlende Liste','Widerspruch','Fremdes Ziel','Netzfehler']) {
    const load=await start(t,url=>{
      if (url===list) return beta(2).replace('1.2.0.2','1.2.0.9')
      if (url.includes('/mac-aktuell/')) return JSON.stringify(directory('1.2.3','arm64','a'.repeat(64),1))
      if (error==='Netzfehler') throw new Error('Unterbrochen')
      if (error==='Signatur') return null
      if (url.endsWith('x64.yml')) return approval('x64',3)
      if (error==='Fehlende Liste') return null
      if (error==='Widerspruch') return approval('arm64',4)
      return approval('arm64',3).replaceAll(base,'https://fremd.example.org/')
    })
    for (const target of ['windows-x64','windows-arm64','mac-x64']) {
      const r=await load(target)
      assert.equal(r.status,503,error)
      assert.doesNotMatch(await r.text(),/refresh|https:|Signatur|Unterbrochen/)
    }
    assert.equal((await load('mac-arm64','HEAD')).status,200)
  }
})

test('After an interrupted connection, the download can start again',async t=>{
  let time=0
  t.mock.method(Date,'now',()=>time)
  const load=await start(t,()=>{
    if (!time) throw new Error('Unterbrochen')
    return JSON.stringify(directory('2.3.4','x64','a'.repeat(64),100))
  })
  const r=await load('mac-x64')
  assert.equal(r.status,503)
  assert.ok((await r.text()).includes('href="/os/download/mac-x64"'))
  time=3100
  assert.ok((await (await load('mac-x64')).text()).includes('Mitte-2.3.4-x64.dmg'))
})

test('Unknown links and write attempts trigger no request',async t=>{
  let requests=0
  const load=await start(t,()=>requests++)
  for (const route of ['mac','windows-ia32','mac-arm64.zip','windows-x64/extra','mac-%22']) {
    assert.equal((await load(route)).status,404)
  }
  assert.equal((await load('mac-x64','POST')).status,405)
  assert.equal(requests,0)
})

test('Public download without a session passes no cookies or requested targets on to GitHub',async t=>{
  const call=globalThis.fetch
  let source
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    source=url.split('?')[0]
    assert.equal(options.headers,undefined)
    return Response.json(directory('1.2.3','x64','a'.repeat(64),1))
  })
  for (const server of [localService(':memory:'),service({ursprung:'http://127.0.0.1:12345',testbetrieb:true})]) {
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>server.close())
    source=null
    const r=await call('http://127.0.0.1:'+server.address().port+'/os/download/mac-x64?ziel=https://fremd.example.org',
      {headers:{Cookie:'probe=x'}})
    assert.equal(source,base+'mac-aktuell/mitte-mac-x64.json')
    assert.equal(r.status,200)
    assert.equal(r.headers.get('set-cookie'),null)
    assert.doesNotMatch(await r.text(),/fremd|probe=x/)
  }
})
