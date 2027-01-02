const assert = require('node:assert/strict')
const test = require('node:test')
const {EventEmitter} = require('node:events')
const {mkdtempSync, writeFileSync, existsSync, mkdirSync, rmSync} = require('node:fs')
const {join} = require('node:path')
const {tmpdir} = require('node:os')
const {zuruecksetzen: reset} = require('../profile.cjs')
const {registrieren: register, oldButton, passkeySelection, startAddress, links: linksValue, kennung: identifier, mitteilungsId: noticeId, beschreibung: description, windowIcon} = require('../windows.cjs')
const {aktualisierung: update} = require('../update.cjs')

test('The Windows taskbar separates Electron test windows from the installed app', () => {
  function registration(isPackaged) {
    const values = {}
    register({
      isPackaged,
      setAppUserModelId(id) { values.kennung = id },
      setToastActivatorCLSID(id) { values.mitteilungsId = id }
    })
    return values
  }
  assert.deepEqual(registration(true), {kennung: identifier, mitteilungsId: noticeId})
  const development = registration(false)
  assert.ok(development.kennung)
  assert.notEqual(development.kennung, identifier)
  assert.equal(development.mitteilungsId, undefined)
})

test('The taskbar shows the preview and, after canceling, the previous icon including messages', () => {
  const steps = []
  let visible = false
  const display = windowIcon({
    isVisible: () => visible, isMinimized: () => false,
    setSkipTaskbar: value => steps.push(value),
    setAppDetails({appId, appIconPath, appIconIndex}) {
      assert.equal(appId, 'mitte.test')
      assert.equal(appIconIndex, 0)
      steps.push('Leiste ' + appIconPath)
    },
    setIcon: path => steps.push('Fenster ' + path),
    setOverlayIcon: (image, text) => steps.push([image, text])
  }, 'mitte.test')
  display.setzen('6.ico')
  assert.deepEqual(steps.splice(0), ['Leiste 6.ico', 'Fenster 6.ico'])
  visible = true
  display.markieren('neu.png', 'Eine Nachricht')
  for (const image of ['2.ico', '3.ico', '4.ico', '5.ico', '6.ico']) {
    steps.length = 0
    display.setzen(image)
    display.setzen(image)
    assert.deepEqual(steps, [true, 'Leiste ' + image, 'Fenster ' + image, false, ['neu.png', 'Eine Nachricht']])
  }
  display.markieren(null, '')
  steps.length = 0
  display.setzen('2.ico')
  assert.deepEqual(steps, [true, 'Leiste 2.ico', 'Fenster 2.ico', false])
})

test('Even without permissions, the window stays in the taskbar and the preview can be repeated', () => {
  const steps = []
  let locked = false
  const view = {
    isVisible: () => true, isMinimized: () => false,
    setSkipTaskbar: value => steps.push(value),
    setAppDetails() { if (locked) throw new Error('Zugriff fehlt') },
    setIcon: image => steps.push(image)
  }
  const display = windowIcon(view, 'mitte.test')
  display.setzen('6.ico')
  locked = true
  assert.throws(() => display.setzen('3.ico'), /Zugriff fehlt/)
  locked = false
  display.setzen('3.ico')
  assert.deepEqual(steps, ['6.ico', true, false, true, '3.ico', false])
  locked = true
  windowIcon(view).setzen('4.ico')
  assert.equal(steps.at(-1), '4.ico')
})

test('Only Alt on its own opens the menu, only once even with key repeat', () => {
  const content = new EventEmitter()
  let count = 0, intercepted = 0
  oldButton(content, () => count++)
  const send = (type, code = 'AltLeft', extra = {}) => content.emit('before-input-event',
    {preventDefault() { intercepted++ }}, {type, code, ...extra})
  send('keyDown')
  send('keyDown', 'AltLeft', {isAutoRepeat: true})
  assert.equal(count, 0)
  send('keyUp')
  send('keyDown')
  send('keyDown', 'ArrowLeft')
  send('keyUp')
  send('keyDown', 'AltRight')
  send('keyUp', 'AltRight')
  send('keyDown')
  content.emit('blur')
  send('keyUp')
  assert.equal(count, 1)
  assert.equal(intercepted, 1)
})

