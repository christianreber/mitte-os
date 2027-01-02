const {test} = require('node:test')
const assert = require('node:assert/strict')
const {EventEmitter} = require('node:events')
const {execFileSync} = require('node:child_process')
const {mkdtempSync, mkdirSync, existsSync, writeFileSync, rmSync} = require('node:fs')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {merkmal: feature, installation, newlyInstalled, profileFolder} = require('../profile-mac.cjs')
const {zuruecksetzen: reset} = require('../profile.cjs')
const {anmelden: signIn, antwort: reply, gueltig: valid} = require('../passkey-mac.cjs')

function testFolder(t) {
  const path = mkdtempSync(join(tmpdir(), 'mitte-mac-'))
  t.after(() => rmSync(path, {recursive: true, force: true}))
  return path
}

test('Installation, normal start, automatic update, and another copy of the same version', {
  skip: process.platform !== 'darwin'
}, t => {
  const folder = testFolder(t)
  const program = join(folder, 'MacOS', 'Mitte')
  writeFileSync(join(folder, 'Info.plist'), '')
  const fresh = installation(program, '0.2.3')
  const old = {kennung: 'vorher', version: '0.2.2'}
  assert.ok(newlyInstalled(fresh))
  assert.ok(newlyInstalled(fresh, old))
  assert.equal(newlyInstalled(installation(program, fresh.version), fresh), false)
  execFileSync('/usr/bin/xattr', ['-w', feature, fresh.version, fresh.datei])
  assert.equal(newlyInstalled(fresh, old), false)
  assert.equal(newlyInstalled(fresh), false, 'Update einer alten Fassung ohne Installationskennung')
  assert.ok(newlyInstalled(fresh, {...old, version: fresh.version}))
})

test('Reset stays limited to the test profile or the two own default profiles', async t => {
  const base = testFolder(t)
  const [profile, old, probe] = ['Mitte', 'MITTE OS', 'Probe'].map(name => join(base, name))
  for (const folder of [profile, old, probe]) {
    mkdirSync(join(folder, 'Partitions', 'mitte-os'), {recursive: true})
    writeFileSync(join(folder, 'einstellungen.json'), '{}')
    writeFileSync(join(folder, 'symbol-auswaehlen'), '')
    writeFileSync(join(folder, 'behalten'), '')
  }
  const empty = async () => {}
  const session = {closeAllConnections: empty, clearData: empty, clearAuthCache: empty, clearCache: empty, cookies: {flushStore: empty}}
  await reset({sitzung: session, profil: probe, ordnerliste: profileFolder(base, probe), defaultIcon: empty})
  assert.ok(existsSync(join(profile, 'einstellungen.json')))
  assert.ok(existsSync(join(old, 'symbol-auswaehlen')))
  assert.ok(!existsSync(join(probe, 'einstellungen.json')))
  await reset({sitzung: session, profil: profile, ordnerliste: profileFolder(base, profile), defaultIcon: empty})
  for (const folder of [profile, old]) {
    assert.ok(!existsSync(join(folder, 'einstellungen.json')))
    assert.ok(!existsSync(join(folder, 'symbol-auswaehlen')))
    assert.ok(existsSync(join(folder, 'behalten')))
  }
  assert.ok(!existsSync(join(old, 'Partitions', 'mitte-os')))
  assert.ok(existsSync(join(profile, 'Partitions', 'mitte-os')))
})

const place = 'https://mitte.de'
const challenge = Buffer.alloc(32, 7).toString('base64url')
const options = {challenge, rpId: 'mitte.de', userVerification: 'required'}
const data = (flags, extras = {}) => ({
  clientDataJSON: Buffer.from(JSON.stringify({type: 'webauthn.get', origin: place, challenge, ...extras})),
  authenticatorData: Buffer.from([...Buffer.alloc(32), flags, 0, 0, 0, 0]),
  id: Buffer.from([251]), signature: Buffer.from([255]), userHandle: Buffer.from([1])
})

test('macOS requires confirmation for password managers and security keys', {
  skip: process.platform !== 'darwin'
}, t => {
  const program = join(testFolder(t), 'Anfragen')
  execFileSync('xcrun', ['clang', '-O2', '-Wall', '-Werror', '-fobjc-arc', '-Wl,-dead_strip',
    '-Wl,-undefined,dynamic_lookup', '-framework', 'AppKit', '-framework', 'AuthenticationServices',
    '-I', require('node-api-headers').include_dir, join(__dirname, 'PasskeyRequests.m'), '-o', program])
  execFileSync(program)
})

test('Login requires the correct domain, the current request, and user confirmation', () => {
  assert.ok(valid(options))
  for (const deviation of [{challenge: 'kurz'}, {rpId: 'example.org'}, {userVerification: 'preferred'},
    {allowCredentials: [{id: 'abc'}]}]) assert.ok(!valid({...options, ...deviation}))
  for (const flags of [0, 1, 4]) assert.ok(reply(data(flags), challenge).fehler)
  for (const field of [{origin: 'https://example.org'}, {type: 'webauthn.create'}, {crossOrigin: true}, {challenge: 'alt'}]) {
    assert.ok(reply(data(5, field), challenge).fehler)
  }
  const {passkey} = reply(data(5), challenge)
  assert.equal(passkey.id, '-w')
  assert.equal(passkey.rawId, passkey.id)
  assert.equal(passkey.response.signature, '_w')
  assert.equal(passkey.response.userHandle, 'AQ')
})

test('Only a visible login may open the dialog. Switching and canceling allow a new attempt.', async () => {
  const ipcMain = new EventEmitter(), web = new EventEmitter(), view = new EventEmitter()
  let handler, deliver, aborts = 0, visible = false
  ipcMain.handle = (_, fn) => { handler = fn }
  view.isFocused = () => true
  web.isDestroyed = () => false
  web.mainFrame = {url: place + '/anmelden'}
  const e = {sender: web, senderFrame: web.mainFrame}
  signIn({ipcMain, web, fenster: view, ort: place, sichtbar: () => visible, laden: () => ({
    start(bytes, done) { assert.equal(bytes.toString('base64url'), challenge); deliver = done },
    abbrechen() { aborts++ }
  })})
  assert.ok((await handler(e, options)).fehler)
  visible = true
  assert.ok((await handler({...e, senderFrame: {...web.mainFrame}}, options)).fehler)
  web.mainFrame.url = place + '/os/'
  assert.ok((await handler(e, options)).fehler)
  assert.equal(deliver, undefined)
  web.mainFrame.url = place + '/zweiter-faktor'
  const first = handler(e, options)
  assert.ok((await handler(e, options)).fehler)
  web.emit('did-start-navigation', {isMainFrame: true, isSameDocument: false})
  deliver(data(5))
  assert.equal((await first).fehler, 'abbruch')
  const second = handler(e, options)
  ipcMain.emit('passkey-abbrechen', e)
  assert.equal((await second).fehler, 'abbruch')
  assert.equal(aborts, 2)
  const third = handler(e, options)
  deliver(data(5))
  assert.ok((await third).passkey)
})
