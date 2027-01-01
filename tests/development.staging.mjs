import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {createManager} from '../apps/development/sessions.mjs'
import {managerServer,readInvites} from '../apps/development/server.mjs'
import {pilotDatabase} from './development-fixture.mjs'

const baseCommit='a'.repeat(40),candidateCommit='b'.repeat(40)
const result={patch:'-seven\n+Ausgangscommit seven',tests:['passed'],candidateCommit,preview:'Ausgangscommit aaaaaaa'}
const prompt='Private instructions'
const plan=()=>({operationId:randomUUID(),baseCommit,prompt})
const command=(action,options={})=>({operationId:randomUUID(),action,...(action==='approve'?{connectionRevision:1}:{}),...options})
const connect=(revision=0)=>command('connect',{connectionRevision:revision})
const disconnect=(revision=1)=>command('disconnect',{connectionRevision:revision})

async function pilot(t,{connected=true,...options}={}) {
  const people=new Map(Array.from({length:6},(_,i)=>[randomUUID(),'Test '+i]))
  const ids=[...people.keys()],jobs=[],stopped=[]
  let manager
  t.after(async()=>manager?.close())
  const open=await pilotDatabase(t)
  const config={baseCommit,invites:async()=>people,stopWorker:async id=>{stopped.push(id)},
    runWorker:async({sessionId,onProgress,signal,authorizeModel})=>{
      const {promise,resolve,reject}=Promise.withResolvers()
      signal.addEventListener('abort',()=>resolve(result),{once:true}) // simulates a late result
      jobs.push({sessionId,resolve,reject,signal,authorizeModel})
      for (let i=0;i<3;i++) await authorizeModel({signal})
      await onProgress('Running tests')
      return promise
    },...options}
  const start=async store=>{manager=await createManager({...config,store})}
  await start(await open())
  const request=(actor,id,body,after)=>manager.request({actor,id,body,after})
  if (connected) for (const actor of ids) await request(actor,undefined,connect())
  const wait=async(actor,id,status)=>{
    for (let count=0;count<200;count++) {
      const session=await request(actor,id)
      if (session.status===status) return session
      await delay(10)
    }
    assert.fail('Timed out waiting for '+status)
  }
  return {people,jobs,stopped,ids,request,wait,manager,open,async restart(change,revision=baseCommit) {
    config.baseCommit=revision
    await manager.close()
    const store=await open()
    await change?.(store)
    await start(store)
  }}
}

test('Plan and approval survive duplicate tabs, disconnect and a change to the default base',async t=>{
  const {request,wait,jobs,restart,open,ids:[actor]}=await pilot(t)
  await assert.rejects(open(),/exclusive/)
  await assert.rejects(request(actor,undefined,{...plan(),baseCommit:candidateCommit}),{status:409})
  const create=plan()
  const [first,retry]=await Promise.all([request(actor,undefined,create),request(actor,undefined,create)])
  assert.equal(first.status,'planned')
  assert.deepEqual(retry,first)
  assert.equal(jobs.length,0)
  const {id}=first
  await assert.rejects(request(actor,undefined,{...create,prompt:'different'}),{status:409})
  const approve=command('approve')
  await Promise.all([request(actor,id,approve),request(actor,id,approve)])
  await wait(actor,id,'running')
  assert.equal(jobs.length,1)
  await assert.rejects(request(actor,id,command('approve')),{status:409})
  jobs[0].resolve(result)
  const complete=await wait(actor,id,'completed')
  assert.deepEqual(complete.events.map(e=>e.id),[1,2,3,4,5])
  assert.deepEqual((await request(actor,id,undefined,3)).events,complete.events.slice(3))
  await restart(undefined,candidateCommit)
  assert.equal((await request(actor)).baseCommit,candidateCommit)
  assert.deepEqual(await request(actor,id,approve),complete)
  assert.equal(jobs.length,1)
  assert.equal(complete.baseCommit,baseCommit)
  assert.equal(complete.candidateCommit,candidateCommit)
})

