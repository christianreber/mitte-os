const {app, BrowserWindow, WebContentsView, screen, ipcMain, Notification, shell: system, autoUpdater, powerMonitor, protocol, dialog} = require('electron')
const {existsSync, readFileSync, writeFileSync, renameSync, rmSync} = require('node:fs')
const {join} = require('node:path')
const {readFile} = require('node:fs/promises')
const {ursprung, intern, arbeitsbereich, direktlink, extern} = require('./adressen.cjs')
const {aktualisierung} = require('./aktualisierung.cjs')
const {hintergrund, neueNachrichten} = require('./nachrichten.cjs')
const {zentriert} = require('./fenstergroesse.cjs')
const {menue} = require('./menue.cjs')
const {zuruecksetzen: profilLeeren} = require('./profil.cjs')
const {mitteVersion, windowsUpdates} = require('./package.json')
const {browserziel} = require('./webziele.mjs')
const windows = process.platform === 'win32' ? require('./windows.cjs') : null
const mac = process.platform === 'darwin' ? require('./profil-mac.cjs') : null

const ort = ursprung(app.isPackaged, process.env.MITTE_TEST_ORT)
// Alle Browseraufrufe dieses Fensters benutzen denselben Ausweg aus der App.
const shell = {openExternal: url => system.openExternal(browserziel(url))}
const rahmen = 'mitte-app://lokal/fenster.html'
protocol.registerSchemesAsPrivileged([{scheme: 'mitte-app', privileges: {standard: true, secure: true}}])
const gueltig = wert => typeof wert === 'string' && /^[2-6]$/.test(wert)
let startziel = ort + '/os/', aufrufen

windows?.registrieren(app)

// Die Vorabversionen speicherten Einstellungen und Sitzungen unter dem alten Namen.
// Explizite Testprofile sowie bereits eingerichtete Mitte-Profile haben Vorrang.
if (process.platform === 'darwin' && app.isPackaged) {
  const alt = join(app.getPath('appData'), 'MITTE OS')
  const neu = join(app.getPath('appData'), 'Mitte')
  const eingerichtet = ordner => existsSync(join(ordner, 'einstellungen.json')) ||
    existsSync(join(ordner, 'Partitions', 'mitte-os'))
  if (app.getPath('userData') === neu && !eingerichtet(neu) && eingerichtet(alt)) {
    app.setPath('userData', alt)
    app.setPath('sessionData', alt)
  }
}

app.enableSandbox()
// macOS zeigt die Auswahl der aktivierten Passwortmanager für mitte.de.
if (process.platform === 'darwin') app.configureWebAuthn({platformPasskeys: true})
function uebernehmen(ziel) {
  if (!ziel) return
  // Solange das Paket noch kein Anruffenster enthält, den Raum im Browser öffnen.
  if (ziel.startsWith(ort + '/os/konferenz/') && !existsSync(join(__dirname, 'anruffenster.cjs'))) {
    const url = new URL(ziel)
    if (/^\/os\/konferenz\/[a-f0-9-]{36}$/.test(url.pathname)) {
      app.whenReady().then(() => shell.openExternal(ort + url.pathname))
        .catch(() => dialog.showErrorBox('Mitte', 'Der Browser konnte nicht geöffnet werden.'))
    }
    return
  }
  if (aufrufen) aufrufen(ziel)
  else startziel = ziel
}
app.on('open-url', (ereignis, adresse) => {
  ereignis.preventDefault()
  uebernehmen(direktlink(adresse, ort))
})
// macOS übergibt normale Weblinks auch schon während des Programmstarts.
app.on('will-continue-activity', (ereignis, typ) => {
  if (typ === 'NSUserActivityTypeBrowsingWeb') ereignis.preventDefault()
})
app.on('continue-activity', (ereignis, typ, _daten, details) => {
  if (typ !== 'NSUserActivityTypeBrowsingWeb' || !details?.webpageURL?.startsWith('https:')) return
  const ziel = direktlink(details.webpageURL, ort)
  if (!ziel) return
  ereignis.preventDefault()
  uebernehmen(ziel)
})
if (!app.requestSingleInstanceLock()) app.quit()
else {
  if (windows) uebernehmen(windows.startadresse(process.argv, ort))
  app.on('second-instance', (_e, argumente) => {
    const ziel = windows?.startadresse(argumente, ort)
    if (ziel) uebernehmen(ziel)
    else if (aufrufen) aufrufen()
  })
  app.whenReady().then(start)
}

