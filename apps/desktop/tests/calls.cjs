// Checks the call window, device access, and ringing with two made-up accounts on this machine.
// Without its own LiveKit server, the test ends before audio transmission.
const assert = require('node:assert/strict')
const {mkdtempSync, realpathSync, writeFileSync} = require('node:fs')
const {rm} = require('node:fs/promises')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {once} = require('node:events')
const {setTimeout: wait} = require('node:timers/promises')
const {_electron} = require('playwright-core')

async function check() {
  const path = join(__dirname, '..')
  const withVideo = !!process.env.LIVEKIT_URL
  if (!withVideo) Object.assign(process.env, {LIVEKIT_URL: 'ws://127.0.0.1:57999', LIVEKIT_API_KEY: 'test', LIVEKIT_API_SECRET: 'x'.repeat(32)})
  const profile = realpathSync(mkdtempSync(join(tmpdir(), 'mitte-anrufe-')))
  writeFileSync(join(profile, 'einstellungen.json'), JSON.stringify({symbol: '6', hinweise: true}))
  const {localService} = await import('../../api/service.mjs')
  const {stagingSite} = await import('../../api/website.mjs')
  const {registration} = await import('../../../tests/profile.mjs')
  const service = localService(':memory:', stagingSite)
  service.listen(0, '127.0.0.1')
  await once(service, 'listening')
  const place = 'http://127.0.0.1:' + service.address().port
  const people = ['Mila', 'Leo'].map(name => ({name, mail: name.toLowerCase() + '@example.org', passwort: 'Testwert-lokal-2026'}))
  const cookies = []
  for (const person of people) {
    const r = await fetch(place + '/registrieren', {method: 'POST', headers: {origin: place}, body: registration(person), redirect: 'manual'})
    cookies.push(r.headers.get('set-cookie').split(';')[0])
  }
  const asLeo = (route, content) => fetch(place + '/api/anrufe' + route, {method: content === undefined ? 'GET' : 'POST',
    headers: {origin: place, cookie: cookies[1], 'X-Mitte-Profil': '2', 'Content-Type': 'application/json'},
    ...(content === undefined ? {} : {body: JSON.stringify(content)})}).then(r => r.json())
  let program
  async function until(test, description) {
    for (let i = 0; i < 100; i++) {
      const value = await test()
      if (value) return value
      await wait(100)
    }
    throw new Error('Zeitüberschreitung bei ' + description)
  }
  const page = part => program.windows().find(f => f.url().includes(part))
  try {
    program = await _electron.launch({executablePath: require('electron'), cwd: path,
      args: ['--user-data-dir=' + profile, '--use-fake-device-for-media-stream', '.'],
      env: {...process.env, MITTE_TEST_ORT: place}, timeout: 15000})
    await program.evaluate(({Notification, systemPreferences}) => {
      globalThis.notices = []
      Notification.isSupported = () => true
      Notification.prototype.show = function () { globalThis.notices.push(this) }
      if (systemPreferences.askForMediaAccess) systemPreferences.askForMediaAccess = async () => true
      systemPreferences.getMediaAccessStatus = () => 'granted'
    })
    const web = await until(() => page(place + '/'), 'Arbeitsbereich')
    web.setDefaultTimeout(8000)
    await web.fill('[name=mail]', 'mila@example.org')
    await web.fill('[name=passwort]', 'Testwert-lokal-2026')
    // Submit without a key press, as in app.cjs. The key press gets lost if the window is just changing focus.
    await web.locator('[name=passwort]').evaluate(field => field.form.requestSubmit())
    // On small screens the sidebar is collapsed.
    await web.waitForSelector('#navigation nav', {state: 'attached', timeout: 15000}).catch(async error => {
      const state = await web.evaluate(() => document.readyState + ': ' + document.body.innerText.slice(0, 300))
      throw new Error('Anmeldung nicht abgeschlossen auf ' + web.url() + ', ' + state, {cause: error})
    })
    assert.equal(await web.evaluate(() => 'video' in document.documentElement.dataset), true)
    const access = f => f.evaluate(() => navigator.mediaDevices.getUserMedia({audio: true, video: true})
      .then(s => { s.getTracks().forEach(t => t.stop()); return true }, () => false))
    assert.equal(await access(web), false, 'Der Arbeitsbereich bekommt weder Kamera noch Mikrofon')

    // Leo calls, Mila accepts. The conversation opens next to the workspace.
    await program.evaluate(({BrowserWindow}) => {
      const f = BrowserWindow.getAllWindows()[0]
      f.isFocused = () => false
    })
    const {id} = await asLeo('', {an: 1})
    await web.waitForSelector('.anrufkarte .primaer')
    await until(() => program.evaluate(() => globalThis.notices.length === 1), 'Meldung')
    assert.equal(await program.evaluate(() => globalThis.notices[0].body), 'Eingehender Anruf')
    await web.click('.anrufkarte .primaer')
    const room = await until(() => page('/os/konferenz/' + id), 'Anruffenster')
    room.setDefaultTimeout(8000)
    assert.ok(new URL(web.url()).pathname.startsWith('/os/') && !web.url().includes('konferenz'))
    assert.equal((await until(async () => {
      const a = await asLeo('/' + id)
      return a.status === 'verbunden' && a
    }, 'Annahme')).von, 2)
    assert.equal(await room.evaluate(() => typeof require + typeof window.mitte), 'undefinedundefined')
    assert.equal(await room.locator('#anwesend').count(), 0)
    assert.equal(await access(room), true, 'Das Anruffenster darf Kamera und Mikrofon verwenden')
    assert.equal(await room.evaluate(() => Notification.requestPermission()), 'denied')
    if (withVideo) {
      await room.waitForSelector('#mikrofon[aria-pressed=true]')
      console.log('Mit dem lokalen Videodienst verbunden, Mikrofon an.')
    }
    // From macOS 15 on, the system opens its own picker. It cannot be operated here.
    if (process.platform !== 'darwin') {
      // The browser requires a click for sharing. Here the test flag takes care of it.
      const share = inRoom => program.evaluate(({webContents}, room) => webContents.getAllWebContents()
        .find(w => w.getURL().startsWith('http') && w.getURL().includes('/konferenz/') === room).executeJavaScript(`navigator.mediaDevices.getDisplayMedia({video: true})
          .then(s => { s.getTracks().forEach(t => t.stop()); return true }, () => false)`, true), inRoom)
      for (const choice of ['abbrechen', 'teilen']) {
        const result = share(true)
        result.catch(() => {})
        const selection = await until(() => page('/screen-share.html'), 'Auswahl des Bildschirms')
        await selection.waitForSelector('#quellen label')
        if (process.env.MITTE_BILDER) await selection.screenshot({path: join(process.env.MITTE_BILDER, 'Freigabe.png')})
        assert.equal(await selection.locator('[type=submit]').isDisabled(), true)
        if (choice === 'teilen') await selection.locator('#quellen label').first().click()
        // The window closes with the click. The next line checks the result.
        await selection.click(choice === 'teilen' ? '[type=submit]' : '#abbrechen').catch(() => {})
        assert.equal(await result, choice === 'teilen')
        await until(() => !page('/screen-share.html'), 'Schließen der Auswahl')
      }
      assert.equal(await share(false), false, 'Der Arbeitsbereich darf den Bildschirm nicht teilen')
    }
    if (process.env.MITTE_BILDER) await room.screenshot({path: join(process.env.MITTE_BILDER, 'Anruffenster.png')})

    // Closing the window hangs up.
    await room.close({runBeforeUnload: true})
    await until(async () => (await asLeo('/' + id)).status === 'beendet', 'Auflegen beim Schließen')
    assert.ok(!web.isClosed())

    // Outgoing: The button opens the same window, the link afterwards leads to the main
    // window.
    await web.goto(place + '/os/nachrichten/mitglied-Leo')
    await web.click('.kopf [data-aktion=anrufen]')
    const second = await until(() => page('/os/konferenz/'), 'ausgehenden Anruf')
    const {anruf: call} = await asLeo('')
    assert.equal(call.name, 'Mila')
    await asLeo('/' + call.id + '/beenden', {})
    if (withVideo) {
      await second.getByText('Anruf abgelehnt').waitFor({timeout: 8000})
      await second.click('#termin')
      await until(() => second.isClosed(), 'Schließen nach dem Anruf')
      await web.waitForURL('**/os/nachrichten/mitglied-Leo')
    }
    console.log('Anruffenster, Gerätezugriff, Bildschirmauswahl und Auflegen geprüft.')
  } finally {
    const process = program?.process()
    await program?.evaluate(({app}) => app.exit(0)).catch(() => {})
    if (process) await until(() => process.exitCode !== null || process.signalCode !== null, 'Beenden der Test-App')
    service.closeAllConnections()
    await new Promise(done => service.close(done))
    await rm(profile, {recursive: true, force: true, maxRetries: 8, retryDelay: 150})
  }
}
check().catch(error => { console.error(error); process.exitCode = 1 })
