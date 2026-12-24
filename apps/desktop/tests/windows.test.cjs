const assert = require('node:assert/strict')
const test = require('node:test')
const {EventEmitter} = require('node:events')
const {startadresse, verknuepfungen, kennung, mitteilungsId, beschreibung} = require('../windows.cjs')
const {aktualisierung} = require('../aktualisierung.cjs')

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
