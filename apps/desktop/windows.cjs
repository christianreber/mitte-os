const {join, win32} = require('node:path')
const {existsSync} = require('node:fs')
const {direktlink, intern} = require('./adressen.cjs')

const kennung = 'de.mitte.os'
const mitteilungsId = '{7695C05D-A3DD-4CDC-82CE-F3667B670D62}'
const symbole = () => process.resourcesPath && require('electron').app.isPackaged
  ? join(process.resourcesPath, 'symbole') : join(__dirname, 'ausgabe/windows/symbole')

function registrieren(app) {
  // Windows wählt das Taskleistensymbol über die Startmenü-Verknüpfung zur Kennung.
  // Electron kann bei der ersten Mitteilung eine eigene Verknüpfung anlegen.
  app.setAppUserModelId(app.isPackaged ? kennung : kennung + '.entwicklung')
  if (app.isPackaged) app.setToastActivatorCLSID(mitteilungsId)
}

// Erst beim Loslassen öffnen, damit Alt+Pfeil und AltGr verfügbar bleiben.
function altTaste(inhalt, oeffnen) {
  let einzeln = false
  inhalt.on('blur', () => { einzeln = false })
  inhalt.on('before-input-event', (ereignis, taste) => {
    if (taste.code !== 'AltLeft' || taste.control || taste.meta || taste.shift || taste.isComposing) {
      einzeln = false
      return
    }
    if (taste.type === 'keyDown') {
      if (!taste.isAutoRepeat) einzeln = true
    } else if (taste.type === 'keyUp' && einzeln) {
      einzeln = false
      ereignis.preventDefault()
      oeffnen()
    }
  })
}

// Nach der Gerätebestätigung wartet Electron auch bei nur einem Treffer auf die Auswahl.
async function passkeyAuswahl(web, ort, {frame, relyingPartyId, accounts}, dialog) {
  const aktuell = () => frame && !web.isDestroyed() && frame === web.mainFrame && intern(frame.url, ort)
  if (!aktuell() || relyingPartyId !== new URL(ort).hostname || !accounts.length) return
  if (accounts.length === 1) return accounts[0].credentialId

  const namen = accounts.map((konto, i) => konto.name || konto.displayName || 'Konto ' + (i + 1))
  const {response} = await dialog({
    title: 'Mitte', message: 'Mit welchem Konto möchtest du dich anmelden?',
    buttons: [...namen, 'Abbrechen'], cancelId: namen.length, defaultId: namen.length
  })
  if (aktuell()) return accounts[response]?.credentialId
}

