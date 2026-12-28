const test = require('node:test')
const assert = require('node:assert/strict')
const {EventEmitter} = require('node:events')
const {aktualisierung, kanal, verzeichnis} = require('../aktualisierung.cjs')
const {ursprung, intern, direktlink, extern, arbeitsbereich, videoraum} = require('../adressen.cjs')
const {posteingang, hinweisBetreff: webBetreff, neueHinweise: webNeueHinweise, hinweisMeldung: webHinweisMeldung} = require('../../web/lesestand.js')
const {hinweisBetreff, neueNachrichten, neueHinweise, nachrichtMeldung, hinweisMeldung} = require('../nachrichten.cjs')
const {zentriert} = require('../fenstergroesse.cjs')
const {seitensuche, position: suchlage} = require('../suche.cjs')
const ort = 'https://mitte.de'

test('Die installierte App ignoriert abweichende Testdienste', () => {
  assert.equal(ursprung(true, 'http://127.0.0.1:1234'), ort)
  assert.equal(ursprung(false, 'http://127.0.0.1:4321'), 'http://127.0.0.1:4321')
  assert.equal(ursprung(true, 'http://localhost:4321'), ort)
  assert.equal(ursprung(false, 'http://localhost:4321'), 'http://localhost:4321')
  assert.throws(() => ursprung(false, 'http://localhost.example.org:4321'))
  assert.throws(() => ursprung(false, 'https://staging.mitte.de'))
  assert.throws(() => ursprung(false, 'http://127.0.0.1:80@fremd.de'))
})

test('Kamera, Mikrofon und Bildschirm gibt es nur auf der Raumseite von MITTE', () => {
  const raum = ort + '/os/konferenz/00000000-0000-4000-8000-000000000001'
  assert.ok(videoraum(raum, ort))
  assert.ok(videoraum(raum + '#direkt', ort))
  for (const url of [ort + '/os/', ort + '/os/konferenz/', ort + '/os/konferenz/1', raum + '/', raum + '?weiter=1', raum + '/../../aufgaben',
    ort + '/os/konferenz.html', raum.replace('mitte.de', 'staging.mitte.de'), raum.replace('mitte.de', 'mitte.de.example.org'),
    raum.replace('https:', 'http:'), raum.replace('//', '//a@'), 'about:blank', '']) assert.equal(videoraum(url, ort), false, url)
})

test('Privilegien sind an die MITTE-Adresse und den Arbeitsbereich gebunden', () => {
  assert.ok(intern(ort + '/anmelden', ort))
  assert.ok(!arbeitsbereich(ort + '/anmelden', ort))
  assert.ok(arbeitsbereich(ort + '/os/aufgaben', ort))
  for (const url of ['http://mitte.de/os/', 'https://mitte.de.example.org/os/', 'https://a@mitte.de/os/',
    'https://mitte.de:1234/os/', 'blob:https://mitte.de/os/', 'file:///os/', 'data:text/html,test', '']) {
    assert.equal(intern(url, ort), false)
  }
  assert.ok(extern('https://example.org/'))
  assert.ok(extern('mailto:hallo@example.org'))
  for (const url of ['javascript:1', 'file:///tmp/test', 'mitte://os/', 'smb://test', 'https://a@b.de/']) {
    assert.equal(extern(url), false)
  }
})

test('Direktlinks bleiben im eigenen Arbeitsbereich', () => {
  assert.equal(direktlink('mitte://os/frage/abc?kommentar=2#antwort', ort), ort + '/os/frage/abc?kommentar=2#antwort')
  for (const url of ['mitte://os@fremd.de', 'mitte://os//fremd.de', 'mitte://os/%2f..',
    'mitte://os/ab%5Ccd', 'file:///os', 'https://mitte.de/os', 'mitte://os:4321/']) {
    assert.equal(direktlink(url, ort), undefined)
  }
})