test('Windows takes a confirmed passkey and lets the user choose among several accounts', async () => {
  const web = {mainFrame: {url: 'https://mitte.de/anmelden'}, isDestroyed: () => false}
  const details = {frame: web.mainFrame, relyingPartyId: 'mitte.de',
    accounts: [{credentialId: 'eins', name: 'mila@example.org'}]}
  let calls = 0
  const choose = async options => {
    calls++
    assert.deepEqual(options.buttons, ['mila@example.org', 'Leo', 'Abbrechen'])
    assert.equal(options.cancelId, 2)
    return {response: 1}
  }
  const selection = (data, dialog = choose) => passkeySelection(web, 'https://mitte.de', data, dialog)
  assert.equal(await selection(details), 'eins')
  assert.equal(await selection({...details, accounts: []}), undefined)
  details.accounts.push({credentialId: 'zwei', displayName: 'Leo'})
  assert.equal(await selection({...details, relyingPartyId: 'example.org'}), undefined)
  assert.equal(await selection({...details, frame: null}), undefined)
  assert.equal(await selection({...details, frame: {...web.mainFrame}}), undefined)
  assert.equal(calls, 0)
  assert.equal(await selection(details), 'zwei')
  assert.equal(await selection(details, async () => ({response: 2})), undefined)
  assert.equal(await selection(details, async () => {
    web.mainFrame = {url: 'https://mitte.de/os/'}
    return {response: 0}
  }), undefined)
})

test('Windows accepts only internal direct links on cold start and from a second instance', () => {
  const base = 'https://mitte.de'
  const exe = 'C:\\Programme\\Mitte.exe'
  const target = 'mitte://os/frage/abc?kommentar=2#antwort'
  for (const values of [[exe, '--', target], [exe, target, '--original-process-start-time=1']]) {
    assert.equal(startAddress(values, base), base + '/os/frage/abc?kommentar=2#antwort')
  }
  for (const url of ['--url=' + target, 'https://mitte.de/os/', 'mitte://os/%2f..', 'mitte://os@fremd.de/',
    'mitte://os//fremd', 'mitte://os/' + 'a'.repeat(4096)]) {
    assert.equal(startAddress([exe, '--', url], base), undefined)
  }
  assert.equal(startAddress([target], base), undefined)
  assert.equal(startAddress([exe, '--', 'mitte://web/os/frage/abc?kommentar=3'], base), base + '/os/frage/abc?kommentar=3')
  assert.equal(startAddress([exe, '--', 'mitte://web/os/verbindungen'], base), undefined)
})

test('Only mitte.de is registered in the Windows link package', () => {
  const {manifest} = require('../windows-weblinks.cjs')
  const xml = manifest('CN=A & B, O="Test"')
  assert.ok(xml.includes('Publisher="CN=A &amp; B, O=&quot;Test&quot;"'))
  assert.ok(xml.includes('Category="windows.appUriHandler"'))
  assert.deepEqual(xml.match(/<uap3:Host [^>]+>/g), ['<uap3:Host Name="mitte.de"/>'])
  assert.throws(() => manifest(''))
})