test('Only a named reviewer sees one immutable revision and a revoked reviewer loses replay',async t=>{
  const {request,wait,jobs,ids:[owner,reviewer,other]}=await pilot(t)
  const {id}=await request(owner,undefined,plan())
  await assert.rejects(request(reviewer,id),{status:404})
  await assert.rejects(request(randomUUID(),id),{status:403})
  await request(owner,id,command('approve'))
  await wait(owner,id,'running')
  jobs[0].resolve(result)
  await wait(owner,id,'completed')
  const share=command('share',{candidateCommit,reviewerId:reviewer})
  await assert.rejects(request(owner,id,{...share,candidateCommit:baseCommit}),{status:409})
  await request(owner,id,share)
  const shared=await request(reviewer,id)
  assert.equal(shared.patch,result.patch)
  assert.equal(shared.prompt,undefined)
  assert.equal(shared.plan,undefined)
  assert.equal(shared.sharedWith,undefined)
  assert.equal(shared.modelRequests,undefined)
  assert.equal(shared.connectionRevision,undefined)
  assert.deepEqual(shared.events,[])
  assert.equal(JSON.stringify(await request(reviewer)).includes(prompt),false)
  for (const action of ['approve','stop','share','revoke']) {
    await assert.rejects(request(reviewer,id,command(action,{candidateCommit,reviewerId:other})),{status:403})
  }
  const comment=command('comment',{candidateCommit,text:'Looks good'})
  await request(reviewer,id,comment)
  await request(reviewer,id,comment)
  assert.deepEqual((await request(owner,id)).comments,[{author:'Test 1',text:'Looks good'}])
  for (let i=3;i<200;i++) await request(reviewer,id,command('comment',{candidateCommit,text:'More'}))
  await assert.rejects(request(reviewer,id,command('comment',{candidateCommit,text:'One too many'})),{status:429})
  await request(owner,id,command('revoke',{candidateCommit,reviewerId:reviewer}))
  await assert.rejects(request(reviewer,id,comment),{status:404})
  await assert.rejects(request(reviewer,id,undefined,3),{status:404})
  assert.deepEqual((await request(reviewer)).sessions,[])
})

test('Five independent engineers, one worker each, cancellation and revocation fence late writes',async t=>{
  const {ids,people,jobs,request,wait,stopped,manager}=await pilot(t)
  const sessions=await Promise.all(ids.map(actor=>request(actor,undefined,plan())))
  const approve=i=>request(ids[i],sessions[i].id,command('approve'))
  await Promise.all([0,1,2,3,4].map(approve))
  await assert.rejects(approve(5),{status:429})
  const second=await request(ids[0],undefined,plan())
  await assert.rejects(request(ids[0],second.id,command('approve')),{status:409})
  assert.equal(jobs.length,5)
  await request(ids[1],sessions[1].id,command('stop'))
  const final=await wait(ids[1],sessions[1].id,'stopped')
  assert.equal(final.patch,undefined)
  assert.ok(jobs[1].signal.aborted)
  people.delete(ids[0])
  await manager.reconcile()
  await assert.rejects(request(ids[0],sessions[0].id),{status:403})
  people.set(ids[0],'Test 0')
  await wait(ids[0],sessions[0].id,'stopped')
  assert.ok(stopped.includes(sessions[0].id))
  await approve(5)
  await wait(ids[5],sessions[5].id,'running')
  for (const index of [2,3,4,5]) {
    assert.equal(jobs[index].signal.aborted,false)
    jobs[index].resolve(result)
    await wait(ids[index],sessions[index].id,'completed')
  }
})

test('An expired worker and a dead manager leave no successful result or automatic retry',async t=>{
  const {request,wait,jobs,stopped,restart,ids:[actor]}=await pilot(t,{timeoutMs:100})
  const {id}=await request(actor,undefined,plan())
  await request(actor,id,command('approve'))
  const interrupted=await wait(actor,id,'interrupted')
  assert.equal(interrupted.patch,undefined)
  assert.ok(jobs[0].signal.aborted)
  await restart(async store=>{
    const session=await store.read(id)
    delete session.stopReason
    session.status='running'
    await store.save(session)
  })
  assert.equal((await request(actor,id)).status,'interrupted')
  assert.deepEqual(stopped,[id,id])
  assert.equal(jobs.length,1)
})