test('Externe Weblinks führen nur zu Inhalten und behalten den Sprung zum Kommentar', () => {
  const {browserziel} = require('../webziele.mjs')
  const lokal = 'http://127.0.0.1:4343'
  const id = '04abcde0-1234-41bc-beef-001122334456'
  const raum = ort + '/os/konferenz/' + id
  assert.equal(browserziel(raum + '?token=privat#browser'), ort + '/os/im-browser/konferenz/' + id)
  assert.equal(direktlink(browserziel(raum), ort), undefined)
  assert.equal(browserziel('https://example.org/'), 'https://example.org/')
  for (const basis of ['https://mitte.de', 'mitte://web']) {
    for (const pfad of ['/os/termine/' + id, '/os/konferenz/' + id, '/os/frage/' + id + '?kommentar=2',
      '/os/aufgabe/' + id, '/os/wissen/' + id + '/kommentare?kommentar=8', '/os/nachrichten?nachricht=' + id,
      '/os/mitglieder/12', '/os/wissen/' + id + '/historie', '/os/wissen/' + id + '/v2']) {
      assert.equal(direktlink(basis + pfad, lokal), lokal + pfad)
    }
    assert.equal(direktlink(basis + '/os/frage/a?token=beispiel&kommentar=4#privat', ort), ort + '/os/frage/a?kommentar=4')
    assert.equal(direktlink(basis + '/os/konferenz/' + id + '?token=test#browser', ort), ort + '/os/konferenz/' + id)
    for (const weg of ['/', '/anmelden', '/os/download/mac', '/os/verbinden/test', '/os/im-browser/konferenz/' + id,
      '/os/mitglieder/bewerbungen', '/os/mitglieder/bewerbungen/12', '/os/wissen/a/v0', '/os/wissen/a/bearbeiten',
      '/os/konferenz/neu', '/os/frage/a%2fb', '/os/frage/a%5cb', '/os/frage/%2e%2e/aufgaben', '/os/frage/a/../b',
      '/os/frage/x\\y', '/os/frage/a\n', '/os/konto', '/os/mcp', '/os/aufgabe/' + 'a'.repeat(4096)]) {
      assert.equal(direktlink(basis + weg, ort), undefined, weg)
    }
  }
  for (const adresse of ['http://mitte.de','https://staging.mitte.de','https://x@mitte.de','https://mitte.de.example.org',
    'https://mitte.de:1234','https://mitte.de@fremd.de','file://mitte.de','https://MITTE.de.evil']) {
    assert.equal(direktlink(adresse + '/os/frage/a', ort), undefined)
  }
})

test('Erst nach dem vollständigen Download ist ein einziger Neustart möglich', () => {
  const dienst = new EventEmitter()
  let pruefungen = 0, neustarts = 0, zustand
  dienst.setFeedURL = ({url, serverType}) => {
    assert.equal(serverType, 'json')
    assert.ok(url.endsWith('/mac-aktuell/' + kanal(process.arch)))
  }
  dienst.checkForUpdates = () => { pruefungen++ }
  dienst.quitAndInstall = () => { neustarts++ }
  const updates = aktualisierung(dienst, wert => { zustand = wert }, true)
  updates.pruefen()
  updates.pruefen(true)
  assert.equal(pruefungen, 1)
  dienst.emit('update-available')
  updates.installieren()
  assert.equal(neustarts, 0)
  assert.equal(zustand.bereit, false)
  dienst.emit('update-downloaded', {}, '', '0.2.1')
  assert.equal(zustand.version, '0.2.1')
  assert.equal(zustand.bereit, true)
  updates.pruefen(true)
  assert.equal(pruefungen, 1)
  updates.installieren()
  updates.installieren()
  assert.equal(neustarts, 1)
})

test('Netzfehler bleiben im Hintergrund still. Manuelle Suche kann es erneut versuchen.', () => {
  const dienst = new EventEmitter()
  let zustand, versuche = 0
  dienst.setFeedURL = () => {}
  dienst.checkForUpdates = () => { versuche++ }
  const updates = aktualisierung(dienst, wert => { zustand = wert }, true)
  updates.pruefen()
  dienst.emit('error', new Error('Offline'))
  assert.equal(zustand.text, '')
  updates.pruefen()
  assert.equal(versuche, 1)
  updates.pruefen(true)
  assert.equal(versuche, 2)
  dienst.emit('error', new Error('Offline'))
  assert.match(zustand.text, /fehlgeschlagen/)
  assert.equal(updates.bereit, false)
  updates.pruefen(true)
  dienst.emit('update-not-available')
  assert.match(zustand.text, /aktuell/)
})

