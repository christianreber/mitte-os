const test = require('node:test')
const assert = require('node:assert/strict')
const {EventEmitter} = require('node:events')
const {aktualisierung: update, kanal: channel, directory} = require('../update.cjs')
const {ursprung: origin, intern: internal, directLink, extern, arbeitsbereich: workspace, videoRoom} = require('../addresses.cjs')
const {posteingang: inbox, hinweisBetreff: webSubject, newNotices: webNewNotices, noticeStatusMessage: webNoticeStatusMessage} = require('../../web/read-state.js')
const {hinweisBetreff: noticeSubject, newMessages, newNotices, messageStatusMessage, noticeStatusMessage} = require('../messages.cjs')
const {centered} = require('../window-size.cjs')
const {seitensuche: pageSearch, position: searchPosition} = require('../search.cjs')
const place = 'https://mitte.de'

test('The installed app ignores differing test services', () => {
  assert.equal(origin(true, 'http://127.0.0.1:1234'), place)
  assert.equal(origin(false, 'http://127.0.0.1:4321'), 'http://127.0.0.1:4321')
  assert.equal(origin(true, 'http://localhost:4321'), place)
  assert.equal(origin(false, 'http://localhost:4321'), 'http://localhost:4321')
  assert.throws(() => origin(false, 'http://localhost.example.org:4321'))
  assert.throws(() => origin(false, 'https://staging.mitte.de'))
  assert.throws(() => origin(false, 'http://127.0.0.1:80@fremd.de'))
})

test('Camera, microphone, and screen are only available on the MITTE room page', () => {
  const room = place + '/os/konferenz/00000000-0000-4000-8000-000000000001'
  assert.ok(videoRoom(room, place))
  assert.ok(videoRoom(room + '#direkt', place))
  for (const url of [place + '/os/', place + '/os/konferenz/', place + '/os/konferenz/1', room + '/', room + '?weiter=1', room + '/../../aufgaben',
    place + '/os/conference.html', room.replace('mitte.de', 'staging.mitte.de'), room.replace('mitte.de', 'mitte.de.example.org'),
    room.replace('https:', 'http:'), room.replace('//', '//a@'), 'about:blank', '']) assert.equal(videoRoom(url, place), false, url)
})

test('Privileges are bound to the MITTE address and the workspace', () => {
  assert.ok(internal(place + '/anmelden', place))
  assert.ok(!workspace(place + '/anmelden', place))
  assert.ok(workspace(place + '/os/aufgaben', place))
  for (const url of ['http://mitte.de/os/', 'https://mitte.de.example.org/os/', 'https://a@mitte.de/os/',
    'https://mitte.de:1234/os/', 'blob:https://mitte.de/os/', 'file:///os/', 'data:text/html,test', '']) {
    assert.equal(internal(url, place), false)
  }
  assert.ok(extern('https://example.org/'))
  assert.ok(extern('mailto:hallo@example.org'))
  for (const url of ['javascript:1', 'file:///tmp/test', 'mitte://os/', 'smb://test', 'https://a@b.de/']) {
    assert.equal(extern(url), false)
  }
})

test('Direct links stay within the own workspace', () => {
  assert.equal(directLink('mitte://os/frage/abc?kommentar=2#antwort', place), place + '/os/frage/abc?kommentar=2#antwort')
  for (const url of ['mitte://os@fremd.de', 'mitte://os//fremd.de', 'mitte://os/%2f..',
    'mitte://os/ab%5Ccd', 'file:///os', 'https://mitte.de/os', 'mitte://os:4321/']) {
    assert.equal(directLink(url, place), undefined)
  }
})

