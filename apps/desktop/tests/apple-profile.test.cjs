const test = require('node:test')
const assert = require('node:assert/strict')
const {geeignet: suitable} = require('../apple-profile.cjs')

const identifier = '0123456789.de.mitte.os'
const domains = 'com.apple.developer.associated-domains'
const app = 'com.apple.application-identifier'

test('The Mac profile must allow passkeys and web links together', () => {
  const profile = {
    Platform: ['OSX'], ProvisionsAllDevices: true, ExpirationDate: new Date(Date.now() + 60000),
    Entitlements: {[domains]: '*', [app]: identifier, 'com.apple.developer.team-identifier': '0123456789'}
  }
  const withPermissions = values => suitable({...profile, Entitlements: {...profile.Entitlements, ...values}})
  assert.ok(suitable(profile))
  assert.ok(withPermissions({[domains]: ['webcredentials:mitte.de', 'applinks:mitte.de']}))
  assert.ok(!withPermissions({[domains]: ['webcredentials:mitte.de']}))
  assert.ok(!withPermissions({[domains]: ['applinks:mitte.de']}))
  assert.ok(!withPermissions({[domains]: ['webcredentials:staging.mitte.de']}))
  assert.ok(!withPermissions({[app]: '0123456789.*'}))
  assert.ok(!withPermissions({[app]: '9876543210.de.mitte.os'}))
  assert.ok(!suitable({...profile, Platform: ['iOS']}))
  assert.ok(!suitable({...profile, ProvisionsAllDevices: false}))
  assert.ok(!suitable({...profile, ExpirationDate: new Date(0)}))
})

test('Web links are limited to the same content pages, passkeys are preserved', async () => {
  const {default: service} = await import('../../macos/association.mjs')
  const address = 'https://mitte.de/.well-known/apple-app-site-association'
  const request = (url = address, method = 'GET', id = identifier) =>
    service.fetch(new Request(url, {method}), {MITTE_MAC_KENNUNG: id})
  const reply = request()
  assert.equal(reply.status, 200)
  assert.equal(reply.headers.get('Content-Type'), 'application/json')
  assert.equal(reply.headers.get('Set-Cookie'), null)
  const data = await reply.json()
  assert.deepEqual(data.webcredentials, {apps: [identifier]})
  const [rule] = data.applinks.details
  assert.deepEqual(rule.appIDs, [identifier])
  const exceptions = ['/os/mitglieder/bewerbungen', '/os/mitglieder/bewerbungen/*']
  // Apple evaluates the first matching rule. Applications must come before the profile
  // pattern.
  assert.deepEqual(rule.components.slice(0, exceptions.length), exceptions.map(path => ({'/': path, exclude: true})))
  const paths = rule.components.filter(k => !k.exclude).map(k => k['/'])
  assert.ok(paths.includes('/os/mitglieder/*'))
  for (const path of ['/os/termine/*','/os/konferenz/*','/os/frage/*','/os/aufgabe/*','/os/wissen/*']) assert.ok(paths.includes(path))
  assert.ok(!paths.some(p => /download|anmelden|verbinden|konto|im-browser/.test(p) || p === '/os/*'))
  const windows = 'https://mitte.de/.well-known/windows-app-web-link'
  assert.equal(request(windows).status, 503)
  const family = 'Mitte.Weblinks_0123456789abc'
  const win = url => service.fetch(new Request(url), {MITTE_WINDOWS_PAKETFAMILIE: family})
  assert.deepEqual(await win(windows).json(), [{packageFamilyName: family, paths: paths, excludePaths: exceptions}])
  assert.equal(win(windows + '?extra').status, 404)
  assert.equal(win(windows.replace('mitte.de', 'staging.mitte.de')).status, 404)
  assert.equal(await request(address, 'HEAD').text(), '')
  assert.equal(request(address, 'PUT').status, 405)
  assert.equal(request(address, 'GET', 'andere.app').status, 503)
  assert.equal(request(address.replace('mitte.de', 'staging.mitte.de')).status, 404)
  assert.equal(request('https://mitte.de/os/').status, 404)
})

test('Only the iPhone client takes over the mobile return', async () => {
  const {default: service} = await import('../../macos/association.mjs')
  const address = 'https://mitte.de/.well-known/apple-app-site-association'
  const request = id => service.fetch(new Request(address), {MITTE_MAC_KENNUNG:identifier, MITTE_IOS_KENNUNG:id}).json()
  const id = identifier + '.iphone'
  const data = await request(id)
  assert.deepEqual(data.webcredentials.apps, [identifier, id])
  const [mac, ios] = data.applinks.details
  assert.deepEqual(ios.appIDs,[id])
  assert.ok(ios.components.some(c => c['/'] === '/api/v1/auth/callback'))
  for (const route of ['konferenz', 'aufgabe', 'entscheidung', 'aufgaben/roadmap']) {
    assert.ok(ios.components.some(c => c['/'] === '/os/' + route + '/????????-????-????-????-????????????'))
  }
  assert.ok(!mac.components.some(c => c['/'].startsWith('/api/')))
  assert.ok(!ios.components.some(c => /anmelden|mcp|konto|bewerbungen/.test(c['/'])))
  assert.deepEqual((await request('unbekannt')).applinks.details, [mac])
})