test('Beide Prozessortypen erhalten getrennte Update-Dateien mit Prüfsumme und Größe', () => {
  for (const architektur of ['arm64', 'x64']) {
    const daten = verzeichnis('0.2.1', architektur, 'a'.repeat(64), 1000)
    const {version, updateTo} = daten.releases[0]
    assert.equal(version, daten.currentRelease)
    assert.equal(updateTo.version, version)
    assert.equal(updateTo.sha256, 'a'.repeat(64))
    assert.equal(updateTo.size, 1000)
    assert.ok(updateTo.url.endsWith('/mac-v0.2.1/Mitte-0.2.1-' + architektur + '.zip'))
  }
  const korrektur = verzeichnis('0.2.1', 'arm64', 'a'.repeat(64), 1000, '0.2.0.1')
  assert.equal(korrektur.currentRelease, '0.2.1')
  const {updateTo} = korrektur.releases[0]
  assert.equal(updateTo.name, '0.2.0.1')
  assert.ok(updateTo.url.endsWith('/mac-v0.2.0.1/Mitte-0.2.0.1-arm64.zip'))
  assert.throws(() => verzeichnis('0.2.1', 'arm64', 'a'.repeat(64), 1000, '../'))
  assert.throws(() => kanal('ia32'))
  assert.throws(() => verzeichnis('../', 'arm64'))
})

test('Der Zähler trennt eigene, fremde, gelesene und ungelesene Nachrichten und Gruppen', () => {
  const profil = {name: 'Mila', persoenlich: {gruppen: {a: 1}}}
  const daten = {nachrichten: [
    {von: 'Mila', an: 'Kai', gelesen: []},
    {von: 'Kai', an: 'Mila', gelesen: ['Mila']},
    {von: 'Kai', an: 'Mila', gelesen: []},
    {von: 'Kai', an: 'Leo', gelesen: []},
    {id: 'a', von: 'Mila', an: ['Kai', 'Lea']},
    {id: 'b', von: 'Lea', an: ['Kai', 'Mila']},
    {id: 'c', von: 'Kai', an: ['Mila', 'Lea']},
    {id: 'd', von: 'Lea', an: ['Leo', 'Mila']}
  ]}
  const {post} = posteingang(profil, daten.nachrichten, ['Mila', 'Kai', 'Lea', 'Leo'], 1)
  assert.deepEqual(post.map(m => m.ziel), [
    'nachrichten/mitglied-Kai', 'nachrichten/gruppe-a', 'nachrichten/gruppe-d'
  ])
})

test('Fenster liegen in der Mitte der Arbeitsfläche, auch bei seitlichem Dock und links vom Hauptdisplay', () => {
  const platz = {x: 0, y: 45, width: 1512, height: 881}
  assert.deepEqual(zentriert(platz), {x: 212, y: 107, width: 1089, height: 758})
  assert.deepEqual(zentriert(platz, true), {x: 346, y: 209, width: 820, height: 554})
  assert.deepEqual(zentriert({x: -2000, y: -60, width: 2000, height: 1000}),
    {x: -1720, y: 10, width: 1440, height: 860})
  const klein = {x: 52, y: 30, width: 680, height: 450}
  assert.deepEqual(zentriert(klein), klein)
  assert.deepEqual(zentriert(klein, true), klein)
})

test('Mitteilungen erkennen neue Kennungen bei gleicher Anzahl und bleiben nach dem Einblenden still', () => {
  const abgleichen = neueNachrichten()
  const a = {ziel: 'nachrichten/mitglied-Léo', id: 'a'}
  const b = {ziel: 'nachrichten/gruppe-1', id: 'b'}
  assert.deepEqual(abgleichen({konto: 1, post: [a]}, true), [])
  assert.deepEqual(abgleichen({konto: 1, post: [b]}, true), [b])
  assert.deepEqual(abgleichen({konto: 1, post: [b]}, false), [])
  assert.deepEqual(abgleichen({konto: 1, post: [a, b]}, true), [])
  assert.deepEqual(abgleichen({konto: 2, post: [a]}, false), [])
  abgleichen(null)
  assert.deepEqual(abgleichen({konto: 2, post: [b]}, true), [])
})

