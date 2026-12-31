const assert = require('node:assert/strict')
const {existsSync, mkdtempSync, realpathSync} = require('node:fs')
const {mkdir, readFile, rm, rmdir, writeFile} = require('node:fs/promises')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {once} = require('node:events')
const {setTimeout: wait} = require('node:timers/promises')
const {_electron} = require('playwright-core')

async function check() {
  const closing = []
  const windows = process.platform === 'win32'
  const database = !!process.env.MITTE_TEST_SOCKET
  const {pfad: path, symbolwahl: iconChoice, contains, windowPage, searchPage} = require('./test-version.cjs')
  const {version, productName} = require(join(path, 'package.json'))
  // The first prototype and the release revision both have version 0.2.0.
  const beforehand = !!process.env.MITTE_TEST_APP && productName === 'MITTE OS'
  const old = beforehand && version === '0.2.0'
  const current = !beforehand || contains('window-size.cjs', 'fenstergroesse.cjs')
  const withSearch = contains('search.cjs', 'suche.cjs')
  const profile = realpathSync(mkdtempSync(join(tmpdir(), 'mitte-desktop-')))
  let program, view, background
  let place, pool
  const launch = async () => {
    const args = ['--user-data-dir=' + profile]
    if (windows && process.env.MITTE_TEST_SKALIERUNG) {
      assert.ok(['1', '1.25', '1.5', '2'].includes(process.env.MITTE_TEST_SKALIERUNG))
      args.push('--force-device-scale-factor=' + process.env.MITTE_TEST_SKALIERUNG)
    }
    program = await _electron.launch({
      executablePath: require(join(path, 'node_modules/electron')), args: [...args, '.'],
      cwd: path, env: {...process.env, MITTE_TEST_ORT: place}, timeout: 30000
    })

    await until(() => {
      view = program.windows().find(f => f.url().endsWith(windowPage))
      return !!view
    }, 'App-Fenster')
    view.setDefaultTimeout(6000)
    view.on('pageerror', e => { throw e })
    await view.waitForSelector('main', {state: 'attached', timeout: 15000})
    await program.evaluate(({app, Notification, BrowserWindow}) => {
      globalThis.notices = []
      Notification.prototype.show = function () { globalThis.notices.push(this) }
      const target = process.platform === 'win32' ? BrowserWindow.getAllWindows()[0] : app.dock
      const set = target.setIcon.bind(target)
      target.setIcon = file => {
        globalThis.iconFile = file.split(/[\\/]/).at(-1)
        set(file)
      }
      if (process.platform === 'win32') {
        const mark = target.setOverlayIcon.bind(target)
        target.setOverlayIcon = (image, text) => {
          globalThis.count = image && !image.isEmpty() ? text : ''
          mark(image, text)
        }
      }
    })
    assert.equal(await program.evaluate(({app}) => app.getPath('userData')), profile)
    if (!beforehand) {
      assert.equal(await view.title(), 'Mitte')
      assert.deepEqual(await program.evaluate(({app, Menu}) => {
        const menu = Menu.getApplicationMenu().items[0]
        return [app.getName(), app.getVersion(), menu.label, menu.submenu.items[0].label]
      }), ['Mitte', version, 'Mitte', 'Über Mitte'])
    }
  }
  const content = code => program.evaluate(({webContents}, source) => {
    const web = webContents.getAllWebContents().find(w => w.getURL().startsWith('http://127.0.0.1:'))
    return web?.executeJavaScript(source, true)
  }, code)
  async function until(test, description) {
    for (let i = 0; i < 100; i++) {
      if (await test()) return
      await wait(100)
    }
    throw new Error('Zeitüberschreitung bei ' + description)
  }
  const webPage = code => until(() => content(code), code)
  const webWindow = () => program.windows().find(f => f.url().startsWith(place))
  const withWeblinks = contains('web-targets.mjs', 'webziele.mjs')
  const weblink = route => program.evaluate(({app}, route) => {
    if (process.platform === 'win32') {
      app.emit('second-instance', {}, [process.execPath, '--', 'mitte://web' + route])
    } else {
      const type = 'NSUserActivityTypeBrowsingWeb'
      const event = {preventDefault() {}}
      app.emit('will-continue-activity', event, type)
      app.emit('continue-activity', event, type, {}, {webpageURL: 'https://mitte.de' + route})
    }
  }, route)
  const iconImage = number => until(() => program.evaluate((_e, name) =>
    globalThis.iconFile === name, number + (windows ? '.ico' : '.png')), 'Vorschau des Symbols')
  const image = async (name, page = view) => {
    if (!process.env.MITTE_BILDER) return
    await page.screenshot({path: join(process.env.MITTE_BILDER, name + '.png'), scale: 'css'})
  }
  async function windowPosition() {
    if (!current) return
    const {rahmen: frame, platz: space} = await program.evaluate(({BrowserWindow, screen}) => {
      const frame = BrowserWindow.getAllWindows()[0].getBounds()
      return {rahmen: frame, platz: screen.getDisplayMatching(frame).workArea}
    })
    // The available area can change with the Dock between window start and
    // measurement. We check the exact rounding separately with fixed screen
    // dimensions.
    for (const [axis, measure, share, minimum] of [['x', 'width', .72, 720], ['y', 'height', .86, 480]]) {
      const size = Math.min(space[measure], Math.max(minimum, space[measure] * share))
      const mitte = space[axis] + space[measure] / 2
      assert.ok(Math.abs(frame[measure] - size) <= space[measure] * .01, 'Proportionale Größe auf ' + axis)
      assert.ok(Math.abs(frame[axis] + frame[measure] / 2 - mitte) <= space[measure] * .005, 'Zentrierung auf ' + axis)
    }
  }
  async function member(name) {
    const {onSignIn, revision} = await import('../../staging/participation.mjs')
    await pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',
      [name.toLowerCase() + '@example.org', name, crypto.randomUUID(), onSignIn({meinungen: revision})])
  }
  async function inbox(group = false) {
    const id = crypto.randomUUID()
    const to = group ? ['Mila', 'Lara'] : 'Mila'
    await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung,weitere) VALUES ('nachrichten',$1,2,1,$2,1,$3)",
      [id, {id, von: 'Leo', an: to, gelesen: [], zeit: Date.now(), inhalt: 'Privater Testinhalt'}, group ? [3] : null])
    await pool.query('UPDATE mitte.stand SET version = version + 1')
    return id
  }
  async function signIn() {
    await content('document.querySelector("[name=mail]").value="mila@example.org"; document.querySelector("[name=passwort]").value="Testwert-lokal-2026"; document.querySelector("[name=mail]").form.requestSubmit()')
    if (database) {
      await webPage('!!document.querySelector("[name=code]")')
      await content('const field = document.querySelector("[name=code]"); field.value="123456"; field.form.requestSubmit()')
    }
    await webPage('!!document.querySelector("#navigation .zahl.nachrichten")')
  }
  const searchClick = label => program.evaluate(({Menu}, entry) => {
    const edit = Menu.getApplicationMenu().items.find(e => e.label === 'Bearbeiten')
    edit.submenu.items.find(e => e.label === entry).click()
  }, label)
  async function start() {
    if (old) return
    await program.evaluate(({Menu}) => {
      const menu = Menu.getApplicationMenu().items.find(e => e.label === 'Gehe zu')
      menu.submenu.items[0].click()
    })
    await wait(150)
    assert.equal(await content('location.pathname !== "about:blank" && !!document.querySelector("#mac-verlauf[hidden], #mac-verlauf #mitte-menue + button[hidden]")'), true)
    assert.equal(await program.evaluate(({webContents}) => {
      const web = webContents.getAllWebContents().find(w => w.getURL().startsWith('http://127.0.0.1:'))
      return web?.navigationHistory.canGoBack()
    }), false)
  }
  try {
    const person = {name: 'Mila', mail: 'mila@example.org', passwort: 'Testwert-lokal-2026'}
    if (database) {
      const {testEnvironment} = await import('../../../tests/test-environment.mjs')
      const u = await testEnvironment({after: fn => closing.push(fn)}, Number(process.env.MITTE_TEST_APP_PORT || 4359))
      place = u.ort
      pool = u.pool
      const {mail} = person
      await u.pool.query('INSERT INTO mitte.konto(mail,verwaltung) VALUES($1,true)', [mail])
      const browser = u.browser()
      await browser('/einladung', {mail})
      await browser('/einladung', {mail, code: u.post.at(-1).text.match(/\d{6}/)[0]})
      assert.equal((await browser('/einladung/abschliessen', person)).headers.get('location'), '/zweiter-faktor')
      assert.equal((await browser('/zweiter-faktor', {code: '123456'})).headers.get('location'), '/os/')
    } else {
      const {localService} = await import('../../api/service.mjs')
      const {stagingSite} = await import('../../api/website.mjs')
      const {registration} = await import('../../../tests/profile.mjs')
      const service = localService(':memory:', stagingSite)
      service.listen(0, '127.0.0.1')
      await once(service, 'listening')
      closing.push(() => service.close())
      place = 'http://127.0.0.1:' + service.address().port
      const r = await fetch(place + '/registrieren', {method: 'POST', headers: {origin: place},
        body: registration(person), redirect: 'manual'})
      assert.equal(r.headers.get('location'), '/os/')
    }
    await launch()
    await view.waitForSelector('form')
    assert.equal(await view.locator('.motive input').count(), 5)
    assert.equal(await view.locator(':checked').inputValue(), '6')
    if (!old) {
      const inside = await view.evaluate(() => [innerWidth, innerHeight])
      if (windows) {
        assert.ok(inside[0] >= 790 && inside[0] <= 820 && inside[1] >= 520 && inside[1] <= 554)
        assert.ok(await view.evaluate(() => [...document.querySelectorAll('.motive img')]
          .every(image => image.src.endsWith('.ico'))))
      } else assert.deepEqual(inside, [820, 554])
      assert.equal(await view.locator('header').count(), 0)
    }
    if (current) {
      assert.equal(await view.locator('.motive').innerText(), '')
      assert.equal(await view.getByRole('radio', {name: 'Aussicht'}).isChecked(), true)
      await view.locator('.wortmarke').evaluate(image => image.decode())
    }
    await image('Einrichtung')
    if (current) {
      await program.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setSize(720, 480))
      await image('Kleine Einrichtung')
      assert.equal(await view.locator('form').evaluate(form => form.getBoundingClientRect().bottom < innerHeight), true)
      await program.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setSize(820, 554))
    }
    if (!old) {
      for (const n of [2, 3, 4, 5, 6]) {
        await view.locator('.motive label').nth(n - 2).click()
        await iconImage(n)
      }
    }
    await view.locator('.motive label').nth(3).click()
    if (!old) await iconImage(5)
    if (withWeblinks) await weblink('/os/fragen')
    await view.locator('[type=submit]').click()
    await webPage('document.querySelector("[name=mail]") !== null')
    await start()
    await windowPosition()
    await image('Anmeldung', webWindow())
    assert.equal(await content('typeof require + typeof window.mitte'), 'undefinedundefined')
    if (windows) {
      assert.equal(await content('typeof navigator.credentials.get'), 'function')
      assert.equal(await content('PublicKeyCredential.isConditionalMediationAvailable()'), false,
        'Windows darf die Passkey-Auswahl erst nach einem Klick öffnen')
      const account = await program.evaluate(({webContents}, origin) => {
        const web = webContents.getAllWebContents().find(w => w.getURL().startsWith(origin + '/'))
        return new Promise(reply => {
          const details = {frame: web.mainFrame, relyingPartyId: new URL(origin).hostname,
            accounts: [{credentialId: 'testkonto'}]}
          if (!web.session.emit('select-webauthn-account', {}, details, reply)) reply()
        })
      }, place)
      assert.equal(account, 'testkonto', 'Die Sitzung muss die Passkey-Auswahl an Electron zurückgeben')
    }
    await signIn()
    await start()
    if (withWeblinks) {
      assert.equal(await content('location.pathname'), '/os/fragen')
      console.log('Weblink über die Symbolwahl und Anmeldung hinweg erhalten.')
    }
    if (!beforehand) {
      assert.equal(await content('document.querySelector("#profilmenue [data-aktion=info]").textContent.trim()'), 'Über Mitte')
      assert.equal(await content('document.querySelector(\'#navigation a[href="/os/neuigkeiten"]\').textContent.trim()'), 'Neu in Mitte')
      assert.ok(await content('document.title.endsWith(" · Mitte")'))
    }
    await image('Arbeitsbereich', webWindow())
    if (!database) {
      const page = webWindow()
      await page.keyboard.press('Control+k')
      await page.fill('#suche', 'koenig')
      assert.equal(await page.locator('#treffer-0 strong').innerText(), 'Sara König')
      await page.locator('#treffer mark').first().waitFor()
      await page.fill('#suche', 'jahr finanzieren')
      await page.keyboard.press('Enter')
      await page.waitForURL('**/os/frage/kosten')
      await page.goBack()
      await webPage('!!document.querySelector("#navigation .zahl.nachrichten")')
    }
    if (database) {
      // An older interface with a not yet sent comment in the background.
      const ui = await content('document.documentElement.dataset.oberflaeche')
      assert.match(ui, /^[a-f0-9]{20}$/)
      await content(`(async () => {
        document.documentElement.dataset.oberflaeche='alt'
        notes.set('test',{wert:'Ich schreibe noch.'})
        lastAction=0
        await refresh()
        await refresh()
      })()`)
      assert.equal(await content("notes.get('test').wert"), 'Ich schreibe noch.')
      assert.equal(await content("sessionStorage.getItem('mitte-neuladen')"), null)
      const ready = webWindow().waitForEvent('load', {timeout: 8000})
      await content("notes.delete('test'); plan(0)")
      await ready
      await webPage('!!document.querySelector("#navigation .zahl.nachrichten")')
      assert.equal(await content('document.documentElement.dataset.oberflaeche'), ui)
      assert.equal(await content('performance.getEntriesByType("navigation")[0].type'), 'reload')
      assert.equal(await content("sessionStorage.getItem('mitte-oberflaeche-'+document.documentElement.dataset.oberflaeche)"), '1')
      // No reload, even with a stale response from the cache.
      await content(`(async () => {
        document.documentElement.dataset.oberflaeche='alt'
        sessionStorage.removeItem('mitte-neuladen')
        lastAction=0
        await refresh()
        await refresh()
      })()`)
      assert.equal(await content("sessionStorage.getItem('mitte-neuladen')"), null)
      console.log('Die Desktop-App wartet auf Entwürfe und lädt die neue Oberfläche genau einmal.')
    }
    if (!beforehand) {
      assert.equal(await content('document.querySelector("#apphinweis") === null'), true)
      await content('document.querySelector("#profilknopf").click()')
      await content('document.querySelector("#profilmenue [data-aktion=info]").click()')
      await webPage('location.pathname === "/os/info" && document.title === "Über Mitte"')
      assert.equal(await content('document.querySelector("#seite > .kopf h1").textContent'), 'Über Mitte')
      await image('Über Mitte', webWindow())
    }
    console.log('Einrichtung, Anmeldung und Trennung der Oberflächen geprüft.')
    await program.close()
    program = null
    if (windows || iconChoice) {
      // On a reinstall, the session in the previous profile is preserved.
      const isOpen = join(profile, 'symbol-auswaehlen')
      await writeFile(isOpen, '')
      await launch()
      await view.waitForSelector('form', {timeout: 5000})
      assert.equal(await view.locator('#abbrechen').isHidden(), true)
      await view.keyboard.press('Escape')
      assert.equal(await view.locator('form').isVisible(), true)
      assert.equal(webWindow(), undefined)
      await program.close()
      program = null
      assert.ok(existsSync(isOpen), 'Beenden vor der Auswahl lässt die Einrichtung offen')
      await launch()
      await view.waitForSelector('form', {timeout: 5000})
      assert.equal(await view.locator(':checked').inputValue(), iconChoice ? '5' : '6')
      if (!iconChoice) await view.keyboard.press('ArrowLeft')
      const file = join(profile, 'einstellungen.json')
      await mkdir(file + '.neu')
      await view.keyboard.press('Enter')
      await view.getByText('Die Auswahl konnte nicht gespeichert werden.').waitFor({timeout: 5000})
      assert.ok(existsSync(isOpen))
      assert.equal(webWindow(), undefined)
      await rmdir(file + '.neu')
      await view.keyboard.press('Enter')
      await webPage('!!document.querySelector("#navigation .zahl.nachrichten")')
      assert.equal(existsSync(isOpen), false)
      assert.equal(JSON.parse(await readFile(file, 'utf8')).symbol, '5')
      await program.close()
      program = null
      console.log('Neuinstallation, abgebrochene Symbolwahl und bestehende Sitzung geprüft.')
    }
    if (pool) {
      const {spawn} = require('node:child_process')
      // The earlier apps also run with their own Electron version and today's test flow.
      background = spawn(require(join(path, 'node_modules/electron')),
        ['--user-data-dir=' + profile, join(__dirname, 'background.cjs')], {
          cwd: path, env: {...process.env, MITTE_TEST_ORT: place}, stdio: ['ignore', 'inherit', 'inherit', 'ipc']
        })
      const end = once(background, 'exit')
      const signal = await Promise.race([once(background, 'message'), end])
      assert.equal(signal[0], 'verdeckt')
      await member('Leo')
      await inbox()
      assert.equal((await end)[0], 0)
      background = null
    }
    await launch()
    await webPage('!!document.querySelector("#navigation .zahl.nachrichten")')
    await windowPosition()
    const position = () => program.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].getBounds())
    const initialState = await position()
    if (current) {
      await program.evaluate(({BrowserWindow}) => {
        const f = BrowserWindow.getAllWindows()[0]
        const place = f.getBounds()
        f.setBounds({...place, width: Math.max(720, place.width - 80), height: Math.max(480, place.height - 60)})
      })
    }
    const beforeSelection = await position()
    assert.equal(await view.locator('form').isHidden(), true)
    if (!beforehand) {
      assert.equal(await view.locator('.motive img, .wortmarke[src]').count(), 0)
      assert.equal(await content('document.querySelector("#profilmenue [data-aktion=app-laden], #profilmenue [data-aktion=mac-laden]") === null'), true)
    }
    if (windows && !beforehand) {
      await program.evaluate(({Menu}) => {
        globalThis.menuChecked = false
        const menu = Menu.getApplicationMenu()
        menu.once('menu-will-show', () => {
          menu.once('menu-will-close', () => { globalThis.menuChecked = true })
          setTimeout(() => menu.closePopup(), 100)
        })
      })
      await program.evaluate(({webContents}) => {
        const web = webContents.getAllWebContents().find(w => w.getURL().startsWith('http://127.0.0.1:'))
        web.focus()
        web.sendInputEvent({type: 'keyDown', keyCode: 'Alt', modifiers: ['alt', 'left']})
        web.sendInputEvent({type: 'keyUp', keyCode: 'Alt', modifiers: ['left']})
      })
      await until(() => program.evaluate(() => globalThis.menuChecked), 'Windows-Menü mit Alt')
      for (let i = 0; i < 8; i++) {
        await program.evaluate(({Menu}) => Menu.getApplicationMenu().items[0].submenu.items.find(e => e.label.startsWith('App-Symbol')).click())
        await view.waitForSelector('form')
        await view.keyboard.press('Escape')
        await view.waitForSelector('form', {state: 'hidden'})
        assert.deepEqual(await position(), beforeSelection)
      }
    }
    await program.evaluate(({Menu}) => {
      const menu = Menu.getApplicationMenu().items[0].submenu
      menu.items.find(e => e.label.startsWith('App-Symbol')).click()
    })
    await view.waitForSelector('form')
    assert.equal(await view.locator(':checked').inputValue(), '5')
    if (!old) {
      await view.locator('.motive label').nth(2).click()
      await iconImage(4)
      await view.locator('#abbrechen').click()
      await iconImage(5)
      await program.evaluate(({Menu}) => Menu.getApplicationMenu().items[0].submenu.items.find(e => e.label.startsWith('App-Symbol')).click())
      await view.waitForSelector('form')
      assert.equal(await view.locator(':checked').inputValue(), '5')
    }
    await view.locator('.motive label').nth(1).click()
    await view.locator('[type=submit]').click()
    await view.waitForSelector('form', {state: 'hidden'})
    if (current) {
      assert.deepEqual(await position(), beforeSelection)
      await program.evaluate(({BrowserWindow}, position) => BrowserWindow.getAllWindows()[0].setBounds(position), initialState)
    }
    await start()
    if (withWeblinks) {
      await weblink('/os/termine')
      await webPage('location.pathname === "/os/termine" && !!document.querySelector("#navigation")')
      await weblink('/os/verbindungen')
      assert.equal(await content('location.pathname'), '/os/termine')
    }
    await program.evaluate(({app}) => {
      if (process.platform === 'win32') app.emit('second-instance', {}, [process.execPath, '--', 'mitte://os/aufgaben'])
      else app.emit('open-url', {preventDefault() {}}, 'mitte://os/aufgaben')
    })
    await webPage('location.pathname === "/os/aufgaben" && !!document.querySelector("#navigation .zahl.nachrichten")')
    if (withSearch) {
      const searchVisible = () => program.evaluate(({BrowserWindow}) => {
        const view = BrowserWindow.getAllWindows()[0].contentView.children
          .find(k => k.webContents?.getURL().match(/\/(?:search|suche)\.html$/))
        return !!view?.getVisible()
      })
      await searchClick('Auf Seite suchen')
      let searchField
      await until(() => {
        searchField = program.windows().find(f => f.url().endsWith(searchPage))
        return !!searchField
      }, 'Suchleiste')
      await until(searchVisible, 'sichtbare Suchleiste')
      await searchField.locator('#feld').waitFor({state: 'visible', timeout: 5000})
      await searchField.locator('#feld').fill('Aufgaben')
      await until(async () => {
        const text = await searchField.locator('#stand').textContent()
        const match = text.match(/^(\d+) \/ (\d+)$/)
        return !!match && Number(match[1]) === 1 && Number(match[2]) >= 2
      }, 'erste Suchtreffer')
      const firstState = await searchField.locator('#stand').textContent()
      const total = Number(firstState.split('/')[1])
      await searchField.locator('#weiter').click()
      await until(async () => await searchField.locator('#stand').textContent() === '2 / ' + total, 'nächster Treffer')
      await searchField.locator('#zurueck').click()
      await until(async () => await searchField.locator('#stand').textContent() === '1 / ' + total, 'vorheriger Treffer')
      await searchClick('Weitersuchen')
      await until(async () => await searchField.locator('#stand').textContent() === '2 / ' + total, 'Weitersuchen über Menü')
      await searchField.locator('#feld').fill('UnauffindbarerTestbegriff987')
      await until(async () => await searchField.locator('#stand').textContent() === '0 / 0', 'leere Trefferanzeige')
      assert.equal(await searchField.locator('#weiter').isDisabled(), true)
      assert.equal(await searchField.locator('#zurueck').isDisabled(), true)
      // In a narrow window, the find bar stays completely inside the window.
      const before = await program.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].getContentSize())
      await program.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setContentSize(720, 480))
      const box = await program.evaluate(({BrowserWindow}) => {
        const f = BrowserWindow.getAllWindows()[0]
        const [width, height] = f.getContentSize()
        const view = f.contentView.children.find(k => k.webContents?.getURL().match(/\/(?:search|suche)\.html$/))
        return {width, height, lage: view.getBounds()}
      })
      assert.ok(box.lage.x >= 0 && box.lage.x + box.lage.width <= box.width)
      assert.ok(box.lage.y >= 54 && box.lage.y + box.lage.height <= box.height)
      await program.evaluate(({BrowserWindow}, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), before)
      await image('Suche', searchField)
      // Closing with Escape hides the bar.
      await searchField.locator('#feld').focus()
      await searchField.keyboard.press('Escape')
      await until(async () => !await searchVisible(), 'geschlossene Suchleiste')
      // Reopening keeps the last search term, a page change closes the bar.
      await searchClick('Auf Seite suchen')
      await until(searchVisible, 'erneut geöffnete Suchleiste')
      assert.equal(await searchField.locator('#feld').inputValue(), 'UnauffindbarerTestbegriff987')
      await content('document.querySelector(\'#navigation a[href="/os/start"]\').click()')
      await webPage('location.pathname === "/os/start"')
      await until(async () => !await searchVisible(), 'Suchleiste nach Seitenwechsel geschlossen')
      await content('history.back()')
      await webPage('location.pathname === "/os/aufgaben"')
      console.log('Suche auf der Seite, Trefferwechsel, Tastatur und Seitenwechsel geprüft.')
    }
    if (!old) {
      const dimensions = await program.evaluate(({BrowserWindow}) => {
        const f = BrowserWindow.getAllWindows()[0]
        const [width, height] = f.getContentSize()
        const content = f.contentView.children.find(k => k.webContents?.getURL().startsWith('http:'))
        return {width, height, web: content.getBounds()}
      })
      assert.deepEqual(dimensions.web, {x: 0, y: 0, width: dimensions.width, height: dimensions.height})
      for (const [width, height] of [[720, 480], [780, 560], [dimensions.width, dimensions.height]]) {
        await program.evaluate(({BrowserWindow}, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height])
        // The Windows frame and the web view round logical pixels separately.
        const contentWidth = await program.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].getContentSize()[0])
        assert.ok(Math.abs(contentWidth - width) <= (windows ? 2 : 0))
        await webPage('Math.abs(innerWidth - ' + contentWidth + ') <= ' + (windows ? 1 : 0))
        await webPage('getComputedStyle(document.querySelector("#mac-verlauf")).position === "fixed"')
        const distance = await content(`(() => {
          const arrows = document.querySelector('#mac-verlauf').getBoundingClientRect()
          const buttons = [...document.querySelectorAll('.marke button, header button')]
            .map(e => e.getBoundingClientRect()).filter(r => r.width)
          const windows = !!document.querySelector('#mitte-menue')
          return arrows.left >= (windows ? 8 : 80) && buttons.every(r => r.left >= arrows.right &&
            (!windows || r.right <= innerWidth - 138))
        })()`)
        assert.ok(distance, 'Freie Fenstersteuerung bei ' + width + ' Pixeln')
        if (width === 720) await image('Kleines Fenster', webWindow())
      }
    }
    await image('Verlauf', webWindow())
    if (old) await view.locator('#zurueck').click()
    else await webWindow().locator('#mac-verlauf [aria-label="Zurück"]').click({timeout: 5000})
    await webPage('location.pathname !== "/os/aufgaben" && !!document.querySelector("#navigation .zahl.nachrichten")')
    if (old) await view.locator('#vor').click()
    else await webWindow().locator('#mac-verlauf [aria-label="Vorwärts"]').click({timeout: 5000})
    await webPage('location.pathname === "/os/aufgaben" && !!document.querySelector("#navigation .zahl.nachrichten")')
    await content('const field = document.querySelector("#navigation .zahl.nachrichten"); field.hidden=false; field.textContent="3"')
    await until(() => program.evaluate(({app}) => process.platform === 'win32'
      ? globalThis.count === '3 ungelesene Nachrichten' : app.dock.getBadge() === '3'), 'Nachrichtenzähler')
    console.log('Sitzung nach Neustart, Direktlink, Verlauf und Nachrichtenzähler geprüft.')
    await program.evaluate(({app, session}) => {
      session.fromPartition('persist:mitte-os').webRequest.onBeforeRequest((request, reply) => {
        reply({cancel: request.resourceType === 'mainFrame'})
      })
      app.emit('open-url', {preventDefault() {}}, 'mitte://os/start')
    })
    await view.waitForSelector('#wiederholen')
    if (current) {
      assert.equal(await view.locator('#wiederholen').evaluate(e => getComputedStyle(e).outlineStyle), 'none')
      await image('Verbindungsfehler')
    }
    await program.evaluate(({session}) => session.fromPartition('persist:mitte-os').webRequest.onBeforeRequest(null))
    await view.locator('#wiederholen').click()
    await webPage('location.pathname === "/os/start" && !!document.querySelector("#navigation .zahl.nachrichten")')
    console.log('Wiederherstellung nach Netzverlust geprüft.')
    if (pool && current) {
      // The inbox stays at one. Another message was read in parallel.
      const reports = () => program.evaluate(() => globalThis.notices.map(h => h.body))
      const marker = () => program.evaluate(({app}) => process.platform === 'win32' ? globalThis.count : app.dock.getBadge())
      const one = windows ? 'Eine ungelesene Nachricht' : '1'
      await until(async () => await marker() === one, 'Lesestand beim erneuten Öffnen')
      assert.deepEqual(await reports(), [])
      await program.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].focus())
      await pool.query(`UPDATE mitte.eintrag SET inhalt = jsonb_set(inhalt,'{gelesen}','["Mila"]'), fassung = fassung + 1 WHERE bereich = 'nachrichten'`)
      await inbox()
      await until(async () => (await reports()).length === 1, 'Mitteilung im aktiven Fenster')
      assert.deepEqual(await reports(), ['Eine neue Nachricht'])
      await program.evaluate(() => { globalThis.notices[0].emit('click') })
      await webPage('location.pathname === "/os/nachrichten/mitglied-Leo" && !!document.querySelector("#nachrichtenverlauf")')
      await until(async () => !await marker(), 'gelesenem Gespräch')
      await webPage('!typing && !isOpen')
      await program.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].focus())
      await until(() => program.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].isFocused()), 'Fokus beim Lesen')
      await inbox()
      await webPage('document.querySelector("#nachrichtenverlauf").textContent.split("Privater Testinhalt").length === 4')
      await webPage('!typing && !isOpen')
      assert.deepEqual(await reports(), ['Eine neue Nachricht'])
      console.log('Mitteilung bei gleicher Anzahl, Klick zum Gespräch und aktives Lesen geprüft.')
      await member('Lara')
      const group = await inbox(true)
      await until(async () => (await reports()).length === 2, 'Gruppenmitteilung')
      await program.evaluate(() => { globalThis.notices[1].emit('click') })
      await webPage('location.pathname === "/os/nachrichten/gruppe-' + group + '" && !!document.querySelector("#nachrichtenverlauf")')
      await webPage('!pending && !!personal().gruppen')
      const toggle = () => program.evaluate(({Menu}) => {
        const entry = Menu.getApplicationMenu().items[0].submenu.items.find(e => e.label.startsWith('Bei neuen Nachrichten'))
        entry.click()
        return entry.checked
      })
      assert.equal(await toggle(), false)
      await inbox()
      await until(async () => await marker() === one, 'Zähler bei abgeschalteten Mitteilungen')
      assert.equal(await toggle(), true)
      assert.deepEqual(await reports(), ['Eine neue Nachricht', 'Eine neue Nachricht'])
      console.log('Gruppengespräch und abgeschaltete Mitteilungen geprüft.')

      const hasInbox = await program.evaluate(({Menu}) =>
        Menu.getApplicationMenu().items[0].submenu.items.some(e => e.label.startsWith('Bei neuem Posteingang')))
      if (hasInbox) {
        const toggleInbox = () => program.evaluate(({Menu}) => {
          const entry = Menu.getApplicationMenu().items[0].submenu.items.find(e => e.label.startsWith('Bei neuem Posteingang'))
          entry.click()
          return entry.checked
        })
        const inboxNotice = async (kind, target) => {
          await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) VALUES (1,$1,$2)", [kind, target])
          await pool.query('UPDATE mitte.stand SET version = version + 1')
        }
        const questionId = crypto.randomUUID()
        await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES ('fragen',$1,2,$2,1)", [
          questionId, {id: questionId, titel: 'Testfrage', grund: 'Erwähnung prüfen', person: 'Leo', zeit: Date.now(), entwurf: '',
            verlauf: [], beitraege: [{person: 'Leo', inhalt: 'Hallo @Mila', zeit: Date.now(), anzahl: 0, zustimmung: []}]}
        ])
        await inboxNotice('antwort', 'frage/' + questionId)
        await content('plan(0)')
        await webPage('profile().hinweise.some(h => h.ziel === "frage/' + questionId + '")')
        assert.deepEqual(await reports(), ['Eine neue Nachricht', 'Eine neue Nachricht'],
          'Posteingang bleibt standardmäßig ausgeschaltet')
        assert.equal(await toggleInbox(), true)
        assert.equal(JSON.parse(await readFile(join(profile, 'einstellungen.json'), 'utf8')).posteingang, true)
        await inboxNotice('erwaehnung', 'frage/' + questionId + '?kommentar=1')
        await until(async () => (await reports()).length === 3, 'Posteingangs-Mitteilung')
        assert.equal((await reports())[2], 'Du wurdest erwähnt')
        const draft = webWindow().locator('#direktnachricht textarea')
        await draft.fill('Ungesendeter Entwurf')
        await program.evaluate(() => { globalThis.notices[2].emit('click') })
        await webPage('location.pathname === "/os/frage/' + questionId + '" && location.search === "?kommentar=1"')
        await content('history.back()')
        await webPage('location.pathname === "/os/nachrichten/gruppe-' + group + '"')
        assert.equal(await draft.inputValue(), 'Ungesendeter Entwurf')
        await draft.fill('')
        assert.equal(await toggleInbox(), false)
        console.log('Posteingangs-Mitteilung, getrennter Schalter und Klickziel in der Desktop-App geprüft.')
      }
      await content('navigate("konto/benachrichtigungen")')
      await webPage('!!document.querySelector("#systemhinweise") && !document.querySelector("#system-nachrichten")')
      const notice = await content('document.querySelector("#systemhinweise").textContent')
      assert.equal(notice.includes('getrennt'), hasInbox, 'Nur vorhandene Menüeinträge ankündigen')
      assert.equal(notice.includes('Update'), !hasInbox)
    }
    if (current) {
      await view.evaluate(() => {
        window.errors = false
        const page = document.querySelector('#fehler')
        new MutationObserver(() => { if (!page.hidden) window.errors = true }).observe(page, {attributes: true})
      })
      await program.evaluate(({webContents}) => {
        const web = webContents.getAllWebContents().find(w => w.getURL().startsWith('http://127.0.0.1:'))
        globalThis.changes = []
        web.on('did-navigate', (_e, url, status) => globalThis.changes.push([new URL(url).pathname, status]))
        web.on('did-fail-load', (_e, code, text, url, mainPage) => {
          if (mainPage) globalThis.changes.push([url, code, text])
        })
      })
      const beforeSignOut = await position()
      await content('document.querySelector("#profilknopf").click()')
      await content('document.querySelector("[data-aktion=konto-abmelden]").click()')
      if (iconChoice) {
        await view.waitForSelector('form', {timeout: 5000})
        assert.ok(await view.locator('#abbrechen').isHidden())
        assert.equal(await view.locator(':checked').inputValue(), '3')
        await view.keyboard.press('Escape')
        assert.ok(await view.locator('form').isVisible())
        assert.ok(existsSync(join(profile, 'symbol-auswaehlen')))
        await until(() => !webWindow(), 'Entfernen der vorherigen Sitzung')
        await view.locator('form [type=submit]').click()
      }
      await webPage('location.pathname === "/anmelden" && !!document.querySelector("[name=mail]")')
      const change = await program.evaluate(() => globalThis.changes)
      if (iconChoice) {
        assert.equal(change.shift()[0], 'blank')
        if (windows) assert.deepEqual(await position(), beforeSignOut, 'Abmelden darf das Fenster nicht verschieben')
      }
      assert.deepEqual(change, [['/anmelden', 200]])
      assert.equal(await view.evaluate(() => window.errors), false, 'Keine Fehlerseite beim Abmelden')
      assert.equal(await program.evaluate(({app}) => process.platform === 'win32'
        ? globalThis.count : app.dock.getBadge()), '')
      if (withSearch) {
        await searchClick('Auf Seite suchen')
        const searchField = program.windows().find(f => f.url().endsWith(searchPage))
        await until(async () => await searchField.locator('#feld').inputValue() === '', 'geleerter Suchbegriff nach Abmeldung')
        await searchField.locator('#schliessen').click()

        // With an expired session, the service redirects straight to login.
        await signIn()
        await searchClick('Auf Seite suchen')
        await searchField.locator('#feld').fill('Vertraulicher Testbegriff')
        await until(async () => await searchField.locator('#stand').textContent() === '0 / 0', 'Suchbegriff vor Sitzungsablauf')
        await searchField.locator('#schliessen').click()
        // Only the reload should trigger the session expiry. A simultaneous
        // background request would otherwise open the icon selection first.
        const workspace = webWindow()
        assert.ok(workspace, 'Arbeitsbereich vor Sitzungsablauf')
        try {
          await program.evaluate(({session}, place) => {
            const currentSession = session.fromPartition('persist:mitte-os')
            currentSession.webRequest.onBeforeRequest({urls: [place + '/api/*']}, (_request, reply) => reply({cancel: true}))
          }, place)
          // A renewal already in progress can set the cookie again after deletion. Let the
          // session expire server-side using the real test service.
          await webPage('!extensionRunning && !typing && !isOpen')
          if (database) {
            const expired = await pool.query(`UPDATE mitte.sitzung SET bis=now()-interval '1 second'
              WHERE konto=(SELECT id FROM mitte.konto WHERE mail=$1) AND bis>now()`, [person.mail])
            assert.ok(expired.rowCount > 0, 'Aktive Testsitzung vor dem Ablauf')
          } else {
            await program.evaluate(({session}) => session.fromPartition('persist:mitte-os').clearStorageData({storages: ['cookies']}))
          }
          await workspace.reload({timeout: 10000})
        } finally {
          await program.evaluate(({session}) => session.fromPartition('persist:mitte-os').webRequest.onBeforeRequest(null))
        }
        await webPage('location.pathname === "/anmelden" && !!document.querySelector("[name=mail]")')
        await until(async () => await searchField.locator('#feld').inputValue() === '', 'Suchbegriff bei Sitzungsablauf gelöscht')
        await searchClick('Auf Seite suchen')
        await until(async () => await searchField.locator('#feld').evaluate(el => document.activeElement === el), 'Suchfeld nach Sitzungsablauf')
        assert.equal(await searchField.locator('#feld').inputValue(), '')
        await searchField.locator('#schliessen').click()
      }
      await start()
      console.log('Abmelden und geleerter Verlauf geprüft.')
    }
    await program.evaluate(({autoUpdater}) => {
      globalThis.restarts = 0
      autoUpdater.quitAndInstall = () => { globalThis.restarts++ }
      autoUpdater.emit('update-available')
    })
    assert.equal(await view.locator('#neustart').isHidden(), true)
    await program.evaluate(({autoUpdater}) => autoUpdater.emit('update-downloaded', {}, '', '0.2.1'))
    let button = view
    if (!old) await until(() => {
      button = program.windows().find(f => f.url().endsWith(windowPage + '#meldung'))
      return !!button
    }, 'Neustartknopf')
    await button.locator('#neustart').waitFor({timeout: 5000})
    await image('Neustart', button)
    await content('window.onbeforeunload = e => { e.preventDefault(); e.returnValue = true }; void 0')
    await button.locator('#neustart').click()
    await button.getByText(/Änderungen gespeichert/).waitFor({timeout: 5000})
    assert.equal(await program.evaluate(() => globalThis.restarts), 0)
    await content('window.onbeforeunload = null')
    try {
      await button.locator('#neustart').click()
    } catch (error) {
      // The restart sometimes closes the separate notice already during the click. The main
      // window must remain, and the test below must see exactly one call.
      if (button === view || !button.isClosed() || view.isClosed() ||
          !error.message.includes('Target page, context or browser has been closed')) throw error
    }
    await until(() => program.evaluate(() => globalThis.restarts === 1), 'direktem Neustart')
    console.log('Update-Schaltfläche und Schutz vor ungespeicherten Änderungen geprüft.')
  } finally {
    background?.kill()
    const process = program?.process()
    await program?.evaluate(({app}) => app.exit(0)).catch(() => {})
    for (const finish of closing.reverse()) await finish()
    // Windows may keep the profile locked briefly after the window is closed.
    if (process) await until(() => process.exitCode !== null || process.signalCode !== null, 'Beenden der Test-App')
    await rm(profile, {recursive: true, force: true, maxRetries: 8, retryDelay: 150})
    assert.ok(!existsSync(profile), 'Das Testprofil wurde nicht vollständig gelöscht.')
  }
}
check().catch(error => { console.error(error); process.exitCode = 1 })
