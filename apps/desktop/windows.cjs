const {join, win32} = require('node:path')
const {existsSync} = require('node:fs')
const {directLink, intern: internal} = require('./addresses.cjs')

const identifier = 'de.mitte.os'
const noticeId = '{7695C05D-A3DD-4CDC-82CE-F3667B670D62}'
const icons = () => process.resourcesPath && require('electron').app.isPackaged
  ? join(process.resourcesPath, 'symbole') : join(__dirname, 'ausgabe/windows/symbole')

function register(app) {
  // Windows chooses the taskbar icon via the Start menu shortcut for the ID.
  // Electron may create its own shortcut on the first notification.
  app.setAppUserModelId(app.isPackaged ? identifier : identifier + '.entwicklung')
  if (app.isPackaged) app.setToastActivatorCLSID(noticeId)
}

// Only open on release so that Alt+Arrow and AltGr remain available.
function oldButton(content, openEntry) {
  let single = false
  content.on('blur', () => { single = false })
  content.on('before-input-event', (event, button) => {
    if (button.code !== 'AltLeft' || button.control || button.meta || button.shift || button.isComposing) {
      single = false
      return
    }
    if (button.type === 'keyDown') {
      if (!button.isAutoRepeat) single = true
    } else if (button.type === 'keyUp' && single) {
      single = false
      event.preventDefault()
      openEntry()
    }
  })
}

// After device confirmation, Electron waits for the selection even with only one match.
async function passkeySelection(web, place, {frame, relyingPartyId, accounts}, dialog) {
  const current = () => frame && !web.isDestroyed() && frame === web.mainFrame && internal(frame.url, place)
  if (!current() || relyingPartyId !== new URL(place).hostname || !accounts.length) return
  if (accounts.length === 1) return accounts[0].credentialId

  const names = accounts.map((account, i) => account.name || account.displayName || 'Konto ' + (i + 1))
  const {response} = await dialog({
    title: 'Mitte', message: 'Mit welchem Konto möchtest du dich anmelden?',
    buttons: [...names, 'Abbrechen'], cancelId: names.length, defaultId: names.length
  })
  if (current()) return accounts[response]?.credentialId
}

function startAddress(args, place) {
  for (const value of args.slice(1)) {
    if (typeof value !== 'string' || value.length > 4096 || !/^mitte:\/\//i.test(value)) continue
    const address = directLink(value, place)
    if (address) return address
  }
}

// Only change existing shortcuts of this installation. Deleted shortcuts and
// same-named entries of other programs stay untouched.
function links(shell, places, program, icon, existing = existsSync) {
  for (const place of places) {
    if (!existing(place)) continue
    const current = shell.readShortcutLink(place)
    if (win32.normalize(current.target).toLowerCase() !== win32.normalize(program).toLowerCase()) continue
    if (current.appUserModelId && current.appUserModelId !== identifier) continue
    if (current.icon === icon && current.appUserModelId === identifier &&
        current.toastActivatorClsid?.toUpperCase() === noticeId) continue
    if (!shell.writeShortcutLink(place, 'update', {
      icon, iconIndex: 0, appUserModelId: identifier, toastActivatorClsid: noticeId
    })) throw new Error('Das Symbol der Verknüpfung konnte nicht gespeichert werden.')
  }
}

function description(number) {
  return number ? number === 1 ? 'Eine ungelesene Nachricht' : number + ' ungelesene Nachrichten' : ''
}

function windowIcon(view, appId) {
  let current, marker, label
  return {
    setzen(icon) {
      if (!appId) return view.setIcon(icon)
      if (icon === current) return
      // Windows reads the artwork when creating the button. Only refresh this
      // entry so that the window stays visible and the app ID stays the same.
      const renew = current && view.isVisible() && !view.isMinimized()
      if (renew) view.setSkipTaskbar(true)
      try {
        view.setAppDetails({appId, appIconPath: icon, appIconIndex: 0,
          relaunchCommand: '"' + process.execPath + '"', relaunchDisplayName: 'Mitte'})
        view.setIcon(icon)
        current = icon
      } finally {
        if (renew) {
          view.setSkipTaskbar(false)
          if (marker) view.setOverlayIcon(marker, label)
        }
      }
    },
    markieren(image, text) {
      marker = image
      label = text
      view.setOverlayIcon(image, text)
    }
  }
}

function taskbar(view, show, report) {
  const {app, Menu, Tray, nativeImage, shell} = require('electron')
  const place = icons()
  const image = number => join(place, number + '.ico')
  const display = windowIcon(view, app.isPackaged ? identifier : null)
  let compartment
  try {
    compartment = new Tray(image('6'))
    compartment.setToolTip('Mitte')
    compartment.on('click', show)
    compartment.setContextMenu(Menu.buildFromTemplate([
      {label: 'Mitte öffnen', click: show},
      {type: 'separator'},
      {label: 'Mitte beenden', click: () => app.quit()}
    ]))
  } catch {
    // Without a notification area, no invisible window may remain.
    compartment?.destroy()
    compartment = undefined
  }
  app.once('will-quit', () => compartment?.destroy())
  return {
    imHintergrund: !!compartment,
    vorschau(number) {
      try {
        display.setzen(image(number))
      } catch {
        report('Windows konnte die Symbolvorschau nicht aktualisieren.')
      }
      compartment?.setImage(image(number))
    },
    dauerhaft(number, reset = false) {
      if (!app.isPackaged) return
      const icon = image(number)
      try {
        display.setzen(icon)
        links(shell, [
          join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Mitte.lnk'),
          join(app.getPath('desktop'), 'Mitte.lnk')
        ], process.execPath, icon)
      } catch (error) {
        if (reset) throw error
        report('Windows konnte das App-Symbol nicht überall aktualisieren.')
      }
    },
    count(number) {
      const text = description(number)
      const marker = number ? nativeImage.createFromPath(join(place, 'neu-' + Math.min(10, number) + '.png')) : null
      display.markieren(marker, text)
      compartment?.setToolTip(text ? 'Mitte · ' + text : 'Mitte')
    }
  }
}

function updateService() {
  const {NsisUpdater, Provider} = require('electron-updater')
  const {windowsUpdates, pruefschluessel: checkKey} = require('./package.json')
  const service = new NsisUpdater()
  if (windowsUpdates === 'beta') {
    return require('./windows-beta.cjs').betaService(service, Provider, process.arch, checkKey)
  }
  service.autoInstallOnAppQuit = false
  service.disableWebInstaller = true
  // Public file names and technical version numbers differ. The service cannot
  // derive a reliable path to the previous package from them.
  service.disableDifferentialDownload = true
  return service
}

module.exports = {registrieren: register, oldButton, passkeySelection, updateService, kennung: identifier, mitteilungsId: noticeId, symbole: icons, startAddress, links, beschreibung: description, windowIcon, taskbar}
