// Prüft Anruffenster, Gerätezugriff und Klingeln mit zwei erfundenen Konten auf diesem Rechner.
// Ohne eigenen LiveKit-Server endet der Test vor der Tonübertragung.
const assert = require('node:assert/strict')
const {mkdtempSync, realpathSync, writeFileSync} = require('node:fs')
const {rm} = require('node:fs/promises')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {once} = require('node:events')
const {setTimeout: warten} = require('node:timers/promises')
const {_electron} = require('playwright-core')

async function pruefen() {
  const pfad = join(__dirname, '..')
  const mitVideo = !!process.env.LIVEKIT_URL
  if (!mitVideo) Object.assign(process.env, {LIVEKIT_URL: 'ws://127.0.0.1:57999', LIVEKIT_API_KEY: 'test', LIVEKIT_API_SECRET: 'x'.repeat(32)})
  const profil = realpathSync(mkdtempSync(join(tmpdir(), 'mitte-anrufe-')))
  writeFileSync(join(profil, 'einstellungen.json'), JSON.stringify({symbol: '6', hinweise: true}))
  const {lokalerDienst} = await import('../../api/dienst.mjs')
  const {stagingseite} = await import('../../api/website.mjs')
  const {registrierung} = await import('../../../tests/profil.mjs')
  const dienst = lokalerDienst(':memory:', stagingseite)
  dienst.listen(0, '127.0.0.1')
  await once(dienst, 'listening')
  const ort = 'http://127.0.0.1:' + dienst.address().port
  const personen = ['Mila', 'Leo'].map(name => ({name, mail: name.toLowerCase() + '@example.org', passwort: 'Testwert-lokal-2026'}))
  const kekse = []
  for (const person of personen) {
    const r = await fetch(ort + '/registrieren', {method: 'POST', headers: {origin: ort}, body: registrierung(person), redirect: 'manual'})
    kekse.push(r.headers.get('set-cookie').split(';')[0])
  }
  const alsLeo = (weg, inhalt) => fetch(ort + '/api/anrufe' + weg, {method: inhalt === undefined ? 'GET' : 'POST',
    headers: {origin: ort, cookie: kekse[1], 'X-Mitte-Profil': '2', 'Content-Type': 'application/json'},
    ...(inhalt === undefined ? {} : {body: JSON.stringify(inhalt)})}).then(r => r.json())
  let programm
  async function bis(test, beschreibung) {
    for (let i = 0; i < 100; i++) {
      const wert = await test()
      if (wert) return wert
      await warten(100)
    }
    throw new Error('Zeitüberschreitung bei ' + beschreibung)
  }
  const seite = teil => programm.windows().find(f => f.url().includes(teil))
  try {
    programm = await _electron.launch({executablePath: require('electron'), cwd: pfad,
      args: ['--user-data-dir=' + profil, '--use-fake-device-for-media-stream', '.'],
      env: {...process.env, MITTE_TEST_ORT: ort}, timeout: 15000})
    await programm.evaluate(({Notification, systemPreferences}) => {
      globalThis.hinweise = []
      Notification.isSupported = () => true
      Notification.prototype.show = function () { globalThis.hinweise.push(this) }
      if (systemPreferences.askForMediaAccess) systemPreferences.askForMediaAccess = async () => true
      systemPreferences.getMediaAccessStatus = () => 'granted'
    })
    const web = await bis(() => seite(ort + '/'), 'Arbeitsbereich')
    web.setDefaultTimeout(8000)
    await web.fill('[name=mail]', 'mila@example.org')
    await web.fill('[name=passwort]', 'Testwert-lokal-2026')
    // Wie in app.cjs ohne Tastendruck absenden. Der geht verloren, wenn das Fenster gerade den Fokus wechselt.
    await web.locator('[name=passwort]').evaluate(feld => feld.form.requestSubmit())
    // Auf kleinen Bildschirmen ist die Seitenleiste eingeklappt.
    await web.waitForSelector('#navigation nav', {state: 'attached', timeout: 15000}).catch(async fehler => {
      const stand = await web.evaluate(() => document.readyState + ': ' + document.body.innerText.slice(0, 300))
      throw new Error('Anmeldung nicht abgeschlossen auf ' + web.url() + ', ' + stand, {cause: fehler})
    })
    assert.equal(await web.evaluate(() => 'video' in document.documentElement.dataset), true)
    const zugriff = f => f.evaluate(() => navigator.mediaDevices.getUserMedia({audio: true, video: true})
      .then(s => { s.getTracks().forEach(t => t.stop()); return true }, () => false))
    assert.equal(await zugriff(web), false, 'Der Arbeitsbereich bekommt weder Kamera noch Mikrofon')

    // Leo ruft an, Mila nimmt an. Das Gespräch öffnet sich neben dem Arbeitsbereich.
    await programm.evaluate(({BrowserWindow}) => {
      const f = BrowserWindow.getAllWindows()[0]
      f.isFocused = () => false
    })
    const {id} = await alsLeo('', {an: 1})
    await web.waitForSelector('.anrufkarte .primaer')
    await bis(() => programm.evaluate(() => globalThis.hinweise.length === 1), 'Meldung')
    assert.equal(await programm.evaluate(() => globalThis.hinweise[0].body), 'Eingehender Anruf')
    await web.click('.anrufkarte .primaer')
    const raum = await bis(() => seite('/os/konferenz/' + id), 'Anruffenster')
    raum.setDefaultTimeout(8000)
    assert.ok(new URL(web.url()).pathname.startsWith('/os/') && !web.url().includes('konferenz'))
    assert.equal((await bis(async () => {
      const a = await alsLeo('/' + id)
      return a.status === 'verbunden' && a
    }, 'Annahme')).von, 2)
    assert.equal(await raum.evaluate(() => typeof require + typeof window.mitte), 'undefinedundefined')
    assert.equal(await raum.locator('#anwesend').count(), 0)
    assert.equal(await zugriff(raum), true, 'Das Anruffenster darf Kamera und Mikrofon verwenden')
    assert.equal(await raum.evaluate(() => Notification.requestPermission()), 'denied')
    if (mitVideo) {
      await raum.waitForSelector('#mikrofon[aria-pressed=true]')
      console.log('Mit dem lokalen Videodienst verbunden, Mikrofon an.')
    }
    // Ab macOS 15 öffnet das System seine eigene Auswahl. Sie lässt sich hier nicht bedienen.
    if (process.platform !== 'darwin') {
      // Der Browser verlangt für die Freigabe einen Klick. Hier übernimmt ihn die Testkennzeichnung.
      const teilen = imRaum => programm.evaluate(({webContents}, raum) => webContents.getAllWebContents()
        .find(w => w.getURL().startsWith('http') && w.getURL().includes('/konferenz/') === raum).executeJavaScript(`navigator.mediaDevices.getDisplayMedia({video: true})
          .then(s => { s.getTracks().forEach(t => t.stop()); return true }, () => false)`, true), imRaum)
      for (const wahl of ['abbrechen', 'teilen']) {
        const ergebnis = teilen(true)
        ergebnis.catch(() => {})
        const auswahl = await bis(() => seite('/freigabe.html'), 'Auswahl des Bildschirms')
        await auswahl.waitForSelector('#quellen label')
        if (process.env.MITTE_BILDER) await auswahl.screenshot({path: join(process.env.MITTE_BILDER, 'Freigabe.png')})
        assert.equal(await auswahl.locator('[type=submit]').isDisabled(), true)
        if (wahl === 'teilen') await auswahl.locator('#quellen label').first().click()
        // Das Fenster schließt sich mit dem Klick. Das Ergebnis prüft die nächste Zeile.
        await auswahl.click(wahl === 'teilen' ? '[type=submit]' : '#abbrechen').catch(() => {})
        assert.equal(await ergebnis, wahl === 'teilen')
        await bis(() => !seite('/freigabe.html'), 'Schließen der Auswahl')
      }
      assert.equal(await teilen(false), false, 'Der Arbeitsbereich darf den Bildschirm nicht teilen')
    }
    if (process.env.MITTE_BILDER) await raum.screenshot({path: join(process.env.MITTE_BILDER, 'Anruffenster.png')})

    // Das Schließen des Fensters legt auf.
    await raum.close({runBeforeUnload: true})
    await bis(async () => (await alsLeo('/' + id)).status === 'beendet', 'Auflegen beim Schließen')
    assert.ok(!web.isClosed())

    // Ausgehend: Der Knopf öffnet dasselbe Fenster, der Link danach führt ins Hauptfenster.
    await web.goto(ort + '/os/nachrichten/mitglied-Leo')
    await web.click('.kopf [data-aktion=anrufen]')
    const zweiter = await bis(() => seite('/os/konferenz/'), 'ausgehenden Anruf')
    const {anruf} = await alsLeo('')
    assert.equal(anruf.name, 'Mila')
    await alsLeo('/' + anruf.id + '/beenden', {})
    if (mitVideo) {
      await zweiter.getByText('Anruf abgelehnt').waitFor({timeout: 8000})
      await zweiter.click('#termin')
      await bis(() => zweiter.isClosed(), 'Schließen nach dem Anruf')
      await web.waitForURL('**/os/nachrichten/mitglied-Leo')
    }
    console.log('Anruffenster, Gerätezugriff, Bildschirmauswahl und Auflegen geprüft.')
  } finally {
    const prozess = programm?.process()
    await programm?.evaluate(({app}) => app.exit(0)).catch(() => {})
    if (prozess) await bis(() => prozess.exitCode !== null || prozess.signalCode !== null, 'Beenden der Test-App')
    dienst.closeAllConnections()
    await new Promise(fertig => dienst.close(fertig))
    await rm(profil, {recursive: true, force: true, maxRetries: 8, retryDelay: 150})
  }
}
pruefen().catch(fehler => { console.error(fehler); process.exitCode = 1 })