function startadresse(argumente, ort) {
  for (const wert of argumente.slice(1)) {
    if (typeof wert !== 'string' || wert.length > 4096 || !/^mitte:\/\//i.test(wert)) continue
    const adresse = direktlink(wert, ort)
    if (adresse) return adresse
  }
}

// Nur vorhandene Verknüpfungen dieser Installation ändern. Gelöschte Verknüpfungen
// und gleichnamige Einträge anderer Programme bleiben unangetastet.
function verknuepfungen(shell, orte, programm, icon, vorhanden = existsSync) {
  for (const ort of orte) {
    if (!vorhanden(ort)) continue
    const aktuell = shell.readShortcutLink(ort)
    if (win32.normalize(aktuell.target).toLowerCase() !== win32.normalize(programm).toLowerCase()) continue
    if (aktuell.appUserModelId && aktuell.appUserModelId !== kennung) continue
    if (aktuell.icon === icon && aktuell.appUserModelId === kennung &&
        aktuell.toastActivatorClsid?.toUpperCase() === mitteilungsId) continue
    if (!shell.writeShortcutLink(ort, 'update', {
      icon, iconIndex: 0, appUserModelId: kennung, toastActivatorClsid: mitteilungsId
    })) throw new Error('Das Symbol der Verknüpfung konnte nicht gespeichert werden.')
  }
}

function beschreibung(zahl) {
  return zahl ? zahl === 1 ? 'Eine ungelesene Nachricht' : zahl + ' ungelesene Nachrichten' : ''
}

function fenstersymbol(fenster, appId) {
  let aktuell, marke, beschriftung
  return {
    setzen(icon) {
      if (!appId) return fenster.setIcon(icon)
      if (icon === aktuell) return
      // Windows liest das Motiv beim Anlegen der Schaltfläche. Nur diesen Eintrag
      // erneuern, damit das Fenster sichtbar und die App-Kennung gleich bleibt.
      const erneuern = aktuell && fenster.isVisible() && !fenster.isMinimized()
      if (erneuern) fenster.setSkipTaskbar(true)
      try {
        fenster.setAppDetails({appId, appIconPath: icon, appIconIndex: 0,
          relaunchCommand: '"' + process.execPath + '"', relaunchDisplayName: 'Mitte'})
        fenster.setIcon(icon)
        aktuell = icon
      } finally {
        if (erneuern) {
          fenster.setSkipTaskbar(false)
          if (marke) fenster.setOverlayIcon(marke, beschriftung)
        }
      }
    },
    markieren(bild, text) {
      marke = bild
      beschriftung = text
      fenster.setOverlayIcon(bild, text)
    }
  }
}

function taskleiste(fenster, zeigen, melden) {
  const {app, Menu, Tray, nativeImage, shell} = require('electron')
  const ort = symbole()
  const bild = nummer => join(ort, nummer + '.ico')
  const anzeige = fenstersymbol(fenster, app.isPackaged ? kennung : null)
  let fach
  try {
    fach = new Tray(bild('6'))
    fach.setToolTip('Mitte')
    fach.on('click', zeigen)
    fach.setContextMenu(Menu.buildFromTemplate([
      {label: 'Mitte öffnen', click: zeigen},
      {type: 'separator'},
      {label: 'Mitte beenden', click: () => app.quit()}
    ]))
  } catch {
    // Ohne Infobereich darf kein unsichtbares Fenster zurückbleiben.
    fach?.destroy()
    fach = undefined
  }
  app.once('will-quit', () => fach?.destroy())
  return {
    imHintergrund: !!fach,
    vorschau(nummer) {
      try {
        anzeige.setzen(bild(nummer))
      } catch {
        melden('Windows konnte die Symbolvorschau nicht aktualisieren.')
      }
      fach?.setImage(bild(nummer))
    },
    dauerhaft(nummer, zuruecksetzen = false) {
      if (!app.isPackaged) return
      const icon = bild(nummer)
      try {
        anzeige.setzen(icon)
        verknuepfungen(shell, [
          join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Mitte.lnk'),
          join(app.getPath('desktop'), 'Mitte.lnk')
        ], process.execPath, icon)
      } catch (fehler) {
        if (zuruecksetzen) throw fehler
        melden('Windows konnte das App-Symbol nicht überall aktualisieren.')
      }
    },
    zaehlen(zahl) {
      const text = beschreibung(zahl)
      const marke = zahl ? nativeImage.createFromPath(join(ort, 'neu-' + Math.min(10, zahl) + '.png')) : null
      anzeige.markieren(marke, text)
      fach?.setToolTip(text ? 'Mitte · ' + text : 'Mitte')
    }
  }
}

function updatedienst() {
  const {NsisUpdater, Provider} = require('electron-updater')
  const {windowsUpdates, pruefschluessel} = require('./package.json')
  const dienst = new NsisUpdater()
  if (windowsUpdates === 'beta') {
    return require('./windows-beta.cjs').betadienst(dienst, Provider, process.arch, pruefschluessel)
  }
  dienst.autoInstallOnAppQuit = false
  dienst.disableWebInstaller = true
  // Öffentliche Dateinamen und technische Versionsnummern sind verschieden.
  // Der Dienst kann daraus keinen verlässlichen Pfad zum vorherigen Paket ableiten.
  dienst.disableDifferentialDownload = true
  return dienst
}

module.exports = {registrieren, altTaste, passkeyAuswahl, updatedienst, kennung, mitteilungsId, symbole, startadresse, verknuepfungen, beschreibung, fenstersymbol, taskleiste}
