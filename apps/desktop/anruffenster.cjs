const {BrowserWindow, desktopCapturer, dialog, ipcMain, nativeTheme, shell, systemPreferences} = require('electron')
const {join} = require('node:path')
const {intern, videoraum} = require('./adressen.cjs')
const {fensterfarben} = require('./farben.cjs')

const mac = process.platform === 'darwin'
// Alle übrigen Rechte lehnt die App ab, auch wenn die Raumseite danach fragt.
const raumrechte = new Set(['media', 'display-capture', 'fullscreen', 'speaker-selection', 'clipboard-sanitized-write'])
const freigabeseite = 'mitte-app://lokal/freigabe.html'

// Videoanrufe laufen in einem eigenen Fenster. Kamera, Mikrofon und Bildschirm sind nur dort
// und nur auf der Raumseite von MITTE erreichbar. Der Arbeitsbereich bleibt daneben benutzbar.
function anruffenster({sitzung, ort, schutz, symbol, aufrufen, anmelden, ausserhalb, imBrowser}) {
  let fenster, auswahl, raum
  const offen = () => !!fenster && !fenster.isDestroyed()
  const passt = url => videoraum(url, ort) && ort + new URL(url).pathname === raum

  function oeffnen(url, direkt = false) {
    if (!videoraum(url, ort)) return
    if (offen()) {
      if (fenster.isMinimized()) fenster.restore()
      fenster.show()
      if (passt(url)) return
      // Einen laufenden Anruf niemals durch einen zweiten Klick unterbrechen.
      const bisher = fenster
      dialog.showMessageBox(bisher, {message: 'In den anderen Videoraum wechseln?',
        detail: 'Du verlässt damit den aktuellen Raum.', buttons: ['Bleiben', 'Wechseln'], cancelId: 0, defaultId: 0})
        .then(({response}) => {
          if (response !== 1 || bisher !== fenster || !offen()) return
          bisher.destroy()
          oeffnen(url, direkt)
        }).catch(() => {})
      return
    }
    raum = ort + new URL(url).pathname
    const f = fenster = new BrowserWindow({
      title: 'Mitte Video', width: 1040, height: 720, minWidth: 380, minHeight: 420,
      backgroundColor: fensterfarben(nativeTheme.shouldUseDarkColors).grund, autoHideMenuBar: true, ...(symbol ? {icon: symbol()} : {}),
      webPreferences: {...schutz, session: sitzung, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false}
    })
    const web = f.webContents
    const zurueck = ziel => {
      if (videoraum(ziel, ort)) return oeffnen(ziel)
      if (!aufrufen(ziel)) ausserhalb(ziel)
    }
    web.setWindowOpenHandler(({url}) => {
      zurueck(url)
      return {action: 'deny'}
    })
    web.on('will-navigate', e => {
      e.preventDefault()
      if (videoraum(e.url, ort)) return oeffnen(e.url)
      if (aufrufen(e.url)) f.close()
      else ausserhalb(e.url)
    })
    let ladefehlerBehandelt = false
    web.on('will-redirect', e => {
      e.preventDefault()
      if (!e.isMainFrame || f !== fenster) return
      // Der absichtliche Abbruch kann vor dem Schließen noch einen Ladefehler auslösen.
      ladefehlerBehandelt = true
      // Bei abgelaufener Sitzung den geprüften Raum im Hauptfenster erneut aufrufen.
      // Das Ziel der Weiterleitung selbst wird nie übernommen.
      if (intern(e.url, ort) && new URL(e.url).pathname === '/anmelden') anmelden(raum)
      else aufrufen(ort + '/os/')
      f.close()
    })
    function nichtErreichbar() {
      if (ladefehlerBehandelt || f.isDestroyed()) return
      ladefehlerBehandelt = true
      dialog.showMessageBox(f, {type: 'info', message: 'Der Anruf ist nicht erreichbar.',
        detail: 'Du kannst es im Browser versuchen.', buttons: ['Im Browser öffnen', 'Schließen'], cancelId: 1})
        .then(({response}) => {
          if (f.isDestroyed()) return
          if (response === 0) imBrowser(raum)
          f.close()
        }).catch(() => {})
    }
    web.on('did-fail-load', (_e, code, _text, _url, hauptseite) => {
      if (hauptseite && code !== -3) nichtErreichbar()
    })
    web.on('did-navigate', (_e, _url, status) => { if (status >= 400) nichtErreichbar() })
    web.on('render-process-gone', nichtErreichbar)
    f.on('closed', () => {
      if (fenster === f) fenster = undefined
      if (auswahl && auswahl !== 'laden' && !auswahl.isDestroyed()) auswahl.destroy()
    })
    // Nur ein Direktanruf aus dem Arbeitsbereich überspringt die Vorschau.
    // Kopierte Links und der Wechsel in den Browser öffnen immer die Raumseite.
    web.loadURL(raum + (direkt ? '#direkt' : '')).catch(fehler => { if (fehler.errno !== -3) nichtErreichbar() })
  }

  function erlaubt(inhalt, recht, details) {
    return offen() && inhalt === fenster.webContents && raumrechte.has(recht) &&
      details?.isMainFrame === true && passt(inhalt.getURL()) && passt(details.requestingUrl)
  }
  async function anfragen(inhalt, recht, details) {
    if (!erlaubt(inhalt, recht, details)) return false
    if (recht !== 'media') return true
    if (!details.mediaTypes?.length || details.mediaTypes.some(art => !['audio', 'video'].includes(art))) return false
    for (const art of details.mediaTypes) {
      const geraet = art === 'video' ? 'camera' : 'microphone'
      const frei = mac ? await systemPreferences.askForMediaAccess(geraet)
        : process.platform !== 'win32' || !['denied', 'restricted'].includes(systemPreferences.getMediaAccessStatus(geraet))
      if (!erlaubt(inhalt, recht, details)) return false
      if (!frei) {
        systemhinweis(geraet).catch(() => {})
        return false
      }
    }
    return true
  }
  async function systemhinweis(geraet) {
    if (!offen()) return
    const [name, bereich] = {camera: ['die Kamera', 'Camera'], microphone: ['das Mikrofon', 'Microphone'],
      screen: ['die Bildschirmaufnahme', 'ScreenCapture']}[geraet]
    const {response} = await dialog.showMessageBox(fenster, {
      message: 'Mitte darf ' + name + ' noch nicht verwenden.',
      detail: mac ? 'Erlaube den Zugriff unter „Datenschutz & Sicherheit“. Starte Mitte danach neu, falls macOS dazu auffordert.'
        : 'Erlaube in den Datenschutzeinstellungen den Zugriff für Desktop-Apps.',
      buttons: ['Systemeinstellungen öffnen', 'Schließen'], defaultId: 0, cancelId: 1
    })
    if (response === 0) await shell.openExternal(mac
      ? 'x-apple.systempreferences:com.apple.preference.security?Privacy_' + bereich
      : 'ms-settings:privacy-' + (geraet === 'camera' ? 'webcam' : 'microphone'))
  }

  // Nacheinander, weil eine gemeinsame Abfrage unter Linux gelegentlich leer zurückkommt.
  async function quellenLesen() {
    const quellen = []
    for (const art of ['screen', 'window']) {
      quellen.push(...await desktopCapturer.getSources({types: [art], thumbnailSize: {width: 320, height: 200}}).catch(() => []))
    }
    return quellen
  }

  // Die Auswahl läuft lokal. Keine Fensternamen oder Vorschaubilder an die Raumseite schicken.
  async function quelleWaehlen() {
    if (auswahl) return
    const eltern = fenster
    auswahl = 'laden'
    try {
      const quellen = await quellenLesen()
      if (eltern.isDestroyed() || eltern !== fenster) return
      if (mac && (!quellen.length || systemPreferences.getMediaAccessStatus('screen') === 'denied')) return systemhinweis('screen')
      if (!quellen.length) return void dialog.showMessageBox(eltern, {type: 'info', message: 'Es wurde kein Bildschirm gefunden.',
        detail: 'Versuche es noch einmal.', buttons: ['Schließen']}).catch(() => {})
      const f = auswahl = new BrowserWindow({
        parent: eltern, modal: true, show: false, width: 720, height: 520, minimizable: false, maximizable: false,
        title: 'Bildschirm teilen', backgroundColor: fensterfarben(nativeTheme.shouldUseDarkColors).grund, autoHideMenuBar: true,
        webPreferences: {...schutz, preload: join(__dirname, 'freigabebruecke.cjs')}
      })
      f.webContents.on('will-navigate', e => e.preventDefault())
      f.webContents.setWindowOpenHandler(() => ({action: 'deny'}))
      return await new Promise(resolve => {
        const empfangen = (e, aktion, id) => {
          if (f.isDestroyed() || e.sender !== f.webContents || e.senderFrame !== f.webContents.mainFrame || e.senderFrame?.url !== freigabeseite) return
          if (aktion === 'bereit') {
            e.sender.send('quellen', quellen.map((q, i) => ({id: String(i), name: q.name, bild: q.thumbnail.isEmpty() ? '' : q.thumbnail.toDataURL()})))
            f.show()
            return
          }
          // Nur die gerade angezeigten Quellen sind wählbar.
          resolve(aktion === 'teilen' ? quellen.find((_q, i) => String(i) === id) : undefined)
          f.close()
        }
        ipcMain.on('freigabe', empfangen)
        f.on('closed', () => {
          ipcMain.off('freigabe', empfangen)
          resolve(undefined)
        })
        f.loadURL(freigabeseite).catch(() => { if (!f.isDestroyed()) f.close() })
      })
    } finally { auswahl = undefined }
  }
  sitzung.setDisplayMediaRequestHandler(async (anfrage, antwort) => {
    const {frame, securityOrigin, videoRequested, userGesture} = anfrage
    const passend = () => offen() && frame && frame === fenster.webContents.mainFrame && passt(frame.url)
    let quelle
    try {
      if (videoRequested && userGesture && URL.parse(securityOrigin)?.origin === ort && passend()) {
        quelle = await quelleWaehlen()
      }
    } catch { /* Bei einem Gerätefehler oder geschlossenen Fenster nichts teilen. */ }
    try {
      antwort(quelle && passend() ? {video: quelle} : {})
    } catch { /* Die Anfrage kann beim Schließen bereits beendet sein. */ }
  })

  return {oeffnen, erlaubt, anfragen, schliessen() { if (offen()) fenster.destroy() }}
}

module.exports = {anruffenster}
