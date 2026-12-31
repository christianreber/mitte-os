const assert = require('node:assert/strict')
const {mkdtemp, rm} = require('node:fs/promises')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {pfad: path, symbolwahl: iconChoice, windowPage} = require('./test-version.cjs')
const {setTimeout: wait} = require('node:timers/promises')
const {_electron} = require('playwright-core')

// The login form comes from the local service. This separate, ephemeral
// session answers all HTTPS requests itself and uses no passkey.
async function macSignIn(program, place) {
  const html = await (await fetch(place + '/anmelden?weiter=%2Fos%2Faufgaben')).text()
  const script = await (await fetch(place + '/os/passkey.js')).text()
  const isOpen = program.waitForEvent('window', {timeout: 8000})
  await program.evaluate(({BrowserWindow, session, ipcMain}, {html, skript: script, preload}) => {
    const partition = 'anmeldetest'
    const test = session.fromPartition(partition)
    globalThis.requests = 0
    test.protocol.handle('https', async r => {
      const path = new URL(r.url).pathname
      if (path === '/anmelden') return new Response(html, {headers: {'Content-Type': 'text/html'}})
      if (path === '/os/passkey.js') return new Response(script, {headers: {'Content-Type': 'text/javascript'}})
      if (path === '/api/passkeys/anmelden' && r.method === 'PUT') {
        globalThis.requests++
        return Response.json({rpId: 'mitte.de', userVerification: 'required'})
      }
      if (path === '/zweiter-faktor' && r.method === 'POST') {
        const fields = new URLSearchParams(await r.text())
        globalThis.result = [fields.get('weiter'), JSON.parse(fields.get('passkey')).id]
        return new Response('Fertig')
      }
      return new Response('', {status: 404})
    })
    ipcMain.handle('passkey', () => globalThis.requests === 1 ? {fehler: 'abbruch'} : {passkey: {id: 'probe'}})
    globalThis.probe = new BrowserWindow({webPreferences: {
      partition, preload, sandbox: true, contextIsolation: true, additionalArguments: ['--mitte-passkey']
    }})
    void globalThis.probe.loadURL('https://mitte.de/anmelden')
  }, {html, skript: script, preload: join(__dirname, '../workspace.cjs')})
  const page = await isOpen
  page.setDefaultTimeout(5000)
  const button = page.locator('#passkey-anmelden')
  await button.waitFor()
  await button.evaluate(e => e.click())
  assert.equal(await program.evaluate(() => globalThis.requests), 0)
  await button.click()
  await page.getByText('Es wurde kein Passkey verwendet.', {exact: false}).waitFor()
  assert.ok(await button.isEnabled())
  await button.press('Enter')
  await page.waitForURL('https://mitte.de/zweiter-faktor')
  assert.equal(await program.evaluate(() => globalThis.requests), 2)
  assert.deepEqual(await program.evaluate(() => globalThis.result), ['/os/aufgaben', 'probe'])
  await page.close()
  console.log('Mac-Anmeldeformular, Abbruch, erneuter Versuch und Rücksprung geprüft.')
}