function start() {
  app.setAboutPanelOptions({applicationName: 'Mitte', applicationVersion: mitteVersion,
    version: '', ...(windows ? {iconPath: join(windows.symbole(), '6.ico')} : {})})
  // Eigene lokale Herkunft ohne allgemeinen Zugriff auf das Dateisystem.
  protocol.handle('mitte-app', async anfrage => {
    const {host, pathname} = new URL(anfrage.url)
    if (host !== 'lokal') return new Response(null, {status: 404})
    const motiv = windows && pathname.match(/^\/medien\/Windows-([2-6])\.ico$/)
    if (motiv) {
      const bild = await readFile(join(windows.symbole(), motiv[1] + '.ico'))
      return new Response(bild, {headers: {'Content-Type': 'image/x-icon', 'X-Content-Type-Options': 'nosniff'}})
    }
    if (!/^\/(?:fenster\.(?:html|css|js)|medien\/(?:(?:Tal|macOS-[2-6])\.webp|Wortmarke\.svg))$/.test(pathname)) {
      return new Response(null, {status: 404})
    }
    const formate = {html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', svg: 'image/svg+xml'}
    const typ = formate[pathname.split('.').at(-1)]
    const inhalt = await readFile(join(__dirname, pathname))
    return new Response(inhalt, {headers: {'Content-Type': typ, 'X-Content-Type-Options': 'nosniff'}})
  })
  const profil = app.getPath('userData')
  const datei = join(profil, 'einstellungen.json')
  const neueAuswahl = join(profil, 'symbol-auswaehlen')
  let auswahlOffen = existsSync(neueAuswahl)
  const stand = mac && app.isPackaged ? mac.installation(process.execPath, app.getVersion()) : null
  const installation = stand && {kennung: stand.kennung, version: stand.version}
  let symbol, hinweise = true, wechsel = false
  try {
    const werte = JSON.parse(readFileSync(datei, 'utf8'))
    if (gueltig(werte.symbol)) symbol = werte.symbol
    hinweise = werte.hinweise !== false
    if (stand && symbol && !auswahlOffen) {
      auswahlOffen = mac.neuInstalliert(stand, werte.installation)
      wechsel = !auswahlOffen && stand.kennung !== werte.installation?.kennung
    }
  } catch { /* Erster Start oder unlesbare Einstellungen. */ }

  const stil = readFileSync(join(__dirname, 'arbeitsbereich.css'), 'utf8')
  const platz = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const schutz = {sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false}
  let ersteAuswahl = !symbol || auswahlOffen
  let startfenster = ersteAuswahl
  const startlage = zentriert(platz, ersteAuswahl)
  const fenster = new BrowserWindow({
    title: 'Mitte', ...startlage, show: false,
    minWidth: Math.min(720, platz.width), minHeight: Math.min(480, platz.height),
    ...(windows ? {
      titleBarStyle: 'hidden', autoHideMenuBar: true,
      titleBarOverlay: {color: '#00000000', symbolColor: '#363533', height: 46},
      icon: join(windows.symbole(), (symbol || '6') + '.ico')
    } : {titleBarStyle: 'hiddenInset', trafficLightPosition: {x: 16, y: 18}}),
    backgroundColor: '#faf7ef',
    webPreferences: {...schutz, preload: join(__dirname, 'bruecke.cjs')}
  })
  if (windows && ersteAuswahl) {
    // Beim Anlegen rundet Windows den Rahmen bei gebrochener Skalierung nach außen.
    const [breite, hoehe] = fenster.getContentSize()
    if (breite > startlage.width || hoehe > startlage.height) {
      fenster.setSize(startlage.width - Math.max(0, breite - startlage.width),
        startlage.height - Math.max(0, hoehe - startlage.height))
    }
  }
  const lokal = fenster.webContents
  const macPasskey = !!mac && app.isPackaged && ort === 'https://mitte.de'
  const ansicht = new WebContentsView({
    webPreferences: {...schutz, partition: 'persist:mitte-os', preload: join(__dirname, 'arbeitsbereich.cjs'),
      additionalArguments: macPasskey ? ['--mitte-passkey'] : []}
  })
  const web = ansicht.webContents
  const historie = web.navigationHistory
  const sitzung = web.session
  if (windows) {
    const auswahl = optionen => dialog.showMessageBox(fenster, optionen)
    sitzung.on('select-webauthn-account', (_e, details, antwort) => {
      windows.passkeyAuswahl(web, ort, details, auswahl).then(antwort, () => antwort())
    })
  }
  const zustand = {seite: '', update: {}, hinweis: ''}
  let bereit = false, waehlt = ersteAuswahl, seite = 'laden', ziel = startziel
  let ablauf, anzahl = null, mitteilung, schliessen = '', beendet = false
  const passkeyStoppen = macPasskey && require('./passkey-mac.cjs').anmelden({
    ipcMain, web, fenster, ort, sichtbar: () => !schliessen && zustand.seite === 'web' && fenster.isVisible(),
    laden: () => require(join(process.resourcesPath, '..', 'Frameworks', 'Mitte-Passkey.node'))
  })

  let vorherigeGroesse, meldung, meldungBereit = false, warImArbeitsbereich
  function fenstergroesse(kompakt) {
    if (fenster.isFullScreen()) {
      vorherigeGroesse = undefined
      return
    }
    const bisher = fenster.getBounds()
    const flaeche = screen.getDisplayMatching(bisher).workArea
    if (kompakt) {
      vorherigeGroesse = bisher
      fenster.setBounds(zentriert(flaeche, true))
      return
    }
    const alt = vorherigeGroesse
    vorherigeGroesse = undefined
    const sichtbar = alt && screen.getAllDisplays().some(({workArea: p}) =>
      alt.x >= p.x && alt.y >= p.y && alt.x + alt.width <= p.x + p.width && alt.y + alt.height <= p.y + p.height)
    fenster.setBounds(sichtbar ? alt : zentriert(flaeche))
  }

  ansicht.setVisible(false)
  ansicht.setBackgroundColor('#faf7ef')
  fenster.contentView.addChildView(ansicht)
  function groesse() {
    const [width, hoehe] = fenster.getContentSize()
    ansicht.setBounds({x: 0, y: 0, width, height: hoehe})
    if (meldung) {
      const breite = zustand.hinweis ? 456 : 116
      meldung.setBounds({x: width - breite - (windows ? 152 : 12), y: 12, width: breite, height: 28})
    }
  }
  groesse()
  fenster.on('resize', groesse)

  // Nur bei Bedarf schwebt eine kleine lokale Fläche über dem Arbeitsbereich.
  // Somit bleibt die Installation unter Kontrolle der App, auch auf der Anmeldeseite.
  function meldungZeigen() {
    const sichtbar = zustand.seite === 'web' && !!(zustand.update.bereit || zustand.hinweis)
    if (sichtbar && !meldung) {
      meldung = new WebContentsView({webPreferences: {...schutz, transparent: true, preload: join(__dirname, 'bruecke.cjs')}})
      meldung.setBackgroundColor('#00000000')
      meldung.setVisible(false)
      fenster.contentView.addChildView(meldung)
      meldung.webContents.on('will-navigate', e => e.preventDefault())
      meldung.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
      meldung.webContents.loadURL(rahmen + '#meldung')
    }
    if (!meldungBereit) return
    groesse()
    meldung.setVisible(sichtbar)
    if (sichtbar) meldung.webContents.send('zustand', zustand)
  }

  function erreichbar(richtung) {
    if (zustand.seite !== 'web' || !historie.canGoToOffset(richtung)) return false
    const eintrag = historie.getEntryAtIndex(historie.getActiveIndex() + richtung)
    return intern(eintrag?.url, ort)
  }
  function anordnung() {
    if (!intern(web.getURL(), ort)) return
    web.send('anordnung', {
      zurueck: erreichbar(-1), vor: erreichbar(1), zoom: web.zoomFactor, update: !!zustand.update.bereit
    })
  }
  function darstellen() {
    if (!bereit || lokal.isDestroyed() || web.isDestroyed()) return
    const vorher = zustand.seite
    zustand.seite = waehlt ? 'auswahl' : seite
    if (vorher !== zustand.seite) {
      ansicht.setVisible(zustand.seite === 'web')
      if (zustand.seite === 'web') web.focus()
      else lokal.focus()
    }
    lokal.send('zustand', {...zustand, symbol, ersteAuswahl})
    anordnung()
    meldungZeigen()
  }
  function melden(text) {
    clearTimeout(ablauf)
    zustand.hinweis = text
    darstellen()
    if (text) ablauf = setTimeout(() => melden(''), 6500)
  }
  function zeigen() {
    if (fenster.isDestroyed()) return
    if (fenster.isMinimized()) fenster.restore()
    fenster.show()
    if (windows) fenster.focus()
    if (zustand.seite === 'web' && !web.isDestroyed()) web.focus()
  }
  function sichern(nummer, benachrichtigen, uebernehmen = false) {
    try {
      const werte = {symbol: nummer, hinweise: benachrichtigen}
      if (installation && (uebernehmen || !ersteAuswahl)) werte.installation = installation
      writeFileSync(datei + '.neu', JSON.stringify(werte), {mode: 0o600})
      renameSync(datei + '.neu', datei)
      if (auswahlOffen && uebernehmen) {
        rmSync(neueAuswahl, {force: true})
        auswahlOffen = false
      }
      symbol = nummer
      hinweise = benachrichtigen
      return true
    } catch {
      melden('Die Auswahl konnte nicht gespeichert werden.')
      return false
    }
  }
  if (wechsel) sichern(symbol, hinweise)
  const taskleiste = windows?.taskleiste(fenster, zeigen, melden)
  function dock(nummer = symbol || '6') {
    taskleiste?.vorschau(nummer)
    app.dock?.setIcon(join(__dirname, 'medien', nummer + '.png'))
    app.dock?.setBadge(anzahl ? String(anzahl) : '')
  }
  function auswahlSchliessen(uebernehmen = false) {
    if (!waehlt || !symbol || (ersteAuswahl && !uebernehmen)) return
    dock()
    waehlt = false
    if (!windows || startfenster) fenstergroesse(false)
    startfenster = false
    ersteAuswahl = false
    darstellen()
  }
  let gespeichert = Promise.resolve()
  function dauerhaft(gewaehlt) {
    if (taskleiste) return taskleiste.dauerhaft(symbol || '6')
    if (!app.isPackaged || process.platform !== 'darwin' || !symbol) return
    const {finderSymbol} = require('./symbol.cjs')
    const nummer = symbol
    gespeichert = gespeichert.then(() => finderSymbol(process.execPath, nummer, gewaehlt)).catch(() => {
      if (!schliessen) melden('Für das dauerhafte Symbol braucht Mitte Schreibzugriff auf die App.')
    })
  }
  dock()
  if (!ersteAuswahl) dauerhaft(false)
  function waehlen(nummer) {
    if (!waehlt || !gueltig(nummer) || !sichern(nummer, hinweise, true)) return
    const einrichten = ersteAuswahl
    dauerhaft(true)
    auswahlSchliessen(true)
    if (einrichten || ['', 'about:blank'].includes(web.getURL())) laden(ziel)
  }

  const abgleichen = neueNachrichten()
  function zurueckziehen() {
    mitteilung?.close()
    mitteilung = undefined
  }
  function zaehlen(wert, stand) {
    const vorher = anzahl
    anzahl = wert
    if (vorher !== wert) taskleiste?.zaehlen(wert)
    app.dock?.setBadge(wert ? String(wert) : '')
    if (wert === null) {
      abgleichen(null)
      zurueckziehen()
      return
    }
    const aktiv = fenster.isFocused() && zustand.seite === 'web'
    const neu = stand ? abgleichen(stand, aktiv) : []
    const zahl = stand ? neu.length : vorher === null ? 0 : wert - vorher
    if (!wert && aktiv) zurueckziehen()
    if (!hinweise || zahl <= 0 || !Notification.isSupported()) return
    const gespraech = neu[0]?.ziel
    const pfad = gespraech && neu.every(m => m.ziel === gespraech) ? gespraech : 'nachrichten'
    zurueckziehen()
    const hinweis = new Notification({
      title: 'Mitte', body: zahl === 1 ? 'Eine neue Nachricht' : zahl + ' neue Nachrichten'
    })
    mitteilung = hinweis
    hinweis.once('click', () => {
      if (mitteilung !== hinweis) return
      aufrufen(ort + '/os/' + pfad)
    })
    hinweis.once('failed', () => {
      if (mitteilung === hinweis) melden('Bitte erlaube Mitteilungen für Mitte in den Systemeinstellungen.')
    })
    hinweis.show()
  }
  fenster.on('focus', () => { if (!anzahl) zurueckziehen() })
  const eintrag = m => typeof m?.id === 'string' && m.id.length <= 128 &&
    typeof m.ziel === 'string' && /^nachrichten\/(?:gruppe-|mitglied-)(?:[\w.!~*'()-]|%[\da-fA-F]{2}){1,1000}$/.test(m.ziel)
  const zaehler = hintergrund(sitzung, ort, zaehlen, eintrag)
  const ausWeb = e => !web.isDestroyed() && e.sender === web && e.senderFrame === web.mainFrame &&
    intern(e.senderFrame?.url, ort)
  const vertraut = e => ausWeb(e) && arbeitsbereich(e.senderFrame?.url, ort)
  ipcMain.on('nachrichten', (e, wert, stand) => {
    if (!vertraut(e) || !Number.isSafeInteger(wert) || wert < 0) return
    const passt = stand?.konto && Array.isArray(stand.post) && stand.post.every(eintrag) &&
      (!stand.offen || eintrag({...stand.offen, id: stand.offen.id ?? ''}))
    zaehlen(wert, passt ? stand : undefined)
  })
  ipcMain.on('verdeckt', (e, wert) => {
    if (!vertraut(e)) return
    if (wert === true) zaehler.starten()
    else zaehler.stoppen()
  })

  function zurAnmeldung() {
    zaehler.stoppen()
    zaehlen(null)
    ziel = ort + '/os/'
    seite = 'laden'
    if (warImArbeitsbereich) {
      ziel = ort + '/anmelden'
      ++navigation
      warImArbeitsbereich = false
      if (!windows && !waehlt) fenstergroesse(true)
      waehlt = ersteAuswahl = auswahlOffen = true
      try { writeFileSync(neueAuswahl, '', {mode: 0o600}) }
      catch { melden('Die Einrichtung konnte nicht für den nächsten Start vorgemerkt werden.') }
      dock()
      darstellen()
      web.loadURL('about:blank').catch(() => {})
      return
    }
    darstellen()
    setImmediate(() => laden(ort + '/anmelden'))
  }
  let navigation = 0
  function laden(url) {
    if (!intern(url, ort) || web.isDestroyed() || schliessen) return
    if (arbeitsbereich(url, ort)) ziel = url
    if (seite === 'fehler') { seite = 'laden'; darstellen() }
    const vorgang = ++navigation
    web.loadURL(url).catch(fehler => {
      if (vorgang === navigation && fehler.code !== 'ERR_ABORTED' && fehler.errno !== -3 && !web.isDestroyed()) netzfehler()
    })
  }
  aufrufen = url => {
    zeigen()
    if (!url) return
    ziel = url
    if (symbol && bereit && !ersteAuswahl) {
      auswahlSchliessen()
      laden(url)
    }
  }
  function verlauf(richtung) {
    if (!erreichbar(richtung)) return
    historie.goToOffset(richtung)
    web.focus()
  }
  function netzfehler() {
    zaehler.stoppen()
    seite = 'fehler'
    darstellen()
  }

  ipcMain.on('verlauf', (e, richtung) => {
    if (ausWeb(e) && (richtung === -1 || richtung === 1)) verlauf(richtung)
  })
  if (windows) {
    function menueOeffnen() {
      if (fenster.isFocused()) require('electron').Menu.getApplicationMenu()?.popup({window: fenster, x: 10, y: 44})
    }
    ipcMain.on('menue', e => {
      if (ausWeb(e) && zustand.seite === 'web') menueOeffnen()
    })
    for (const inhalt of [lokal, web]) windows.altTaste(inhalt, menueOeffnen)
  }
  ipcMain.on('anordnung', e => { if (ausWeb(e)) anordnung() })
  if (windows) fenster.on('app-command', (_e, befehl) => {
    if (befehl === 'browser-backward') verlauf(-1)
    if (befehl === 'browser-forward') verlauf(1)
  })
  fenster.on('swipe', (_e, richtung) => {
    if (richtung === 'left' || richtung === 'right') verlauf(richtung === 'left' ? -1 : 1)
  })
  web.on('dom-ready', () => {
    if (intern(web.getURL(), ort)) web.insertCSS(stil).catch(() => melden('Fensterdarstellung konnte nicht geladen werden.'))
  })
  // Fremde Webseiten bekommen weder ein eigenes Electron-Fenster noch Zugriff auf die Brücke.
  lokal.on('will-navigate', e => e.preventDefault())
  lokal.setWindowOpenHandler(() => ({action: 'deny'}))
  const kopieren = (inhalt, recht) => inhalt === web && recht === 'clipboard-sanitized-write' &&
    web.isFocused() && arbeitsbereich(web.getURL(), ort)
  sitzung.setPermissionRequestHandler((inhalt, recht, antwort) => antwort(kopieren(inhalt, recht)))
  sitzung.setPermissionCheckHandler(kopieren)
  // Bei macOS-Passwortmanagern wählt man direkt im Systemdialog. Andere
  // Geräte können die Kontenauswahl an Electron zurückgeben.
  if (process.platform === 'darwin') sitzung.on('select-webauthn-account', async (_e, details, antwort) => {
    let kennung
    try {
      const {frame, relyingPartyId, accounts} = details
      const gueltig = () => !web.isDestroyed() && frame && frame === web.mainFrame &&
        intern(frame.url, ort) && relyingPartyId === new URL(ort).hostname && zustand.seite === 'web'
      if (!gueltig() || !accounts.length || !fenster.isVisible()) return
      const buttons = accounts.map((konto, i) => konto.name || konto.displayName || 'Konto ' + (i + 1))
      const {response} = await dialog.showMessageBox(fenster, {
        message: 'Passkey für ' + relyingPartyId + ' auswählen',
        buttons: [...buttons, 'Abbrechen'], cancelId: buttons.length, defaultId: buttons.length
      })
      if (gueltig()) kennung = accounts[response]?.credentialId
    } catch { /* Das Fenster kann während der Auswahl geschlossen werden. */ }
    finally { antwort(kennung) }
  })
  function ausserhalb(url) {
    if (extern(url)) shell.openExternal(url).catch(() => melden('Der Link konnte nicht geöffnet werden.'))
  }
  web.setWindowOpenHandler(({url}) => {
    if (arbeitsbereich(url, ort)) aufrufen(url)
    else ausserhalb(url)
    return {action: 'deny'}
  })
  web.on('will-navigate', e => {
    // Die Weboberfläche wechselt nach dem Abmelden und bei Sitzungsablauf nach /.
    // Direkt zur Anmeldung wechseln, bevor die öffentliche Startseite geladen wird.
    if (e.url === ort + '/' && arbeitsbereich(web.getURL(), ort)) {
      e.preventDefault()
      zurAnmeldung()
      return
    }
    if (intern(e.url, ort)) return
    e.preventDefault()
    ausserhalb(e.url)
  })
  web.on('will-redirect', e => {
    if (e.isMainFrame && !intern(e.url, ort)) e.preventDefault()
  })
  web.on('did-navigate', (_e, url, status) => {
    if (url === 'about:blank') {
      historie.clear()
      if (seite === 'web') {
        seite = 'laden'
        darstellen()
        laden(ziel)
      }
      return
    }
    zaehler.stoppen()
    if (!arbeitsbereich(url, ort)) zaehlen(null)
    if (status >= 500) return netzfehler()
    if (url === ort + '/') return zurAnmeldung()
    // Leere Startseite, Anmeldeformulare und der vorige Kontobereich dürfen nie
    // über Zurück oder Vorwärts wieder geöffnet werden.
    const imArbeitsbereich = arbeitsbereich(url, ort)
    const anmeldung = ['/anmelden', '/zweiter-faktor', '/abmelden'].includes(new URL(url).pathname)
    if (warImArbeitsbereich !== imArbeitsbereich || anmeldung) historie.clear()
    warImArbeitsbereich = imArbeitsbereich
    if (imArbeitsbereich) ziel = url
    seite = 'web'
    darstellen()
  })
  web.on('did-navigate-in-page', (_e, url, hauptseite) => {
    if (!hauptseite) return
    if (arbeitsbereich(url, ort)) ziel = url
    darstellen()
  })
  web.on('did-fail-load', (_e, code, _text, _url, hauptseite) => {
    if (hauptseite && code !== -3) netzfehler()
  })
  web.on('render-process-gone', netzfehler)

  const aktiv = app.isPackaged && (process.platform === 'darwin' || (windows && windowsUpdates))
  const dienst = windows && aktiv ? windows.updatedienst() : autoUpdater
  const updates = aktualisierung(dienst, wert => {
    if (wert.installationsfehler) {
      // Bei einem Installationsfehler die bisherige App wieder öffnen.
      app.relaunch()
      app.exit(1)
      return
    }
    zustand.update = wert
    melden(wert.text)
  }, aktiv, !!windows)

  let bestaetigtGerade = false
  async function zuruecksetzen() {
    if (schliessen || bestaetigtGerade) return
    zeigen()
    bestaetigtGerade = true
    try {
      const {response} = await dialog.showMessageBox(fenster, {
        type: 'warning', message: windows ? 'Mitte auf diesem PC vollständig zurücksetzen?' : 'Mitte auf diesem Mac vollständig zurücksetzen?',
        detail: 'Die Anmeldung, lokale Daten, Einstellungen und das gewählte App-Symbol werden entfernt. Dein Konto, deine Nachrichten und deine Passkeys bleiben erhalten. Mitte startet anschließend mit der Symbolauswahl neu.',
        buttons: ['Abbrechen', 'Zurücksetzen'], defaultId: 0, cancelId: 0
      })
      if (response === 1) beenden('zuruecksetzen')
    } finally { bestaetigtGerade = false }
  }
  // Auch vor Updates und dem Zurücksetzen schützt die Weboberfläche offene Entwürfe.
  function beenden(art) {
    if (schliessen || (art === 'update' && !updates.bereit)) return
    schliessen = art
    if (macPasskey) passkeyStoppen()
    web.close({waitForBeforeUnload: true})
  }
  web.on('will-prevent-unload', () => {
    schliessen = ''
    zeigen()
    melden('Bitte warte, bis deine Änderungen gespeichert sind.')
  })
  web.on('destroyed', async () => {
    zaehler.stoppen()
    if (meldung && !meldung.webContents.isDestroyed()) meldung.webContents.close()
    await Promise.all([gespeichert, sitzung.cookies.flushStore().catch(() => {})])
    if (schliessen === 'zuruecksetzen') {
      zaehlen(null)
      try {
        await profilLeeren({
          sitzung, profil, ordnerliste: mac?.profilordner(app.getPath('appData'), profil),
          standardSymbol() {
            if (taskleiste) return taskleiste.dauerhaft('6', true)
            if (mac && app.isPackaged) return require('./symbol.cjs').finderSymbol(process.execPath, '6', true)
          }
        })
        app.relaunch()
      } catch {
        dialog.showErrorBox('Zurücksetzen unvollständig', 'Einige lokale Daten oder das App-Symbol konnten nicht entfernt werden. Öffne Mitte und versuche es erneut.')
      }
    }
    beendet = true
    if (schliessen === 'update' && updates.bereit) updates.installieren()
    else app.quit()
  })
  app.on('before-quit', e => {
    if (beendet) return
    e.preventDefault()
    beenden('beenden')
  })
  fenster.on('close', e => {
    if (beendet) return
    e.preventDefault()
    if (windows && !taskleiste.imHintergrund) beenden('beenden')
    else fenster.hide()
  })
  app.on('activate', zeigen)

  ipcMain.on('fenster', (e, aktion, wert) => {
    if (schliessen || e.senderFrame !== e.sender.mainFrame) return
    if (e.sender === meldung?.webContents && e.senderFrame?.url === rahmen + '#meldung') {
      if (aktion === 'bereit') { meldungBereit = true; meldungZeigen() }
      if (aktion === 'neustart' && zustand.seite === 'web') beenden('update')
      return
    }
    if (e.sender !== lokal || e.senderFrame?.url !== rahmen) return
    switch (aktion) {
      case 'bereit':
        bereit = true
        darstellen()
        zeigen()
        if (!ersteAuswahl && seite === 'laden') laden(ziel)
        break
      case 'vorschau': if (waehlt && gueltig(wert)) dock(wert); break
      case 'symbol': waehlen(wert); break
      case 'abbrechen': auswahlSchliessen(); break
      case 'wiederholen': if (seite === 'fehler') laden(ziel); break
      case 'neustart': beenden('update'); break
    }
  })
  menue({
    zeigen, pruefen: updates.pruefen, hinweise, verlauf,
    zuruecksetzen,
    website: () => ausserhalb('https://mitte.de/#anfang'),
    auswahl() {
      // Unter Windows kann schon setBounds(getBounds()) das Fenster vergrößern.
      // Nach der Einrichtung bleibt die Symbolwahl im bestehenden Fenster.
      if (!windows && !waehlt && !fenster.isFullScreen()) fenstergroesse(true)
      waehlt = true
      darstellen()
      zeigen()
    },
    umschalten(wert) { sichern(symbol, wert); if (!hinweise) zurueckziehen(); return hinweise },
    oeffnen: pfad => aufrufen(ort + pfad),
    laden() {
      if (waehlt) return
      if (seite === 'fehler') laden(ziel)
      else web.reload()
    },
    zoom(delta) { web.zoomLevel = delta ? Math.min(4, Math.max(-3, web.zoomLevel + delta)) : 0; anordnung() }
  })
  web.loadURL('about:blank').then(() => lokal.loadURL(rahmen))
  if (aktiv) {
    setTimeout(() => {
      updates.pruefen()
      // Die Prüfung selbst begrenzt die Abfrage auf einmal in vier Stunden.
      setInterval(updates.pruefen, 15 * 60 * 1000)
    }, 6000)
    powerMonitor.on('resume', () => updates.pruefen())
  }
}
