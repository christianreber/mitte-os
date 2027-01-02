const {app, BrowserWindow, WebContentsView, screen, ipcMain, Notification, shell, autoUpdater, powerMonitor, protocol, dialog} = require('electron')
const {existsSync, readFileSync, writeFileSync, renameSync, rmSync} = require('node:fs')
const {join} = require('node:path')
const {readFile} = require('node:fs/promises')
const {ursprung: origin, intern: internal, arbeitsbereich: workspace, videoRoom, directLink, extern} = require('./addresses.cjs')
const {aktualisierung: update} = require('./update.cjs')
const {hinweisBetreff: noticeSubject, hintergrund: background, newMessages, newNotices, messageStatusMessage, noticeStatusMessage} = require('./messages.cjs')
const {anruffenster: callWindow} = require('./call-window.cjs')
const {centered} = require('./window-size.cjs')
const {menue: menu} = require('./menu.cjs')
const {seitensuche: pageSearch, position: searchPosition} = require('./search.cjs')
const {zuruecksetzen: clearProfile} = require('./profile.cjs')
const {mitteVersion, windowsUpdates} = require('./package.json')
const {browserTarget} = require('./web-targets.mjs')
const windows = process.platform === 'win32' ? require('./windows.cjs') : null
const mac = process.platform === 'darwin' ? require('./profile-mac.cjs') : null

const place = origin(app.isPackaged, process.env.MITTE_TEST_ORT)
const frame = 'mitte-app://lokal/window.html'
const searchFrame = 'mitte-app://lokal/search.html'
protocol.registerSchemesAsPrivileged([{scheme: 'mitte-app', privileges: {standard: true, secure: true}}])
const valid = value => typeof value === 'string' && /^[2-6]$/.test(value)
let startTarget = place + '/os/', invoke

windows?.registrieren(app)

// The pre-release versions stored settings and sessions under the old name.
// Explicit test profiles and already set up Mitte profiles take precedence.
if (process.platform === 'darwin' && app.isPackaged) {
  const old = join(app.getPath('appData'), 'MITTE OS')
  const fresh = join(app.getPath('appData'), 'Mitte')
  const configured = folder => existsSync(join(folder, 'einstellungen.json')) ||
    existsSync(join(folder, 'Partitions', 'mitte-os'))
  if (app.getPath('userData') === fresh && !configured(fresh) && configured(old)) {
    app.setPath('userData', old)
    app.setPath('sessionData', old)
  }
}

app.enableSandbox()
// macOS shows the selection of enabled password managers for mitte.de.
if (process.platform === 'darwin') app.configureWebAuthn({platformPasskeys: true})
function adopt(target) {
  if (!target) return
  if (invoke) invoke(target)
  else startTarget = target
}
app.on('open-url', (event, address) => {
  event.preventDefault()
  adopt(directLink(address, place))
})
// macOS also passes normal web links while the program is still
// starting.
app.on('will-continue-activity', (event, type) => {
  if (type === 'NSUserActivityTypeBrowsingWeb') event.preventDefault()
})
app.on('continue-activity', (event, type, _data, details) => {
  if (type !== 'NSUserActivityTypeBrowsingWeb' || !details?.webpageURL?.startsWith('https:')) return
  const target = directLink(details.webpageURL, place)
  if (!target) return
  event.preventDefault()
  adopt(target)
})
if (!app.requestSingleInstanceLock()) app.quit()
else {
  if (windows) adopt(windows.startAddress(process.argv, place))
  app.on('second-instance', (_e, args) => {
    const target = windows?.startAddress(args, place)
    if (target) adopt(target)
    else if (invoke) invoke()
  })
  app.whenReady().then(start)
}