test('External web links only lead to content and keep the jump to the comment', () => {
  const {browserTarget} = require('../web-targets.mjs')
  const local = 'http://127.0.0.1:4343'
  const id = '04abcde0-1234-41bc-beef-001122334456'
  const room = place + '/os/konferenz/' + id
  assert.equal(browserTarget(room + '?token=privat#browser'), place + '/os/im-browser/konferenz/' + id)
  assert.equal(directLink(browserTarget(room), place), undefined)
  assert.equal(browserTarget('https://example.org/'), 'https://example.org/')
  for (const base of ['https://mitte.de', 'mitte://web']) {
    for (const path of ['/os/termine/' + id, '/os/konferenz/' + id, '/os/frage/' + id + '?kommentar=2',
      '/os/aufgabe/' + id, '/os/wissen/' + id + '/kommentare?kommentar=8', '/os/nachrichten?nachricht=' + id,
      '/os/mitglieder/12', '/os/wissen/' + id + '/historie', '/os/wissen/' + id + '/v2']) {
      assert.equal(directLink(base + path, local), local + path)
    }
    assert.equal(directLink(base + '/os/frage/a?token=beispiel&kommentar=4#privat', place), place + '/os/frage/a?kommentar=4')
    assert.equal(directLink(base + '/os/konferenz/' + id + '?token=test#browser', place), place + '/os/konferenz/' + id)
    for (const route of ['/', '/anmelden', '/os/download/mac', '/os/verbinden/test', '/os/im-browser/konferenz/' + id,
      '/os/mitglieder/bewerbungen', '/os/mitglieder/bewerbungen/12', '/os/wissen/a/v0', '/os/wissen/a/bearbeiten',
      '/os/konferenz/neu', '/os/frage/a%2fb', '/os/frage/a%5cb', '/os/frage/%2e%2e/aufgaben', '/os/frage/a/../b',
      '/os/frage/x\\y', '/os/frage/a\n', '/os/konto', '/os/mcp', '/os/aufgabe/' + 'a'.repeat(4096)]) {
      assert.equal(directLink(base + route, place), undefined, route)
    }
  }
  for (const address of ['http://mitte.de','https://staging.mitte.de','https://x@mitte.de','https://mitte.de.example.org',
    'https://mitte.de:1234','https://mitte.de@fremd.de','file://mitte.de','https://MITTE.de.evil']) {
    assert.equal(directLink(address + '/os/frage/a', place), undefined)
  }
})

for (const windows of [false, true]) {
  const system = windows ? 'Windows' : 'macOS'
  test(system + ' checks for updates again after 120 minutes', t => {
    let now = Date.now(), query = 0
    t.mock.method(Date, 'now', () => now)
    const service = new EventEmitter()
    service.setFeedURL = () => {}
    service.checkForUpdates = () => { query++ }
    const updates = update(service, () => {}, true, windows)
    updates.pruefen()
    assert.equal(query, 1)
    service.emit('update-not-available')

    now += 120 * 60 * 1000 - 1
    updates.pruefen()
    assert.equal(query, 1)
    now++
    updates.pruefen()
    assert.equal(query, 2)
    service.emit('update-not-available')

    updates.pruefen(true)
    assert.equal(query, 3)
    service.emit('update-not-available')
  })

  test(system + ' checks immediately and silently on wake, even before the 120 minutes are up', t => {
    let now = Date.now(), query = 0, status
    t.mock.method(Date, 'now', () => now)
    const service = new EventEmitter()
    service.setFeedURL = () => {}
    service.checkForUpdates = () => { query++ }
    const updates = update(service, value => { status = value }, true, windows)
    updates.pruefen()
    service.emit('update-not-available')
    now += 5 * 60 * 1000
    updates.wakeUp()
    assert.equal(query, 2)
    assert.equal(status.text, '')
    service.emit('error', new Error('Offline'))
    assert.equal(status.text, '')
    now += 1000
    updates.wakeUp()
    updates.pruefen()
    assert.equal(query, 2)
    // After a long sleep, the timer and wake-up can coincide.
    now += 5 * 60 * 60 * 1000
    updates.pruefen()
    service.emit('update-not-available')
    updates.wakeUp()
    assert.equal(query, 3)
    now += 30 * 1000
    updates.wakeUp()
    assert.equal(query, 4)
    now += 30 * 1000
    updates.wakeUp()
    assert.equal(query, 4)
    for (const event of ['update-available', 'update-downloaded']) {
      now += 60 * 1000
      service.emit(event, {version: '0.2.6'}, '', '0.2.6')
      updates.wakeUp()
      assert.equal(query, 4)
    }
    assert.equal(updates.bereit, true)
    assert.equal(status.version, '0.2.6')
  })
}