test('The private endpoint rejects forged identity, malformed commands and anonymous access',async t=>{
  const {manager,ids:[actor]}=await pilot(t)
  const token=randomUUID(),server=managerServer(manager,token)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port+'/api/entwicklung'
  const headers={authorization:'Bearer '+token,'x-development-actor':actor,'content-type':'application/json'}
  assert.equal((await fetch(url)).status,401)
  assert.equal((await fetch(url,{headers:{...headers,'x-development-actor':randomUUID()}})).status,403)
  assert.equal((await fetch(url,{headers,method:'POST',body:'null'})).status,400)
  const response=await fetch(url,{headers,method:'POST',body:JSON.stringify(plan())})
  assert.equal(response.status,200)
  assert.match(response.headers.get('cache-control'),/no-store/)
  const {id}=await response.json()
  assert.deepEqual((await (await fetch(url+'/'+id+'?after=1',{headers})).json()).events,[])
  assert.equal((await readInvites('/missing-development-invites')()).size,0)
})

test('A discarded plan never runs and a stuck SDK cannot delay external cancellation',async t=>{
  const never=new Promise(()=>{})
  const {request,wait,stopped,ids:[actor]}=await pilot(t,{runWorker:()=>never})
  const discarded=await request(actor,undefined,plan())
  await request(actor,discarded.id,command('stop'))
  await assert.rejects(request(actor,discarded.id,command('approve')),{status:409})
  const {id}=await request(actor,undefined,plan())
  await request(actor,id,command('approve'))
  await wait(actor,id,'running')
  await request(actor,id,command('stop'))
  await wait(actor,id,'stopped')
  assert.deepEqual(stopped,[id])
})

test('A slow container shutdown keeps its slot without locking out another owner',async t=>{
  const removal=Promise.withResolvers()
  const {request,wait,ids:[actor,other]}=await pilot(t,{stopWorker:()=>removal.promise})
  const {id}=await request(actor,undefined,plan())
  await request(actor,id,command('approve'))
  await wait(actor,id,'running')
  await request(actor,id,command('stop'))
  const timer=setTimeout(()=>removal.resolve(),3000)
  try {
    await delay(50)
    const next=await request(other,undefined,plan())
    await request(other,next.id,command('approve'))
    await wait(other,next.id,'running')
    assert.equal((await request(actor,id)).status,'stopping')
    const duplicate=await request(actor,undefined,plan())
    await assert.rejects(request(actor,duplicate.id,command('approve')),{status:409})
  } finally {clearTimeout(timer);removal.resolve()}
  await wait(actor,id,'stopped')
})

test('A connection is private, expires without renewal and never silently switches on replay',async t=>{
  let time=Date.now()
  const {request,wait,restart,jobs,ids:[actor,other]}=await pilot(t,{connected:false,now:()=>time})
  const read=async user=>(await request(user)).connection
  const send=body=>request(actor,undefined,body)
  const {id}=await send(plan())
  assert.deepEqual(await read(actor),{status:'disconnected',revision:0,maxRequests:3})
  await assert.rejects(request(actor,id,command('approve')),{status:409})
  await assert.rejects(send({...connect(),token:'never submitted to the provider'}),{status:400})
  const link=connect()
  const [a,b]=await Promise.all([send(link),send(link)])
  assert.deepEqual(a.connection,b.connection)
  assert.equal(a.connection.revision,1)
  assert.equal(a.connection.remainingMs,900000)
  assert.equal(a.connection.status,'connected')
  assert.equal((await read(other)).status,'disconnected')
  await assert.rejects(request(other,undefined,disconnect()),{status:409})
  await assert.rejects(send(connect()),{status:409})
  await assert.rejects(send({...disconnect(),operationId:link.operationId}),{status:409})
  await assert.rejects(request(actor,id,command('approve',{connectionRevision:undefined})),{status:409})
  time+=60000
  await restart()
  assert.equal((await read(actor)).remainingMs,840000)
  time+=840000
  assert.equal((await read(actor)).status,'expired')
  assert.equal((await send(link)).connection.status,'expired')
  await assert.rejects(request(actor,id,command('approve')),{status:409})
  assert.equal(jobs.length,0)
  assert.equal((await send(connect(1))).connection.revision,2)
  await assert.rejects(request(actor,id,command('approve')),{status:409})
  await request(actor,id,command('approve',{connectionRevision:2}))
  await wait(actor,id,'running')
  jobs[0].resolve(result)
  assert.equal((await wait(actor,id,'completed')).modelRequests,3)
})

