import test from 'node:test'
import assert from 'node:assert/strict'
import {githubAbfrage,prAdresse} from '../apps/api/github.mjs'
import {prAbstand,prKarma} from '../apps/staging/karma.mjs'

const adresse='https://github.com/beispiel/kalender/pull/7'
const antwort=(status,wert,kopf)=>new Response(JSON.stringify(wert),{status,headers:kopf})

test('Jede Schreibweise eines Pull Requests ergibt dieselbe Adresse',()=>{
  for (const wert of [adresse,adresse+'/',adresse+'/files?w=1#x','https://GitHub.com/Beispiel/Kalender/pull/7']) assert.equal(prAdresse(wert),adresse)
  for (const wert of [null,'x','http://github.com/a/b/pull/7','https://github.com.example.org/a/b/pull/7','https://github.com/a/b/issues/7',
    'https://github.com/a/b/pull/0','https://github.com/a/b/pull/7x','https://github.com:8443/a/b/pull/7','https://gitlab.com/a/b/pull/7']) assert.equal(prAdresse(wert),null,wert)
})

test('Der Bonus wächst mit den Stimmen und endet bei 20',()=>{
  assert.deepEqual([0,1,5,10,11,500].map(n=>prKarma(n).punkte),[10,12,20,30,30,30])
  assert.deepEqual(prKarma(),{grund:10,bonus:0,punkte:10})
})

test('Alte Pull Requests fragt der Dienst seltener und nach 90 Tagen nicht mehr ab',()=>{
  const tag=24*60*60*1000
  assert.deepEqual([0,tag,14*tag,90*tag].map(prAbstand),[600000,3600000,tag,null])
})

test('GitHub nennt offen, geschlossen und gemergt. Der Schlüssel geht nur an GitHub',async()=>{
  const anfragen=[]
  const abfragen=(wert,env)=>githubAbfrage(env,{abruf:async(url,o)=>{ anfragen.push([url,o.headers.Authorization]); return antwort(200,wert) }})(adresse)
  assert.equal(await abfragen({state:'open',merged:false}),'offen')
  assert.equal(await abfragen({state:'closed',merged:false}),'geschlossen')
  assert.equal(await abfragen({state:'closed',merged:true},{GITHUB_TOKEN:' geheim '}),'gemergt')
  assert.deepEqual(anfragen.slice(1),[['https://api.github.com/repos/beispiel/kalender/pulls/7',undefined],['https://api.github.com/repos/beispiel/kalender/pulls/7','Bearer geheim']])
})

test('Fehler gelten nie als Merge. Nur ein erschöpftes Kontingent verlangt eine Pause',async()=>{
  const fehler=async abruf=>{
    const e=await githubAbfrage({GITHUB_TOKEN:'geheim'},{abruf})(adresse).then(()=>assert.fail('Fehler erwartet'),e=>e)
    assert.equal(e.name,'GithubFehler')
    assert.ok(!String(e.stack).includes('geheim'))
    return [e.status,e.warten]
  }
  assert.deepEqual(await fehler(async()=>{ throw new Error('geheim') }),[0,undefined])
  assert.deepEqual(await fehler(async()=>antwort(200,{state:'closed'})),[200,undefined])
  assert.deepEqual(await fehler(async()=>antwort(404,{})),[404,undefined])
  assert.deepEqual(await fehler(async()=>antwort(403,{})),[403,undefined])
  assert.deepEqual(await fehler(async()=>antwort(429,{},{'retry-after':'120'})),[429,120])
  const [status,warten]=await fehler(async()=>antwort(403,{},{'x-ratelimit-remaining':'0','x-ratelimit-reset':String(Math.floor(Date.now()/1000)+600)}))
  assert.equal(status,403)
  assert.ok(warten>590 && warten<=600)
})
