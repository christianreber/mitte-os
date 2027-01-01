import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash, generateKeyPairSync, randomBytes, sign} from 'node:crypto'
import worker from './identity-worker.mjs'
import {identity} from './identity.mjs'

const live='https://mitte.de'
const dev='https://dev.mitte.de'
const path='/os/dev-login'
const session='__Host-mitte-sitzung='+randomBytes(32).toString('hex')
const member={id:876543210,mail:'sample@example.org',name:'Sample Person',verwaltung:true}
const token=()=>randomBytes(32).toString('base64url')
const digest=value=>createHash('sha256').update(value).digest('base64url')
const keys=()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  return {
    publicKey:publicKey.export({type:'spki',format:'der'}).toString('base64url'),
    signingKey:privateKey.export({type:'pkcs8',format:'der'}).toString('base64url'),
    issue(claim) {
      const data=Buffer.from(JSON.stringify(claim))
      const signature=sign('sha256',data,{key:privateKey,dsaEncoding:'ieee-p1363'})
      return data.toString('base64url')+'.'+signature.toString('base64url')
    }
  }
}

async function fixture() {
  const signer=keys(),calls=[]
  const env={
    SUBJECT_KEY:token(), SIGNING_KEY:signer.signingKey,
    MITTE:{async fetch(request) {
      calls.push(request)
      return Response.json(member)
    }}
  }
  let now=Date.now()
  const login=await identity(signer.publicKey,()=>now)
  const post=(challenge,cookie=session,headers={},url=live+path)=>worker.fetch(new Request(url,{
    method:'POST',headers:{origin:dev,cookie,...headers},body:new URLSearchParams({challenge})
  }),env)
  const get=cookie=>worker.fetch(new Request(live+path,{headers:{cookie}}),env)
  return {login,env,post,get,calls,signer,advance:ms=>{now+=ms}}
}

async function extract(response) {
  assert.equal(response.status,200)
  assert.match(response.headers.get('Cache-Control'),/no-store/)
  assert.match(response.headers.get('Content-Security-Policy'),/form-action https:\/\/dev\.mitte\.de/)
  assert.equal(response.headers.get('Referrer-Policy'),'strict-origin')
  assert.equal(response.headers.get('Location'),null)
  const page=await response.text()
  assert.ok(page.includes('action="'+dev+'/__preview/finish"'))
  const proof=page.match(/name="proof" value="([\w-]+\.[\w-]+)"/)?.[1]
  assert.ok(proof)
  const data=Buffer.from(proof.split('.')[0],'base64url').toString('utf8')
  const claim=JSON.parse(data)
  assert.deepEqual(Object.keys(claim).sort(),['aud','challenge','exp','iat','iss','sub'])
  assert.equal(claim.iss,live)
  assert.equal(claim.aud,dev)
  assert.equal(claim.exp-claim.iat,60)
  assert.match(claim.sub,/^[\w-]{43}$/)
  for (const value of [member.mail,member.name,String(member.id),session.split('=')[1]]) {
    assert.ok(!data.includes(value) && !page.includes(value))
  }
  return {proof,claim}
}

test('Only the live session cookie reaches the bound read-only session endpoint',async()=>{
  const {login,post,calls}=await fixture()
  const {state,challenge}=login.begin('/os/tasks')
  assert.equal(challenge,digest(state))
  const other='__Host-mitte-passkey='+randomBytes(32).toString('hex')
  const result=await post(challenge,other+'; '+session+'; __Host-preview=private',{
    Authorization:'Bearer unrelated', 'CF-Connecting-IP':'192.0.2.1','X-Mitte-Profil':'999'
  })
  const {proof,claim}=await extract(result)
  assert.equal(calls.length,1)
  const [request]=calls
  assert.equal(request.method,'GET')
  assert.equal(request.url,live+'/api/sitzung')
  assert.equal(request.redirect,'manual')
  assert.equal(request.body,null)
  assert.equal(request.headers.get('Cookie'),session)
  assert.equal(request.headers.get('Authorization'),null)
  assert.equal(request.headers.get('X-Mitte-Profil'),null)
  assert.equal(claim.challenge,challenge)
  assert.equal(await login.activate(state),null)
  assert.deepEqual(await login.finish(state,proof),{subject:claim.sub,next:'/os/tasks'})
  assert.equal(await login.finish(state,proof),null)
})

test('Sign-in returns through the fixed path with a short-lived production-only cookie',async()=>{
  const {login,post,get,calls}=await fixture()
  const {challenge,state}=login.begin('/os/home')
  const start=await post(challenge,'not-'+session+'; __Host-mitte-sitzung=invalid')
  assert.equal(calls.length,0)
  assert.equal(start.status,303)
  assert.equal(start.headers.get('Location'),'/anmelden?weiter='+encodeURIComponent(path))
  const pending=start.headers.get('Set-Cookie')
  assert.ok(pending.startsWith('__Host-dev-login='+challenge+';'))
  assert.doesNotMatch(pending,/Domain=/i)
  for (const flag of ['Secure','HttpOnly','Path=/','Max-Age=600','SameSite=Lax']) assert.ok(pending.includes(flag))
  const cookie=pending.split(';')[0]
  assert.equal((await get(session)).status,400)
  assert.equal((await get(cookie)).status,401)
  const returned=await get(cookie+'; '+session)
  assert.match(returned.headers.get('Set-Cookie'),/^__Host-dev-login=; Max-Age=0/)
  const {proof,claim}=await extract(returned)
  assert.equal(calls.length,1)
  assert.equal(calls[0].headers.get('Cookie'),session)
  assert.deepEqual(await login.finish(state,proof),{subject:claim.sub,next:'/os/home'})
})