test('Ein geöffnetes Gespräch bleibt nur beim aktiven Lesen still', () => {
  const abgleichen = neueNachrichten()
  const stand = id => ({konto: 1, post: [], offen: {ziel: 'nachrichten/mitglied-Leo', id}})
  assert.deepEqual(abgleichen(stand('a'), true), [])
  assert.deepEqual(abgleichen(stand('b'), true), [])
  assert.deepEqual(abgleichen(stand('c'), false), [stand('c').offen])
  assert.deepEqual(abgleichen(stand('c'), true), [])
})

test('Die Seitensuche trennt Anfragen, springt vor und zurück und räumt beim Schließen auf', () => {
  const web = new EventEmitter()
  const aufrufe = [], staende = []
  let naechsteId = 1, fokus = 0
  web.findInPage = (text, optionen) => {
    const id = naechsteId++
    aufrufe.push(['suchen', id, text, optionen])
    return id
  }
  web.stopFindInPage = aktion => aufrufe.push(['stoppen', aktion])
  web.focus = () => { fokus++ }
  const suche = seitensuche(web, wert => staende.push(wert))

  suche.suchen('ignoriert')
  assert.deepEqual(aufrufe, [])
  suche.oeffnen()
  assert.equal(suche.offen(), true)
  assert.deepEqual(staende.at(-1), {offen: true, begriff: '', aktiv: 0, treffer: 0, fertig: false, fokus: true})

  suche.suchen('MITTE')
  assert.deepEqual(aufrufe.at(-1), ['suchen', 1, 'MITTE', {forward: true, findNext: true}])
  suche.suchen('MITTE OS')
  assert.deepEqual(aufrufe.at(-1), ['suchen', 2, 'MITTE OS', {forward: true, findNext: true}])

  // Verspätete Ergebnisse einer überholten Anfrage werden verworfen.
  web.emit('found-in-page', {}, {requestId: 1, activeMatchOrdinal: 1, matches: 9, finalUpdate: true})
  assert.equal(staende.at(-1).treffer, 0)
  web.emit('found-in-page', {}, {requestId: 2, activeMatchOrdinal: 1, matches: 3, finalUpdate: true})
  assert.deepEqual(staende.at(-1), {offen: true, begriff: 'MITTE OS', aktiv: 1, treffer: 3, fertig: true, fokus: false})

  suche.weiter(true)
  assert.deepEqual(aufrufe.at(-1), ['suchen', 3, 'MITTE OS', {forward: true, findNext: false}])
  suche.weiter(false)
  assert.deepEqual(aufrufe.at(-1), ['suchen', 4, 'MITTE OS', {forward: false, findNext: false}])

  // Leeren beendet die Markierung ohne die Suchleiste zu schließen.
  suche.suchen('')
  assert.deepEqual(aufrufe.at(-1), ['stoppen', 'clearSelection'])
  assert.equal(suche.offen(), true)

  suche.suchen('Aufgabe')
  suche.schliessen(true)
  assert.equal(suche.offen(), false)
  assert.equal(fokus, 1)
  assert.deepEqual(aufrufe.at(-1), ['stoppen', 'clearSelection'])

  // Wiederöffnen übernimmt den letzten Begriff und startet die Suche neu.
  suche.weiter(true)
  assert.equal(suche.offen(), true)
  assert.equal(staende.at(-1).begriff, 'Aufgabe')
  assert.equal(staende.at(-1).fokus, true)
  assert.deepEqual(aufrufe.at(-1), ['suchen', 6, 'Aufgabe', {forward: true, findNext: true}])

  // Beim Zurücksetzen (z. B. Abmelden) bleibt kein vorheriger Suchbegriff erhalten.
  suche.zuruecksetzen()
  assert.equal(suche.offen(), false)
  assert.equal(fokus, 1)
  suche.oeffnen()
  assert.equal(staende.at(-1).begriff, '')

  // Auch eine bereits ausgeblendete Leiste muss ihren Inhalt sofort löschen.
  suche.suchen('Privater Testbegriff')
  suche.schliessen(false)
  suche.zuruecksetzen()
  assert.deepEqual(staende.at(-1), {offen: false, begriff: '', aktiv: 0, treffer: 0, fertig: false, fokus: false})
  suche.oeffnen()
  assert.equal(staende.at(-1).begriff, '')
})

