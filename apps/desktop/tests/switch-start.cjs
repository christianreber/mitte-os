// Shipped only in the two separate, locally signed check apps.
const {app, autoUpdater, BrowserWindow, session} = require('electron')
const {appendFileSync, mkdirSync, writeFileSync, readFileSync} = require('node:fs')
const {join} = require('node:path')
const {pruefung: check} = require('../package.json')
// As in the interface tests, keep the test session separate from the personal
// keychain.
app.commandLine.appendSwitch('use-mock-keychain')
const note = text => appendFileSync(join(check.ordner, 'verlauf'), text + '\n')
// Check the profile switch without accessing the installed app.
const before = join(check.ordner, 'MITTE OS')
const afterwards = join(check.ordner, 'Mitte')
mkdirSync(before, {recursive: true})
mkdirSync(afterwards, {recursive: true})
app.setPath('appData', check.ordner)
app.setPath('userData', afterwards)
app.setPath('sessionData', afterwards)
note('Start ' + app.getVersion())
const file = join(before, 'einstellungen.json')
const testPage = 'https://test.invalid/'
const partition = () => session.fromPartition('persist:mitte-os')
if (app.getVersion() === check.zielversion) {
  // Block all network requests of the workspace even before the main
  // process.
  app.whenReady().then(() => {
    partition().webRequest.onBeforeRequest({urls: ['https://*/*']}, async (request, reply) => {
      reply({cancel: true})
      if (request.resourceType !== 'mainFrame') return
      const {symbol: icon, hinweise: notices, installation} = JSON.parse(readFileSync(file, 'utf8'))
      const [cookie] = await partition().cookies.get({url: testPage, name: 'sitzung'})
      if (icon === '2' && notices === false && installation?.version === app.getVersion() &&
          cookie?.value === 'test' && request.url === 'https://mitte.de/os/') {
        note('Profil übernommen')
      } else note('Fehler beim Übernehmen von Einstellungen oder Sitzung')
      app.quit()
    })
  })
  require('../main.cjs')
  setTimeout(() => { note('Fehler beim Öffnen des Arbeitsbereichs'); app.exit(1) }, 10000).unref()
} else {
  const fix = autoUpdater.setFeedURL.bind(autoUpdater)
  autoUpdater.setFeedURL = options => fix({...options, url: check.ort + '/version.json'})
  autoUpdater.on('error', e => { note('Fehler ' + e.message); app.exit(1) })
  // The native library reports several phases of quitting. Count the call itself.
  const install = autoUpdater.quitAndInstall.bind(autoUpdater)
  autoUpdater.quitAndInstall = () => {
    note('Neustart')
    install()
  }
  autoUpdater.on('update-downloaded', () => note('Geladen'))
  writeFileSync(file, JSON.stringify({hinweise: false}))
  require('../main.cjs')
  if (app.getPath('userData') !== before || app.getPath('sessionData') !== before) {
    note('Fehler beim Übernehmen des bisherigen Profils')
    app.exit(1)
  }
  // State of a previous app without an installation ID, with its own test
  // session.
  const prepared = app.whenReady().then(async () => {
    writeFileSync(file, JSON.stringify({symbol: '2', hinweise: false}))
    await partition().cookies.set({url: testPage, name: 'sitzung', value: 'test',
      expirationDate: Date.now() / 1000 + 300, secure: true, httpOnly: true})
  })
  const timer = setInterval(async () => {
    await prepared
    const view = BrowserWindow.getAllWindows()[0]
    if (!view || view.webContents.isLoading()) return
    const clicked = await view.webContents.executeJavaScript(`(() => {
      const button = document.querySelector('#neustart:not([hidden])')
      if (!button) return false
      button.click()
      return true
    })()`, true)
    if (clicked) { clearInterval(timer); note('Klick') }
  }, 200)
  setTimeout(() => { note('Fehler Zeitüberschreitung'); app.exit(1) }, 80000).unref()
}
