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
const start=(options={})=>command('start',{baseCommit,prompt,variant:'original',connectionRevision:0,connectTestModel:true,...options})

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

test('A first send grants the test model and queues once, without renewing a connected grant or replaying a job',async t=>{
  let time=Date.now()
  const {request,wait,jobs,restart,ids:[actor]}=await pilot(t,{connected:false,now:()=>time,branch:'app/entwicklung'})
  const project=await request(actor)
  assert.equal(project.quickStart,true)
  assert.equal(project.branch,'app/entwicklung')
  const send=body=>request(actor,undefined,body)
  const first=start({prompt:'  Prüfe den Ausgangscommit\n  auf dem Handy  ',variant:'basis'})
  const [created,retry]=await Promise.all([send(first),send(first)])
  assert.equal(created.status,'queued')
  assert.equal(created.title,'Prüfe den Ausgangscommit auf dem Handy')
  assert.match(created.plan,/zehn Zeichen/)
  assert.deepEqual(retry,created)
  await wait(actor,created.id,'running')
  assert.equal(jobs.length,1)
  const linked=await request(actor)
  assert.equal(linked.sessions.length,1)
  assert.equal(linked.connection.revision,1)
  assert.equal(linked.connection.remainingMs,900000)
  const reuse=start({connectionRevision:1,connectTestModel:false})
  await assert.rejects(send(reuse),{status:409})
  await assert.rejects(send({...first,prompt:'different'}),{status:409})
  jobs[0].resolve(result)
  const done=await wait(actor,created.id,'completed')
  assert.equal(done.modelRequests,3)
  time+=60000
  await assert.rejects(send(start({connectionRevision:1})),{status:409})
  const next=await send(reuse)
  assert.notEqual(next.id,created.id)
  await wait(actor,next.id,'running')
  assert.equal((await request(actor)).connection.remainingMs,840000)
  jobs[1].resolve(result)
  await wait(actor,next.id,'completed')
  time+=840000
  await assert.rejects(send(start({connectionRevision:1,connectTestModel:false})),{status:409})
  const renewed=await send(start({connectionRevision:1}))
  await wait(actor,renewed.id,'running')
  assert.equal((await request(actor)).connection.revision,2)
  await send(disconnect(2))
  await wait(actor,renewed.id,'stopped')
  await restart()
  assert.deepEqual(await send(first),done)
  assert.equal((await request(actor)).connection.status,'disconnected')
  assert.equal(jobs.length,3)
})

test('Only explicit root sends for the current scripted model and exact connection revision can start work',async t=>{
  const {request,ids:[actor],jobs,restart}=await pilot(t,{connected:false})
  assert.equal(Object.hasOwn(await request(actor),'branch'),false)
  const send=body=>request(actor,undefined,body)
  for (const extra of [{connectTestModel:undefined},{connectTestModel:'true'},{variant:undefined},{variant:'custom'},
    {prompt:' '},{provider:'custom'},{branch:'app/entwicklung'}]) {
    await assert.rejects(send(start(extra)),{status:400})
  }
  for (const extra of [{baseCommit:candidateCommit},{connectionRevision:1},{connectionRevision:undefined},{connectTestModel:false}]) {
    await assert.rejects(send(start(extra)),{status:409})
  }
  await assert.rejects(request(randomUUID(),undefined,start()),{status:403})
  const planned=plan()
  const {id}=await send(planned)
  await assert.rejects(request(actor,id,start()),{status:400})
  await restart(async store=>{
    // Force a retry-key collision after the connection and session inserts.
    const operation={actor,id:planned.operationId,fingerprint:'duplicate'}
    const queued={id:randomUUID(),owner:actor,status:'queued'}
    await assert.rejects(store.save(queued,operation,{connectUntil:new Date()}),{code:'23505'})
    assert.equal(await store.read(queued.id),undefined)
    assert.equal(await store.connection(actor),undefined)
  })
  assert.equal((await request(actor,id)).status,'planned')
  assert.equal(jobs.length,0)
})

test('First sends share the daily and global limits with planned work and never grant on a rejected send',async t=>{
  const {ids,request}=await pilot(t,{connected:false})
  const owner=ids[0],other=ids.at(-1)
  for (let i=0;i<49;i++) await request(owner,undefined,plan())
  const final=start()
  const {id}=await request(owner,undefined,final)
  assert.equal((await request(owner,undefined,final)).id,id)
  await assert.rejects(request(owner,undefined,plan()),{status:429})
  await assert.rejects(request(owner,undefined,start({connectionRevision:1,connectTestModel:false})),{status:429})
  await Promise.all(ids.slice(1,5).map(actor=>request(actor,undefined,start())))
  await assert.rejects(request(other,undefined,start()),{status:429})
  const project=await request(other)
  assert.deepEqual(project.sessions,[])
  assert.equal(project.connection.revision,0)
})

