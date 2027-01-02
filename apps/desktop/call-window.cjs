const {BrowserWindow, desktopCapturer, dialog, ipcMain, shell, systemPreferences} = require('electron')
const {join} = require('node:path')
const {intern: internal, videoRoom} = require('./addresses.cjs')

const mac = process.platform === 'darwin'
// The app denies all other permissions, even if the room page asks for them.
const roomPermissions = new Set(['media', 'display-capture', 'fullscreen', 'speaker-selection', 'clipboard-sanitized-write'])
const approvalPage = 'mitte-app://lokal/screen-share.html'

// Video calls run in their own window. Camera, microphone, and screen are only accessible
// there and only on the MITTE room page. The workspace remains usable alongside.
function callWindow({sitzung: session, ort: place, schutz: guard, symbol: icon, invoke, anmelden: signIn, outside, inBrowser}) {
  let view, selection, room
  const isOpen = () => !!view && !view.isDestroyed()
  const matches = url => videoRoom(url, place) && place + new URL(url).pathname === room

  function openEntry(url, direct = false) {
    if (!videoRoom(url, place)) return
    if (isOpen()) {
      if (view.isMinimized()) view.restore()
      view.show()
      if (matches(url)) return
      // Never interrupt an ongoing call with a second click.
      const previous = view
      dialog.showMessageBox(previous, {message: 'In den anderen Videoraum wechseln?',
        detail: 'Du verlässt damit den aktuellen Raum.', buttons: ['Bleiben', 'Wechseln'], cancelId: 0, defaultId: 0})
        .then(({response}) => {
          if (response !== 1 || previous !== view || !isOpen()) return
          previous.destroy()
          openEntry(url, direct)
        }).catch(() => {})
      return
    }
    room = place + new URL(url).pathname
    const f = view = new BrowserWindow({
      title: 'Mitte Video', width: 1040, height: 720, minWidth: 380, minHeight: 420,
      backgroundColor: '#faf7ef', autoHideMenuBar: true, ...(icon ? {icon: icon()} : {}),
      webPreferences: {...guard, session: session, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false}
    })
    const web = f.webContents
    const back = target => {
      if (videoRoom(target, place)) return openEntry(target)
      if (!invoke(target)) outside(target)
    }
    web.setWindowOpenHandler(({url}) => {
      back(url)
      return {action: 'deny'}
    })
    web.on('will-navigate', e => {
      e.preventDefault()
      if (videoRoom(e.url, place)) return openEntry(e.url)
      if (invoke(e.url)) f.close()
      else outside(e.url)
    })
    let loadErrorHandled = false
    web.on('will-redirect', e => {
      e.preventDefault()
      if (!e.isMainFrame || f !== view) return
      // The intentional abort can still trigger a load error before closing.
      loadErrorHandled = true
      // If the session has expired, open the validated room again in the main
      // window. The redirect target itself is never adopted.
      if (internal(e.url, place) && new URL(e.url).pathname === '/anmelden') signIn(room)
      else invoke(place + '/os/')
      f.close()
    })
    function notReachable() {
      if (loadErrorHandled || f.isDestroyed()) return
      loadErrorHandled = true
      dialog.showMessageBox(f, {type: 'info', message: 'Der Anruf ist nicht erreichbar.',
        detail: 'Du kannst es im Browser versuchen.', buttons: ['Im Browser öffnen', 'Schließen'], cancelId: 1})
        .then(({response}) => {
          if (f.isDestroyed()) return
          if (response === 0) inBrowser(room)
          f.close()
        }).catch(() => {})
    }
    web.on('did-fail-load', (_e, code, _text, _url, mainPage) => {
      if (mainPage && code !== -3) notReachable()
    })
    web.on('did-navigate', (_e, _url, status) => { if (status >= 400) notReachable() })
    web.on('render-process-gone', notReachable)
    f.on('closed', () => {
      if (view === f) view = undefined
      if (selection && selection !== 'laden' && !selection.isDestroyed()) selection.destroy()
    })
    // Only a direct call from the workspace skips the preview. Copied links and
    // switching to the browser always open the room page.
    web.loadURL(room + (direct ? '#direkt' : '')).catch(error => { if (error.errno !== -3) notReachable() })
  }

  function allowed(content, permission, details) {
    return isOpen() && content === view.webContents && roomPermissions.has(permission) &&
      details?.isMainFrame === true && matches(content.getURL()) && matches(details.requestingUrl)
  }
  async function requests(content, permission, details) {
    if (!allowed(content, permission, details)) return false
    if (permission !== 'media') return true
    if (!details.mediaTypes?.length || details.mediaTypes.some(kind => !['audio', 'video'].includes(kind))) return false
    for (const kind of details.mediaTypes) {
      const device = kind === 'video' ? 'camera' : 'microphone'
      const free = mac ? await systemPreferences.askForMediaAccess(device)
        : process.platform !== 'win32' || !['denied', 'restricted'].includes(systemPreferences.getMediaAccessStatus(device))
      if (!allowed(content, permission, details)) return false
      if (!free) {
        systemNotice(device).catch(() => {})
        return false
      }
    }
    return true
  }
  async function systemNotice(device) {
    if (!isOpen()) return
    const [name, area] = {camera: ['die Kamera', 'Camera'], microphone: ['das Mikrofon', 'Microphone'],
      screen: ['die Bildschirmaufnahme', 'ScreenCapture']}[device]
    const {response} = await dialog.showMessageBox(view, {
      message: 'Mitte darf ' + name + ' noch nicht verwenden.',
      detail: mac ? 'Erlaube den Zugriff unter „Datenschutz & Sicherheit“. Starte Mitte danach neu, falls macOS dazu auffordert.'
        : 'Erlaube in den Datenschutzeinstellungen den Zugriff für Desktop-Apps.',
      buttons: ['Systemeinstellungen öffnen', 'Schließen'], defaultId: 0, cancelId: 1
    })
    if (response === 0) await shell.openExternal(mac
      ? 'x-apple.systempreferences:com.apple.preference.security?Privacy_' + area
      : 'ms-settings:privacy-' + (device === 'camera' ? 'webcam' : 'microphone'))
  }

  // One after another, because a combined query on Linux occasionally comes back empty.
  async function readSources() {
    const sources = []
    for (const kind of ['screen', 'window']) {
      sources.push(...await desktopCapturer.getSources({types: [kind], thumbnailSize: {width: 320, height: 200}}).catch(() => []))
    }
    return sources
  }

  // The selection runs locally. Do not send window names or thumbnails to the room page.
  async function chooseSource() {
    if (selection) return
    const parent = view
    selection = 'laden'
    try {
      const sources = await readSources()
      if (parent.isDestroyed() || parent !== view) return
      if (mac && (!sources.length || systemPreferences.getMediaAccessStatus('screen') === 'denied')) return systemNotice('screen')
      if (!sources.length) return void dialog.showMessageBox(parent, {type: 'info', message: 'Es wurde kein Bildschirm gefunden.',
        detail: 'Versuche es noch einmal.', buttons: ['Schließen']}).catch(() => {})
      const f = selection = new BrowserWindow({
        parent: parent, modal: true, show: false, width: 720, height: 520, minimizable: false, maximizable: false,
        title: 'Bildschirm teilen', backgroundColor: '#faf7ef', autoHideMenuBar: true,
        webPreferences: {...guard, preload: join(__dirname, 'screen-share-bridge.cjs')}
      })
      f.webContents.on('will-navigate', e => e.preventDefault())
      f.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
      return await new Promise(resolve => {
        const receive = (e, action, id) => {
          if (f.isDestroyed() || e.sender !== f.webContents || e.senderFrame !== f.webContents.mainFrame || e.senderFrame?.url !== approvalPage) return
          if (action === 'bereit') {
            e.sender.send('quellen', sources.map((q, i) => ({id: String(i), name: q.name, bild: q.thumbnail.isEmpty() ? '' : q.thumbnail.toDataURL()})))
            f.show()
            return
          }
          // Only the currently displayed sources can be selected.
          resolve(action === 'teilen' ? sources.find((_q, i) => String(i) === id) : undefined)
          f.close()
        }
        ipcMain.on('freigabe', receive)
        f.on('closed', () => {
          ipcMain.off('freigabe', receive)
          resolve(undefined)
        })
        f.loadURL(approvalPage).catch(() => { if (!f.isDestroyed()) f.close() })
      })
    } finally { selection = undefined }
  }
  session.setDisplayMediaRequestHandler(async (request, reply) => {
    const {frame, securityOrigin, videoRequested, userGesture} = request
    const matching = () => isOpen() && frame && frame === view.webContents.mainFrame && matches(frame.url)
    let source
    try {
      if (videoRequested && userGesture && URL.parse(securityOrigin)?.origin === place && matching()) {
        source = await chooseSource()
      }
    } catch { /* Share nothing on a device error or a closed window. */ }
    try {
      reply(source && matching() ? {video: source} : {})
    } catch { /* The request may already be finished when closing. */ }
  })

  return {oeffnen: openEntry, erlaubt: allowed, anfragen: requests, schliessen() { if (isOpen()) view.destroy() }}
}

module.exports = {anruffenster: callWindow}
