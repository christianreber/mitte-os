const assert = require('node:assert/strict')
const test = require('node:test')
const {EventEmitter} = require('node:events')
const {mkdtempSync, writeFileSync, existsSync, mkdirSync, rmSync} = require('node:fs')
const {join} = require('node:path')
const {tmpdir} = require('node:os')
const {zuruecksetzen} = require('../profil.cjs')
const {registrieren, altTaste, passkeyAuswahl, startadresse, verknuepfungen, kennung, mitteilungsId, beschreibung, fenstersymbol} = require('../windows.cjs')
const {aktualisierung} = require('../aktualisierung.cjs')

test('Die Windows-Taskleiste trennt Electron-Testfenster von der installierten App', () => {
  function registrierung(isPackaged) {
    const werte = {}
    registrieren({
      isPackaged,
      setAppUserModelId(id) { werte.kennung = id },
      setToastActivatorCLSID(id) { werte.mitteilungsId = id }
    })
    return werte
  }
  assert.deepEqual(registrierung(true), {kennung, mitteilungsId})
  const entwicklung = registrierung(false)
  assert.ok(entwicklung.kennung)
  assert.notEqual(entwicklung.kennung, kennung)
  assert.equal(entwicklung.mitteilungsId, undefined)
})

test('Die Taskleiste zeigt die Vorschau und nach Abbruch das bisherige Symbol samt Nachrichten', () => {
  const schritte = []
  let sichtbar = false
  const anzeige = fenstersymbol({
    isVisible: () => sichtbar, isMinimized: () => false,
    setSkipTaskbar: wert => schritte.push(wert),
    setAppDetails({appId, appIconPath, appIconIndex}) {
      assert.equal(appId, 'mitte.test')
      assert.equal(appIconIndex, 0)
      schritte.push('Leiste ' + appIconPath)
    },
    setIcon: pfad => schritte.push('Fenster ' + pfad),
    setOverlayIcon: (bild, text) => schritte.push([bild, text])
  }, 'mitte.test')
  anzeige.setzen('6.ico')
  assert.deepEqual(schritte.splice(0), ['Leiste 6.ico', 'Fenster 6.ico'])
  sichtbar = true
  anzeige.markieren('neu.png', 'Eine Nachricht')
  for (const bild of ['2.ico', '3.ico', '4.ico', '5.ico', '6.ico']) {
    schritte.length = 0
    anzeige.setzen(bild)
    anzeige.setzen(bild)
    assert.deepEqual(schritte, [true, 'Leiste ' + bild, 'Fenster ' + bild, false, ['neu.png', 'Eine Nachricht']])
  }
  anzeige.markieren(null, '')
  schritte.length = 0
  anzeige.setzen('2.ico')
  assert.deepEqual(schritte, [true, 'Leiste 2.ico', 'Fenster 2.ico', false])
})

test('Auch bei fehlenden Rechten bleibt das Fenster in der Taskleiste und die Vorschau lässt sich wiederholen', () => {
  const schritte = []
  let gesperrt = false
  const fenster = {
    isVisible: () => true, isMinimized: () => false,
    setSkipTaskbar: wert => schritte.push(wert),
    setAppDetails() { if (gesperrt) throw new Error('Zugriff fehlt') },
    setIcon: bild => schritte.push(bild)
  }
  const anzeige = fenstersymbol(fenster, 'mitte.test')
  anzeige.setzen('6.ico')
  gesperrt = true
  assert.throws(() => anzeige.setzen('3.ico'), /Zugriff fehlt/)
  gesperrt = false
  anzeige.setzen('3.ico')
  assert.deepEqual(schritte, ['6.ico', true, false, true, '3.ico', false])
  gesperrt = true
  fenstersymbol(fenster).setzen('4.ico')
  assert.equal(schritte.at(-1), '4.ico')
})

test('Nur Alt allein öffnet das Menü, auch bei Tastenwiederholung nur einmal', () => {
  const inhalt = new EventEmitter()
  let anzahl = 0, abgefangen = 0
  altTaste(inhalt, () => anzahl++)
  const sende = (type, code = 'AltLeft', zusatz = {}) => inhalt.emit('before-input-event',
    {preventDefault() { abgefangen++ }}, {type, code, ...zusatz})
  sende('keyDown')
  sende('keyDown', 'AltLeft', {isAutoRepeat: true})
  assert.equal(anzahl, 0)
  sende('keyUp')
  sende('keyDown')
  sende('keyDown', 'ArrowLeft')
  sende('keyUp')
  sende('keyDown', 'AltRight')
  sende('keyUp', 'AltRight')
  sende('keyDown')
  inhalt.emit('blur')
  sende('keyUp')
  assert.equal(anzahl, 1)
  assert.equal(abgefangen, 1)
})

