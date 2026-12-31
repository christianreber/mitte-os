import test from 'node:test'
import assert from 'node:assert/strict'
import {githubQuery,prAddress} from '../apps/api/github.mjs'
import {prInterval,prKarma} from '../apps/staging/karma.mjs'

const address='https://github.com/beispiel/kalender/pull/7'
const answer=(status,value,headers)=>new Response(JSON.stringify(value),{status,headers})

test('Every spelling of a pull request results in the same address',()=>{
  for (const value of [address,address+'/',address+'/files?w=1#x','https://GitHub.com/Beispiel/Kalender/pull/7']) assert.equal(prAddress(value),address)
  for (const value of [null,'x','http://github.com/a/b/pull/7','https://github.com.example.org/a/b/pull/7','https://github.com/a/b/issues/7',
    'https://github.com/a/b/pull/0','https://github.com/a/b/pull/7x','https://github.com:8443/a/b/pull/7','https://gitlab.com/a/b/pull/7']) assert.equal(prAddress(value),null,value)
})

test('The bonus grows with the votes and ends at 20',()=>{
  assert.deepEqual([0,1,5,10,11,500].map(n=>prKarma(n).points),[10,12,20,30,30,30])
  assert.deepEqual(prKarma(),{base:10,bonus:0,points:10})
})

test('The service queries old pull requests less often and not at all after 90 days',()=>{
  const day=24*60*60*1000
  assert.deepEqual([0,day,14*day,90*day].map(prInterval),[600000,3600000,day,null])
})

test('GitHub names open, closed and merged. The key only goes to GitHub',async()=>{
  const requests=[]
  const query=(value,env)=>githubQuery(env,{request:async(url,o)=>{ requests.push([url,o.headers.Authorization]); return answer(200,value) }})(address)
  assert.equal(await query({state:'open',merged:false}),'offen')
  assert.equal(await query({state:'closed',merged:false}),'geschlossen')
  assert.equal(await query({state:'closed',merged:true},{GITHUB_TOKEN:' geheim '}),'gemergt')
  assert.deepEqual(requests.slice(1),[['https://api.github.com/repos/beispiel/kalender/pulls/7',undefined],['https://api.github.com/repos/beispiel/kalender/pulls/7','Bearer geheim']])
})

test('Errors never count as a merge. Only an exhausted quota demands a pause',async()=>{
  const failure=async request=>{
    const e=await githubQuery({GITHUB_TOKEN:'geheim'},{request})(address).then(()=>assert.fail('Error expected'),e=>e)
    assert.equal(e.name,'GithubError')
    assert.ok(!String(e.stack).includes('geheim'))
    return [e.status,e.wait]
  }
  assert.deepEqual(await failure(async()=>{ throw new Error('geheim') }),[0,undefined])
  assert.deepEqual(await failure(async()=>answer(200,{state:'closed'})),[200,undefined])
  assert.deepEqual(await failure(async()=>answer(404,{})),[404,undefined])
  assert.deepEqual(await failure(async()=>answer(403,{})),[403,undefined])
  assert.deepEqual(await failure(async()=>answer(429,{},{'retry-after':'120'})),[429,120])
  const [status,wait]=await failure(async()=>answer(403,{},{'x-ratelimit-remaining':'0','x-ratelimit-reset':String(Math.floor(Date.now()/1000)+600)}))
  assert.equal(status,403)
  assert.ok(wait>590 && wait<=600)
})