test('Foreign origins, similar paths, wrong methods and malformed forms never reach the binding',async()=>{
  const {post,calls,env}=await fixture()
  const challenge=token()
  for (const origin of [live,'https://dev.mitte.de.example.org','http://dev.mitte.de','null','']) {
    assert.equal((await post(challenge,session,{origin})).status,403)
  }
  for (const url of [dev+path,live+path+'/',live+path+'?next=/os/',live+'/os/','http://mitte.de'+path]) {
    assert.equal((await post(challenge,session,{},url)).status,404)
  }
  assert.equal((await worker.fetch(new Request(live+path,{method:'PUT'}),env)).status,405)
  assert.equal((await worker.fetch(new Request(live+path,{method:'POST',body:new URLSearchParams({challenge})}),env)).status,403)
  assert.equal((await post(challenge,session,{'Content-Type':'text/plain'})).status,415)
  assert.equal((await post(challenge,session,{'Content-Length':'129'})).status,413)
  assert.equal((await post('x'.repeat(180))).status,413)
  for (const invalid of ['','bad',challenge+'x','.'.repeat(43)]) assert.equal((await post(invalid)).status,400)
  const duplicate=new URLSearchParams({challenge})
  duplicate.append('challenge',token())
  assert.equal((await worker.fetch(new Request(live+path,{method:'POST',headers:{origin:dev,cookie:session},body:duplicate}),env)).status,400)
  assert.equal(calls.length,0)
})

test('An absent or invalid production session never issues an assertion',async()=>{
  const {env,post}=await fixture()
  const challenge=token()
  env.MITTE.fetch=async()=>Response.json({id:0})
  assert.equal((await post(challenge)).status,303)
  for (const fetch of [
    async()=>Response.redirect(live+'/anmelden'),
    async()=>new Response('unavailable',{status:503}),
    async()=>new Response(JSON.stringify(member)),
    async()=>Response.json({id:-1}),
    async()=>Response.json({id:'1'}),
    async()=>{ throw new Error('test outage') }
  ]) {
    env.MITTE.fetch=fetch
    const response=await post(challenge)
    assert.equal(response.status,503)
    assert.doesNotMatch(await response.text(),/name="proof"|test outage/)
  }
})

test('Each browser must present its own challenge even for the same pseudonymous user',async()=>{
  const {login,post,env}=await fixture()
  const a=login.begin('/os/home'),b=login.begin('/os/messages')
  assert.notEqual(a.state,b.state)
  assert.notEqual(a.challenge,b.challenge)
  const first=await extract(await post(a.challenge))
  env.SIGNING_KEY=keys().signingKey
  const second=await extract(await post(b.challenge))
  assert.equal(first.claim.sub,second.claim.sub)
  assert.equal(await login.finish(b.state,first.proof),null)
  assert.equal(await login.finish(b.state,second.proof),null)
  assert.equal(await login.finish(token(),first.proof),null)
  assert.deepEqual(await login.finish(a.state,first.proof),{subject:first.claim.sub,next:'/os/home'})
  env.MITTE.fetch=async()=>Response.json({id:member.id+1})
  const other=await extract(await post(b.challenge))
  assert.notEqual(other.claim.sub,first.claim.sub)
})

test('Verify signatures and reject wrong issuer, audience, challenge, subject and lifetime',async()=>{
  const {login,post,signer}=await fixture()
  const {challenge,state}=login.begin('/os/home')
  const {proof,claim}=await extract(await post(challenge))
  const forged=Buffer.from(JSON.stringify({...claim,sub:token()})).toString('base64url')+'.'+proof.split('.')[1]
  assert.equal(await login.finish(state,forged),null)
  for (const changes of [
    {iss:dev},{aud:live},{aud:dev+'/'},{challenge:token()},
    {sub:member.mail},{sub:member.id},{sub:'!'.repeat(43)},{sub:[claim.sub]},
    {exp:claim.exp+1},{iat:claim.iat+30,exp:claim.exp+30}
  ]) {
    assert.equal(await login.finish(state,signer.issue({...claim,...changes})),null)
  }
  for (const malformed of [undefined,null,'','abc.def',[proof]]) assert.equal(await login.finish(state,malformed),null)
  assert.equal(await login.finish([state],proof),null)
  assert.ok(await login.finish(state,proof))
})

test('A valid proof expires independently of the ten-minute browser challenge',async()=>{
  const {login,signer,advance}=await fixture()
  const {challenge,state}=login.begin('/os/tasks')
  const iat=Math.floor(Date.now()/1000)
  const claim={iss:live,aud:dev,challenge,sub:token(),iat,exp:iat+60}
  advance(61000)
  assert.equal(await login.finish(state,signer.issue(claim)),null)
  advance(540000)
  const fresh=signer.issue({...claim,iat:iat+601,exp:iat+661})
  assert.equal(await login.finish(state,fresh),null)
})

test('Only one concurrent callback succeeds and its activation is separate, single-use and time-limited',async()=>{
  const {login,post,advance,signer}=await fixture()
  const {challenge,state}=login.begin('/os/messages')
  const {proof,claim}=await extract(await post(challenge))
  const attempts=await Promise.all(Array.from({length:6},()=>login.finish(state,proof)))
  const verified={next:'/os/messages',subject:claim.sub}
  assert.deepEqual(attempts.filter(Boolean),[verified])
  const activation=login.invite(verified)
  assert.notEqual(activation,state)
  assert.equal(await login.finish(activation,signer.issue({...claim,challenge:digest(activation)})),null)
  for (const invalid of [undefined,null,token(),state,[activation]]) assert.equal(login.activate(invalid),null)
  assert.deepEqual(login.activate(activation),verified)
  assert.equal(login.activate(activation),null)
  const expired=login.invite(verified)
  advance(600001)
  assert.equal(login.activate(expired),null)
})