test('Die Suchleiste bleibt auf schmalen und breiten Fenstern unter der Kopfleiste im Bild', () => {
  for (const [breite, hoehe] of [[1440, 860], [720, 480], [320, 200]]) {
    const kasten = suchlage(breite, hoehe)
    assert.ok(kasten.x >= 0 && kasten.x + kasten.width <= breite, 'Waagerecht im Fenster bei ' + breite)
    assert.ok(kasten.y >= 0 && kasten.y + kasten.height <= hoehe, 'Senkrecht im Fenster bei ' + hoehe)
    assert.ok(kasten.y >= 54 || hoehe < 114, 'Unterhalb der Kopfleiste bei ' + hoehe)
  }
})

test('Posteingangs-Hinweise filtern gelesene Einträge und verwenden identische Meldungen in App und Web', () => {
  assert.deepEqual(hinweisBetreff, webBetreff)
  const profil = {
    id: 1, name: 'Mila',
    persoenlich: {post: ['2'], frueherGelesen: {f1: 2}}
  }
  const liste = [
    {id: '1', art: 'direkt', ziel: 'nachrichten'},
    {id: '2', art: 'erwaehnung', ziel: 'frage/f1?kommentar=1'},
    {id: '3', art: 'antwort', ziel: 'frage/f1?kommentar=2'},
    {id: '4', art: 'erwaehnung', ziel: 'frage/f1?kommentar=2'},
    {id: '5', art: 'zuweisung', ziel: 'aufgabe/a1'},
    {id: '6', art: 'tagesrueckblick', ziel: 'start'},
    {id: '7', art: 'antwort', ziel: 'frage/f1?kommentar=3'}
  ]
  const {hinweise} = posteingang(profil, [], ['Mila'], 9, liste)
  assert.deepEqual(hinweise, [
    {id: '4', art: 'erwaehnung', ziel: 'frage/f1?kommentar=2'},
    {id: '5', art: 'zuweisung', ziel: 'aufgabe/a1'},
    {id: '7', art: 'antwort', ziel: 'frage/f1?kommentar=3'}
  ])

  for (const [erzeugen, bauen] of [[neueHinweise, hinweisMeldung], [webNeueHinweise, webHinweisMeldung]]) {
    const abgleichen = erzeugen()
    const a = {id: '10', art: 'erwaehnung', ziel: 'frage/f1?kommentar=2'}
    const b = {id: '11', art: 'antwort', ziel: 'frage/f1?kommentar=3'}
    const c = {id: '12', art: 'zuweisung', ziel: 'aufgabe/a1'}
    assert.deepEqual(abgleichen({konto: 1, hinweise: [a]}, true), [])
    assert.deepEqual(abgleichen({konto: 1, hinweise: [b, a], thema: 'frage/f1'}, true), [])
    assert.deepEqual(abgleichen({konto: 1, hinweise: [b, a], thema: 'frage/f1'}, false), [])
    assert.deepEqual(abgleichen({konto: 1, hinweise: [c, b, a], thema: 'frage/f1'}, true), [c])
    assert.deepEqual(abgleichen({konto: 1, hinweise: [c, b, a], thema: 'frage/f1'}, false), [])
    const d = {id: '13', art: 'antwort', ziel: 'frage/f1?kommentar=4'}
    assert.deepEqual(abgleichen({konto: 1, hinweise: [d, c, b, a], thema: 'frage/f1'}, false), [d])
    assert.deepEqual(abgleichen({konto: 2, hinweise: [d]}, false), [])
    abgleichen(null)
    assert.deepEqual(abgleichen({konto: 2, hinweise: [c]}, true), [])

    assert.deepEqual(bauen([c]), {text: 'Dir wurde eine Aufgabe zugewiesen', pfad: 'aufgabe/a1'})
    assert.deepEqual(bauen([b, a]), {text: '2 neue Hinweise im Posteingang', pfad: 'frage/f1?kommentar=2'})
    assert.deepEqual(bauen([c, a]), {text: '2 neue Hinweise im Posteingang', pfad: 'start'})
  }
  assert.deepEqual(nachrichtMeldung([{id: '1', ziel: 'nachrichten/mitglied-Leo'}]),
    {text: 'Eine neue Nachricht', pfad: 'nachrichten/mitglied-Leo'})
  assert.deepEqual(nachrichtMeldung([
    {id: '1', ziel: 'nachrichten/mitglied-Leo'},
    {id: '2', ziel: 'nachrichten/gruppe-a'}
  ]), {text: '2 neue Nachrichten', pfad: 'nachrichten'})
})