test('Disconnect is durable before cancellation, and a late worker cannot use the next grant',async t=>{
  const {request,wait,ids:[actor,other],jobs,stopped}=await pilot(t)
  const {id}=await request(actor,undefined,plan())
  const approve=command('approve')
  await request(actor,id,approve)
  await wait(actor,id,'running')
  const unlink=disconnect()
  const [left,right]=await Promise.all([request(actor,undefined,unlink),request(actor,undefined,unlink)])
  assert.equal(left.connection.status,'disconnected')
  assert.equal(right.connection.revision,2)
  assert.equal((await request(other)).connection.status,'connected')
  assert.equal(jobs[0].signal.aborted,true)
  const final=await wait(actor,id,'stopped')
  assert.equal(final.patch,undefined)
  await request(actor,undefined,connect(2))
  assert.equal((await request(actor,undefined,unlink)).connection.revision,3)
  assert.equal((await request(actor,id,approve)).status,'stopped')
  await assert.rejects(jobs[0].authorizeModel({signal:new AbortController().signal}))
  assert.deepEqual(stopped,[id])
  assert.equal(jobs.length,1)
})

test('Expiry is enforced between calls, on the heartbeat and at the final result',async t=>{
  let time=Date.now()
  const {request,wait,jobs,manager,ids}=await pilot(t,{now:()=>time})
  const runs=[]
  for (const actor of ids.slice(0,3)) {
    const {id}=await request(actor,undefined,plan())
    await request(actor,id,command('approve'))
    await wait(actor,id,'running')
    runs.push({actor,id})
  }
  time+=900000
  await assert.rejects(jobs[0].authorizeModel({signal:jobs[0].signal}),{status:403})
  jobs[1].resolve(result)
  await wait(runs[1].actor,runs[1].id,'stopped')
  await manager.reconcile()
  for (const [index,{actor,id}] of runs.entries()) {
    const final=await wait(actor,id,'stopped')
    assert.ok(jobs[index].signal.aborted)
    assert.equal(final.candidateCommit,undefined)
    assert.ok(final.events.some(e=>e.message.includes('abgelaufen')))
  }
})

test('Concurrent model requests stop at the job limit even with an uncooperative adapter',async t=>{
  const ready=Promise.withResolvers()
  const {request,wait,ids:[actor]}=await pilot(t,{runWorker:async({authorizeModel,signal})=>{
    const decisions=await Promise.allSettled(Array.from({length:5},()=>authorizeModel({signal})))
    ready.resolve(decisions)
    return result
  }})
  const {id}=await request(actor,undefined,plan())
  await request(actor,id,command('approve'))
  assert.deepEqual((await ready.promise).map(item=>item.status),['fulfilled','fulfilled','fulfilled','rejected','rejected'])
  const final=await wait(actor,id,'stopped')
  assert.equal(final.modelRequests,3)
  assert.equal(final.candidateCommit,undefined)
})

test('A result without the expected model authorizations is discarded',async t=>{
  const {request,wait,ids:[actor]}=await pilot(t,{runWorker:async()=>result})
  const {id}=await request(actor,undefined,plan())
  await request(actor,id,command('approve'))
  const final=await wait(actor,id,'failed')
  assert.equal(final.modelRequests,0)
  assert.equal(final.candidateCommit,undefined)
})

test('An observed withdrawal invalidates a grant even if access returns before the heartbeat',async t=>{
  const {request,people,ids:[actor]}=await pilot(t)
  const {id}=await request(actor,undefined,plan())
  people.delete(actor)
  await assert.rejects(request(actor,id),{status:403})
  people.set(actor,'Test 0')
  const {connection}=await request(actor)
  assert.equal(connection.status,'disconnected')
  assert.equal(connection.revision,2)
  await assert.rejects(request(actor,id,command('approve')),{status:409})
})