test('A single restart is only possible after the download is complete', () => {
  const service = new EventEmitter()
  let checks = 0, restarts = 0, status
  service.setFeedURL = ({url, serverType}) => {
    assert.equal(serverType, 'json')
    assert.ok(url.endsWith('/mac-aktuell/' + channel(process.arch)))
  }
  service.checkForUpdates = () => { checks++ }
  service.quitAndInstall = () => { restarts++ }
  const updates = update(service, value => { status = value }, true)
  updates.pruefen()
  updates.pruefen(true)
  assert.equal(checks, 1)
  service.emit('update-available')
  updates.installieren()
  assert.equal(restarts, 0)
  assert.equal(status.bereit, false)
  service.emit('update-downloaded', {}, '', '0.2.1')
  assert.equal(status.version, '0.2.1')
  assert.equal(status.bereit, true)
  updates.pruefen(true)
  assert.equal(checks, 1)
  updates.installieren()
  updates.installieren()
  assert.equal(restarts, 1)
})

test('Network errors stay silent in the background. A manual check can try again.', () => {
  const service = new EventEmitter()
  let status, attempts = 0
  service.setFeedURL = () => {}
  service.checkForUpdates = () => { attempts++ }
  const updates = update(service, value => { status = value }, true)
  updates.pruefen()
  service.emit('error', new Error('Offline'))
  assert.equal(status.text, '')
  updates.pruefen()
  assert.equal(attempts, 1)
  updates.pruefen(true)
  assert.equal(attempts, 2)
  service.emit('error', new Error('Offline'))
  assert.match(status.text, /fehlgeschlagen/)
  assert.equal(updates.bereit, false)
  updates.pruefen(true)
  service.emit('update-not-available')
  assert.match(status.text, /aktuell/)
})

test('Both processor types get separate update files with checksum and size', () => {
  for (const architecture of ['arm64', 'x64']) {
    const data = directory('0.2.1', architecture, 'a'.repeat(64), 1000)
    const {version, updateTo} = data.releases[0]
    assert.equal(version, data.currentRelease)
    assert.equal(updateTo.version, version)
    assert.equal(updateTo.sha256, 'a'.repeat(64))
    assert.equal(updateTo.size, 1000)
    assert.ok(updateTo.url.endsWith('/mac-v0.2.1/Mitte-0.2.1-' + architecture + '.zip'))
  }
  const correction = directory('0.2.1', 'arm64', 'a'.repeat(64), 1000, '0.2.0.1')
  assert.equal(correction.currentRelease, '0.2.1')
  const {updateTo} = correction.releases[0]
  assert.equal(updateTo.name, '0.2.0.1')
  assert.ok(updateTo.url.endsWith('/mac-v0.2.0.1/Mitte-0.2.0.1-arm64.zip'))
  assert.throws(() => directory('0.2.1', 'arm64', 'a'.repeat(64), 1000, '../'))
  assert.throws(() => channel('ia32'))
  assert.throws(() => directory('../', 'arm64'))
})

test('The counter distinguishes own, others\', read, and unread messages and groups', () => {
  const profile = {name: 'Mila', persoenlich: {gruppen: {a: 1}}}
  const data = {nachrichten: [
    {von: 'Mila', an: 'Kai', gelesen: []},
    {von: 'Kai', an: 'Mila', gelesen: ['Mila']},
    {von: 'Kai', an: 'Mila', gelesen: []},
    {von: 'Kai', an: 'Leo', gelesen: []},
    {id: 'a', von: 'Mila', an: ['Kai', 'Lea']},
    {id: 'b', von: 'Lea', an: ['Kai', 'Mila']},
    {id: 'c', von: 'Kai', an: ['Mila', 'Lea']},
    {id: 'd', von: 'Lea', an: ['Leo', 'Mila']}
  ]}
  const {post: mails} = inbox(profile, data.nachrichten, ['Mila', 'Kai', 'Lea', 'Leo'], 1)
  assert.deepEqual(mails.map(m => m.ziel), [
    'nachrichten/mitglied-Kai', 'nachrichten/gruppe-a', 'nachrichten/gruppe-d'
  ])
})

