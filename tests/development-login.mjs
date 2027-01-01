// No provider, network listener, browser, real credential or MITTE session.
import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import {createDeviceLogin} from '../apps/development/login/index.mjs'

const owner=randomUUID(),other=randomUUID()
const confirm={confirmed:true}
const denied={message:'Device login unavailable'}
const authorize=id=>({owner:id,realm:'personal'})
const devicePage='https://auth.openai.com/codex/device'
const method={id:'chatgpt-headless',type:'oauth',label:'ChatGPT'}
const time=()=>({created:Date.now(),expires:Date.now()+60000})
const identifier=prefix=>prefix+randomUUID().replaceAll('-','').slice(0,26)

function fixture(id=owner) {
  const location={directory:'/private/'+id}
  const attempt={mode:'auto',attemptID:identifier('con_'),url:devicePage,instructions:'Private test '+randomUUID(),time:time()}
  const credential={type:'credential',method:'oauth',id:identifier('cred_')}
  const integration={id:'openai',name:'OpenAI',methods:[method],connections:[]}
  const status={status:'complete',time:attempt.time}
  const removed=[],cancelled=[],displays=[]
  const state={attempt,credential,integration,status,location,removed,cancelled,displays}
  const client={
    server:{info:()=>({version:'2.7.0'})},
    integration:{
      get:()=>({location,data:integration}),
      oauth:{
        connect:input=>{
          credential.label=input.label
          return {location,data:attempt}
        },
        status:()=>{
          if (status.status==='complete') integration.connections=[credential]
          return {location,data:status}
        },
        cancel:({attemptID})=>cancelled.push(attemptID)
      }
    },
    credential:{remove:({credentialID})=>removed.push(credentialID)}
  }
  let destroyed=false
  const scope={owner:id,client,directory:location.directory,destroy:()=>{destroyed=true}}
  const hooks={authorize,openOwner:()=>scope,present:(actor,info)=>displays.push({actor,info})}
  return {...state,scope,hooks,client,isDestroyed:()=>destroyed}
}

test('Personal approval and the authenticated owner are checked before acquiring a private client',async()=>{
  let opened=0
  for (const [confirmed,principal] of [[false,authorize(owner)],['yes',authorize(owner)],
    [true,authorize(other)],[true,{owner,realm:'preview'}],[true,null]]) {
    const login=createDeviceLogin({openOwner:()=>opened++,authorize:()=>principal,present:()=>{}})
    await assert.rejects(login.signIn(owner,{confirmed}),denied)
    assert.equal(await login.check(owner),false)
  }
  assert.equal(opened,0)
})

test('Parallel owners receive only their own prompt and local removal never claims upstream revocation',async()=>{
  const a=fixture(),b=fixture(other)
  const clients=new Map([[owner,a],[other,b]])
  const login=createDeviceLogin({authorize,openOwner:id=>clients.get(id).scope,
    present:(id,info)=>clients.get(id).hooks.present(id,info)})
  await Promise.all([owner,other].map(async id=>{
    assert.deepEqual(await login.signIn(id,confirm),{status:'connected'})
    assert.equal(await login.check(id),true)
    const {attempt,displays}=clients.get(id)
    assert.deepEqual(displays,[{actor:id,info:{url:devicePage,instructions:attempt.instructions,expiresAt:attempt.time.expires,notice:undefined}}])
  }))
  await assert.rejects(login.signIn(owner,confirm),denied)
  assert.deepEqual(await login.disconnect(owner),{status:'disconnected',providerRevoked:false})
  assert.deepEqual(a.removed,[a.credential.id])
  assert.equal(a.isDestroyed(),true)
  assert.equal(await login.check(other),true)
  assert.deepEqual(b.removed,[])
  b.credential.status={status:'needs_auth',message:'Provider requires sign-in'}
  assert.equal(await login.check(other),false)
  assert.equal(b.isDestroyed(),true)
})

test('A mismatched lease or a reused client cannot take over another owner’s authorization',async()=>{
  const a=fixture()
  const login=createDeviceLogin(a.hooks)
  await login.signIn(owner,confirm)
  await assert.rejects(login.signIn(other,confirm),denied)
  a.scope.owner=other
  await assert.rejects(login.signIn(other,confirm),denied)
  assert.equal(a.isDestroyed(),false)
  assert.equal(a.displays.length,1)
  await login.disconnect(owner)
})

test('Reject incompatible discovery, unsafe prompts, stale results and ambiguous credentials without fallback',async()=>{
  for (const change of [
    f=>{f.client.server.info=()=>({version:'2.6.0'})},
    f=>{f.integration.methods=[{type:'key'},{...method,id:'other'}]},
    f=>{f.integration.connections=[{type:'env',name:'OTHER'}]},
    f=>{f.attempt.mode='code'},
    f=>{f.attempt.url=devicePage+'?other=1'},
    f=>{f.attempt.time.expires=Date.now()-1},
    f=>{f.status.time={...f.attempt.time,created:f.attempt.time.created-10}},
    f=>{f.status.status='failed';f.status.message=f.attempt.instructions},
    f=>{f.credential.method='key'},
    f=>{f.client.integration.oauth.status=()=>({location:{directory:'/other'},data:f.status})},
    f=>{f.client.integration.oauth.status=()=>{throw new Error(f.attempt.instructions)}}
  ]) {
    const f=fixture()
    change(f)
    const login=createDeviceLogin(f.hooks)
    await assert.rejects(login.signIn(owner,confirm),e=>e.message===denied.message && !e.cause && !e.stack.includes(f.attempt.instructions))
    assert.equal(f.isDestroyed(),true)
    assert.equal(await login.check(owner),false)
    assert.deepEqual(f.removed,[])
  }
})

