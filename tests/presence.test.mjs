import test from 'node:test'
import assert from 'node:assert/strict'
import { presence } from '../apps/api/presence.mjs'

test('Only activity extends visibility, multiple windows share one entry',t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const online=presence()
  online.melden(1)
  online.melden(2)
  t.mock.timers.tick(299999)
  online.melden(1)
  assert.deepEqual(online.liste(),[1,2])
  t.mock.timers.tick(1)
  assert.deepEqual(online.liste(),[1])
  t.mock.timers.tick(299999)
  assert.deepEqual(online.liste(),[])
})