test('Windows are placed in the center of the work area, even with a side Dock and left of the main display', () => {
  const space = {x: 0, y: 45, width: 1512, height: 881}
  assert.deepEqual(centered(space), {x: 212, y: 107, width: 1089, height: 758})
  assert.deepEqual(centered(space, true), {x: 346, y: 209, width: 820, height: 554})
  assert.deepEqual(centered({x: -2000, y: -60, width: 2000, height: 1000}),
    {x: -1720, y: 10, width: 1440, height: 860})
  const small = {x: 52, y: 30, width: 680, height: 450}
  assert.deepEqual(centered(small), small)
  assert.deepEqual(centered(small, true), small)
})

test('A window that starts hidden sends the initial read state exactly once when shown', () => {
  const {readFileSync} = require('node:fs')
  const {runInNewContext} = require('node:vm')
  const window = new EventTarget()
  const navigation = {querySelector: () => ({hidden: true})}
  const document = Object.assign(new EventTarget(), {
    hidden: true, title: 'Mitte', body: {dataset: {}}, documentElement: {dataset: {}},
    getElementById: () => navigation, querySelectorAll: () => [], querySelector: () => null
  })
  // Navigation is already complete. No further DOM mutation triggers a sync.
  const state = {konto: 1, post: []}
  const reports = []
  const ipcRenderer = {on() {}, send(channel, ...args) { if (channel === 'nachrichten') reports.push(args) }}
  const contextBridge = {executeInMainWorld: () => state}
  runInNewContext(readFileSync(require.resolve('../workspace.cjs'), 'utf8'), {
    window, document, MutationObserver: class { observe() {} },
    process: {isMainFrame: true}, location: {pathname: '/os/'}, require: () => ({ipcRenderer, contextBridge})
  })
  window.dispatchEvent(new Event('DOMContentLoaded'))
  assert.deepEqual(reports, [])
  for (const hidden of [false, true, false, true, false]) {
    document.hidden = hidden
    document.dispatchEvent(new Event('visibilitychange'))
    assert.deepEqual(reports, [[0, state]])
  }
})

test('The preview shell receives new IDs, call changes and notification navigation without a classic sidebar', () => {
  const {readFileSync} = require('node:fs')
  const {runInNewContext} = require('node:vm')
  const window = Object.assign(new EventTarget(), {navigator: {userAgent: 'Electron/40 MitteExpo/1'}})
  const document = Object.assign(new EventTarget(), {
    body: {dataset: {}}, documentElement: {dataset: {}},
    getElementById: () => null, querySelector: () => null
  })
  const reports = [], handlers = {}, changes = []
  const ipcRenderer = {on(key, fn) { handlers[key] = fn }, send(...args) { reports.push(args) }}
  const contextBridge = {executeInMainWorld: ({func, args}) => func(...(args ?? []))}
  const state = {konto: 2, post: [{id: 'first', ziel: 'nachrichten/mitglied-Alex'}], hinweise: []}
  const opened = []
  window.mitteDesktop = {state, open: (...args) => opened.push(args)}
  runInNewContext(readFileSync(require.resolve('../workspace.cjs'), 'utf8'), {
    window, document, MutationObserver: class { constructor(fn) { changes.push(fn) } observe() {} },
    process: {isMainFrame: true}, location: {pathname: '/os/home'}, require: () => ({ipcRenderer, contextBridge})
  })
  window.dispatchEvent(new Event('DOMContentLoaded'))
  window.dispatchEvent(new Event('mitte-read'))
  assert.deepEqual(reports, [['nachrichten', 1, state]])
  window.mitteDesktop.state = {...state, post: [{...state.post[0], id: 'next'}]}
  window.dispatchEvent(new Event('mitte-read'))
  assert.equal(reports[1][2].post[0].id, 'next')
  document.body.dataset.anruf = 'call'
  changes[0]()
  delete document.body.dataset.anruf
  changes[0]()
  assert.deepEqual(reports.slice(2), [['anruf', true], ['anruf', false]])
  handlers['mitteilung-oeffnen']({}, 'nachrichten', 2)
  assert.deepEqual(opened, [['nachrichten', 2]])
})