test('Windows übernimmt einen bestätigten Passkey und lässt mehrere Konten zur Wahl', async () => {
  const web = {mainFrame: {url: 'https://mitte.de/anmelden'}, isDestroyed: () => false}
  const details = {frame: web.mainFrame, relyingPartyId: 'mitte.de',
    accounts: [{credentialId: 'eins', name: 'mila@example.org'}]}
  let aufrufe = 0
  const waehlen = async optionen => {
    aufrufe++
    assert.deepEqual(optionen.buttons, ['mila@example.org', 'Leo', 'Abbrechen'])
    assert.equal(optionen.cancelId, 2)
    return {response: 1}
  }
  const auswahl = (daten, dialog = waehlen) => passkeyAuswahl(web, 'https://mitte.de', daten, dialog)
  assert.equal(await auswahl(details), 'eins')
  assert.equal(await auswahl({...details, accounts: []}), undefined)
  details.accounts.push({credentialId: 'zwei', displayName: 'Leo'})
  assert.equal(await auswahl({...details, relyingPartyId: 'example.org'}), undefined)
  assert.equal(await auswahl({...details, frame: null}), undefined)
  assert.equal(await auswahl({...details, frame: {...web.mainFrame}}), undefined)
  assert.equal(aufrufe, 0)
  assert.equal(await auswahl(details), 'zwei')
  assert.equal(await auswahl(details, async () => ({response: 2})), undefined)
  assert.equal(await auswahl(details, async () => {
    web.mainFrame = {url: 'https://mitte.de/os/'}
    return {response: 0}
  }), undefined)
})

test('Windows akzeptiert beim Kaltstart und bei zweiter Instanz nur interne Direktlinks', () => {
  const basis = 'https://mitte.de'
  const exe = 'C:\\Programme\\Mitte.exe'
  const ziel = 'mitte://os/frage/abc?kommentar=2#antwort'
  for (const werte of [[exe, '--', ziel], [exe, ziel, '--original-process-start-time=1']]) {
    assert.equal(startadresse(werte, basis), basis + '/os/frage/abc?kommentar=2#antwort')
  }
  for (const url of ['--url=' + ziel, 'https://mitte.de/os/', 'mitte://os/%2f..', 'mitte://os@fremd.de/',
    'mitte://os//fremd', 'mitte://os/' + 'a'.repeat(4096)]) {
    assert.equal(startadresse([exe, '--', url], basis), undefined)
  }
  assert.equal(startadresse([ziel], basis), undefined)
  assert.equal(startadresse([exe, '--', 'mitte://web/os/frage/abc?kommentar=3'], basis), basis + '/os/frage/abc?kommentar=3')
  assert.equal(startadresse([exe, '--', 'mitte://web/os/verbindungen'], basis), undefined)
})

test('Nur mitte.de ist im Windows-Linkpaket registriert', () => {
  const {manifest} = require('../windows-weblinks.cjs')
  const xml = manifest('CN=A & B, O="Test"')
  assert.ok(xml.includes('Publisher="CN=A &amp; B, O=&quot;Test&quot;"'))
  assert.ok(xml.includes('Category="windows.appUriHandler"'))
  assert.deepEqual(xml.match(/<uap3:Host [^>]+>/g), ['<uap3:Host Name="mitte.de"/>'])
  assert.throws(() => manifest(''))
})

