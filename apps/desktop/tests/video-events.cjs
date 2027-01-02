// Two separate windows, the same local login. No real devices or desktop images.
const assert = require('node:assert/strict')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {mkdtemp, writeFile, rm} = require('node:fs/promises')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {setTimeout: wait} = require('node:timers/promises')
const {_electron} = require('playwright-core')

async function until(test, description) {
  for (let i = 0; i < 120; i++) {
    const value = await test()
    if (value) return value
    await wait(100)
  }
  throw Error('Zeitüberschreitung bei ' + description)
}

async function check() {
  const path = join(__dirname, '..')
  const withVideo = !!process.env.LIVEKIT_URL
  if (withVideo) assert.match(process.env.LIVEKIT_URL, /^ws:\/\/127\.0\.0\.1:\d+$/)
  const video = withVideo ? {} : {LIVEKIT_URL: 'ws://127.0.0.1:57999', LIVEKIT_API_KEY: 'test', LIVEKIT_API_SECRET: 'x'.repeat(32)}
  const profile = await mkdtemp(join(tmpdir(), 'mitte-videotermin-'))
  await writeFile(join(profile, 'einstellungen.json'), JSON.stringify({symbol: '6', hinweise: false}))
  const preview = spawn(process.execPath, [join(path, '../../tests/roadmap-preview.mjs'), '0', '--termine'],
    {env: {...process.env, ...video}, stdio: ['ignore', 'pipe', 'inherit']})
  let program
  try {
    const [output] = await Promise.race([once(preview.stdout, 'data'), once(preview, 'exit').then(() => { throw Error('Vorschau beendet') })])
    const place = new URL(output.toString().split('\n')[0]).origin
    assert.match(place, /^http:\/\/127\.0\.0\.1:\d+$/)
    program = await _electron.launch({executablePath: require('electron'), cwd: path,
      args: ['--user-data-dir=' + profile, '--use-fake-device-for-media-stream', '.'],
      env: {...process.env, MITTE_TEST_ORT: place}, timeout: 15000})
    await program.evaluate(({shell, desktopCapturer, nativeImage, systemPreferences, dialog}) => {
      globalThis.external = []
      shell.openExternal = async target => { globalThis.external.push(target) }
      globalThis.questions = []
      dialog.showMessageBox = async (_parent, options) => {
        globalThis.questions.push(options.message)
        return {response: options.buttons.includes('Wechseln') && globalThis.changes ? 1 : 0}
      }
      if (systemPreferences.askForMediaAccess) systemPreferences.askForMediaAccess = async () => true
      systemPreferences.getMediaAccessStatus = () => 'granted'
      desktopCapturer.getSources = async ({types}) => [
        {id: types[0] + ':1:0', name: 'Beispiel ' + types[0], thumbnail: nativeImage.createEmpty()}
      ]
    })
    const page = prefix => program.windows().find(f => !f.isClosed() && f.url().startsWith(prefix))
    const web = await until(() => page(place + '/'), 'Arbeitsbereich')
    web.setDefaultTimeout(9000)
    const signIn = async () => {
      await web.fill('[name=mail]', 'kim@example.org')
      await web.fill('[name=passwort]', 'Mitte-Roadmap-2026!')
      await web.locator('[name=passwort]').evaluate(field => field.form.requestSubmit())
    }
    await signIn()
    const joining = web.getByRole('link', {name: /Videoanruf beitreten.*Videoraum ausprobieren/})
    await joining.waitFor()
    const target = place + await joining.getAttribute('href')
    const camera = f => f.evaluate(() => navigator.mediaDevices.getUserMedia({video: true, audio: true})
      .then(s => { s.getTracks().forEach(t => t.stop()); return true }, () => false))
    assert.equal(await camera(web), false)
    const start = web.url()
    await joining.press('Enter')
    const room = await until(() => page(target), 'Anruffenster')
    room.setDefaultTimeout(10000)
    await room.waitForSelector('#beitreten')
    assert.equal(await room.evaluate(() => typeof require + typeof window.mitte), 'undefinedundefined')
    assert.equal(await camera(room), true)
    assert.equal(await room.evaluate(() => Notification.requestPermission()), 'denied')
    assert.equal(web.url(), start)
    await room.evaluate(() => { window.test = 'bleibt' })
    await joining.click()
    assert.equal(await room.evaluate(() => window.test), 'bleibt')
    assert.equal(program.windows().filter(f => f.url() === target).length, 1)
    assert.deepEqual(await program.evaluate(() => globalThis.external), [])
    const share = url => program.evaluate(({webContents}, url) => webContents.getAllWebContents()
      .find(w => w.getURL() === url).executeJavaScript(`navigator.mediaDevices.getDisplayMedia({video:true})
        .then(s => { s.getTracks().forEach(t => t.stop()); return true }, () => false)`, true), url)
    assert.equal(await share(start), false)
    const attempt = share(target)
    const choice = await until(() => page('mitte-app://lokal/screen-share.html'), 'Bildschirmauswahl')
    await choice.getByText('Beispiel window').waitFor({timeout: 5000})
    await choice.keyboard.down('Escape').catch(error => { if (!choice.isClosed()) throw error })
    assert.equal(await attempt, false)
    if (withVideo) {
      await room.click('#beitreten')
      await room.waitForSelector('#werkzeuge')
      for (const id of ['mikrofon', 'kamera']) {
        await room.click('#' + id)
        await room.waitForSelector('#' + id + '[aria-pressed=true]')
      }
      await room.click('#chat')
      await room.waitForSelector('#chat[aria-expanded=true]')
      await room.fill('#nachricht', 'Hallo aus der lokalen App')
      await room.click('#senden')
      await room.locator('#verlauf').getByText('Hallo aus der lokalen App').waitFor()
      await room.click('#einstellungen')
      await room.waitForSelector('#einstellungen[aria-expanded=true]')
      await room.keyboard.press('Escape')
      // Only offer the test window with made-up data as a video source.
      await program.evaluate(({desktopCapturer, nativeImage, webContents}, url) => {
        const source = webContents.getAllWebContents().find(w => w.getURL() === url).mainFrame
        Object.defineProperties(source, {
          name: {value: 'Lokales Testfenster'}, thumbnail: {value: nativeImage.createEmpty()}
        })
        desktopCapturer.getSources = async ({types}) => types[0] === 'window' ? [source] : []
      }, start)
      await room.click('#teilen')
      const selection = await until(() => page('mitte-app://lokal/screen-share.html'), 'Fensterauswahl')
      await selection.getByText('Lokales Testfenster').click({timeout: 5000})
      await selection.getByRole('button', {name: 'Teilen'}).click({timeout: 5000}).catch(error => {
        if (!selection.isClosed()) throw error
      })
      await room.waitForSelector('#teilen[aria-pressed=true]')
      await room.waitForFunction(() => document.querySelector('.freigabe video')?.videoWidth > 0)
      await room.click('#teilen')
      await room.waitForSelector('#teilen[aria-pressed=false]')
      await room.click('#verlassen')
    }
    // Another invitation link must not displace a conversation without
    // confirmation.
    const different = place + '/os/konferenz/00000000-0000-4000-8000-000000000123'
    const switchTo = () => web.evaluate(url => { window.open(url, '_blank', 'noopener') }, different)
    await switchTo()
    await until(() => program.evaluate(() => globalThis.questions.includes('In den anderen Videoraum wechseln?')), 'Rückfrage')
    assert.equal(await room.evaluate(() => window.test), 'bleibt')
    // On the second attempt, only the room page fails.
    await program.evaluate(({session}, url) => {
      globalThis.changes = true
      session.fromPartition('persist:mitte-os').webRequest.onBeforeRequest({urls: [url]}, (_request, reply) => reply({cancel: true}))
    }, different)
    await switchTo()
    await until(() => program.evaluate(() => globalThis.external.length), 'Browser nach Ladefehler')
    assert.deepEqual(await program.evaluate(() => globalThis.external), [different])
    assert.ok(room.isClosed())
    await program.evaluate(() => { globalThis.external.length = 0 })
    await web.goto(target.replace('/konferenz/', '/termine/'))
    await web.getByRole('link', {name: /Im Browser öffnen/}).click()
    await until(() => program.evaluate(() => globalThis.external.length), 'Browser')
    assert.deepEqual(await program.evaluate(() => globalThis.external), [target])
    assert.equal(page(target), undefined)
    await joining.click()
    const fromEvent = await until(() => page(target), 'erneutem Öffnen aus dem Termin')
    await fromEvent.waitForSelector('#beitreten')
    await fromEvent.close()

    // The app still shows the workspace, but the session has expired at the time of the click in the
    // calendar.
    const pathToRoom = new URL(target).pathname
    await program.evaluate(async ({app, session}, path) => {
      await session.fromPartition('persist:mitte-os').clearStorageData({storages: ['cookies']})
      if (process.platform === 'win32') {
        app.emit('second-instance', {}, [process.execPath, '--', 'mitte://web' + path])
      } else {
        app.emit('continue-activity', {preventDefault() {}}, 'NSUserActivityTypeBrowsingWeb', {}, {webpageURL: 'https://mitte.de' + path})
      }
    }, pathToRoom)
    await web.waitForURL(place + '/anmelden**')
    assert.equal(new URL(web.url()).searchParams.get('weiter'), pathToRoom)
    await signIn()
    const isOpen = await until(() => program.windows().find(f => f !== web && !f.isClosed() && f.url() === target), 'erneutem Öffnen')
    await isOpen.waitForSelector('#beitreten')
    await web.waitForURL(place + '/os/')
    assert.deepEqual(await program.evaluate(() => globalThis.external), [target])
    await web.waitForSelector('[data-aktion=konto-abmelden]', {state: 'attached'})
    await web.evaluate(() => document.querySelector('[data-aktion=konto-abmelden]').click())
    await until(() => isOpen.isClosed(), 'Abmelden')
    console.log('Videotermin, Gerätezugriff, Freigabeauswahl, Browser, erneute Anmeldung und Abmelden geprüft.', withVideo ? 'Mit lokalem LiveKit.' : 'Ohne Beitritt.')
  } finally {
    preview.kill()
    const process = program?.process()
    await program?.evaluate(({app}) => app.exit(0)).catch(() => {})
    if (process) await until(() => process.exitCode !== null || process.signalCode !== null, 'Beenden')
    await rm(profile, {recursive: true, force: true, maxRetries: 8, retryDelay: 150})
  }
}
check().catch(error => { console.error(error); process.exitCode = 1 })