test('Notifications detect new IDs at the same count and stay silent after the app is shown', () => {
  const sync = newMessages()
  const a = {ziel: 'nachrichten/mitglied-Léo', id: 'a'}
  const b = {ziel: 'nachrichten/gruppe-1', id: 'b'}
  assert.deepEqual(sync({konto: 1, post: [a]}, true), [])
  assert.deepEqual(sync({konto: 1, post: [b]}, true), [b])
  assert.deepEqual(sync({konto: 1, post: [b]}, false), [])
  assert.deepEqual(sync({konto: 1, post: [a, b]}, true), [])
  assert.deepEqual(sync({konto: 2, post: [a]}, false), [])
  sync(null)
  assert.deepEqual(sync({konto: 2, post: [b]}, true), [])
})

test('An open conversation stays silent only while being actively read', () => {
  const sync = newMessages()
  const state = id => ({konto: 1, post: [], offen: {ziel: 'nachrichten/mitglied-Leo', id}})
  assert.deepEqual(sync(state('a'), true), [])
  assert.deepEqual(sync(state('b'), true), [])
  assert.deepEqual(sync(state('c'), false), [state('c').offen])
  assert.deepEqual(sync(state('c'), true), [])
})

test('Page find separates requests, jumps forward and back, and cleans up on close', () => {
  const web = new EventEmitter()
  const calls = [], states = []
  let nextId = 1, focus = 0
  web.findInPage = (text, options) => {
    const id = nextId++
    calls.push(['suchen', id, text, options])
    return id
  }
  web.stopFindInPage = action => calls.push(['stoppen', action])
  web.focus = () => { focus++ }
  const search = pageSearch(web, value => states.push(value))

  search.suchen('ignoriert')
  assert.deepEqual(calls, [])
  search.oeffnen()
  assert.equal(search.offen(), true)
  assert.deepEqual(states.at(-1), {offen: true, begriff: '', aktiv: 0, treffer: 0, fertig: false, fokus: true})

  search.suchen('MITTE')
  assert.deepEqual(calls.at(-1), ['suchen', 1, 'MITTE', {forward: true, findNext: true}])
  search.suchen('MITTE OS')
  assert.deepEqual(calls.at(-1), ['suchen', 2, 'MITTE OS', {forward: true, findNext: true}])

  // Late results of a superseded request are discarded.
  web.emit('found-in-page', {}, {requestId: 1, activeMatchOrdinal: 1, matches: 9, finalUpdate: true})
  assert.equal(states.at(-1).treffer, 0)
  web.emit('found-in-page', {}, {requestId: 2, activeMatchOrdinal: 1, matches: 3, finalUpdate: true})
  assert.deepEqual(states.at(-1), {offen: true, begriff: 'MITTE OS', aktiv: 1, treffer: 3, fertig: true, fokus: false})

  search.weiter(true)
  assert.deepEqual(calls.at(-1), ['suchen', 3, 'MITTE OS', {forward: true, findNext: false}])
  search.weiter(false)
  assert.deepEqual(calls.at(-1), ['suchen', 4, 'MITTE OS', {forward: false, findNext: false}])

  // Clearing ends the highlighting without closing the find bar.
  search.suchen('')
  assert.deepEqual(calls.at(-1), ['stoppen', 'clearSelection'])
  assert.equal(search.offen(), true)

  search.suchen('Aufgabe')
  search.schliessen(true)
  assert.equal(search.offen(), false)
  assert.equal(focus, 1)
  assert.deepEqual(calls.at(-1), ['stoppen', 'clearSelection'])

  // Reopening takes over the last term and restarts the search.
  search.weiter(true)
  assert.equal(search.offen(), true)
  assert.equal(states.at(-1).begriff, 'Aufgabe')
  assert.equal(states.at(-1).fokus, true)
  assert.deepEqual(calls.at(-1), ['suchen', 6, 'Aufgabe', {forward: true, findNext: true}])

  // On reset (e.g. logout), no previous search term is kept.
  search.zuruecksetzen()
  assert.equal(search.offen(), false)
  assert.equal(focus, 1)
  search.oeffnen()
  assert.equal(states.at(-1).begriff, '')

  // Even an already hidden bar must clear its content immediately.
  search.suchen('Privater Testbegriff')
  search.schliessen(false)
  search.zuruecksetzen()
  assert.deepEqual(states.at(-1), {offen: false, begriff: '', aktiv: 0, treffer: 0, fertig: false, fokus: false})
  search.oeffnen()
  assert.equal(states.at(-1).begriff, '')
})

