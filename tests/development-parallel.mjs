// Explicit resource test. Run on a prepared pilot host, outside the default suites.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {test} from 'node:test'
import {setTimeout as delay} from 'node:timers/promises'
import {createManager} from '../apps/development/sessions.mjs'
import {runWorker,stopWorker} from '../apps/development/worker/index.mjs'
import {pilotDatabase} from './development-fixture.mjs'

test('Five invited owners can run independent OpenCode jobs on one pilot host',async t=>{
  const baseCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
  const people=new Map(Array.from({length:5},(_,i)=>[randomUUID(),'Test '+i]))
  let manager
  t.after(async()=>manager?.close())
  const open=await pilotDatabase(t)
  manager=await createManager({store:await open(),invites:async()=>people,baseCommit,runWorker,stopWorker})
  const sessions=await Promise.all([...people].map(async([actor,name],index)=>{
    const {connection}=await manager.request({actor,body:{operationId:randomUUID(),action:'connect',connectionRevision:0}})
    const variant=index%2?'basis':'original'
    const prompt='Beschriftung für '+name+' prüfen.'
    const {id}=await manager.request({actor,body:{operationId:randomUUID(),baseCommit,prompt,variant}})
    return {actor,id,connectionRevision:connection.revision}
  }))
  const start=Date.now()
  await Promise.all(sessions.map(({actor,id,connectionRevision})=>
    manager.request({actor,id,body:{operationId:randomUUID(),action:'approve',connectionRevision}})))
  const results=await Promise.all(sessions.map(async session=>{
    while (Date.now()-start<120000) {
      const current=await manager.request(session)
      if (!['queued','running','stopping'].includes(current.status)) return current
      await delay(500)
    }
    assert.fail('Timed out waiting for final worker state')
  }))
  t.diagnostic('Elapsed seconds '+Math.ceil((Date.now()-start)/1000))
  assert.deepEqual(results.map(item=>item.status),Array(5).fill('completed'))
  for (const [index,session] of sessions.entries()) {
    assert.equal(results[index].preview,index%2?'Basis '+baseCommit.slice(0,10):'Ausgangscommit '+baseCommit.slice(0,7))
    assert.ok(results[index].tests.length)
    assert.equal(results[index].modelRequests,3)
    assert.equal(results[index].id,session.id)
    assert.equal((await manager.request({actor:session.actor})).sessions.length,1)
    const other=sessions[(index+1)%sessions.length]
    await assert.rejects(manager.request({actor:other.actor,id:session.id}),{status:404})
  }
})
