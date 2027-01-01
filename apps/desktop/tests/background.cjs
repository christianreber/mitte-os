// Run without browser automation so that the system reports visibility itself.
const {app, BrowserWindow, webContents, Notification, ipcMain} = require('electron')
const {join} = require('node:path')
const {pfad: path} = require('./test-version.cjs')
const {setTimeout: wait} = require('node:timers/promises')
const assert = require('node:assert/strict')
const notices = []
let marker
if (process.platform === 'win32') {
  const set = BrowserWindow.prototype.setOverlayIcon
  BrowserWindow.prototype.setOverlayIcon = function(image, text) {
    marker = image && !image.isEmpty() ? text : ''
    return set.call(this, image, text)
  }
}
Notification.prototype.show = function () { notices.push(this.body) }
assert.match(process.env.MITTE_TEST_ORT, /^http:\/\/127\.0\.0\.1:\d+$/)
// Only after the first read state can the app distinguish new messages from the existing ones.
let inboxEmpty
ipcMain.on('nachrichten', (e, number, state) => {
  if (number === 0 && state?.konto && state.post?.length === 0) inboxEmpty = e.sender
})
// Released versions name their main file differently.
require(join(path, require(join(path, 'package.json')).main))

async function until(test, step) {
  for (let i = 0; i < 100; i++) {
    if (await test()) return
    await wait(100)
  }
  throw new Error('Zeitüberschreitung bei ' + step)
}

async function check() {
  let web
  await until(async () => {
    web = webContents.getAllWebContents().find(w => w.getURL().startsWith(process.env.MITTE_TEST_ORT + '/os/'))
    return web && await web.executeJavaScript('!!document.querySelector("#navigation .zahl.nachrichten")')
  }, 'Anmeldung')
  const view = BrowserWindow.getAllWindows()[0]
  view.show()
  await until(() => inboxEmpty === web, 'erstem leeren Posteingang')
  assert.deepEqual(notices, [])
  view.hide()
  await until(() => web.executeJavaScript('document.hidden'), 'ausgeblendetem Fenster')
  process.send('verdeckt')
  await until(() => process.platform === 'win32' ? marker === 'Eine ungelesene Nachricht' :
    app.dock.getBadge() === '1', 'Hintergrundabgleich')
  assert.deepEqual(notices, ['Eine neue Nachricht'])
  app.emit('activate')
  await until(() => web.executeJavaScript('!document.hidden && document.querySelector("#navigation .zahl.nachrichten")?.textContent === "1"'), 'Rückkehr zur App')
  assert.deepEqual(notices, ['Eine neue Nachricht'], 'Keine doppelte Mitteilung beim Einblenden')
  console.log('Ausgeblendetes Fenster, Zähler und vertrauliche Mitteilung geprüft.')
  app.quit()
}

app.whenReady().then(check).catch(error => { console.error(error); app.exit(1) })