test('Only own existing Windows shortcuts adopt the selection, even on restart', () => {
  const program = 'C:\\Apps\\Mitte.exe'
  const links = {
    Desktop: {target: program.toLowerCase(), args: '--test'},
    Start: {target: program, appUserModelId: identifier},
    Fremd: {target: 'C:\\Andere\\Mitte.exe'},
    Profil: {target: program, appUserModelId: 'anderes.programm'}
  }
  let changes = 0
  const shell = {
    readShortcutLink: place => links[place],
    writeShortcutLink(place, operation, details) {
      assert.equal(operation, 'update')
      changes++
      Object.assign(links[place], details)
      return true
    }
  }
  const save = image => linksValue(shell, [...Object.keys(links), 'Gelöscht'], program, image, place => place in links)
  save('3.ico')
  save('3.ico')
  assert.equal(changes, 2)
  assert.equal(links.Desktop.icon, '3.ico')
  assert.equal(links.Desktop.args, '--test')
  assert.equal(links.Start.toastActivatorClsid, noticeId)
  assert.equal(links.Fremd.icon, undefined)
  assert.equal(links.Profil.icon, undefined)
  save('6.ico')
  assert.equal(links.Start.icon, '6.ico')
  shell.writeShortcutLink = () => false
  assert.throws(() => save('2.ico'), /Verknüpfung/)
})

test('The notification area states the exact count even with more than nine messages', () => {
  assert.equal(description(null), '')
  assert.equal(description(0), '')
  assert.equal(description(1), 'Eine ungelesene Nachricht')
  assert.equal(description(32), '32 ungelesene Nachrichten')
})

test('The Windows test version downloads no updates. Signed packages only install on click.', async () => {
  const service = new EventEmitter()
  let state, query = 0, restarts = 0
  service.checkForUpdates = () => { query++ }
  service.quitAndInstall = (...args) => {
    assert.deepEqual(args, [true, true])
    restarts++
  }
  const report = value => { state = value }
  update(service, report, false, true).pruefen(true)
  assert.equal(query, 0)
  assert.match(state.text, /Testversion/)
  const active = update(service, report, true, true)
  active.pruefen(true)
  active.pruefen(true)
  assert.equal(query, 1)
  service.emit('update-available')
  active.installieren()
  assert.equal(restarts, 0)
  service.emit('update-downloaded', {version: '0.2.2'})
  assert.equal(state.version, '0.2.2')
  active.installieren()
  active.installieren()
  assert.equal(restarts, 1)
})

test('An interrupted Windows update check can be repeated', async () => {
  const service = new EventEmitter()
  let query = 0, state
  service.checkForUpdates = async () => { query++; throw new Error('Offline') }
  const active = update(service, value => { state = value }, true, true)
  active.pruefen(true)
  await Promise.resolve()
  assert.match(state.text, /fehlgeschlagen/)
  active.pruefen(true)
  await Promise.resolve()
  assert.equal(query, 2)
})

test('Windows resets only its own profile and icon', async t => {
  const base = mkdtempSync(join(tmpdir(), 'mitte-profil-'))
  t.after(() => rmSync(base, {recursive: true, force: true}))
  const profile = join(base, 'Mitte')
  const foreign = join(base, 'MITTE OS')
  const files = ['einstellungen.json', 'einstellungen.json.neu', 'symbol-auswaehlen']
  for (const folder of [profile, foreign]) {
    mkdirSync(folder)
    for (const name of files) writeFileSync(join(folder, name), '')
  }
  const actions = []
  const session = {
    closeAllConnections: () => actions.push('trennen'), clearData: () => actions.push('daten'),
    clearAuthCache: () => actions.push('anmeldung'), clearCache: () => actions.push('cache'),
    cookies: {flushStore: () => actions.push('sichern')}
  }
  const defaultIcon = () => actions.push('symbol')
  await reset({sitzung: session, profil: profile, defaultIcon})
  assert.deepEqual(actions, ['trennen', 'daten', 'anmeldung', 'cache', 'sichern', 'symbol'])
  for (const name of files) {
    assert.ok(!existsSync(join(profile, name)))
    assert.ok(existsSync(join(foreign, name)))
  }
  await assert.rejects(reset({sitzung: session, profil: profile, defaultIcon() { throw new Error('Zugriff fehlt') }}),
    /Zugriff fehlt/)
})
