import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { registerHooks } from 'node:module'
import { after, afterEach, test } from 'node:test'

import { AppState } from './native-session.ts'

const service = createServer((req, res) => {
  if (req.url === '/stall') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.write('{"partial":')
    return
  }
  res.end('{"ok":true}')
})
service.listen(0, '127.0.0.1')
await once(service, 'listening')
after(() => {
  service.close()
  service.closeAllConnections()
})
const address = service.address()
assert.ok(address && typeof address === 'object')
const origin = 'http://127.0.0.1:' + address.port
process.env.EXPO_PUBLIC_MITTE_SERVER = origin

// Resolve Metro's aliases in this test process only. Exercise the real transport,
// workspace, session and scheduling modules, including delayed HTTP responses.
const source = new URL('../src/', import.meta.url)
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react-native') return next(new URL('./native-session.ts', import.meta.url).href, context)
    if (specifier.startsWith('@/')) return next(new URL(specifier.slice(2) + '.ts', source).href, context)
    if (specifier.startsWith('.') && context.parentURL?.startsWith(source.href) && !specifier.endsWith('.ts')) {
      return next(specifier + '.ts', context)
    }
    return next(specifier, context)
  }
})
const { request } = await import('../src/data/http.ts')
const { getWorkspace, signedOut, synchronize } = await import('../src/data/workspace.ts')
const { confirmCode, renewSession } = await import('../src/data/session.ts')
const { startPolling, noteActivity } = await import('../src/data/polling.ts')
hooks.deregister()

afterEach(() => {
  signedOut()
  AppState.change('active')
})

test('The deadline covers a stalled JSON body and the next request still succeeds', { timeout: 5000 }, async () => {
  const response = await request('/stall', { timeout: 750 })
  assert.equal(response.status, 200)
  await assert.rejects(response.json(), /abort|timeout/i)
  assert.deepEqual(await (await request('/next')).json(), { ok: true })
})

test('A caller can cancel after the server sent its headers', { timeout: 5000 }, async () => {
  const controller = new AbortController()
  const response = await request('/stall', { signal: controller.signal })
  const reading = response.json()
  controller.abort()
  await assert.rejects(reading, /abort/i)
})

function workspace(account: number) {
  return Response.json({
    version: 1, profil: { id: account, name: 'Kim Beispiel' }, fassungen: {},
    daten: { konten: [], projekte: [], aufgaben: [], dokumente: [], feedback: [], fragen: [], teams: [], nachrichten: [] }
  })
}

test('Sign-in restarts polling, backgrounding pauses it, and only activity renews a live session', async context => {
  context.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 })
  const tick = async (ms: number) => {
    context.mock.timers.tick(ms)
    await new Promise(resolve => setImmediate(resolve))
  }
  let reads = 0, renewals = 0
  context.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === origin + '/zweiter-faktor') return Object.defineProperty(new Response(), 'url', { value: origin + '/os/' })
    if (url === origin + '/api/sitzung') { renewals++; return new Response(null, { status: 204 }) }
    assert.ok(url.startsWith(origin + '/api/stand?'))
    return ++reads === 1 ? workspace(1) : new Response(null, { status: 204 })
  })
  assert.equal(startPolling('signedOut'), undefined)
  assert.equal(startPolling('consent'), undefined)
  assert.deepEqual(await confirmCode('123456'), { step: 'done' })
  assert.equal(getWorkspace().phase, 'ready')
  const stop = startPolling(getWorkspace().phase)!
  context.after(stop)
  await tick(2000)
  assert.equal(reads, 2)
  AppState.change('background')
  await tick(60_000)
  assert.equal(reads, 2)
  AppState.change('active')
  await tick(0)
  assert.equal(reads, 3)
  assert.equal(renewals, 0)
  await tick(121_000)
  const before = reads
  noteActivity()
  noteActivity()
  await tick(0)
  assert.equal(reads, before + 1)
  assert.equal(renewals, 1)
  await tick(2000)
  assert.equal(reads, before + 2)
  stop()
  await tick(60_000)
  assert.equal(reads, before + 2)
})

test('An expired renewal cannot sign out a different session or delay its first renewal', async context => {
  const stale = Promise.withResolvers<Response>()
  let renewals = 0
  context.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === origin + '/api/sitzung') return ++renewals === 1 ? stale.promise : new Response(null, { status: 204 })
    return workspace(renewals + 1)
  })
  await synchronize()
  const old = renewSession(1)
  signedOut()
  await synchronize()
  await renewSession(2)
  assert.equal(renewals, 2)
  stale.resolve(new Response(null, { status: 401 }))
  await old
  const current = getWorkspace()
  assert.ok(current.phase === 'ready' && current.profile.id === 2)
})
