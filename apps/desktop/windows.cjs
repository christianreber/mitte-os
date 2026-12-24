const {join, win32} = require('node:path')
const {existsSync} = require('node:fs')
const {direktlink} = require('./adressen.cjs')

const kennung = 'de.mitte.os'
const mitteilungsId = '{7695C05D-A3DD-4CDC-82CE-F3667B670D62}'
const symbole = () => process.resourcesPath && require('electron').app.isPackaged
  ? join(process.resourcesPath, 'symbole') : join(__dirname, 'ausgabe/windows/symbole')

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

function taskleiste(fenster, zeigen, melden) {
  const {app, Menu, Tray, nativeImage, shell} = require('electron')
  const ort = symbole()
  const bild = nummer => join(ort, nummer + '.ico')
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
      fenster.setIcon(bild(nummer))
      fach?.setImage(bild(nummer))
    },
    dauerhaft(nummer) {
      if (!app.isPackaged) return
      const icon = bild(nummer)
      fenster.setAppDetails({appId: kennung, appIconPath: icon,
        relaunchCommand: '"' + process.execPath + '"', relaunchDisplayName: 'Mitte'})
      try {
        verknuepfungen(shell, [
          join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Mitte.lnk'),
          join(app.getPath('desktop'), 'Mitte.lnk')
        ], process.execPath, icon)
      } catch {
        melden('Windows konnte das Symbol einer Verknüpfung nicht aktualisieren.')
      }
    },
    zaehlen(zahl) {
      const text = beschreibung(zahl)
      const marke = zahl ? nativeImage.createFromPath(join(ort, 'neu-' + Math.min(10, zahl) + '.png')) : null
      fenster.setOverlayIcon(marke, text)
      fach?.setToolTip(text ? 'Mitte · ' + text : 'Mitte')
    }
  }
}

// Nur signierte Fassungen enthalten die Build-Konfiguration für den Updatekanal.
function updatedienst() {
  const {NsisUpdater} = require('electron-updater')
  const dienst = new NsisUpdater()
  dienst.autoInstallOnAppQuit = false
  dienst.disableWebInstaller = true
  return dienst
}

module.exports = {updatedienst, kennung, mitteilungsId, symbole, startadresse, verknuepfungen, beschreibung, taskleiste}