test('Nur eigene vorhandene Windows-Verknüpfungen übernehmen die Auswahl, auch bei erneutem Start', () => {
  const programm = 'C:\\Apps\\Mitte.exe'
  const links = {
    Desktop: {target: programm.toLowerCase(), args: '--test'},
    Start: {target: programm, appUserModelId: kennung},
    Fremd: {target: 'C:\\Andere\\Mitte.exe'},
    Profil: {target: programm, appUserModelId: 'anderes.programm'}
  }
  let aenderungen = 0
  const shell = {
    readShortcutLink: ort => links[ort],
    writeShortcutLink(ort, vorgang, details) {
      assert.equal(vorgang, 'update')
      aenderungen++
      Object.assign(links[ort], details)
      return true
    }
  }
  const speichern = bild => verknuepfungen(shell, [...Object.keys(links), 'Gelöscht'], programm, bild, ort => ort in links)
  speichern('3.ico')
  speichern('3.ico')
  assert.equal(aenderungen, 2)
  assert.equal(links.Desktop.icon, '3.ico')
  assert.equal(links.Desktop.args, '--test')
  assert.equal(links.Start.toastActivatorClsid, mitteilungsId)
  assert.equal(links.Fremd.icon, undefined)
  assert.equal(links.Profil.icon, undefined)
  speichern('6.ico')
  assert.equal(links.Start.icon, '6.ico')
  shell.writeShortcutLink = () => false
  assert.throws(() => speichern('2.ico'), /Verknüpfung/)
})

test('Der Infobereich nennt die genaue Anzahl auch bei mehr als neun Nachrichten', () => {
  assert.equal(beschreibung(null), '')
  assert.equal(beschreibung(0), '')
  assert.equal(beschreibung(1), 'Eine ungelesene Nachricht')
  assert.equal(beschreibung(32), '32 ungelesene Nachrichten')
})

test('Die Windows-Testversion lädt keine Updates. Signierte Pakete installieren erst auf Klick.', async () => {
  const dienst = new EventEmitter()
  let stand, abfragen = 0, neustarts = 0
  dienst.checkForUpdates = () => { abfragen++ }
  dienst.quitAndInstall = (...argumente) => {
    assert.deepEqual(argumente, [true, true])
    neustarts++
  }
  const melden = wert => { stand = wert }
  aktualisierung(dienst, melden, false, true).pruefen(true)
  assert.equal(abfragen, 0)
  assert.match(stand.text, /Testversion/)
  const aktiv = aktualisierung(dienst, melden, true, true)
  aktiv.pruefen(true)
  aktiv.pruefen(true)
  assert.equal(abfragen, 1)
  dienst.emit('update-available')
  aktiv.installieren()
  assert.equal(neustarts, 0)
  dienst.emit('update-downloaded', {version: '0.2.2'})
  assert.equal(stand.version, '0.2.2')
  aktiv.installieren()
  aktiv.installieren()
  assert.equal(neustarts, 1)
})

test('Eine unterbrochene Windows-Updateprüfung kann wiederholt werden', async () => {
  const dienst = new EventEmitter()
  let abfragen = 0, stand
  dienst.checkForUpdates = async () => { abfragen++; throw new Error('Offline') }
  const aktiv = aktualisierung(dienst, wert => { stand = wert }, true, true)
  aktiv.pruefen(true)
  await Promise.resolve()
  assert.match(stand.text, /fehlgeschlagen/)
  aktiv.pruefen(true)
  await Promise.resolve()
  assert.equal(abfragen, 2)
})

test('Windows setzt nur das eigene Profil und Symbol zurück', async t => {
  const basis = mkdtempSync(join(tmpdir(), 'mitte-profil-'))
  t.after(() => rmSync(basis, {recursive: true, force: true}))
  const profil = join(basis, 'Mitte')
  const fremd = join(basis, 'MITTE OS')
  const dateien = ['einstellungen.json', 'einstellungen.json.neu', 'symbol-auswaehlen']
  for (const ordner of [profil, fremd]) {
    mkdirSync(ordner)
    for (const name of dateien) writeFileSync(join(ordner, name), '')
  }
  const aktionen = []
  const sitzung = {
    closeAllConnections: () => aktionen.push('trennen'), clearData: () => aktionen.push('daten'),
    clearAuthCache: () => aktionen.push('anmeldung'), clearCache: () => aktionen.push('cache'),
    cookies: {flushStore: () => aktionen.push('sichern')}
  }
  const standardSymbol = () => aktionen.push('symbol')
  await zuruecksetzen({sitzung, profil, standardSymbol})
  assert.deepEqual(aktionen, ['trennen', 'daten', 'anmeldung', 'cache', 'sichern', 'symbol'])
  for (const name of dateien) {
    assert.ok(!existsSync(join(profil, name)))
    assert.ok(existsSync(join(fremd, name)))
  }
  await assert.rejects(zuruecksetzen({sitzung, profil, standardSymbol() { throw new Error('Zugriff fehlt') }}),
    /Zugriff fehlt/)
})
