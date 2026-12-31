const test = require('node:test')
const assert = require('node:assert/strict')
const {geeignet} = require('../apple-profil.cjs')

const kennung = '0123456789.de.mitte.os'
const domains = 'com.apple.developer.associated-domains'
const app = 'com.apple.application-identifier'

test('Das Mac-Profil muss Passkeys und Weblinks gemeinsam zulassen', () => {
  const profil = {
    Platform: ['OSX'], ProvisionsAllDevices: true, ExpirationDate: new Date(Date.now() + 60000),
    Entitlements: {[domains]: '*', [app]: kennung, 'com.apple.developer.team-identifier': '0123456789'}
  }
  const mitRechten = werte => geeignet({...profil, Entitlements: {...profil.Entitlements, ...werte}})
  assert.ok(geeignet(profil))
  assert.ok(mitRechten({[domains]: ['webcredentials:mitte.de', 'applinks:mitte.de']}))
  assert.ok(!mitRechten({[domains]: ['webcredentials:mitte.de']}))
  assert.ok(!mitRechten({[domains]: ['applinks:mitte.de']}))
  assert.ok(!mitRechten({[domains]: ['webcredentials:staging.mitte.de']}))
  assert.ok(!mitRechten({[app]: '0123456789.*'}))
  assert.ok(!mitRechten({[app]: '9876543210.de.mitte.os'}))
  assert.ok(!geeignet({...profil, Platform: ['iOS']}))
  assert.ok(!geeignet({...profil, ProvisionsAllDevices: false}))
  assert.ok(!geeignet({...profil, ExpirationDate: new Date(0)}))
})

test('Weblinks sind auf dieselben Inhaltsseiten begrenzt, Passkeys bleiben erhalten', async () => {
  const {default: dienst} = await import('../../macos/zuordnung.mjs')
  const adresse = 'https://mitte.de/.well-known/apple-app-site-association'
  const anfrage = (url = adresse, method = 'GET', id = kennung) =>
    dienst.fetch(new Request(url, {method}), {MITTE_MAC_KENNUNG: id})
  const antwort = anfrage()
  assert.equal(antwort.status, 200)
  assert.equal(antwort.headers.get('Content-Type'), 'application/json')
  assert.equal(antwort.headers.get('Set-Cookie'), null)
  const daten = await antwort.json()
  assert.deepEqual(daten.webcredentials, {apps: [kennung]})
  const [regel] = daten.applinks.details
  assert.deepEqual(regel.appIDs, [kennung])
  const ausnahmen = ['/os/mitglieder/bewerbungen', '/os/mitglieder/bewerbungen/*']
  // Apple wertet die erste passende Regel aus. Bewerbungen müssen vor dem Profilmuster stehen.
  assert.deepEqual(regel.components.slice(0, ausnahmen.length), ausnahmen.map(pfad => ({'/': pfad, exclude: true})))
  const pfade = regel.components.filter(k => !k.exclude).map(k => k['/'])
  assert.ok(pfade.includes('/os/mitglieder/*'))
  for (const pfad of ['/os/termine/*','/os/konferenz/*','/os/frage/*','/os/aufgabe/*','/os/wissen/*']) assert.ok(pfade.includes(pfad))
  assert.ok(!pfade.some(p => /download|anmelden|verbinden|konto|im-browser/.test(p) || p === '/os/*'))
  const windows = 'https://mitte.de/.well-known/windows-app-web-link'
  assert.equal(anfrage(windows).status, 503)
  const familie = 'Mitte.Weblinks_0123456789abc'
  const win = url => dienst.fetch(new Request(url), {MITTE_WINDOWS_PAKETFAMILIE: familie})
  assert.deepEqual(await win(windows).json(), [{packageFamilyName: familie, paths: pfade, excludePaths: ausnahmen}])
  assert.equal(win(windows + '?extra').status, 404)
  assert.equal(win(windows.replace('mitte.de', 'staging.mitte.de')).status, 404)
  assert.equal(await anfrage(adresse, 'HEAD').text(), '')
  assert.equal(anfrage(adresse, 'PUT').status, 405)
  assert.equal(anfrage(adresse, 'GET', 'andere.app').status, 503)
  assert.equal(anfrage(adresse.replace('mitte.de', 'staging.mitte.de')).status, 404)
  assert.equal(anfrage('https://mitte.de/os/').status, 404)
})

test('Nur der iPhone-Client übernimmt den mobilen Rücksprung', async () => {
  const {default: dienst} = await import('../../macos/zuordnung.mjs')
  const adresse = 'https://mitte.de/.well-known/apple-app-site-association'
  const anfrage = id => dienst.fetch(new Request(adresse), {MITTE_MAC_KENNUNG:kennung, MITTE_IOS_KENNUNG:id}).json()
  const id = kennung + '.iphone'
  const daten = await anfrage(id)
  assert.deepEqual(daten.webcredentials.apps, [kennung, id])
  const [mac, ios] = daten.applinks.details
  assert.deepEqual(ios.appIDs,[id])
  assert.ok(ios.components.some(c => c['/'] === '/api/v1/auth/callback'))
  for (const weg of ['konferenz', 'aufgabe', 'entscheidung', 'aufgaben/roadmap']) {
    assert.ok(ios.components.some(c => c['/'] === '/os/' + weg + '/????????-????-????-????-????????????'))
  }
  assert.ok(!mac.components.some(c => c['/'].startsWith('/api/')))
  assert.ok(!ios.components.some(c => /anmelden|mcp|konto/.test(c['/'])))
  assert.deepEqual(ios.components.filter(c=>c['/'].includes('bewerbungen')), [
    {'/':'/os/mitglieder/bewerbungen/neu',exclude:true},
    {'/':'/os/mitglieder/bewerbungen'},{'/':'/os/mitglieder/bewerbungen/*'}
  ])
  assert.ok(ios.components.some(c=>c['/']==='/os/fragen/vorstellungen'))
  assert.deepEqual((await anfrage('unbekannt')).applinks.details, [mac])
})
