// Ohne Browserautomatisierung laufen lassen, damit das System die Sichtbarkeit selbst meldet.
const {app, BrowserWindow, webContents, Notification, ipcMain} = require('electron')
const {join} = require('node:path')
const {pfad} = require('./testversion.cjs')
const {setTimeout: warten} = require('node:timers/promises')
const assert = require('node:assert/strict')
const hinweise = []
let marke
if (process.platform === 'win32') {
  const setzen = BrowserWindow.prototype.setOverlayIcon
  BrowserWindow.prototype.setOverlayIcon = function(bild, text) {
    marke = bild && !bild.isEmpty() ? text : ''
    return setzen.call(this, bild, text)
  }
}
Notification.prototype.show = function () { hinweise.push(this.body) }
assert.match(process.env.MITTE_TEST_ORT, /^http:\/\/127\.0\.0\.1:\d+$/)
// Erst nach dem ersten Lesestand kann die App neue Nachrichten vom bisherigen Bestand unterscheiden.
let eingangLeer
ipcMain.on('nachrichten', (e, zahl, stand) => {
  if (zahl === 0 && stand?.konto && stand.post?.length === 0) eingangLeer = e.sender
})
require(join(pfad, 'hauptprozess.cjs'))

async function bis(test, schritt) {
  for (let i = 0; i < 100; i++) {
    if (await test()) return
    await warten(100)
  }
  throw new Error('Zeitüberschreitung bei ' + schritt)
}

async function pruefen() {
  let web
  await bis(async () => {
    web = webContents.getAllWebContents().find(w => w.getURL().startsWith(process.env.MITTE_TEST_ORT + '/os/'))
    return web && await web.executeJavaScript('!!document.querySelector("#navigation .zahl.nachrichten")')
  }, 'Anmeldung')
  const fenster = BrowserWindow.getAllWindows()[0]
  fenster.show()
  await bis(() => eingangLeer === web, 'erstem leeren Posteingang')
  fenster.hide()
  await bis(() => web.executeJavaScript('document.hidden'), 'ausgeblendetem Fenster')
  process.send('verdeckt')
  await bis(() => process.platform === 'win32' ? marke === 'Eine ungelesene Nachricht' :
    app.dock.getBadge() === '1', 'Hintergrundabgleich')
  assert.deepEqual(hinweise, ['Eine neue Nachricht'])
  app.emit('activate')
  await bis(() => web.executeJavaScript('!document.hidden && document.querySelector("#navigation .zahl.nachrichten")?.textContent === "1"'), 'Rückkehr zur App')
  assert.deepEqual(hinweise, ['Eine neue Nachricht'], 'Keine doppelte Mitteilung beim Einblenden')
  console.log('Ausgeblendetes Fenster, Zähler und vertrauliche Mitteilung geprüft.')
  app.quit()
}

app.whenReady().then(pruefen).catch(fehler => { console.error(fehler); app.exit(1) })