async function check() {
  const windows = process.platform === 'win32'
  const {testEnvironment} = await import('../../../tests/test-environment.mjs')
  const {onSignIn, revision} = await import('../../staging/participation.mjs')
  const closing = []
  const profile = await mkdtemp(join(tmpdir(), 'mitte-passkey-'))
  let program
  try {
    const u = await testEnvironment({after: fn => closing.push(fn)}, Number(process.env.MITTE_TEST_PASSKEY_PORT || 4362), false, false, 'localhost')
    const uid = crypto.randomUUID(), password = crypto.randomUUID()
    u.konten.set(uid, password)
    u.faktoren.add(uid)
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',
      ['kim@example.org', 'Kim', uid, onSignIn({meinungen: revision})])
    const launch = () => _electron.launch({
      executablePath: require(join(path, 'node_modules/electron')), args: ['--user-data-dir=' + profile, '.'],
      cwd: path, env: {...process.env, MITTE_TEST_ORT: u.ort}, timeout: 15000
    })
    async function setUp() {
      program = await launch()
      for (let i = 0; i < 100; i++) {
        const frame = program.windows().find(w => w.url().endsWith(windowPage))
        if (frame) return frame
        await wait(100)
      }
      assert.fail('Einrichtung fehlt')
    }
    const frame = await setUp()
    await frame.locator('.motive label').nth(1).click({timeout: 10000})
    await frame.locator('form [type=submit]').click({timeout: 10000})
    const page = program.windows().find(w => w !== frame)
    page.setDefaultTimeout(8000)
    await page.waitForURL(u.ort + '/anmelden**')
    // Before the simulation, check that Electron really activates the macOS
    // provider.
    if (windows) assert.equal(await page.evaluate(() => PublicKeyCredential.isConditionalMediationAvailable()), false)
    else assert.equal(await page.evaluate(() => PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()), true)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', {options: {protocol: 'ctap2', transport: 'internal',
      hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true}})
    // Even if Electron offers suggestions, only the click may start the system picker.
    if (!windows) await page.addInitScript(() => {
      PublicKeyCredential.isConditionalMediationAvailable = async () => true
    })
    let requests = 0
    page.on('request', request => {
      if (request.url() === u.ort + '/api/passkeys/anmelden') requests++
    })
    await page.reload()
    const button = page.locator('#passkey-anmelden')
    await page.focus('[name=mail]')
    assert.equal(requests, 0, 'Kein automatischer Passkey-Vorschlag in der Desktop-App')
    await button.click()
    await page.getByText('Es wurde kein Passkey verwendet.', {exact: false}).waitFor()
    assert.equal(requests, 1)
    assert.ok(await button.isEnabled())
    await page.fill('[name=mail]', 'kim@example.org')
    await page.fill('[name=passwort]', password)
    await page.click('form button.weiter')
    await page.fill('[name=code]', '123456')
    await page.click('form button.weiter')
    await page.waitForURL(u.ort + '/os/')
    await page.goto(u.ort + '/os/konto/sicherheit')
    await page.click('#passkey-neu')
    await page.fill('#bestaetigung-passwort', password)
    await page.fill('#bestaetigung-code', '123456')
    await page.click('#bestaetigen')
    await page.getByText('Passkey jetzt einrichten', {exact: true}).click()
    await page.locator('#passkeyinfo', {hasText: 'Passkey eingerichtet'}).waitFor()
    if (!await page.locator('#profilknopf').isVisible()) await page.click('header [data-aktion=menue]')
    await page.click('#profilknopf')
    await page.click('[data-aktion=konto-abmelden]')
    if (iconChoice) await frame.locator('form [type=submit]').click({timeout: 5000})
    await button.waitFor()
    await page.goto(u.ort + '/anmelden?weiter=%2Fos%2Faufgaben')
    await program.evaluate(({dialog}) => {
      globalThis.selection = []
      dialog.showMessageBox = async (_window, {buttons, cancelId}) => {
        globalThis.selection.push(buttons)
        return {response: globalThis.selection.length === 1 ? cancelId : 0}
      }
    })
    // Windows takes the single confirmed match without further selection.
    if (!windows) {
      await button.click()
      await page.getByText('Es wurde kein Passkey verwendet.', {exact: false}).waitFor()
      assert.ok(await button.isEnabled())
    }
    assert.equal((await u.pool.query('SELECT 1 FROM mitte.passkey WHERE benutzt IS NOT NULL')).rowCount, 0)
    await button.press('Enter')
    await page.waitForURL(u.ort + '/os/aufgaben')
    assert.deepEqual(await program.evaluate(() => globalThis.selection), windows ? [] : Array(2).fill(['kim@example.org', 'Abbrechen']))
    await page.getByRole('heading', {name: 'Aufgaben', exact: true, level: 1}).waitFor()
    assert.equal((await u.pool.query('SELECT 1 FROM mitte.passkey WHERE benutzt IS NOT NULL')).rowCount, 1)
    console.log('Passwort, Einrichtung und Anmeldung mit virtuellem Passkey in der Desktop-App geprüft.')
    if (iconChoice) {
      await page.evaluate(() => localStorage.setItem('test', 'vorhanden'))
      await program.evaluate(({app, dialog}) => {
        app.relaunch = () => { globalThis.restart = true }
        app.once('will-quit', () => { if (!globalThis.restart) app.exit(1) })
        dialog.showErrorBox = () => app.exit(1)
      })
      const reset = confirmed => program.evaluate(async ({Menu, dialog}, yes) => {
        dialog.showMessageBox = async (_window, {buttons, defaultId, cancelId}) => {
          if (defaultId !== 0 || cancelId !== 0 || buttons[0] !== 'Abbrechen') throw new Error('Bestätigung fehlt')
          return {response: yes ? 1 : cancelId}
        }
        const entry = Menu.getApplicationMenu().items[0].submenu.items.find(e => e.label.startsWith('Mitte vollständig'))
        await entry.click()
      }, confirmed)
      await reset(false)
      assert.equal(await page.evaluate(() => localStorage.getItem('test')), 'vorhanden')
      assert.equal(page.url(), u.ort + '/os/aufgaben')
      await page.evaluate(() => { window.onbeforeunload = e => { e.preventDefault(); e.returnValue = true } })
      try {
        await reset(true)
        let statusMessage
        for (let i = 0; i < 50 && !statusMessage; i++) {
          statusMessage = program.windows().find(w => w.url().endsWith(windowPage + '#meldung'))
          if (!statusMessage) await wait(100)
        }
        assert.ok(statusMessage, 'Hinweis zu offenen Änderungen fehlt')
        await statusMessage.getByText(/Änderungen gespeichert/).waitFor({timeout: 5000})
        assert.equal(await page.evaluate(() => localStorage.getItem('test')), 'vorhanden')
      } finally { await page.evaluate(() => { window.onbeforeunload = null }) }
      const process = program.process()
      const end = program.waitForEvent('close', {timeout: 12000})
      await reset(true)
      await end
      if (process.exitCode === null) await require('node:events').once(process, 'exit')
      assert.equal(process.exitCode, 0)
      program = undefined
      const fresh = await setUp()
      assert.equal(await fresh.locator(':checked').inputValue({timeout: 5000}), '6')
      await fresh.locator('form [type=submit]').click()
      const signIn = program.windows().find(w => w !== fresh)
      await signIn.waitForURL(u.ort + '/anmelden**', {timeout: 8000})
      assert.equal(await signIn.evaluate(() => localStorage.getItem('test')), null)
      assert.equal((await u.pool.query('SELECT 1 FROM mitte.passkey')).rowCount, 1)
      console.log('Zurücksetzen abgebrochen, bestätigt und nach dem Neustart geprüft.')
      if (!windows) await macSignIn(program, u.ort)
    }
  } finally {
    await program?.close()
    for (const end of closing.reverse()) await end()
    await rm(profile, {recursive: true, force: true, maxRetries: 8, retryDelay: 150})
  }
}
check().catch(error => { console.error(error); process.exitCode = 1 })
