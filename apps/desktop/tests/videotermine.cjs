// Zwei getrennte Fenster, dieselbe lokale Anmeldung. Keine echten Geräte oder Schreibtischbilder.
const assert = require('node:assert/strict')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {mkdtemp, writeFile, rm} = require('node:fs/promises')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {setTimeout: warten} = require('node:timers/promises')
const {_electron} = require('playwright-core')

async function bis(test, beschreibung) {
  for (let i = 0; i < 120; i++) {
    const wert = await test()
    if (wert) return wert
    await warten(100)
  }
  throw Error('Zeitüberschreitung bei ' + beschreibung)
}

async function pruefen() {
  const pfad = join(__dirname, '..')
  const mitVideo = !!process.env.LIVEKIT_URL
  if (mitVideo) assert.match(process.env.LIVEKIT_URL, /^ws:\/\/127\.0\.0\.1:\d+$/)
  const video = mitVideo ? {} : {LIVEKIT_URL: 'ws://127.0.0.1:57999', LIVEKIT_API_KEY: 'test', LIVEKIT_API_SECRET: 'x'.repeat(32)}
  const profil = await mkdtemp(join(tmpdir(), 'mitte-videotermin-'))
  await writeFile(join(profil, 'einstellungen.json'), JSON.stringify({symbol: '6', hinweise: false}))
  const vorschau = spawn(process.execPath, [join(pfad, '../../tests/roadmap-vorschau.mjs'), '0', '--termine'],
    {env: {...process.env, ...video}, stdio: ['ignore', 'pipe', 'inherit']})
  let programm
  try {
    const [ausgabe] = await Promise.race([once(vorschau.stdout, 'data'), once(vorschau, 'exit').then(() => { throw Error('Vorschau beendet') })])
    const ort = new URL(ausgabe.toString().split('\n')[0]).origin
    assert.match(ort, /^http:\/\/127\.0\.0\.1:\d+$/)
    programm = await _electron.launch({executablePath: require('electron'), cwd: pfad,
      args: ['--user-data-dir=' + profil, '--use-fake-device-for-media-stream', '.'],
      env: {...process.env, MITTE_TEST_ORT: ort}, timeout: 15000})
    await programm.evaluate(({shell, desktopCapturer, nativeImage, systemPreferences, dialog}) => {
      globalThis.extern = []
      shell.openExternal = async ziel => { globalThis.extern.push(ziel) }
      globalThis.fragen = []
      dialog.showMessageBox = async (_eltern, optionen) => {
        globalThis.fragen.push(optionen.message)
        return {response: optionen.buttons.includes('Wechseln') && globalThis.wechsel ? 1 : 0}
      }
      if (systemPreferences.askForMediaAccess) systemPreferences.askForMediaAccess = async () => true
      systemPreferences.getMediaAccessStatus = () => 'granted'
      desktopCapturer.getSources = async ({types}) => [
        {id: types[0] + ':1:0', name: 'Beispiel ' + types[0], thumbnail: nativeImage.createEmpty()}
      ]
    })
    const seite = prefix => programm.windows().find(f => !f.isClosed() && f.url().startsWith(prefix))
    const web = await bis(() => seite(ort + '/'), 'Arbeitsbereich')
    web.setDefaultTimeout(9000)
    const anmelden = async () => {
      await web.fill('[name=mail]', 'kim@example.org')
      await web.fill('[name=passwort]', 'Mitte-Roadmap-2026!')
      await web.locator('[name=passwort]').evaluate(feld => feld.form.requestSubmit())
    }
    await anmelden()
    const beitritt = web.getByRole('link', {name: /Videoanruf beitreten.*Videoraum ausprobieren/})
    await beitritt.waitFor()
    const ziel = ort + await beitritt.getAttribute('href')
    const kamera = f => f.evaluate(() => navigator.mediaDevices.getUserMedia({video: true, audio: true})
      .then(s => { s.getTracks().forEach(t => t.stop()); return true }, () => false))
    assert.equal(await kamera(web), false)
    const start = web.url()
    await beitritt.press('Enter')
    const raum = await bis(() => seite(ziel), 'Anruffenster')
    raum.setDefaultTimeout(10000)
    await raum.waitForSelector('#beitreten')
    assert.equal(await raum.evaluate(() => typeof require + typeof window.mitte), 'undefinedundefined')
    assert.equal(await kamera(raum), true)
    assert.equal(await raum.evaluate(() => Notification.requestPermission()), 'denied')
    assert.equal(web.url(), start)
    await raum.evaluate(() => { window.test = 'bleibt' })
    await beitritt.click()
    assert.equal(await raum.evaluate(() => window.test), 'bleibt')
    assert.equal(programm.windows().filter(f => f.url() === ziel).length, 1)
    assert.deepEqual(await programm.evaluate(() => globalThis.extern), [])
    const teilen = url => programm.evaluate(({webContents}, url) => webContents.getAllWebContents()
      .find(w => w.getURL() === url).executeJavaScript(`navigator.mediaDevices.getDisplayMedia({video:true})
        .then(s => { s.getTracks().forEach(t => t.stop()); return true }, () => false)`, true), url)
    assert.equal(await teilen(start), false)
    const versuch = teilen(ziel)
    const wahl = await bis(() => seite('mitte-app://lokal/freigabe.html'), 'Bildschirmauswahl')
    await wahl.getByText('Beispiel window').waitFor({timeout: 5000})
    await wahl.keyboard.down('Escape').catch(fehler => { if (!wahl.isClosed()) throw fehler })
    assert.equal(await versuch, false)
    if (mitVideo) {
      await raum.click('#beitreten')
      await raum.waitForSelector('#werkzeuge')
      for (const id of ['mikrofon', 'kamera']) {
        await raum.click('#' + id)
        await raum.waitForSelector('#' + id + '[aria-pressed=true]')
      }
      await raum.click('#chat')
      await raum.waitForSelector('#chat[aria-expanded=true]')
      await raum.fill('#nachricht', 'Hallo aus der lokalen App')
      await raum.click('#senden')
      await raum.locator('#verlauf').getByText('Hallo aus der lokalen App').waitFor()
      await raum.click('#einstellungen')
      await raum.waitForSelector('#einstellungen[aria-expanded=true]')
      await raum.keyboard.press('Escape')
      // Ausschließlich das Testfenster mit erfundenen Daten als Videoquelle anbieten.
      await programm.evaluate(({desktopCapturer, nativeImage, webContents}, url) => {
        const quelle = webContents.getAllWebContents().find(w => w.getURL() === url).mainFrame
        Object.defineProperties(quelle, {
          name: {value: 'Lokales Testfenster'}, thumbnail: {value: nativeImage.createEmpty()}
        })
        desktopCapturer.getSources = async ({types}) => types[0] === 'window' ? [quelle] : []
      }, start)
      await raum.click('#teilen')
      const auswahl = await bis(() => seite('mitte-app://lokal/freigabe.html'), 'Fensterauswahl')
      await auswahl.getByText('Lokales Testfenster').click({timeout: 5000})
      await auswahl.getByRole('button', {name: 'Teilen'}).click({timeout: 5000}).catch(fehler => {
        if (!auswahl.isClosed()) throw fehler
      })
      await raum.waitForSelector('#teilen[aria-pressed=true]')
      await raum.waitForFunction(() => document.querySelector('.freigabe video')?.videoWidth > 0)
      await raum.click('#teilen')
      await raum.waitForSelector('#teilen[aria-pressed=false]')
      await raum.click('#verlassen')
    }
    // Ein weiterer Einladungslink darf kein Gespräch ohne Bestätigung verdrängen.
    const anders = ort + '/os/konferenz/00000000-0000-4000-8000-000000000123'
    const wechseln = () => web.evaluate(url => { window.open(url, '_blank', 'noopener') }, anders)
    await wechseln()
    await bis(() => programm.evaluate(() => globalThis.fragen.includes('In den anderen Videoraum wechseln?')), 'Rückfrage')
    assert.equal(await raum.evaluate(() => window.test), 'bleibt')
    // Beim zweiten Versuch fällt ausschließlich die Raumseite aus.
    await programm.evaluate(({session}, url) => {
      globalThis.wechsel = true
      session.fromPartition('persist:mitte-os').webRequest.onBeforeRequest({urls: [url]}, (_anfrage, antwort) => antwort({cancel: true}))
    }, anders)
    await wechseln()
    await bis(() => programm.evaluate(() => globalThis.extern.length), 'Browser nach Ladefehler')
    assert.deepEqual(await programm.evaluate(() => globalThis.extern), [anders])
    assert.ok(raum.isClosed())
    await programm.evaluate(() => { globalThis.extern.length = 0 })
    await web.goto(ziel.replace('/konferenz/', '/termine/'))
    await web.getByRole('link', {name: /Im Browser öffnen/}).click()
    await bis(() => programm.evaluate(() => globalThis.extern.length), 'Browser')
    assert.deepEqual(await programm.evaluate(() => globalThis.extern), [ziel])
    assert.equal(seite(ziel), undefined)
    await beitritt.click()
    const ausTermin = await bis(() => seite(ziel), 'erneutem Öffnen aus dem Termin')
    await ausTermin.waitForSelector('#beitreten')
    await ausTermin.close()

    // Die App zeigt noch den Arbeitsbereich, doch die Sitzung ist beim Klick im Kalender abgelaufen.
    const pfadZumRaum = new URL(ziel).pathname
    await programm.evaluate(async ({app, session}, pfad) => {
      await session.fromPartition('persist:mitte-os').clearStorageData({storages: ['cookies']})
      if (process.platform === 'win32') {
        app.emit('second-instance', {}, [process.execPath, '--', 'mitte://web' + pfad])
      } else {
        app.emit('continue-activity', {preventDefault() {}}, 'NSUserActivityTypeBrowsingWeb', {}, {webpageURL: 'https://mitte.de' + pfad})
      }
    }, pfadZumRaum)
    await web.waitForURL(ort + '/anmelden**')
    assert.equal(new URL(web.url()).searchParams.get('weiter'), pfadZumRaum)
    await anmelden()
    const offen = await bis(() => programm.windows().find(f => f !== web && !f.isClosed() && f.url() === ziel), 'erneutem Öffnen')
    await offen.waitForSelector('#beitreten')
    await web.waitForURL(ort + '/os/')
    assert.deepEqual(await programm.evaluate(() => globalThis.extern), [ziel])
    await web.waitForSelector('[data-aktion=konto-abmelden]', {state: 'attached'})
    await web.evaluate(() => document.querySelector('[data-aktion=konto-abmelden]').click())
    await bis(() => offen.isClosed(), 'Abmelden')
    console.log('Videotermin, Gerätezugriff, Freigabeauswahl, Browser, erneute Anmeldung und Abmelden geprüft.', mitVideo ? 'Mit lokalem LiveKit.' : 'Ohne Beitritt.')
  } finally {
    vorschau.kill()
    const prozess = programm?.process()
    await programm?.evaluate(({app}) => app.exit(0)).catch(() => {})
    if (prozess) await bis(() => prozess.exitCode !== null || prozess.signalCode !== null, 'Beenden')
    await rm(profil, {recursive: true, force: true, maxRetries: 8, retryDelay: 150})
  }
}
pruefen().catch(fehler => { console.error(fehler); process.exitCode = 1 })