test('A follow-up links only to an owned final session on the same base and keeps both prompts private',async t=>{
  const {request,wait,jobs,restart,ids:[owner,reviewer]}=await pilot(t)
  const {id:parentId}=await request(owner,undefined,plan())
  const follow=()=>start({parentId,prompt:'New request',connectionRevision:1,connectTestModel:false})
  const send=body=>request(owner,undefined,body)
  await assert.rejects(send({...plan(),parentId:'invalid'}),{status:400})
  await assert.rejects(send({...plan(),parentId:randomUUID()}),{status:404})
  await assert.rejects(send(follow()),{status:409})
  await request(owner,parentId,command('approve'))
  await wait(owner,parentId,'running')
  await assert.rejects(send({...plan(),parentId}),{status:409})
  jobs[0].resolve(result)
  await wait(owner,parentId,'completed')
  const share=()=>command('share',{candidateCommit,reviewerId:reviewer})
  await request(owner,parentId,share())
  await assert.rejects(request(reviewer,undefined,follow()),{status:404})
  const planned=await send({...plan(),parentId})
  assert.equal(planned.parentId,parentId)
  const child=await send(follow())
  assert.equal(child.parentId,parentId)
  assert.equal(child.prompt,'New request')
  assert.deepEqual(child.previous,[{id:parentId,status:'completed',prompt,preview:result.preview}])
  assert.deepEqual(child.sharedWith,[])
  assert.equal((await request(owner)).sessions.find(s=>s.id===child.id).parentId,parentId)
  await wait(owner,child.id,'running')
  jobs[1].resolve(result)
  await wait(owner,child.id,'completed')
  await request(owner,child.id,share())
  assert.equal(Object.hasOwn(await request(reviewer,child.id),'parentId'),false)
  assert.equal(Object.hasOwn(await request(reviewer,child.id),'previous'),false)
  assert.equal(Object.hasOwn((await request(reviewer)).sessions.find(s=>s.id===child.id),'parentId'),false)
  assert.equal((await request(owner,parentId)).prompt,prompt)
  await restart(undefined,candidateCommit)
  await assert.rejects(send({...follow(),baseCommit:candidateCommit}),{status:409})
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

const checksum='e'.repeat(64)
const mobile='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const images={mobile,desktop:mobile,checksum}
const release=(action,channelRevision=0,extra={})=>command(action,{candidateCommit,checksum,channelRevision,...extra})

async function delivery(t,options={}) {
  const pilotState=await pilot(t,{buildPreview:async()=>images,...options})
  const {request,wait,jobs,ids:[owner,reviewer,other,observer]}=pilotState
  async function complete(variant='original') {
    const {id,plan:description}=await request(owner,undefined,{...plan(),variant})
    if (variant==='basis') assert.match(description,/zehn Zeichen/)
    await request(owner,id,command('approve'))
    await wait(owner,id,'running')
    jobs.at(-1).resolve(result)
    await wait(owner,id,'completed')
    await request(owner,id,command('share',{candidateCommit,reviewerId:reviewer}))
    return id
  }
  async function build(id,status='ready') {
    const start=command('build',{candidateCommit})
    const first=await request(owner,id,start)
    assert.equal(first.build.status,'building')
    for (let count=0;count<200;count++) {
      const session=await request(owner,id,start)
      if (session.build.status===status) return session
      await delay(10)
    }
    assert.fail('Timed out waiting for '+status)
  }
  return {...pilotState,owner,reviewer,other,observer,complete,build}
}

async function vote(request,actor,id,action='approveReview',revision=0,extra={}) {
  const {reviewGrant}=await request(actor,id)
  assert.ok(reviewGrant)
  return request(actor,id,release(action,revision,{reviewGrant,...extra}))
}

test('Builds are private, fetch images on demand and bind a second person to the exact candidate and digest',async t=>{
  const {manager,request,complete,build,owner,reviewer,other,observer}=await delivery(t)
  await assert.rejects(request(owner,undefined,{...plan(),variant:'custom'}),{status:400})
  const id=await complete('basis')
  const image=actor=>manager.request({actor,id,image:'mobile'})
  await assert.rejects(image(reviewer),{status:404})
  await assert.rejects(request(reviewer,id,command('build',{candidateCommit})),{status:403})
  await assert.rejects(vote(request,reviewer,id),{status:409})
  await assert.rejects(request(owner,id,command('build',{candidateCommit:baseCommit})),{status:409})
  await request(owner,undefined,disconnect())
  await request(reviewer,undefined,disconnect())
  const finished=await build(id)
  assert.deepEqual(finished.build,{status:'ready',checksum})
  assert.equal(finished.variant,'basis')
  assert.equal(JSON.stringify(finished).includes(mobile),false)
  assert.equal(JSON.stringify(await request(reviewer)).includes(mobile),false)
  assert.deepEqual(await image(reviewer),{checksum,image:mobile})
  await assert.rejects(image(observer),{status:404})
  await assert.rejects(manager.request({actor:owner,id,image:'raw'}),{status:400})
  await assert.rejects(request(owner,id,release('approveReview')),{status:403})
  await assert.rejects(request(owner,id,release('deploy')),{status:409})
  await assert.rejects(request(reviewer,id,release('deploy')),{status:403})
  for (const extra of [{candidateCommit:baseCommit},{checksum:'f'.repeat(64)},{channelRevision:7}]) {
    await assert.rejects(vote(request,reviewer,id,'approveReview',0,extra),{status:409})
  }
  const approve=release('approveReview',0,{reviewGrant:(await request(reviewer,id)).reviewGrant})
  const approved=await request(reviewer,id,approve)
  assert.equal(approved.review.author,'Test 1')
  assert.equal(approved.mayDeploy,false)
  assert.equal((await request(owner,id)).mayDeploy,true)
  await request(owner,id,command('share',{candidateCommit,reviewerId:other}))
  const changes=await vote(request,other,id,'requestChanges')
  assert.equal(changes.decisions.length,2)
  assert.equal(changes.review.status,'changes')
  await assert.rejects(request(owner,id,release('deploy')),{status:409})
  await request(owner,id,command('revoke',{candidateCommit,reviewerId:other}))
  assert.equal((await request(owner,id)).mayDeploy,false)
  assert.equal((await request(reviewer,id,approve)).review,undefined)
  await request(owner,id,command('revoke',{candidateCommit,reviewerId:reviewer}))
  await assert.rejects(image(reviewer),{status:404})
  await assert.rejects(request(reviewer,id,approve),{status:404})
})

test('One channel version wins, even with identical candidate hashes, stale tabs, restarts and retries',async t=>{
  const {request,complete,build,owner,reviewer,observer,restart}=await delivery(t)
  const first=await complete(),second=await complete()
  for (const id of [first,second]) {
    await build(id)
    await vote(request,reviewer,id)
  }
  const deploy=release('deploy')
  const [winner,loser]=await Promise.allSettled([request(owner,first,deploy),request(owner,second,release('deploy'))])
  assert.equal(winner.value.active,true)
  assert.equal(loser.reason.status,409)
  assert.equal((await request(owner,second)).active,false)
  await assert.rejects(request(owner,second,release('rollback',1)),{status:409})
  await assert.rejects(request(owner,second,release('deploy',1)),{status:409})
  await restart()
  assert.equal((await request(owner,first,deploy)).active,true)
  const {sessions,channel}=await request(observer)
  assert.deepEqual(sessions,[])
  assert.deepEqual(channel,{revision:1,current:{at:channel.current.at,variant:'original',candidateCommit},
    history:[{action:'deploy',at:channel.current.at,candidateCommit}]})
  await assert.rejects(request(reviewer,first,release('rollback',1)),{status:403})
  await assert.rejects(request(owner,first,release('rollback',1,{checksum:'other'})),{status:409})
  await request(owner,first,release('rollback',1))
  assert.equal((await request(owner,first,deploy)).active,false)
  assert.equal((await request(owner,first)).mayDeploy,false)
  await assert.rejects(vote(request,reviewer,first,'approveReview',1),{status:409})
  await vote(request,reviewer,second,'approveReview',2)
  await request(owner,second,release('deploy',2))
  await vote(request,reviewer,second,'requestChanges',3)
  const reset=(await request(observer)).channel
  assert.equal(reset.revision,4)
  assert.equal(reset.current,undefined)
  assert.deepEqual(reset.history.map(item=>item.action),['rollback','deploy','rollback','deploy'])
})

test('Withdrawing a share, losing reviewer access or advancing the trusted base retires a release',async t=>{
  const {people,request,complete,build,owner,reviewer,observer,restart}=await delivery(t)
  const id=await complete()
  await build(id)
  const approve=async revision=>{
    await vote(request,reviewer,id,'approveReview',revision)
    await request(owner,id,release('deploy',revision))
  }
  await approve(0)
  await request(owner,id,command('revoke',{candidateCommit,reviewerId:reviewer}))
  assert.equal((await request(observer)).channel.current,undefined)
  await request(owner,id,command('share',{candidateCommit,reviewerId:reviewer}))
  await approve(2)
  people.delete(reviewer)
  assert.equal((await request(observer)).channel.current,undefined)
  people.set(reviewer,'Test 1')
  await assert.rejects(request(reviewer,id),{status:404})
  await request(owner,id,command('share',{candidateCommit,reviewerId:reviewer}))
  await approve(4)
  await restart(undefined,'f'.repeat(40))
  assert.equal((await request(observer)).channel.current,undefined)
  assert.equal((await request(owner,id)).mayDeploy,false)
  await assert.rejects(vote(request,reviewer,id,'approveReview',6),{status:409})
})

test('Cancellation, timeouts, lost access and a crashed builder cannot publish or auto-retry a late image',async t=>{
  const attempts=[]
  const {people,manager,request,complete,owner,reviewer,build,restart}=await delivery(t,{
    buildTimeoutMs:300,
    buildPreview:async({signal})=>{
      const {resolve,promise}=Promise.withResolvers()
      signal.addEventListener('abort',()=>resolve(images),{once:true})
      attempts.push({signal,resolve})
      return promise
    }
  })
  const id=await complete(),second=await complete()
  await build(id,'building')
  await assert.rejects(request(owner,second,command('build',{candidateCommit})),{status:429})
  await assert.rejects(request(reviewer,id,command('cancelBuild',{candidateCommit})),{status:403})
  await request(owner,id,command('cancelBuild',{candidateCommit}))
  assert.ok(attempts[0].signal.aborted)
  await delay(20)
  await build(id,'failed')
  assert.ok(attempts[1].signal.aborted)
  await build(id,'building')
  attempts[2].resolve({...images,desktop:'not a PNG'})
  await delay(20)
  assert.equal((await request(owner,id)).build.status,'failed')
  await build(id,'building')
  people.delete(owner)
  await manager.reconcile()
  assert.ok(attempts[3].signal.aborted)
  people.set(owner,'Test 0')
  await assert.rejects(manager.request({actor:owner,id,image:'desktop'}),{status:404})
  await restart(async store=>{
    const session=await store.read(id)
    session.build={status:'building'}
    await store.save(session)
  })
  assert.equal((await request(owner,id)).build.status,'failed')
  assert.equal(attempts.length,4)
})

test('An objection survives removal of another reviewer, channel resets and approvals by a third person',async t=>{
  const {people,owner,reviewer,other,observer,request,build,complete}=await delivery(t)
  const id=await complete()
  await build(id)
  const share=actor=>request(owner,id,command('share',{candidateCommit,reviewerId:actor}))
  await share(other)
  await share(observer)
  const {reviewGrant}=await request(other,id)
  assert.equal((await request(owner,id)).reviewGrant,undefined)
  await vote(request,reviewer,id,'requestChanges')
  await assert.rejects(vote(request,reviewer,id,'requestChanges'),{status:409})
  await vote(request,other,id,'requestChanges')
  await request(owner,id,command('revoke',{candidateCommit,reviewerId:other}))
  await vote(request,observer,id)
  assert.equal((await request(owner,id)).review.status,'changes')
  await share(other)
  await assert.rejects(request(other,id,release('approveReview',0,{reviewGrant})),{status:409})
  await vote(request,other,id,'requestChanges')
  people.delete(other)
  await vote(request,observer,id)
  await assert.rejects(request(owner,id,release('deploy')),{status:409})
  await vote(request,reviewer,id)
  await request(owner,id,release('deploy'))
  const rejected=await vote(request,reviewer,id,'requestChanges',1)
  assert.equal(rejected.review.status,'changes')
  await vote(request,observer,id,'approveReview',2)
  await assert.rejects(request(owner,id,release('deploy',2)),{status:409})
  await vote(request,reviewer,id,'approveReview',2)
  assert.equal((await request(owner,id)).mayDeploy,true)
})
