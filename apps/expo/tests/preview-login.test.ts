import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { registerHooks } from 'node:module'
import { afterEach, test } from 'node:test'

import { nativeOrigin, previewOrigin } from '../src/domain/native-origin.ts'
import { browser } from './preview-browser.ts'

delete process.env.EXPO_PUBLIC_MITTE_SERVER
const source = new URL('../src/', import.meta.url)
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react-native') return next(new URL('./native-session.ts', import.meta.url).href, context)
    if (specifier === 'expo-crypto' || specifier === 'expo-web-browser') {
      return next(new URL('./preview-browser.ts', import.meta.url).href, context)
    }
    if (specifier.startsWith('@/')) return next(new URL(specifier.slice(2) + '.ts', source).href, context)
    if (specifier.startsWith('.') && context.parentURL?.startsWith(source.href) && !specifier.endsWith('.ts')) {
      return next(specifier + '.ts', context)
    }
    return next(specifier, context)
  }
})
const { previewLogin } = await import('../src/data/preview-login.ts')
const { getWorkspace, signedOut } = await import('../src/data/workspace.ts')
hooks.deregister()
afterEach(() => signedOut(true))

test('Only the isolated native origin and explicit local fixtures are valid', () => {
  assert.equal(nativeOrigin(), 'https://dev.mitte.de')
  assert.equal(nativeOrigin('http://127.0.0.1:4328/'), 'http://127.0.0.1:4328')
  for (const host of ['', 'https://mitte.de', 'https://staging.mitte.de', 'https://dev.mitte.de.evil.test',
    'https://dev.mitte.de@evil.test', 'http://dev.mitte.de', 'http://127.0.0.1:80@evil.test']) {
    assert.throws(() => nativeOrigin(host))
  }
})

test('The app ignores cancellation, wrong states, other callback links and extra parameters', async t => {
  signedOut()
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected request') })
  assert.equal(await previewLogin(), 'cancel')
  for (const change of ['prefix', 'state', 'extra']) {
    t.mock.method(browser, 'open', (start: string, callback: string) => {
      const state = new URL(start).searchParams.get('state')
      const url = (change === 'prefix' ? 'https://example.org/' : callback) + '#state=' +
        (change === 'state' ? 'x'.repeat(43) : state) + '&code=' + 'c'.repeat(43) + (change === 'extra' ? '&x=1' : '')
      return { type: 'success', url }
    })
    assert.equal(await previewLogin(), 'error')
  }
  assert.equal(network.mock.callCount(), 0)
  assert.equal(getWorkspace().phase, 'signedOut')
})

test('Only the matching app sends the verifier and an isolated session still requires consent', async t => {
  signedOut()
  let startUrl = ''
  t.mock.method(browser, 'open', (start: string, callback: string) => {
    startUrl = start
    const state = new URL(start).searchParams.get('state')
    return { type: 'success', url: callback + '#state=' + state + '&code=' + 'c'.repeat(43) }
  })
  const network = t.mock.method(globalThis, 'fetch', (url: string, options: RequestInit) => {
    if (url === previewOrigin + '/__preview/app/exchange') {
      assert.match(startUrl, /^https:\/\/dev\.mitte\.de\/__preview\/app\/start\?code_challenge=[\w-]{43}&state=[\w-]{43}$/)
      const form = new URLSearchParams(String(options.body))
      const verifier = form.get('code_verifier')!
      assert.equal(options.method, 'POST')
      assert.equal(new Headers(options.headers).get('origin'), previewOrigin)
      assert.equal(options.credentials, 'include')
      assert.equal(form.get('code'), 'c'.repeat(43))
      assert.equal(form.size, 2)
      assert.match(verifier, /^[\w-]{43}$/)
      assert.ok(!startUrl.includes(verifier))
      assert.equal(new URL(startUrl).searchParams.get('code_challenge'), createHash('sha256').update(verifier).digest('base64url'))
      return new Response(null, { status: 204 })
    }
    assert.equal(url, previewOrigin + '/api/stand?abgleich=1')
    return Response.json({ nurKonto: { id: 21, mail: 'sample@example.org' } }, { status: 412 })
  })
  assert.equal(await previewLogin(), 'done')
  assert.equal(getWorkspace().phase, 'consent')
  assert.equal(await previewLogin(), 'error')
  assert.equal(network.mock.callCount(), 2)
})

test('A pending system dialog cannot start a second sign-in or complete after sign-out', async t => {
  signedOut()
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected request') })
  t.mock.method(browser, 'open', (start: string, callback: string) => {
    signedOut(true)
    const state = new URL(start).searchParams.get('state')
    return { type: 'success', url: callback + '#state=' + state + '&code=' + 'c'.repeat(43) }
  })
  const pending = previewLogin()
  assert.equal(await previewLogin(), 'error')
  assert.equal(await pending, 'error')
  assert.equal(network.mock.callCount(), 0)
})