test('Cancellation and expiry fence late SDK results, including when removal fails',async()=>{
  for (const reason of ['abort','timeout','disconnect','withdraw']) {
    const f=fixture(),controller=new AbortController()
    const waiting=Promise.withResolvers(),reply=Promise.withResolvers()
    f.client.integration.oauth.status=()=>{waiting.resolve();return reply.promise}
    f.client.integration.oauth.cancel=({attemptID})=>{
      f.cancelled.push(attemptID)
      throw new Error(f.attempt.instructions)
    }
    let valid=true
    const login=createDeviceLogin({...f.hooks,authorize:id=>valid?authorize(id):null,
      timeoutMs:reason==='timeout'?60:3000})
    const failed=assert.rejects(login.signIn(owner,{...confirm,signal:controller.signal}),denied)
    await waiting.promise
    if (reason==='abort') controller.abort(new Error(f.attempt.instructions))
    if (reason==='disconnect') await login.disconnect(owner)
    if (reason==='withdraw') {
      valid=false
      f.integration.connections=[f.credential]
      reply.resolve({location:f.location,data:f.status})
    }
    await failed
    reply.resolve({location:f.location,data:f.status})
    assert.equal(f.isDestroyed(),true)
    assert.deepEqual(f.cancelled,[f.attempt.attemptID])
    assert.equal(await login.check(owner),false)
  }
})

test('A cancelled attempt cannot replace the next login and a failed teardown blocks reuse',async()=>{
  const first=fixture(),second=fixture()
  const pending=Promise.withResolvers(),reply=Promise.withResolvers()
  first.client.integration.oauth.status=()=>{pending.resolve();return reply.promise}
  second.scope.destroy=()=>{throw new Error(second.attempt.attemptID)}
  const leases=[first.scope,second.scope]
  const login=createDeviceLogin({...first.hooks,openOwner:()=>leases.shift()})
  const failed=assert.rejects(login.signIn(owner,confirm),denied)
  await pending.promise
  await login.disconnect(owner)
  await failed
  await login.signIn(owner,confirm)
  reply.resolve({location:first.location,data:first.status})
  assert.equal(await login.check(owner),true)
  await assert.rejects(login.disconnect(owner),denied)
  assert.deepEqual(second.removed,[second.credential.id])
  assert.equal(await login.check(owner),false)
  await assert.rejects(login.signIn(owner,confirm),denied)
})

test('The pinned OpenCode SDK uses the automatic OAuth request and metadata-only verification',async()=>{
  // Resolve the public promise entry from the installed worker lockfile package.
  const pkg=new URL('../apps/development/worker/node_modules/@opencode/client/',import.meta.url)
  const meta=JSON.parse(await readFile(new URL('package.json',pkg),'utf8'))
  assert.equal(meta.version,'2.7.0')
  const {OpenCode}=await import(new URL(meta.exports['.'].import,pkg))
  const f=fixture()
  const requests=[]
  const route='/api/integration/openai'
  const connect=route+'/connect/oauth'
  let poll=0
  // The SDK receives only an in-memory transport. No request goes to a socket.
  f.scope.client=OpenCode.make({baseUrl:'https://example.invalid',fetch:async(url,init)=>{
    requests.push({url,method:init.method,body:init.body,signal:init.signal})
    if (url.pathname==='/api/info') return Response.json({version:'2.7.0'})
    if (url.pathname===route) return Response.json({location:f.location,data:f.integration})
    if (url.pathname===connect) {
      f.credential.label=JSON.parse(init.body).label
      return Response.json({location:f.location,data:f.attempt})
    }
    if (url.pathname===connect+'/'+f.attempt.attemptID) {
      if (++poll===2) f.integration.connections=[f.credential]
      const status=poll===1?'pending':'complete'
      return Response.json({location:f.location,data:{status,time:f.attempt.time}})
    }
    return new Response(null,{status:204})
  }})
  const login=createDeviceLogin(f.hooks)
  await login.signIn(owner,confirm)
  await login.disconnect(owner)
  assert.deepEqual(requests.map(r=>[r.method,r.url.pathname]),[
    ['GET','/api/info'],['GET',route],['POST',connect],['GET',connect+'/'+f.attempt.attemptID],
    ['GET',connect+'/'+f.attempt.attemptID],['GET',route],['DELETE','/api/credential/'+f.credential.id]
  ])
  assert.deepEqual(JSON.parse(requests[2].body),{methodID:method.id,label:f.credential.label})
  assert.ok(requests.every(r=>r.signal instanceof AbortSignal && r.url.origin==='https://example.invalid'))
  assert.ok(requests.slice(1,-1).every(r=>r.url.searchParams.get('location[directory]')===f.scope.directory))
})
