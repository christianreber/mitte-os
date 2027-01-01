import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {liveInvites,startAccess} from '../apps/development/access.mjs'
import {readInvites} from '../apps/development/server.mjs'
import {createManager} from '../apps/development/sessions.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {pilotDatabase} from './development-fixture.mjs'
import {testEnvironment} from './test-environment.mjs'

const baseCommit='a'.repeat(40)
const result={patch:'-old\n+new',tests:['passed'],candidateCommit:'b'.repeat(40)}

async function fixture(t) {
  const close=[]
  const scope={after:fn=>close.push(fn)}
  t.after(async()=>{while (close.length) await close.pop()()})
  const site=await testEnvironment(scope,0,false,false,'127.0.0.1',undefined,undefined,true,true)
  const {pool}=site
  const stopSite=close.at(-1)
  const dir=await mkdtemp(join(tmpdir(),'development-access-'))
  scope.after(()=>rm(dir,{recursive:true,force:true}))
  const path=join(dir,'invites.json')
  const actor=randomUUID(),mail='kim@example.org',password=randomUUID()
  const consent=onSignIn({meinungen:revision})
  const {rows:[{id}]}=await pool.query(`INSERT INTO mitte.konto(uid,mail,name,teilnahme)
    VALUES($1,$2,'Kim Beispiel',$3) RETURNING id`,[actor,mail,consent])
  site.konten.set(actor,password)
  site.faktoren.add(actor)
  const browser=site.browser()
  assert.equal((await browser('/anmelden',{mail,passwort:password})).status,303)
  assert.equal((await browser('/zweiter-faktor',{code:'123456'})).status,303)
  await writeFile(path,JSON.stringify({[actor]:'Kim'}),{mode:0o600})
  const token=randomUUID()
  const authority=await startAccess(pool,token)
  const disconnect=async()=>{
    if (authority.listening) await new Promise(resolve=>authority.close(resolve))
  }
  scope.after(disconnect)
  const origin='http://127.0.0.1:'+authority.address().port
  const invites=liveInvites(readInvites(path),{origin,token})
  return {scope,pool,actor,invites,path,browser,origin,token,disconnect,stopSite,
    async withdraw() {
      const change={fassung:revision,aktiv:false,bisher:consent.meinungen[0].zeit}
      assert.equal((await browser('/api/teilnahme',change,id)).status,200)
    }}
}

test('Only fresh, authentic decisions on invited synthetic accounts grant access',async t=>{
  const {pool,actor,path,origin,token,invites}=await fixture(t)
  const other=randomUUID()
  await pool.query(`INSERT INTO mitte.konto(uid,mail,name,teilnahme)
    VALUES($1,'lea@example.invalid','Lea Beispiel',$2)`,[other,onSignIn({meinungen:revision})])
  await writeFile(path,JSON.stringify({[actor]:'Kim',[other]:'Lea',[randomUUID()]:'Unknown'}))
  assert.deepEqual(await invites(),new Map([[actor,'Kim']]))
  assert.throws(()=>liveInvites(readInvites(path),{origin:'https://example.org',token}),/private/)
  assert.throws(()=>liveInvites(readInvites(path),{origin}),/private/)
  assert.equal((await liveInvites(readInvites(path),{origin,token:randomUUID()})()).size,0)
  assert.equal((await fetch(origin+'/development/access',{method:'POST',body:'{}'})).status,403)

  // Replay a previously valid signed answer against a fresh challenge.
  const send=globalThis.fetch
  let saved
  const replay=t.mock.method(globalThis,'fetch',async(...args)=>{
    if (saved) return saved.clone()
    const first=await send(...args)
    saved=first.clone()
    return first
  })
  assert.equal((await invites()).size,1)
  assert.equal((await invites()).size,0)
  replay.mock.restore()

  // A blocked authority cannot extend a grant past the request deadline.
  const lock=await pool.connect()
  try {
    await lock.query('BEGIN')
    await lock.query('LOCK TABLE mitte.konto IN ACCESS EXCLUSIVE MODE')
    assert.equal((await invites()).size,0)
  } finally {
    await lock.query('ROLLBACK')
    lock.release()
  }
  assert.equal((await invites()).size,1)
  await writeFile(path,'{}')
  assert.equal((await invites()).size,0)
})

async function running(t) {
  const testSite=await fixture(t)
  const {scope,actor,invites}=testSite
  const open=await pilotDatabase(scope)
  const store=await open()
  const ready=Promise.withResolvers(),worker=Promise.withResolvers(),removed=[]
  const manager=await createManager({store,invites,baseCommit,
    async runWorker({signal,authorizeModel}) {
      for (let turn=0;turn<3;turn++) await authorizeModel({signal})
      ready.resolve(signal)
      return worker.promise
    },
    async stopWorker(id) { removed.push(id) }
  })
  scope.after(()=>manager.close())
  const send=(body,id)=>manager.request({actor,id,body:{operationId:randomUUID(),...body}})
  await send({action:'connect',connectionRevision:0})
  const {id}=await send({baseCommit,prompt:'Ausgangscommit anzeigen'})
  await send({action:'approve',connectionRevision:1},id)
  const signal=await ready.promise
  async function final() {
    for (let retry=0;retry<200;retry++) {
      const session=await store.read(id)
      if (!['queued','running','stopping'].includes(session.status)) return session
      await delay(20)
    }
    assert.fail('Worker did not reach a final state')
  }
  return {...testSite,id,signal,manager,store,removed,finish:()=>worker.resolve(result),final}
}

test('Signing out and closing the Dev listener leave the independent account check alive',{timeout:15000},async t=>{
  const job=await running(t)
  assert.equal((await job.browser('/abmelden',{})).status,303)
  assert.equal((await job.browser('/api/stand')).status,401)
  await job.stopSite()
  await job.manager.reconcile()
  assert.equal(job.signal.aborted,false)
  job.finish()
  assert.equal((await job.final()).status,'completed')
})

test('Withdrawal of MITTE consent fences a result that arrives before the next heartbeat',{timeout:15000},async t=>{
  const job=await running(t)
  await job.withdraw()
  job.finish()
  const session=await job.final()
  assert.notEqual(session.status,'completed')
  assert.equal(session.patch,undefined)
  await job.manager.reconcile()
  await assert.rejects(job.manager.request({actor:job.actor,id:job.id}),{status:403})
  assert.equal((await job.store.connection(job.actor)).expires,null)
})

for (const reason of ['deactivation','authority loss']) {
  test('The heartbeat terminates work without a browser on '+reason,{timeout:15000},async t=>{
    const job=await running(t)
    if (reason==='deactivation') await job.pool.query('UPDATE mitte.konto SET aktiv=false WHERE uid=$1',[job.actor])
    else await job.disconnect()
    const session=await job.final()
    assert.equal(job.signal.aborted,true)
    assert.deepEqual(job.removed,[job.id])
    assert.equal(session.status,'stopped')
    job.finish()
    await assert.rejects(job.manager.request({actor:job.actor,id:job.id}),{status:403})
    assert.equal((await job.store.read(job.id)).patch,undefined)
    assert.equal((await job.store.connection(job.actor)).expires,null)
  })
}