function start() {
  app.setAboutPanelOptions({applicationName: 'Mitte', applicationVersion: mitteVersion,
    version: '', ...(windows ? {iconPath: join(windows.symbole(), '6.ico')} : {})})
  // Separate local origin without general access to the file system.
  protocol.handle('mitte-app', async request => {
    const {host, pathname} = new URL(request.url)
    if (host !== 'lokal') return new Response(null, {status: 404})
    const motif = windows && pathname.match(/^\/media\/Windows-([2-6])\.ico$/)
    if (motif) {
      const image = await readFile(join(windows.symbole(), motif[1] + '.ico'))
      return new Response(image, {headers: {'Content-Type': 'image/x-icon', 'X-Content-Type-Options': 'nosniff'}})
    }
    if (!/^\/(?:(?:window|search|screen-share)\.(?:html|css|js)|media\/(?:(?:Tal|macOS-[2-6])\.webp|Wordmark\.svg))$/.test(pathname)) {
      return new Response(null, {status: 404})
    }
    const formats = {html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', svg: 'image/svg+xml'}
    const type = formats[pathname.split('.').at(-1)]
    const content = await readFile(join(__dirname, pathname))
    return new Response(content, {headers: {'Content-Type': type, 'X-Content-Type-Options': 'nosniff'}})
  })
  const profile = app.getPath('userData')
  const file = join(profile, 'einstellungen.json')
  const newSelection = join(profile, 'symbol-auswaehlen')
  let selectionOpen = existsSync(newSelection)
  const state = mac && app.isPackaged ? mac.installation(process.execPath, app.getVersion()) : null
  const installation = state && {kennung: state.kennung, version: state.version}
  let icon, notices = true, inboxNotices = false, change = false
  try {
    const values = JSON.parse(readFileSync(file, 'utf8'))
    if (valid(values.symbol)) icon = values.symbol
    notices = values.hinweise !== false
    inboxNotices = values.posteingang === true
    if (state && icon && !selectionOpen) {
      selectionOpen = mac.newlyInstalled(state, values.installation)
      change = !selectionOpen && state.kennung !== values.installation?.kennung
    }
  } catch { /* First start or unreadable settings. */ }

  const style = readFileSync(join(__dirname, 'workspace.css'), 'utf8')
  const space = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const guard = {sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false}
  let firstSelection = !icon || selectionOpen
  let startWindow = firstSelection
  const startPosition = centered(space, firstSelection)
  const view = new BrowserWindow({
    title: 'Mitte', ...startPosition, show: false,
    minWidth: Math.min(720, space.width), minHeight: Math.min(480, space.height),
    ...(windows ? {
      titleBarStyle: 'hidden', autoHideMenuBar: true,
      titleBarOverlay: {color: '#00000000', symbolColor: '#363533', height: 46},
      icon: join(windows.symbole(), (icon || '6') + '.ico')
    } : {titleBarStyle: 'hiddenInset', trafficLightPosition: {x: 16, y: 18}}),
    backgroundColor: '#faf7ef',
    webPreferences: {...guard, preload: join(__dirname, 'bridge.cjs')}
  })
  if (windows && firstSelection) {
    // On creation, Windows rounds the frame outward with fractional scaling.
    const [width, height] = view.getContentSize()
    if (width > startPosition.width || height > startPosition.height) {
      view.setSize(startPosition.width - Math.max(0, width - startPosition.width),
        startPosition.height - Math.max(0, height - startPosition.height))
    }
  }
  const local = view.webContents
  const macPasskey = !!mac && app.isPackaged && place === 'https://mitte.de'
  const viewValue = new WebContentsView({
    // The ringtone must be audible even without a prior click in the app.
    webPreferences: {...guard, partition: 'persist:mitte-os', autoplayPolicy: 'no-user-gesture-required', preload: join(__dirname, 'workspace.cjs'),
      additionalArguments: macPasskey ? ['--mitte-passkey'] : []}
  })
  const web = viewValue.webContents
  // Only an unpackaged build pointed at a loopback test service can opt in.
  if (!app.isPackaged && place.startsWith('http:') && process.env.MITTE_TEST_EXPO === '1') {
    web.setUserAgent(web.getUserAgent() + ' MitteExpo/1')
  }
  const history = web.navigationHistory
  const session = web.session
  if (windows) {
    const selection = options => dialog.showMessageBox(view, options)
    session.on('select-webauthn-account', (_e, details, reply) => {
      windows.passkeySelection(web, place, details, selection).then(reply, () => reply())
    })
  }
  const status = {seite: '', update: {}, hinweis: ''}
  let ready = false, chooses = firstSelection, page = 'laden', target = startTarget
  let expiry, count = null, notice, closeEntry = '', ended = false
  const stopPasskey = macPasskey && require('./passkey-mac.cjs').anmelden({
    ipcMain, web, fenster: view, ort: place, sichtbar: () => !closeEntry && status.seite === 'web' && view.isVisible(),
    laden: () => require(join(process.resourcesPath, '..', 'Frameworks', 'Mitte-Passkey.node'))
  })

  let previousSize, statusMessage, statusMessageReady = false, wasInWorkspace
  let searchView, searchReady = false, searchState, searchFocus = false, searchPath = ''
  function windowSize(compact) {
    if (view.isFullScreen()) {
      previousSize = undefined
      return
    }
    const previous = view.getBounds()
    const surface = screen.getDisplayMatching(previous).workArea
    if (compact) {
      previousSize = previous
      view.setBounds(centered(surface, true))
      return
    }
    const old = previousSize
    previousSize = undefined
    const visible = old && screen.getAllDisplays().some(({workArea: p}) =>
      old.x >= p.x && old.y >= p.y && old.x + old.width <= p.x + p.width && old.y + old.height <= p.y + p.height)
    view.setBounds(visible ? old : centered(surface))
  }

  viewValue.setVisible(false)
  viewValue.setBackgroundColor('#faf7ef')
  view.contentView.addChildView(viewValue)
  function size() {
    const [width, height] = view.getContentSize()
    viewValue.setBounds({x: 0, y: 0, width, height: height})
    if (statusMessage) {
      const targetWidth = status.hinweis ? 456 : 116
      statusMessage.setBounds({x: width - targetWidth - (windows ? 152 : 12), y: 12, width: targetWidth, height: 28})
    }
    if (searchView) searchView.setBounds(searchPosition(width, height))
  }
  size()
  view.on('resize', size)

  let openMenu
  function showSearch(value) {
    searchState = value
    if (value.fokus) searchFocus = true
    const visible = status.seite === 'web' && value.offen
    if (!visible) {
      searchFocus = false
      if (searchView && searchReady) {
        searchView.setVisible(false)
        if (!value.begriff) searchView.webContents.send('suche', value)
      }
      return
    }
    if (!searchView) {
      searchView = new WebContentsView({
        webPreferences: {...guard, transparent: true, preload: join(__dirname, 'search-bridge.cjs')}
      })
      searchView.setBackgroundColor('#00000000')
      searchView.setVisible(false)
      view.contentView.addChildView(searchView)
      searchView.webContents.on('will-navigate', e => e.preventDefault())
      searchView.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
      if (windows && openMenu) windows.oldButton(searchView.webContents, openMenu)
      searchView.webContents.loadURL(searchFrame)
    }
    if (!searchReady) return
    size()
    searchView.setVisible(true)
    const withFocus = searchFocus
    searchFocus = false
    if (withFocus) searchView.webContents.focus()
    searchView.webContents.send('suche', {...value, fokus: withFocus})
  }
  const search = pageSearch(web, showSearch)

  // A small local surface floats over the workspace only when needed. This keeps
  // installation under the app's control, even on the login page.
  function showStatusMessage() {
    const visible = status.seite === 'web' && !!(status.update.bereit || status.hinweis)
    if (visible && !statusMessage) {
      statusMessage = new WebContentsView({webPreferences: {...guard, transparent: true, preload: join(__dirname, 'bridge.cjs')}})
      statusMessage.setBackgroundColor('#00000000')
      statusMessage.setVisible(false)
      view.contentView.addChildView(statusMessage)
      statusMessage.webContents.on('will-navigate', e => e.preventDefault())
      statusMessage.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
      statusMessage.webContents.loadURL(frame + '#meldung')
    }
    if (!statusMessageReady) return
    size()
    statusMessage.setVisible(visible)
    if (visible) statusMessage.webContents.send('zustand', status)
  }

  function reachable(direction) {
    if (status.seite !== 'web' || !history.canGoToOffset(direction)) return false
    const entry = history.getEntryAtIndex(history.getActiveIndex() + direction)
    return internal(entry?.url, place)
  }
  function arrangement() {
    if (!internal(web.getURL(), place)) return
    web.send('anordnung', {
      zurueck: reachable(-1), vor: reachable(1), zoom: web.zoomFactor, update: !!status.update.bereit
    })
  }
  function render() {
    if (!ready || local.isDestroyed() || web.isDestroyed()) return
    const before = status.seite
    status.seite = chooses ? 'auswahl' : page
    if (before !== status.seite) {
      if (status.seite !== 'web') search.schliessen(false)
      viewValue.setVisible(status.seite === 'web')
      if (status.seite === 'web') web.focus()
      else local.focus()
    }
    local.send('zustand', {...status, symbol: icon, ersteAuswahl: firstSelection})
    arrangement()
    showStatusMessage()
  }
  function report(text) {
    clearTimeout(expiry)
    status.hinweis = text
    render()
    if (text) expiry = setTimeout(() => report(''), 6500)
  }
  function show() {
    if (view.isDestroyed()) return
    if (view.isMinimized()) view.restore()
    view.show()
    if (windows) view.focus()
    if (status.seite === 'web' && !web.isDestroyed()) web.focus()
  }
  function backUp(number, notify, adopt = false, mails = inboxNotices) {
    try {
      const values = {symbol: number, hinweise: notify, posteingang: mails}
      if (installation && (adopt || !firstSelection)) values.installation = installation
      writeFileSync(file + '.neu', JSON.stringify(values), {mode: 0o600})
      renameSync(file + '.neu', file)
      if (selectionOpen && adopt) {
        rmSync(newSelection, {force: true})
        selectionOpen = false
      }
      icon = number
      notices = notify
      inboxNotices = mails
      return true
    } catch {
      report('Die Auswahl konnte nicht gespeichert werden.')
      return false
    }
  }
  if (change) backUp(icon, notices)
  const taskbar = windows?.taskbar(view, show, report)
  function dock(number = icon || '6') {
    taskbar?.vorschau(number)
    app.dock?.setIcon(join(__dirname, 'media', number + '.png'))
    app.dock?.setBadge(count ? String(count) : '')
  }
  function closeSelection(adopt = false) {
    if (!chooses || !icon || (firstSelection && !adopt)) return
    dock()
    chooses = false
    if (!windows || startWindow) windowSize(false)
    startWindow = false
    firstSelection = false
    render()
  }
  let saved = Promise.resolve()
  function permanent(chosen) {
    if (taskbar) return taskbar.dauerhaft(icon || '6')
    if (!app.isPackaged || process.platform !== 'darwin' || !icon) return
    const {finderIcon} = require('./icon.cjs')
    const number = icon
    saved = saved.then(() => finderIcon(process.execPath, number, chosen)).catch(() => {
      if (!closeEntry) report('Für das dauerhafte Symbol braucht Mitte Schreibzugriff auf die App.')
    })
  }
  dock()
  if (!firstSelection) permanent(false)
  function choose(number) {
    if (!chooses || !valid(number) || !backUp(number, notices, true)) return
    const setUp = firstSelection
    permanent(true)
    closeSelection(true)
    if (setUp || ['', 'about:blank'].includes(web.getURL())) load(target)
  }

  const sync = newMessages()
  const syncInbox = newNotices()
  let inboxCount = 0, inboxMessage
  function withdraw() {
    notice?.close()
    notice = undefined
  }
  function withdrawMail() {
    inboxMessage?.close()
    inboxMessage = undefined
  }
  function display(statusMessage, state, before, set, isCurrent) {
    if (!statusMessage || !Notification.isSupported()) return
    before?.close()
    const notice = new Notification({title: 'Mitte', body: statusMessage.text})
    set(notice)
    notice.once('click', () => {
      if (!isCurrent(notice) || closeEntry || web.isDestroyed()) return
      if (page !== 'web' || !workspace(web.getURL(), place)) return invoke(place + '/os/' + statusMessage.pfad)
      // In the loaded workspace, drafts and history are preserved when switching pages.
      show()
      closeSelection()
      web.send('mitteilung-oeffnen', statusMessage.pfad, state?.konto, state?.version)
    })
    notice.once('failed', () => {
      if (isCurrent(notice)) report('Bitte erlaube Mitteilungen für Mitte in den Systemeinstellungen.')
    })
    notice.show()
  }
  function countValue(value, state) {
    const before = count
    count = value
    if (before !== value) taskbar?.count(value)
    app.dock?.setBadge(value ? String(value) : '')
    if (value === null) {
      inboxCount = 0
      sync(null)
      syncInbox(null)
      withdraw()
      withdrawMail()
      return
    }
    const active = view.isFocused() && status.seite === 'web'
    const fresh = state ? sync(state, active) : []
    const number = state ? fresh.length : before === null ? 0 : value - before
    if (!value && active) withdraw()
    if (notices && number > 0) {
      const statusMessage = state
        ? messageStatusMessage(fresh)
        : {text: number === 1 ? 'Eine neue Nachricht' : number + ' neue Nachrichten', pfad: 'nachrichten'}
      display(statusMessage, state, notice, h => { notice = h }, h => notice === h)
    }
    if (state?.hinweise) {
      inboxCount = state.hinweise.length
      const newMail = syncInbox(state, active)
      if (!inboxCount && active) withdrawMail()
      if (inboxNotices && newMail.length > 0) {
        display(noticeStatusMessage(newMail), state, inboxMessage, h => { inboxMessage = h }, h => inboxMessage === h)
      }
    }
  }
  view.on('focus', () => {
    if (!count) withdraw()
    if (!inboxCount) withdrawMail()
  })
  const entry = m => typeof m?.id === 'string' && m.id.length <= 128 &&
    typeof m.ziel === 'string' && /^nachrichten\/(?:gruppe-|mitglied-)(?:[\w.!~*'()-]|%[\da-fA-F]{2}){1,1000}$/.test(m.ziel)
  const noticeTarget = /^(?:aufgabe|projekt|frage|entscheidung|feedback)\/[a-zA-Z0-9_-]{1,64}(?:\?kommentar=[1-9]\d{0,5})?$|^wissen\/[a-zA-Z0-9_-]{1,64}(?:\/kommentare(?:\?kommentar=[1-9]\d{0,5})?)?$/
  const topicPath = /^(?:aufgabe|projekt|frage|entscheidung|feedback|wissen)\/[a-zA-Z0-9_-]{1,64}$/
  const noticeEntry = h => typeof h?.id === 'string' && /^\d{1,20}$/.test(h.id) &&
    typeof h.art === 'string' && Object.hasOwn(noticeSubject, h.art) &&
    typeof h.ziel === 'string' && noticeTarget.test(h.ziel)
  const counter = background(session, place, countValue, entry, noticeEntry)
  const fromWeb = e => !web.isDestroyed() && e.sender === web && e.senderFrame === web.mainFrame &&
    internal(e.senderFrame?.url, place)
  const trusted = e => fromWeb(e) && workspace(e.senderFrame?.url, place)
  ipcMain.on('nachrichten', (e, value, state) => {
    if (!trusted(e) || !Number.isSafeInteger(value) || value < 0) return
    const matches = state?.konto && Array.isArray(state.post) && state.post.every(entry) &&
      (!state.offen || entry({...state.offen, id: state.offen.id ?? ''})) &&
      (state.hinweise === undefined || (Array.isArray(state.hinweise) && state.hinweise.every(noticeEntry))) &&
      (state.thema === undefined || (typeof state.thema === 'string' && topicPath.test(state.thema)))
    countValue(value, matches ? state : undefined)
  })
  ipcMain.on('verdeckt', (e, value) => {
    if (!trusted(e)) return
    if (value === true) counter.starten()
    else counter.stoppen()
  })

  // As with messages, the notification names nobody. The app shows who is calling.
  let callNotice, bounce
  function endCall() {
    callNotice?.close()
    if (bounce !== undefined) app.dock?.cancelBounce(bounce)
    if (windows && !view.isDestroyed()) view.flashFrame(false)
    callNotice = bounce = undefined
  }
  function reportCall() {
    endCall()
    if (!notices || (view.isFocused() && status.seite === 'web')) return
    bounce = app.dock?.bounce('critical')
    if (windows) view.flashFrame(true)
    if (!Notification.isSupported()) return
    callNotice = new Notification({title: 'Mitte', body: 'Eingehender Anruf'})
    callNotice.once('click', show)
    callNotice.show()
  }
  ipcMain.on('anruf', (e, value) => {
    if (!trusted(e)) return
    if (value === true) reportCall()
    else endCall()
  })

  function toSignIn() {
    search.zuruecksetzen()
    endCall()
    call.schliessen()
    counter.stoppen()
    countValue(null)
    target = place + '/os/'
    page = 'laden'
    if (wasInWorkspace) {
      target = place + '/anmelden'
      ++navigation
      wasInWorkspace = false
      if (!windows && !chooses) windowSize(true)
      chooses = firstSelection = selectionOpen = true
      try { writeFileSync(newSelection, '', {mode: 0o600}) }
      catch { report('Die Einrichtung konnte nicht für den nächsten Start vorgemerkt werden.') }
      dock()
      render()
      web.loadURL('about:blank').catch(() => {})
      return
    }
    render()
    setImmediate(() => load(place + '/anmelden'))
  }
  let navigation = 0
  function load(url) {
    if (!internal(url, place) || web.isDestroyed() || closeEntry) return
    if (workspace(url, place)) target = url
    if (page === 'fehler') { page = 'laden'; render() }
    const operation = ++navigation
    web.loadURL(url).catch(error => {
      if (operation === navigation && error.code !== 'ERR_ABORTED' && error.errno !== -3 && !web.isDestroyed()) networkError()
    })
  }
  invoke = url => {
    // Without a login, the main window opens the room and asks for credentials first.
    if (url && wasInWorkspace && videoRoom(url, place)) return call.oeffnen(url)
    inMainWindow(url)
  }
  function inMainWindow(url) {
    show()
    if (!url) return
    target = url
    if (icon && ready && !firstSelection) {
      closeSelection()
      load(url)
    }
  }
  function timeline(direction) {
    if (!reachable(direction)) return
    history.goToOffset(direction)
    web.focus()
  }
  function networkError() {
    counter.stoppen()
    page = 'fehler'
    render()
  }

  ipcMain.on('verlauf', (e, direction) => {
    if (fromWeb(e) && (direction === -1 || direction === 1)) timeline(direction)
  })
  if (windows) {
    openMenu = () => {
      if (view.isFocused()) require('electron').Menu.getApplicationMenu()?.popup({window: view, x: 10, y: 44})
    }
    ipcMain.on('menue', e => {
      if (fromWeb(e) && status.seite === 'web') openMenu()
    })
    for (const content of [local, web]) windows.oldButton(content, openMenu)
  }
  web.on('before-input-event', (event, button) => {
    if (button.type !== 'keyDown' || button.key !== 'F3' || button.control || button.meta || button.alt ||
        status.seite !== 'web' || closeEntry) return
    event.preventDefault()
    search.weiter(!button.shift)
  })
  ipcMain.on('anordnung', e => { if (fromWeb(e)) arrangement() })
  if (windows) view.on('app-command', (_e, command) => {
    if (command === 'browser-backward') timeline(-1)
    if (command === 'browser-forward') timeline(1)
  })
  view.on('swipe', (_e, direction) => {
    if (direction === 'left' || direction === 'right') timeline(direction === 'left' ? -1 : 1)
  })
  web.on('dom-ready', () => {
    if (internal(web.getURL(), place)) web.insertCSS(style).catch(() => report('Fensterdarstellung konnte nicht geladen werden.'))
  })
  // External web pages get neither their own Electron window nor access to the bridge.
  local.on('will-navigate', e => e.preventDefault())
  local.setWindowOpenHandler(() => ({action: 'deny'}))
  const copy = (content, permission) => content === web && permission === 'clipboard-sanitized-write' &&
    web.isFocused() && workspace(web.getURL(), place)
  const call = callWindow({
    sitzung: session, ort: place, schutz: guard, outside, inBrowser, anmelden: inMainWindow,
    symbol: windows && (() => join(windows.symbole(), (icon || '6') + '.ico')),
    invoke(url) {
      if (!workspace(url, place)) return false
      if (web.getURL() === url) show()
      else invoke(url)
      return true
    }
  })
  session.setPermissionRequestHandler((content, permission, reply, details) => {
    if (copy(content, permission)) return reply(true)
    call.anfragen(content, permission, details).then(reply, () => reply(false))
  })
  session.setPermissionCheckHandler((content, permission, provenance, details) =>
    copy(content, permission) || (internal(provenance, place) && call.erlaubt(content, permission, details)))
  // With macOS password managers you choose directly in the system
  // dialog. Other devices can hand the account selection back to
  // Electron.
  if (process.platform === 'darwin') session.on('select-webauthn-account', async (_e, details, reply) => {
    let identifier
    try {
      const {frame, relyingPartyId, accounts} = details
      const valid = () => !web.isDestroyed() && frame && frame === web.mainFrame &&
        internal(frame.url, place) && relyingPartyId === new URL(place).hostname && status.seite === 'web'
      if (!valid() || !accounts.length || !view.isVisible()) return
      const buttons = accounts.map((account, i) => account.name || account.displayName || 'Konto ' + (i + 1))
      const {response} = await dialog.showMessageBox(view, {
        message: 'Passkey für ' + relyingPartyId + ' auswählen',
        buttons: [...buttons, 'Abbrechen'], cancelId: buttons.length, defaultId: buttons.length
      })
      if (valid()) identifier = accounts[response]?.credentialId
    } catch { /* The window can be closed during the selection. */ }
    finally { reply(identifier) }
  })
  function outside(url) {
    if (extern(url)) shell.openExternal(browserTarget(url)).catch(() => report('Der Link konnte nicht geöffnet werden.'))
  }
  function inBrowser(url) {
    // Do not pass a session or other parameters to the external browser.
    if (videoRoom(url, place)) shell.openExternal(browserTarget(place + new URL(url).pathname))
      .catch(() => report('Der Browser konnte nicht geöffnet werden.'))
  }
  web.setWindowOpenHandler(({url}) => {
    if (videoRoom(url, place) && new URL(url).hash === '#browser' && workspace(web.getURL(), place)) inBrowser(url)
    else if (videoRoom(url, place) && new URL(url).hash === '#direkt' && workspace(web.getURL(), place)) call.oeffnen(url, true)
    else if (workspace(url, place)) invoke(url)
    else outside(url)
    return {action: 'deny'}
  })
  web.on('will-navigate', e => {
    // The web interface navigates to / after logout and on session expiry. Go
    // straight to login before the public home page loads.
    if (e.url === place + '/' && workspace(web.getURL(), place)) {
      e.preventDefault()
      toSignIn()
      return
    }
    if (workspace(web.getURL(), place) && videoRoom(e.url, place)) {
      e.preventDefault()
      call.oeffnen(e.url)
      return
    }
    if (internal(e.url, place)) return
    e.preventDefault()
    outside(e.url)
  })
  web.on('will-redirect', e => {
    if (e.isMainFrame && !internal(e.url, place)) e.preventDefault()
  })
  web.on('did-navigate', (_e, url, status) => {
    // After the session expires, the service can redirect straight to login.
    const inWorkspace = workspace(url, place)
    if (wasInWorkspace && inWorkspace) search.schliessen(false)
    else search.zuruecksetzen()
    searchPath = ''
    if (url === 'about:blank') {
      history.clear()
      if (page === 'web') {
        page = 'laden'
        render()
        load(target)
      }
      return
    }
    counter.stoppen()
    if (!workspace(url, place)) countValue(null)
    if (status >= 500) return networkError()
    if (url === place + '/') return toSignIn()
    // The empty start page, login forms, and the previous account area must
    // never be reopened via back or forward.
    if (!inWorkspace) call.schliessen()
    const signIn = ['/anmelden', '/zweiter-faktor', '/abmelden'].includes(new URL(url).pathname)
    if (wasInWorkspace !== inWorkspace || signIn) history.clear()
    wasInWorkspace = inWorkspace
    if (videoRoom(url, place)) {
      // A direct link can land here after login. Calls run in their own window.
      call.oeffnen(url)
      setImmediate(() => load(place + '/os/'))
      return
    }
    if (inWorkspace) target = url
    searchPath = URL.parse(url)?.pathname || ''
    page = 'web'
    render()
  })
  web.on('did-navigate-in-page', (_e, url, mainPage) => {
    if (!mainPage) return
    const path = URL.parse(url)?.pathname || ''
    if (path !== searchPath) {
      searchPath = path
      search.schliessen(false)
    }
    if (workspace(url, place)) target = url
    render()
  })
  web.on('did-fail-load', (_e, code, _text, _url, mainPage) => {
    if (mainPage && code !== -3) networkError()
  })
  web.on('render-process-gone', networkError)

  const active = app.isPackaged && (process.platform === 'darwin' || (windows && windowsUpdates))
  const service = windows && active ? windows.updateService() : autoUpdater
  const updates = update(service, value => {
    if (value.installationsfehler) {
      // Reopen the previous app on an installation error.
      app.relaunch()
      app.exit(1)
      return
    }
    status.update = value
    report(value.text)
  }, active, !!windows)

  let confirmingNow = false
  async function reset() {
    if (closeEntry || confirmingNow) return
    show()
    confirmingNow = true
    try {
      const {response} = await dialog.showMessageBox(view, {
        type: 'warning', message: windows ? 'Mitte auf diesem PC vollständig zurücksetzen?' : 'Mitte auf diesem Mac vollständig zurücksetzen?',
        detail: 'Die Anmeldung, lokale Daten, Einstellungen und das gewählte App-Symbol werden entfernt. Dein Konto, deine Nachrichten und deine Passkeys bleiben erhalten. Mitte startet anschließend mit der Symbolauswahl neu.',
        buttons: ['Abbrechen', 'Zurücksetzen'], defaultId: 0, cancelId: 0
      })
      if (response === 1) finish('zuruecksetzen')
    } finally { confirmingNow = false }
  }
  // The web interface also protects open drafts before updates and resets.
  function finish(kind) {
    if (closeEntry || (kind === 'update' && !updates.bereit)) return
    closeEntry = kind
    if (macPasskey) stopPasskey()
    web.close({waitForBeforeUnload: true})
  }
  web.on('will-prevent-unload', () => {
    closeEntry = ''
    show()
    report('Bitte warte, bis deine Änderungen gespeichert sind.')
  })
  web.on('destroyed', async () => {
    counter.stoppen()
    call.schliessen()
    if (statusMessage && !statusMessage.webContents.isDestroyed()) statusMessage.webContents.close()
    if (searchView && !searchView.webContents.isDestroyed()) searchView.webContents.close()
    await Promise.all([saved, session.cookies.flushStore().catch(() => {})])
    if (closeEntry === 'zuruecksetzen') {
      countValue(null)
      try {
        await clearProfile({
          sitzung: session, profil: profile, ordnerliste: mac?.profileFolder(app.getPath('appData'), profile),
          defaultIcon() {
            if (taskbar) return taskbar.dauerhaft('6', true)
            if (mac && app.isPackaged) return require('./icon.cjs').finderIcon(process.execPath, '6', true)
          }
        })
        app.relaunch()
      } catch {
        dialog.showErrorBox('Zurücksetzen unvollständig', 'Einige lokale Daten oder das App-Symbol konnten nicht entfernt werden. Öffne Mitte und versuche es erneut.')
      }
    }
    ended = true
    if (closeEntry === 'update' && updates.bereit) updates.installieren()
    else app.quit()
  })
  app.on('before-quit', e => {
    if (ended) return
    e.preventDefault()
    finish('beenden')
  })
  view.on('close', e => {
    if (ended) return
    e.preventDefault()
    if (windows && !taskbar.imHintergrund) finish('beenden')
    else view.hide()
  })
  app.on('activate', show)

  ipcMain.on('suche', (e, action, value) => {
    if (closeEntry || web.isDestroyed() || !searchView || e.sender !== searchView.webContents ||
        e.senderFrame !== searchView.webContents.mainFrame || e.senderFrame?.url !== searchFrame) return
    switch (action) {
      case 'bereit':
        searchReady = true
        if (searchState) showSearch(searchState)
        break
      case 'suchen':
        if (status.seite === 'web') search.suchen(value)
        break
      case 'weiter':
        if (status.seite === 'web') search.weiter(value !== false)
        break
      case 'schliessen':
        search.schliessen(true)
        break
    }
  })

  ipcMain.on('fenster', (e, action, value) => {
    if (closeEntry || e.senderFrame !== e.sender.mainFrame) return
    if (e.sender === statusMessage?.webContents && e.senderFrame?.url === frame + '#meldung') {
      if (action === 'bereit') { statusMessageReady = true; showStatusMessage() }
      if (action === 'neustart' && status.seite === 'web') finish('update')
      return
    }
    if (e.sender !== local || e.senderFrame?.url !== frame) return
    switch (action) {
      case 'bereit':
        ready = true
        render()
        show()
        if (!firstSelection && page === 'laden') load(target)
        break
      case 'vorschau': if (chooses && valid(value)) dock(value); break
      case 'symbol': choose(value); break
      case 'abbrechen': closeSelection(); break
      case 'wiederholen': if (page === 'fehler') load(target); break
      case 'neustart': finish('update'); break
    }
  })
  menu({
    zeigen: show, pruefen: updates.pruefen, hinweise: notices, postHinweise: inboxNotices, verlauf: timeline,
    zuruecksetzen: reset,
    suchen() {
      if (status.seite !== 'web' || closeEntry) return
      show()
      search.oeffnen()
    },
    continueSearch(forwards) {
      if (status.seite !== 'web' || closeEntry) return
      show()
      search.weiter(forwards)
    },
    website: () => outside('https://mitte.de/#anfang'),
    auswahl() {
      // On Windows, even setBounds(getBounds()) can enlarge the window. After
      // setup, the icon selection stays in the existing window.
      if (!windows && !chooses && !view.isFullScreen()) windowSize(true)
      chooses = true
      render()
      show()
    },
    toggle(value) { backUp(icon, value); if (!notices) withdraw(); return notices },
    toggleInbox(value) { backUp(icon, notices, false, value); if (!inboxNotices) withdrawMail(); return inboxNotices },
    oeffnen: path => invoke(place + path),
    laden() {
      if (chooses) return
      if (page === 'fehler') load(target)
      else web.reload()
    },
    zoom(delta) { web.zoomLevel = delta ? Math.min(4, Math.max(-3, web.zoomLevel + delta)) : 0; arrangement() }
  })
  web.loadURL('about:blank').then(() => local.loadURL(frame))
  if (active) {
    setTimeout(() => {
      updates.pruefen()
      // The service limits the regular check to once every 120 minutes.
      setInterval(updates.pruefen, 15 * 60 * 1000)
    }, 6000)
    powerMonitor.on('resume', updates.wakeUp)
  }
}