test('The find bar stays visible below the header bar in narrow and wide windows', () => {
  for (const [width, height] of [[1440, 860], [720, 480], [320, 200]]) {
    const box = searchPosition(width, height)
    assert.ok(box.x >= 0 && box.x + box.width <= width, 'Waagerecht im Fenster bei ' + width)
    assert.ok(box.y >= 0 && box.y + box.height <= height, 'Senkrecht im Fenster bei ' + height)
    assert.ok(box.y >= 54 || height < 114, 'Unterhalb der Kopfleiste bei ' + height)
  }
})

test('Inbox notices filter out read entries and use identical notifications in app and web', () => {
  assert.deepEqual(noticeSubject, webSubject)
  const profile = {
    id: 1, name: 'Mila',
    persoenlich: {post: ['2'], frueherGelesen: {f1: 2}}
  }
  const list = [
    {id: '1', art: 'direkt', ziel: 'nachrichten'},
    {id: '2', art: 'erwaehnung', ziel: 'frage/f1?kommentar=1'},
    {id: '3', art: 'antwort', ziel: 'frage/f1?kommentar=2'},
    {id: '4', art: 'erwaehnung', ziel: 'frage/f1?kommentar=2'},
    {id: '5', art: 'zuweisung', ziel: 'aufgabe/a1'},
    {id: '6', art: 'tagesrueckblick', ziel: 'start'},
    {id: '7', art: 'antwort', ziel: 'frage/f1?kommentar=3'}
  ]
  const {hinweise: notices} = inbox(profile, [], ['Mila'], 9, list)
  assert.deepEqual(notices, [
    {id: '4', art: 'erwaehnung', ziel: 'frage/f1?kommentar=2'},
    {id: '5', art: 'zuweisung', ziel: 'aufgabe/a1'},
    {id: '7', art: 'antwort', ziel: 'frage/f1?kommentar=3'}
  ])

  for (const [generate, build] of [[newNotices, noticeStatusMessage], [webNewNotices, webNoticeStatusMessage]]) {
    const sync = generate()
    const a = {id: '10', art: 'erwaehnung', ziel: 'frage/f1?kommentar=2'}
    const b = {id: '11', art: 'antwort', ziel: 'frage/f1?kommentar=3'}
    const c = {id: '12', art: 'zuweisung', ziel: 'aufgabe/a1'}
    assert.deepEqual(sync({konto: 1, hinweise: [a]}, true), [])
    assert.deepEqual(sync({konto: 1, hinweise: [b, a], thema: 'frage/f1'}, true), [])
    assert.deepEqual(sync({konto: 1, hinweise: [b, a], thema: 'frage/f1'}, false), [])
    assert.deepEqual(sync({konto: 1, hinweise: [c, b, a], thema: 'frage/f1'}, true), [c])
    assert.deepEqual(sync({konto: 1, hinweise: [c, b, a], thema: 'frage/f1'}, false), [])
    const d = {id: '13', art: 'antwort', ziel: 'frage/f1?kommentar=4'}
    assert.deepEqual(sync({konto: 1, hinweise: [d, c, b, a], thema: 'frage/f1'}, false), [d])
    assert.deepEqual(sync({konto: 2, hinweise: [d]}, false), [])
    sync(null)
    assert.deepEqual(sync({konto: 2, hinweise: [c]}, true), [])

    assert.deepEqual(build([c]), {text: 'Dir wurde eine Aufgabe zugewiesen', pfad: 'aufgabe/a1'})
    assert.deepEqual(build([b, a]), {text: '2 neue Hinweise im Posteingang', pfad: 'frage/f1?kommentar=2'})
    assert.deepEqual(build([c, a]), {text: '2 neue Hinweise im Posteingang', pfad: 'start'})
  }
  assert.deepEqual(messageStatusMessage([{id: '1', ziel: 'nachrichten/mitglied-Leo'}]),
    {text: 'Eine neue Nachricht', pfad: 'nachrichten/mitglied-Leo'})
  assert.deepEqual(messageStatusMessage([
    {id: '1', ziel: 'nachrichten/mitglied-Leo'},
    {id: '2', ziel: 'nachrichten/gruppe-a'}
  ]), {text: '2 neue Nachrichten', pfad: 'nachrichten'})
})
