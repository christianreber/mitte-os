const assert = require('node:assert/strict')
const {existsSync, mkdtempSync, realpathSync} = require('node:fs')
const {mkdir, readFile, rm, rmdir, writeFile} = require('node:fs/promises')
const {tmpdir} = require('node:os')
const {join} = require('node:path')
const {once} = require('node:events')
const {setTimeout: warten} = require('node:timers/promises')
const {_electron} = require('playwright-core')

async function pruefen() {
  const schluss = []
  const windows = process.platform === 'win32'
  const datenbank = !!process.env.MITTE_TEST_SOCKET
  const {pfad, symbolwahl} = require('./testversion.cjs')
  const {version, productName} = require(join(pfad, 'package.json'))
  // Der erste Prototyp und die Freigabefassung haben beide die Version 0.2.0.
  const vorab = !!process.env.MITTE_TEST_APP && productName === 'MITTE OS'
  const alt = vorab && version === '0.2.0'
  const aktuell = !vorab || existsSync(join(pfad, 'fenstergroesse.cjs'))
  const mitSuche = existsSync(join(pfad, 'suche.cjs'))
  const profil = realpathSync(mkdtempSync(join(tmpdir(), 'mitte-desktop-')))
  let programm, fenster, hintergrund
  let ort, pool
  const starten = async () => {
    const args = ['--user-data-dir=' + profil]
    if (windows && process.env.MITTE_TEST_SKALIERUNG) {
      assert.ok(['1', '1.25', '1.5', '2'].includes(process.env.MITTE_TEST_SKALIERUNG))
      args.push('--force-device-scale-factor=' + process.env.MITTE_TEST_SKALIERUNG)
    }
    programm = await _electron.launch({
      executablePath: require(join(pfad, 'node_modules/electron')), args: [...args, '.'],
      cwd: pfad, env: {...process.env, MITTE_TEST_ORT: ort}, timeout: 30000,
      // Sonst meldet Playwright der Seite immer ein helles System.
      colorScheme: null
    })

    await bis(() => {
      fenster = programm.windows().find(f => f.url().endsWith('/fenster.html'))
      return !!fenster
    }, 'App-Fenster')
    fenster.setDefaultTimeout(6000)
    fenster.on('pageerror', e => { throw e })
    await fenster.waitForSelector('main', {state: 'attached', timeout: 15000})
    await programm.evaluate(({app, Notification, BrowserWindow}) => {
      globalThis.hinweise = []
      Notification.prototype.show = function () { globalThis.hinweise.push(this) }
      const ziel = process.platform === 'win32' ? BrowserWindow.getAllWindows()[0] : app.dock
      const setzen = ziel.setIcon.bind(ziel)
      ziel.setIcon = datei => {
        globalThis.symbolDatei = datei.split(/[\\/]/).at(-1)
        setzen(datei)
      }
      if (process.platform === 'win32') {
        const markieren = ziel.setOverlayIcon.bind(ziel)
        ziel.setOverlayIcon = (bild, text) => {
          globalThis.anzahl = bild && !bild.isEmpty() ? text : ''
          markieren(bild, text)
        }
      }
    })
    assert.equal(await programm.evaluate(({app}) => app.getPath('userData')), profil)
    if (!vorab) {
      assert.equal(await fenster.title(), 'Mitte')
      assert.deepEqual(await programm.evaluate(({app, Menu}) => {
        const menue = Menu.getApplicationMenu().items[0]
        return [app.getName(), app.getVersion(), menue.label, menue.submenu.items[0].label]
      }), ['Mitte', version, 'Mitte', 'Über Mitte'])
    }
  }
  const inhalt = code => programm.evaluate(({webContents}, quelle) => {
    const web = webContents.getAllWebContents().find(w => w.getURL().startsWith('http://127.0.0.1:'))
    return web?.executeJavaScript(quelle, true)
  }, code)
  async function bis(test, beschreibung) {
    for (let i = 0; i < 100; i++) {
      if (await test()) return
      await warten(100)
    }
    throw new Error('Zeitüberschreitung bei ' + beschreibung)
  }
  const webseite = code => bis(() => inhalt(code), code)
  const webfenster = () => programm.windows().find(f => f.url().startsWith(ort))
  const mitWeblinks = existsSync(join(pfad, 'webziele.mjs'))
  const weblink = weg => programm.evaluate(({app}, weg) => {
    if (process.platform === 'win32') {
      app.emit('second-instance', {}, [process.execPath, '--', 'mitte://web' + weg])
    } else {
      const typ = 'NSUserActivityTypeBrowsingWeb'
      const ereignis = {preventDefault() {}}
      app.emit('will-continue-activity', ereignis, typ)
      app.emit('continue-activity', ereignis, typ, {}, {webpageURL: 'https://mitte.de' + weg})
    }
  }, weg)
  const symbolBild = nummer => bis(() => programm.evaluate((_e, name) =>
    globalThis.symbolDatei === name, nummer + (windows ? '.ico' : '.png')), 'Vorschau des Symbols')
  const bild = async (name, seite = fenster) => {
    if (!process.env.MITTE_BILDER) return
    await seite.screenshot({path: join(process.env.MITTE_BILDER, name + '.png'), scale: 'css'})
  }
  async function fensterlage() {
    if (!aktuell) return
    const {rahmen, platz} = await programm.evaluate(({BrowserWindow, screen}) => {
      const rahmen = BrowserWindow.getAllWindows()[0].getBounds()
      return {rahmen, platz: screen.getDisplayMatching(rahmen).workArea}
    })
    // Die verfügbare Fläche kann sich zwischen Fensterstart und Messung mit dem Dock
    // verändern. Die exakten Rundungen prüfen wir separat mit festen Bildschirmmaßen.
    for (const [achse, mass, anteil, minimum] of [['x', 'width', .72, 720], ['y', 'height', .86, 480]]) {
      const groesse = Math.min(platz[mass], Math.max(minimum, platz[mass] * anteil))
      const mitte = platz[achse] + platz[mass] / 2
      assert.ok(Math.abs(rahmen[mass] - groesse) <= platz[mass] * .01, 'Proportionale Größe auf ' + achse)
      assert.ok(Math.abs(rahmen[achse] + rahmen[mass] / 2 - mitte) <= platz[mass] * .005, 'Zentrierung auf ' + achse)
    }
  }
  async function mitglied(name) {
    const {beiAnmeldung, fassung} = await import('../../staging/teilnahme.mjs')
    await pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',
      [name.toLowerCase() + '@example.org', name, crypto.randomUUID(), beiAnmeldung({meinungen: fassung})])
  }
  async function eingang(gruppe = false) {
    const id = crypto.randomUUID()
    const an = gruppe ? ['Mila', 'Lara'] : 'Mila'
    await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,empfang,inhalt,fassung,weitere) VALUES ('nachrichten',$1,2,1,$2,1,$3)",
      [id, {id, von: 'Leo', an, gelesen: [], zeit: Date.now(), inhalt: 'Privater Testinhalt'}, gruppe ? [3] : null])
    await pool.query('UPDATE mitte.stand SET version = version + 1')
    return id
  }
  async function anmelden() {
    await inhalt('document.querySelector("[name=mail]").value="mila@example.org"; document.querySelector("[name=passwort]").value="Testwert-lokal-2026"; document.querySelector("[name=mail]").form.requestSubmit()')
    if (datenbank) {
      await webseite('!!document.querySelector("[name=code]")')
      await inhalt('const feld = document.querySelector("[name=code]"); feld.value="123456"; feld.form.requestSubmit()')
    }
    await webseite('!!document.querySelector("#navigation .zahl.nachrichten")')
  }
  const sucheKlick = label => programm.evaluate(({Menu}, eintrag) => {
    const bearbeiten = Menu.getApplicationMenu().items.find(e => e.label === 'Bearbeiten')
    bearbeiten.submenu.items.find(e => e.label === eintrag).click()
  }, label)
  async function anfang() {
    if (alt) return
    await programm.evaluate(({Menu}) => {
      const menue = Menu.getApplicationMenu().items.find(e => e.label === 'Gehe zu')
      menue.submenu.items[0].click()
    })
    await warten(150)
    assert.equal(await inhalt('location.pathname !== "about:blank" && !!document.querySelector("#mac-verlauf[hidden], #mac-verlauf #mitte-menue + button[hidden]")'), true)
    assert.equal(await programm.evaluate(({webContents}) => {
      const web = webContents.getAllWebContents().find(w => w.getURL().startsWith('http://127.0.0.1:'))
      return web?.navigationHistory.canGoBack()
    }), false)
  }
  try {
    const person = {name: 'Mila', mail: 'mila@example.org', passwort: 'Testwert-lokal-2026'}
    if (datenbank) {
      const {pruefumgebung} = await import('../../../tests/pruefumgebung.mjs')
      const u = await pruefumgebung({after: fn => schluss.push(fn)}, Number(process.env.MITTE_TEST_APP_PORT || 4359))
      ort = u.ort
      pool = u.pool
      const {mail} = person
      await u.pool.query('INSERT INTO mitte.konto(mail,verwaltung) VALUES($1,true)', [mail])
      const browser = u.browser()
      await browser('/einladung', {mail})
      await browser('/einladung', {mail, code: u.post.at(-1).text.match(/\d{6}/)[0]})
      assert.equal((await browser('/einladung/abschliessen', person)).headers.get('location'), '/zweiter-faktor')
      assert.equal((await browser('/zweiter-faktor', {code: '123456'})).headers.get('location'), '/os/')
    } else {
      const {lokalerDienst} = await import('../../api/dienst.mjs')
      const {stagingseite} = await import('../../api/website.mjs')
      const {registrierung} = await import('../../../tests/profil.mjs')
      const dienst = lokalerDienst(':memory:', stagingseite)
      dienst.listen(0, '127.0.0.1')
      await once(dienst, 'listening')
      schluss.push(() => dienst.close())
      ort = 'http://127.0.0.1:' + dienst.address().port
      const r = await fetch(ort + '/registrieren', {method: 'POST', headers: {origin: ort},
        body: registrierung(person), redirect: 'manual'})
      assert.equal(r.headers.get('location'), '/os/')
    }
    await starten()
    await fenster.waitForSelector('form')
    assert.equal(await fenster.locator('.motive input').count(), 5)
    assert.equal(await fenster.locator(':checked').inputValue(), '6')
    if (!alt) {
      const innen = await fenster.evaluate(() => [innerWidth, innerHeight])
      if (windows) {
        assert.ok(innen[0] >= 790 && innen[0] <= 820 && innen[1] >= 520 && innen[1] <= 554)
        assert.ok(await fenster.evaluate(() => [...document.querySelectorAll('.motive img')]
          .every(bild => bild.src.endsWith('.ico'))))
      } else assert.deepEqual(innen, [820, 554])
      assert.equal(await fenster.locator('header').count(), 0)
    }
    if (aktuell) {
      assert.equal(await fenster.locator('.motive').innerText(), '')
      assert.equal(await fenster.getByRole('radio', {name: 'Aussicht'}).isChecked(), true)
      await fenster.locator('.wortmarke').evaluate(bild => bild.decode())
    }
    await bild('Einrichtung')
    if (aktuell) {
      await programm.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setSize(720, 480))
      await bild('Kleine Einrichtung')
      assert.equal(await fenster.locator('form').evaluate(form => form.getBoundingClientRect().bottom < innerHeight), true)
      await programm.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setSize(820, 554))
    }
    if (!alt) {
      for (const n of [2, 3, 4, 5, 6]) {
        await fenster.locator('.motive label').nth(n - 2).click()
        await symbolBild(n)
      }
    }
    await fenster.locator('.motive label').nth(3).click()
    if (!alt) await symbolBild(5)
    if (mitWeblinks) await weblink('/os/fragen')
    await fenster.locator('[type=submit]').click()
    await webseite('document.querySelector("[name=mail]") !== null')
    await anfang()
    await fensterlage()
    await bild('Anmeldung', webfenster())
    assert.equal(await inhalt('typeof require + typeof window.mitte'), 'undefinedundefined')
    if (windows) {
      assert.equal(await inhalt('typeof navigator.credentials.get'), 'function')
      assert.equal(await inhalt('PublicKeyCredential.isConditionalMediationAvailable()'), false,
        'Windows darf die Passkey-Auswahl erst nach einem Klick öffnen')
      const konto = await programm.evaluate(({webContents}, ursprung) => {
        const web = webContents.getAllWebContents().find(w => w.getURL().startsWith(ursprung + '/'))
        return new Promise(antwort => {
          const details = {frame: web.mainFrame, relyingPartyId: new URL(ursprung).hostname,
            accounts: [{credentialId: 'testkonto'}]}
          if (!web.session.emit('select-webauthn-account', {}, details, antwort)) antwort()
        })
      }, ort)
      assert.equal(konto, 'testkonto', 'Die Sitzung muss die Passkey-Auswahl an Electron zurückgeben')
    }
    await anmelden()
    await anfang()
    if (mitWeblinks) {
      assert.equal(await inhalt('location.pathname'), '/os/fragen')
      console.log('Weblink über die Symbolwahl und Anmeldung hinweg erhalten.')
    }
    if (!vorab) {
      assert.equal(await inhalt('document.querySelector("#profilmenue [data-aktion=info]").textContent.trim()'), 'Über Mitte')
      assert.equal(await inhalt('document.querySelector(\'#navigation a[href="/os/neuigkeiten"]\').textContent.trim()'), 'Neu in Mitte')
      assert.ok(await inhalt('document.title.endsWith(" · Mitte")'))
    }
    await bild('Arbeitsbereich', webfenster())
    if (!datenbank) {
      const seite = webfenster()
      await seite.keyboard.press('Control+k')
      await seite.fill('#suche', 'koenig')
      assert.equal(await seite.locator('#treffer-0 strong').innerText(), 'Sara König')
      await seite.locator('#treffer mark').first().waitFor()
      await seite.fill('#suche', 'jahr finanzieren')
      await seite.keyboard.press('Enter')
      await seite.waitForURL('**/os/frage/kosten')
      await seite.goBack()
      await webseite('!!document.querySelector("#navigation .zahl.nachrichten")')
    }
    if (datenbank) {
      // Eine ältere Oberfläche mit einem noch nicht gesendeten Kommentar im Hintergrund.
      const oberflaeche = await inhalt('document.documentElement.dataset.oberflaeche')
      assert.match(oberflaeche, /^[a-f0-9]{20}$/)
      await inhalt(`(async () => {
        document.documentElement.dataset.oberflaeche='alt'
        notizen.set('test',{wert:'Ich schreibe noch.'})
        letzteAktion=0
        await aktualisieren()
        await aktualisieren()
      })()`)
      assert.equal(await inhalt("notizen.get('test').wert"), 'Ich schreibe noch.')
      assert.equal(await inhalt("sessionStorage.getItem('mitte-neuladen')"), null)
      const bereit = webfenster().waitForEvent('load', {timeout: 8000})
      await inhalt("notizen.delete('test'); planen(0)")
      await bereit
      await webseite('!!document.querySelector("#navigation .zahl.nachrichten")')
      assert.equal(await inhalt('document.documentElement.dataset.oberflaeche'), oberflaeche)
      assert.equal(await inhalt('performance.getEntriesByType("navigation")[0].type'), 'reload')
      assert.equal(await inhalt("sessionStorage.getItem('mitte-oberflaeche-'+document.documentElement.dataset.oberflaeche)"), '1')
      // Auch bei veralteter Antwort aus dem Zwischenspeicher kein erneutes Laden.
      await inhalt(`(async () => {
        document.documentElement.dataset.oberflaeche='alt'
        sessionStorage.removeItem('mitte-neuladen')
        letzteAktion=0
        await aktualisieren()
        await aktualisieren()
      })()`)
      assert.equal(await inhalt("sessionStorage.getItem('mitte-neuladen')"), null)
      console.log('Die Desktop-App wartet auf Entwürfe und lädt die neue Oberfläche genau einmal.')
    }
    if (!vorab) {
      assert.equal(await inhalt('document.querySelector("#apphinweis") === null'), true)
      await inhalt('document.querySelector("#profilknopf").click()')
      await inhalt('document.querySelector("#profilmenue [data-aktion=info]").click()')
      await webseite('location.pathname === "/os/info" && document.title === "Über Mitte"')
      assert.equal(await inhalt('document.querySelector("#seite > .kopf h1").textContent'), 'Über Mitte')
      await bild('Über Mitte', webfenster())
    }
    if (existsSync(join(pfad, 'farben.cjs')) && await inhalt('!!document.documentElement.dataset.farbwahl')) {
      const farben = () => programm.evaluate(({BrowserWindow, nativeTheme}) =>
        [nativeTheme.themeSource, BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase()])
      const wartenAuf = (...soll) => bis(async () => JSON.stringify(await farben()) === JSON.stringify(soll), 'Farben ' + soll)
      const waehlen = wahl => inhalt(`navigieren('konto/darstellung')
        document.querySelector('#farbwahl').value='${wahl}'
        document.querySelector('#farbwahl').dispatchEvent(new Event('change',{bubbles:true}))`)
      await wartenAuf('light', '#faf7ef')
      await waehlen('dunkel')
      await wartenAuf('dark', '#1b1a17')
      assert.equal(await inhalt('document.documentElement.dataset.farbschema'), 'dunkel')
      await bild('Dunkle Darstellung', webfenster())
      // Die feste Auswahl darf die Erkennung des Systems nicht überdecken.
      const system = await programm.evaluate(({nativeTheme}) => {
        nativeTheme.themeSource = 'system'
        const dunkel = nativeTheme.shouldUseDarkColors
        nativeTheme.themeSource = 'dark'
        return dunkel ? 'dunkel' : 'hell'
      })
      await waehlen('system')
      await webseite(`document.documentElement.dataset.farbschema === '${system}'`)
      await wartenAuf('system', system === 'dunkel' ? '#1b1a17' : '#faf7ef')
      await waehlen('hell')
      await wartenAuf('light', '#faf7ef')
      console.log('Fensterfarben folgen der Auswahl im Arbeitsbereich.')
    }
    console.log('Einrichtung, Anmeldung und Trennung der Oberflächen geprüft.')
    await programm.close()
    programm = null
    if (windows || symbolwahl) {
      // Bei einer Neuinstallation bleibt die Sitzung im bisherigen Profil erhalten.
      const offen = join(profil, 'symbol-auswaehlen')
      await writeFile(offen, '')
      await starten()
      await fenster.waitForSelector('form', {timeout: 5000})
      assert.equal(await fenster.locator('#abbrechen').isHidden(), true)
      await fenster.keyboard.press('Escape')
      assert.equal(await fenster.locator('form').isVisible(), true)
      assert.equal(webfenster(), undefined)
      await programm.close()
      programm = null
      assert.ok(existsSync(offen), 'Beenden vor der Auswahl lässt die Einrichtung offen')
      await starten()
      await fenster.waitForSelector('form', {timeout: 5000})
      assert.equal(await fenster.locator(':checked').inputValue(), symbolwahl ? '5' : '6')
      if (!symbolwahl) await fenster.keyboard.press('ArrowLeft')
      const datei = join(profil, 'einstellungen.json')
      await mkdir(datei + '.neu')
      await fenster.keyboard.press('Enter')
      await fenster.getByText('Die Auswahl konnte nicht gespeichert werden.').waitFor({timeout: 5000})
      assert.ok(existsSync(offen))
      assert.equal(webfenster(), undefined)
      await rmdir(datei + '.neu')
      await fenster.keyboard.press('Enter')
      await webseite('!!document.querySelector("#navigation .zahl.nachrichten")')
      assert.equal(existsSync(offen), false)
      assert.equal(JSON.parse(await readFile(datei, 'utf8')).symbol, '5')
      await programm.close()
      programm = null
      console.log('Neuinstallation, abgebrochene Symbolwahl und bestehende Sitzung geprüft.')
    }
    if (pool) {
      const {spawn} = require('node:child_process')
      // Auch die früheren Apps laufen mit ihrer eigenen Electron-Version und dem heutigen Testablauf.
      hintergrund = spawn(require(join(pfad, 'node_modules/electron')),
        ['--user-data-dir=' + profil, join(__dirname, 'hintergrund.cjs')], {
          cwd: pfad, env: {...process.env, MITTE_TEST_ORT: ort}, stdio: ['ignore', 'inherit', 'inherit', 'ipc']
        })
      const ende = once(hintergrund, 'exit')
      const signal = await Promise.race([once(hintergrund, 'message'), ende])
      assert.equal(signal[0], 'verdeckt')
      await mitglied('Leo')
      await eingang()
      assert.equal((await ende)[0], 0)
      hintergrund = null
    }
    await starten()
    await webseite('!!document.querySelector("#navigation .zahl.nachrichten")')
    await fensterlage()
    const position = () => programm.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].getBounds())
    const anfangslage = await position()
    if (aktuell) {
      await programm.evaluate(({BrowserWindow}) => {
        const f = BrowserWindow.getAllWindows()[0]
        const ort = f.getBounds()
        f.setBounds({...ort, width: Math.max(720, ort.width - 80), height: Math.max(480, ort.height - 60)})
      })
    }
    const vorAuswahl = await position()
    assert.equal(await fenster.locator('form').isHidden(), true)
    if (!vorab) {
      assert.equal(await fenster.locator('.motive img, .wortmarke[src]').count(), 0)
      assert.equal(await inhalt('document.querySelector("#profilmenue [data-aktion=app-laden], #profilmenue [data-aktion=mac-laden]") === null'), true)
    }
    if (windows && !vorab) {
      await programm.evaluate(({Menu}) => {
        globalThis.menueGeprueft = false
        const menue = Menu.getApplicationMenu()
        menue.once('menu-will-show', () => {
          menue.once('menu-will-close', () => { globalThis.menueGeprueft = true })
          setTimeout(() => menue.closePopup(), 100)
        })
      })
      await programm.evaluate(({webContents}) => {
        const web = webContents.getAllWebContents().find(w => w.getURL().startsWith('http://127.0.0.1:'))
        web.focus()
        web.sendInputEvent({type: 'keyDown', keyCode: 'Alt', modifiers: ['alt', 'left']})
        web.sendInputEvent({type: 'keyUp', keyCode: 'Alt', modifiers: ['left']})
      })
      await bis(() => programm.evaluate(() => globalThis.menueGeprueft), 'Windows-Menü mit Alt')
      for (let i = 0; i < 8; i++) {
        await programm.evaluate(({Menu}) => Menu.getApplicationMenu().items[0].submenu.items.find(e => e.label.startsWith('App-Symbol')).click())
        await fenster.waitForSelector('form')
        await fenster.keyboard.press('Escape')
        await fenster.waitForSelector('form', {state: 'hidden'})
        assert.deepEqual(await position(), vorAuswahl)
      }
    }
    await programm.evaluate(({Menu}) => {
      const menue = Menu.getApplicationMenu().items[0].submenu
      menue.items.find(e => e.label.startsWith('App-Symbol')).click()
    })
    await fenster.waitForSelector('form')
    assert.equal(await fenster.locator(':checked').inputValue(), '5')
    if (!alt) {
      await fenster.locator('.motive label').nth(2).click()
      await symbolBild(4)
      await fenster.locator('#abbrechen').click()
      await symbolBild(5)
      await programm.evaluate(({Menu}) => Menu.getApplicationMenu().items[0].submenu.items.find(e => e.label.startsWith('App-Symbol')).click())
      await fenster.waitForSelector('form')
      assert.equal(await fenster.locator(':checked').inputValue(), '5')
    }
    await fenster.locator('.motive label').nth(1).click()
    await fenster.locator('[type=submit]').click()
    await fenster.waitForSelector('form', {state: 'hidden'})
    if (aktuell) {
      assert.deepEqual(await position(), vorAuswahl)
      await programm.evaluate(({BrowserWindow}, lage) => BrowserWindow.getAllWindows()[0].setBounds(lage), anfangslage)
    }
    await anfang()
    if (mitWeblinks) {
      await weblink('/os/termine')
      await webseite('location.pathname === "/os/termine" && !!document.querySelector("#navigation")')
      await weblink('/os/verbindungen')
      assert.equal(await inhalt('location.pathname'), '/os/termine')
    }
    await programm.evaluate(({app}) => {
      if (process.platform === 'win32') app.emit('second-instance', {}, [process.execPath, '--', 'mitte://os/aufgaben'])
      else app.emit('open-url', {preventDefault() {}}, 'mitte://os/aufgaben')
    })
    await webseite('location.pathname === "/os/aufgaben" && !!document.querySelector("#navigation .zahl.nachrichten")')
    if (mitSuche) {
      const sucheSichtbar = () => programm.evaluate(({BrowserWindow}) => {
        const ansicht = BrowserWindow.getAllWindows()[0].contentView.children
          .find(k => k.webContents?.getURL().endsWith('/suche.html'))
        return !!ansicht?.getVisible()
      })
      await sucheKlick('Auf Seite suchen')
      let suchfeld
      await bis(() => {
        suchfeld = programm.windows().find(f => f.url().endsWith('/suche.html'))
        return !!suchfeld
      }, 'Suchleiste')
      await bis(sucheSichtbar, 'sichtbare Suchleiste')
      await suchfeld.locator('#feld').waitFor({state: 'visible', timeout: 5000})
      await suchfeld.locator('#feld').fill('Aufgaben')
      await bis(async () => {
        const text = await suchfeld.locator('#stand').textContent()
        const treffer = text.match(/^(\d+) \/ (\d+)$/)
        return !!treffer && Number(treffer[1]) === 1 && Number(treffer[2]) >= 2
      }, 'erste Suchtreffer')
      const ersterStand = await suchfeld.locator('#stand').textContent()
      const gesamt = Number(ersterStand.split('/')[1])
      await suchfeld.locator('#weiter').click()
      await bis(async () => await suchfeld.locator('#stand').textContent() === '2 / ' + gesamt, 'nächster Treffer')
      await suchfeld.locator('#zurueck').click()
      await bis(async () => await suchfeld.locator('#stand').textContent() === '1 / ' + gesamt, 'vorheriger Treffer')
      await sucheKlick('Weitersuchen')
      await bis(async () => await suchfeld.locator('#stand').textContent() === '2 / ' + gesamt, 'Weitersuchen über Menü')
      await suchfeld.locator('#feld').fill('UnauffindbarerTestbegriff987')
      await bis(async () => await suchfeld.locator('#stand').textContent() === '0 / 0', 'leere Trefferanzeige')
      assert.equal(await suchfeld.locator('#weiter').isDisabled(), true)
      assert.equal(await suchfeld.locator('#zurueck').isDisabled(), true)
      // Bei schmalem Fenster bleibt die Suchleiste vollständig innerhalb des Fensters.
      const vorher = await programm.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].getContentSize())
      await programm.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setContentSize(720, 480))
      const kasten = await programm.evaluate(({BrowserWindow}) => {
        const f = BrowserWindow.getAllWindows()[0]
        const [width, height] = f.getContentSize()
        const ansicht = f.contentView.children.find(k => k.webContents?.getURL().endsWith('/suche.html'))
        return {width, height, lage: ansicht.getBounds()}
      })
      assert.ok(kasten.lage.x >= 0 && kasten.lage.x + kasten.lage.width <= kasten.width)
      assert.ok(kasten.lage.y >= 54 && kasten.lage.y + kasten.lage.height <= kasten.height)
      await programm.evaluate(({BrowserWindow}, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), vorher)
      await bild('Suche', suchfeld)
      // Schließen mit Escape blendet die Leiste aus.
      await suchfeld.locator('#feld').focus()
      await suchfeld.keyboard.press('Escape')
      await bis(async () => !await sucheSichtbar(), 'geschlossene Suchleiste')
      // Wiederöffnen behält den letzten Suchbegriff, ein Seitenwechsel schließt die Leiste.
      await sucheKlick('Auf Seite suchen')
      await bis(sucheSichtbar, 'erneut geöffnete Suchleiste')
      assert.equal(await suchfeld.locator('#feld').inputValue(), 'UnauffindbarerTestbegriff987')
      await inhalt('document.querySelector(\'#navigation a[href="/os/start"]\').click()')
      await webseite('location.pathname === "/os/start"')
      await bis(async () => !await sucheSichtbar(), 'Suchleiste nach Seitenwechsel geschlossen')
      await inhalt('history.back()')
      await webseite('location.pathname === "/os/aufgaben"')
      console.log('Suche auf der Seite, Trefferwechsel, Tastatur und Seitenwechsel geprüft.')
    }
    if (!alt) {
      const masse = await programm.evaluate(({BrowserWindow}) => {
        const f = BrowserWindow.getAllWindows()[0]
        const [width, height] = f.getContentSize()
        const inhalt = f.contentView.children.find(k => k.webContents?.getURL().startsWith('http:'))
        return {width, height, web: inhalt.getBounds()}
      })
      assert.deepEqual(masse.web, {x: 0, y: 0, width: masse.width, height: masse.height})
      for (const [breite, hoehe] of [[720, 480], [780, 560], [masse.width, masse.height]]) {
        await programm.evaluate(({BrowserWindow}, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [breite, hoehe])
        // Der Windows-Rahmen und die Webansicht runden logische Pixel getrennt.
        const inhaltBreite = await programm.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].getContentSize()[0])
        assert.ok(Math.abs(inhaltBreite - breite) <= (windows ? 2 : 0))
        await webseite('Math.abs(innerWidth - ' + inhaltBreite + ') <= ' + (windows ? 1 : 0))
        await webseite('getComputedStyle(document.querySelector("#mac-verlauf")).position === "fixed"')
        const abstand = await inhalt(`(() => {
          const pfeile = document.querySelector('#mac-verlauf').getBoundingClientRect()
          const schalter = [...document.querySelectorAll('.marke button, header button')]
            .map(e => e.getBoundingClientRect()).filter(r => r.width)
          const windows = !!document.querySelector('#mitte-menue')
          return pfeile.left >= (windows ? 8 : 80) && schalter.every(r => r.left >= pfeile.right &&
            (!windows || r.right <= innerWidth - 138))
        })()`)
        assert.ok(abstand, 'Freie Fenstersteuerung bei ' + breite + ' Pixeln')
        if (breite === 720) await bild('Kleines Fenster', webfenster())
      }
    }
    await bild('Verlauf', webfenster())
    if (alt) await fenster.locator('#zurueck').click()
    else await webfenster().locator('#mac-verlauf [aria-label="Zurück"]').click({timeout: 5000})
    await webseite('location.pathname !== "/os/aufgaben" && !!document.querySelector("#navigation .zahl.nachrichten")')
    if (alt) await fenster.locator('#vor').click()
    else await webfenster().locator('#mac-verlauf [aria-label="Vorwärts"]').click({timeout: 5000})
    await webseite('location.pathname === "/os/aufgaben" && !!document.querySelector("#navigation .zahl.nachrichten")')
    await inhalt('const feld = document.querySelector("#navigation .zahl.nachrichten"); feld.hidden=false; feld.textContent="3"')
    await bis(() => programm.evaluate(({app}) => process.platform === 'win32'
      ? globalThis.anzahl === '3 ungelesene Nachrichten' : app.dock.getBadge() === '3'), 'Nachrichtenzähler')
    console.log('Sitzung nach Neustart, Direktlink, Verlauf und Nachrichtenzähler geprüft.')
    await programm.evaluate(({app, session}) => {
      session.fromPartition('persist:mitte-os').webRequest.onBeforeRequest((anfrage, antwort) => {
        antwort({cancel: anfrage.resourceType === 'mainFrame'})
      })
      app.emit('open-url', {preventDefault() {}}, 'mitte://os/start')
    })
    await fenster.waitForSelector('#wiederholen')
    if (aktuell) {
      assert.equal(await fenster.locator('#wiederholen').evaluate(e => getComputedStyle(e).outlineStyle), 'none')
      await bild('Verbindungsfehler')
    }
    await programm.evaluate(({session}) => session.fromPartition('persist:mitte-os').webRequest.onBeforeRequest(null))
    await fenster.locator('#wiederholen').click()
    await webseite('location.pathname === "/os/start" && !!document.querySelector("#navigation .zahl.nachrichten")')
    console.log('Wiederherstellung nach Netzverlust geprüft.')
    if (pool && aktuell) {
      // Der Posteingang bleibt bei eins. Eine andere Nachricht wurde parallel gelesen.
      const meldungen = () => programm.evaluate(() => globalThis.hinweise.map(h => h.body))
      const marke = () => programm.evaluate(({app}) => process.platform === 'win32' ? globalThis.anzahl : app.dock.getBadge())
      const eine = windows ? 'Eine ungelesene Nachricht' : '1'
      await bis(async () => await marke() === eine, 'Lesestand beim erneuten Öffnen')
      assert.deepEqual(await meldungen(), [])
      await programm.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].focus())
      await pool.query(`UPDATE mitte.eintrag SET inhalt = jsonb_set(inhalt,'{gelesen}','["Mila"]'), fassung = fassung + 1 WHERE bereich = 'nachrichten'`)
      await eingang()
      await bis(async () => (await meldungen()).length === 1, 'Mitteilung im aktiven Fenster')
      assert.deepEqual(await meldungen(), ['Eine neue Nachricht'])
      await programm.evaluate(() => { globalThis.hinweise[0].emit('click') })
      await webseite('location.pathname === "/os/nachrichten/mitglied-Leo" && !!document.querySelector("#nachrichtenverlauf")')
      await bis(async () => !await marke(), 'gelesenem Gespräch')
      await webseite('!schreibt && !offen')
      await programm.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].focus())
      await bis(() => programm.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].isFocused()), 'Fokus beim Lesen')
      await eingang()
      await webseite('document.querySelector("#nachrichtenverlauf").textContent.split("Privater Testinhalt").length === 4')
      await webseite('!schreibt && !offen')
      assert.deepEqual(await meldungen(), ['Eine neue Nachricht'])
      console.log('Mitteilung bei gleicher Anzahl, Klick zum Gespräch und aktives Lesen geprüft.')
      await mitglied('Lara')
      const gruppe = await eingang(true)
      await bis(async () => (await meldungen()).length === 2, 'Gruppenmitteilung')
      await programm.evaluate(() => { globalThis.hinweise[1].emit('click') })
      await webseite('location.pathname === "/os/nachrichten/gruppe-' + gruppe + '" && !!document.querySelector("#nachrichtenverlauf")')
      await webseite('!ausstehend && !!persoenlich().gruppen')
      const umschalten = () => programm.evaluate(({Menu}) => {
        const eintrag = Menu.getApplicationMenu().items[0].submenu.items.find(e => e.label.startsWith('Bei neuen Nachrichten'))
        eintrag.click()
        return eintrag.checked
      })
      assert.equal(await umschalten(), false)
      await eingang()
      await bis(async () => await marke() === eine, 'Zähler bei abgeschalteten Mitteilungen')
      assert.equal(await umschalten(), true)
      assert.deepEqual(await meldungen(), ['Eine neue Nachricht', 'Eine neue Nachricht'])
      console.log('Gruppengespräch und abgeschaltete Mitteilungen geprüft.')

      const hatPosteingang = await programm.evaluate(({Menu}) =>
        Menu.getApplicationMenu().items[0].submenu.items.some(e => e.label.startsWith('Bei neuem Posteingang')))
      if (hatPosteingang) {
        const postUmschalten = () => programm.evaluate(({Menu}) => {
          const eintrag = Menu.getApplicationMenu().items[0].submenu.items.find(e => e.label.startsWith('Bei neuem Posteingang'))
          eintrag.click()
          return eintrag.checked
        })
        const postHinweis = async (art, ziel) => {
          await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel) VALUES (1,$1,$2)", [art, ziel])
          await pool.query('UPDATE mitte.stand SET version = version + 1')
        }
        const frageId = crypto.randomUUID()
        await pool.query("INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES ('fragen',$1,2,$2,1)", [
          frageId, {id: frageId, titel: 'Testfrage', grund: 'Erwähnung prüfen', person: 'Leo', zeit: Date.now(), entwurf: '',
            verlauf: [], beitraege: [{person: 'Leo', inhalt: 'Hallo @Mila', zeit: Date.now(), anzahl: 0, zustimmung: []}]}
        ])
        await postHinweis('antwort', 'frage/' + frageId)
        await inhalt('planen(0)')
        await webseite('profil().hinweise.some(h => h.ziel === "frage/' + frageId + '")')
        assert.deepEqual(await meldungen(), ['Eine neue Nachricht', 'Eine neue Nachricht'],
          'Posteingang bleibt standardmäßig ausgeschaltet')
        assert.equal(await postUmschalten(), true)
        assert.equal(JSON.parse(await readFile(join(profil, 'einstellungen.json'), 'utf8')).posteingang, true)
        await postHinweis('erwaehnung', 'frage/' + frageId + '?kommentar=1')
        await bis(async () => (await meldungen()).length === 3, 'Posteingangs-Mitteilung')
        assert.equal((await meldungen())[2], 'Du wurdest erwähnt')
        const entwurf = webfenster().locator('#direktnachricht textarea')
        await entwurf.fill('Ungesendeter Entwurf')
        await programm.evaluate(() => { globalThis.hinweise[2].emit('click') })
        await webseite('location.pathname === "/os/frage/' + frageId + '" && location.search === "?kommentar=1"')
        await inhalt('history.back()')
        await webseite('location.pathname === "/os/nachrichten/gruppe-' + gruppe + '"')
        assert.equal(await entwurf.inputValue(), 'Ungesendeter Entwurf')
        await entwurf.fill('')
        assert.equal(await postUmschalten(), false)
        console.log('Posteingangs-Mitteilung, getrennter Schalter und Klickziel in der Desktop-App geprüft.')
      }
      await inhalt('navigieren("konto/benachrichtigungen")')
      await webseite('!!document.querySelector("#systemhinweise") && !document.querySelector("#system-nachrichten")')
      const hinweis = await inhalt('document.querySelector("#systemhinweise").textContent')
      assert.equal(hinweis.includes('getrennt'), hatPosteingang, 'Nur vorhandene Menüeinträge ankündigen')
      assert.equal(hinweis.includes('Update'), !hatPosteingang)
    }
    if (aktuell) {
      await fenster.evaluate(() => {
        window.fehler = false
        const seite = document.querySelector('#fehler')
        new MutationObserver(() => { if (!seite.hidden) window.fehler = true }).observe(seite, {attributes: true})
      })
      await programm.evaluate(({webContents}) => {
        const web = webContents.getAllWebContents().find(w => w.getURL().startsWith('http://127.0.0.1:'))
        globalThis.wechsel = []
        web.on('did-navigate', (_e, url, status) => globalThis.wechsel.push([new URL(url).pathname, status]))
        web.on('did-fail-load', (_e, code, text, url, hauptseite) => {
          if (hauptseite) globalThis.wechsel.push([url, code, text])
        })
      })
      const vorAbmeldung = await position()
      await inhalt('document.querySelector("#profilknopf").click()')
      await inhalt('document.querySelector("[data-aktion=konto-abmelden]").click()')
      if (symbolwahl) {
        await fenster.waitForSelector('form', {timeout: 5000})
        assert.ok(await fenster.locator('#abbrechen').isHidden())
        assert.equal(await fenster.locator(':checked').inputValue(), '3')
        await fenster.keyboard.press('Escape')
        assert.ok(await fenster.locator('form').isVisible())
        assert.ok(existsSync(join(profil, 'symbol-auswaehlen')))
        await bis(() => !webfenster(), 'Entfernen der vorherigen Sitzung')
        await fenster.locator('form [type=submit]').click()
      }
      await webseite('location.pathname === "/anmelden" && !!document.querySelector("[name=mail]")')
      const wechsel = await programm.evaluate(() => globalThis.wechsel)
      if (symbolwahl) {
        assert.equal(wechsel.shift()[0], 'blank')
        if (windows) assert.deepEqual(await position(), vorAbmeldung, 'Abmelden darf das Fenster nicht verschieben')
      }
      assert.deepEqual(wechsel, [['/anmelden', 200]])
      assert.equal(await fenster.evaluate(() => window.fehler), false, 'Keine Fehlerseite beim Abmelden')
      assert.equal(await programm.evaluate(({app}) => process.platform === 'win32'
        ? globalThis.anzahl : app.dock.getBadge()), '')
      if (mitSuche) {
        await sucheKlick('Auf Seite suchen')
        const suchfeld = programm.windows().find(f => f.url().endsWith('/suche.html'))
        await bis(async () => await suchfeld.locator('#feld').inputValue() === '', 'geleerter Suchbegriff nach Abmeldung')
        await suchfeld.locator('#schliessen').click()

        // Bei abgelaufener Sitzung leitet der Dienst direkt zur Anmeldung weiter.
        await anmelden()
        await sucheKlick('Auf Seite suchen')
        await suchfeld.locator('#feld').fill('Vertraulicher Testbegriff')
        await bis(async () => await suchfeld.locator('#stand').textContent() === '0 / 0', 'Suchbegriff vor Sitzungsablauf')
        await suchfeld.locator('#schliessen').click()
        // Nur das Neuladen soll den Sitzungsablauf auslösen. Eine zeitgleiche
        // Hintergrundabfrage würde sonst zuerst die Symbolwahl öffnen.
        const arbeitsbereich = webfenster()
        assert.ok(arbeitsbereich, 'Arbeitsbereich vor Sitzungsablauf')
        try {
          await programm.evaluate(({session}, ort) => {
            const sitzung = session.fromPartition('persist:mitte-os')
            sitzung.webRequest.onBeforeRequest({urls: [ort + '/api/*']}, (_anfrage, antwort) => antwort({cancel: true}))
          }, ort)
          // Eine schon laufende Verlängerung kann den Cookie nach dem Löschen erneut setzen.
          // Mit dem echten Testdienst die Sitzung serverseitig ablaufen lassen.
          await webseite('!verlaengerungLaeuft && !schreibt && !offen')
          if (datenbank) {
            const abgelaufen = await pool.query(`UPDATE mitte.sitzung SET bis=now()-interval '1 second'
              WHERE konto=(SELECT id FROM mitte.konto WHERE mail=$1) AND bis>now()`, [person.mail])
            assert.ok(abgelaufen.rowCount > 0, 'Aktive Testsitzung vor dem Ablauf')
          } else {
            await programm.evaluate(({session}) => session.fromPartition('persist:mitte-os').clearStorageData({storages: ['cookies']}))
          }
          await arbeitsbereich.reload({timeout: 10000})
        } finally {
          await programm.evaluate(({session}) => session.fromPartition('persist:mitte-os').webRequest.onBeforeRequest(null))
        }
        await webseite('location.pathname === "/anmelden" && !!document.querySelector("[name=mail]")')
        await bis(async () => await suchfeld.locator('#feld').inputValue() === '', 'Suchbegriff bei Sitzungsablauf gelöscht')
        await sucheKlick('Auf Seite suchen')
        await bis(async () => await suchfeld.locator('#feld').evaluate(el => document.activeElement === el), 'Suchfeld nach Sitzungsablauf')
        assert.equal(await suchfeld.locator('#feld').inputValue(), '')
        await suchfeld.locator('#schliessen').click()
      }
      await anfang()
      console.log('Abmelden und geleerter Verlauf geprüft.')
    }
    await programm.evaluate(({autoUpdater}) => {
      globalThis.neustarts = 0
      autoUpdater.quitAndInstall = () => { globalThis.neustarts++ }
      autoUpdater.emit('update-available')
    })
    assert.equal(await fenster.locator('#neustart').isHidden(), true)
    await programm.evaluate(({autoUpdater}) => autoUpdater.emit('update-downloaded', {}, '', '0.2.1'))
    let knopf = fenster
    if (!alt) await bis(() => {
      knopf = programm.windows().find(f => f.url().endsWith('/fenster.html#meldung'))
      return !!knopf
    }, 'Neustartknopf')
    await knopf.locator('#neustart').waitFor({timeout: 5000})
    await bild('Neustart', knopf)
    await inhalt('window.onbeforeunload = e => { e.preventDefault(); e.returnValue = true }; void 0')
    await knopf.locator('#neustart').click()
    await knopf.getByText(/Änderungen gespeichert/).waitFor({timeout: 5000})
    assert.equal(await programm.evaluate(() => globalThis.neustarts), 0)
    await inhalt('window.onbeforeunload = null')
    try {
      await knopf.locator('#neustart').click()
    } catch (fehler) {
      // Der Neustart schließt die separate Meldung manchmal schon während des Klicks.
      // Das Hauptfenster muss bestehen bleiben und der Test unten genau einen Aufruf sehen.
      if (knopf === fenster || !knopf.isClosed() || fenster.isClosed() ||
          !fehler.message.includes('Target page, context or browser has been closed')) throw fehler
    }
    await bis(() => programm.evaluate(() => globalThis.neustarts === 1), 'direktem Neustart')
    console.log('Update-Schaltfläche und Schutz vor ungespeicherten Änderungen geprüft.')
  } finally {
    hintergrund?.kill()
    const prozess = programm?.process()
    await programm?.evaluate(({app}) => app.exit(0)).catch(() => {})
    for (const beenden of schluss.reverse()) await beenden()
    // Windows kann das Profil nach dem Schließen des Fensters noch kurz sperren.
    if (prozess) await bis(() => prozess.exitCode !== null || prozess.signalCode !== null, 'Beenden der Test-App')
    await rm(profil, {recursive: true, force: true, maxRetries: 8, retryDelay: 150})
    assert.ok(!existsSync(profil), 'Das Testprofil wurde nicht vollständig gelöscht.')
  }
}
pruefen().catch(fehler => { console.error(fehler); process.exitCode = 1 })
