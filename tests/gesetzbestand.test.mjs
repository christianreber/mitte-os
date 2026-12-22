// Vom ZIP der Quelle bis zu den Textdateien im Repository.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { deflateRawSync } from 'node:zlib'
import { aktualisieren } from '../apps/gesetze/aktualisieren.mjs'
import { alleKuerzel, gesetzDatei, gesetzLesen, pruefsumme, standLesen } from '../apps/gesetze/bestand.mjs'
import { gesetzAusXml } from '../apps/gesetze/einlesen.mjs'
import { kurztitelAusSeite, namenAusListe, xmlAusZip } from '../apps/gesetze/quelle.mjs'
import { bestand, GESETZE, ordner, quelle } from './gesetzprobe.mjs'

// Baut ein ZIP, wie die Quelle es liefert: gepackt, Verzeichnis am Ende.
function zip(dateien) {
  const teile = [], verzeichnis = []
  let ort = 0
  for (const [name, inhalt] of dateien) {
    const daten = deflateRawSync(inhalt), kopf = Buffer.alloc(30), eintrag = Buffer.alloc(46)
    kopf.writeUInt32LE(0x04034b50, 0); kopf.writeUInt16LE(name.length, 26)
    eintrag.writeUInt32LE(0x02014b50, 0); eintrag.writeUInt16LE(8, 10); eintrag.writeUInt32LE(daten.length, 20); eintrag.writeUInt16LE(name.length, 28); eintrag.writeUInt32LE(ort, 42)
    teile.push(kopf, Buffer.from(name), daten); verzeichnis.push(eintrag, Buffer.from(name))
    ort += 30 + name.length + daten.length
  }
  const ende = Buffer.alloc(22)
  ende.writeUInt32LE(0x06054b50, 0); ende.writeUInt16LE(dateien.length, 10); ende.writeUInt32LE(ort, 16)
  return Buffer.concat([...teile, ...verzeichnis, ende])
}
const absaetze = (gesetz, bez) => gesetz.vorschriften.find((v) => v.bez === bez).absaetze

test('Das XML wird auch hinter einem Bild gefunden', () => {
  assert.equal(xmlAusZip(zip([['bild.jpg', 'x'], ['BJNR1.xml', '<a>ä</a>']])), '<a>ä</a>')
})
test('Ungültige Archive werden abgelehnt', () => {
  assert.throws(() => xmlAusZip(Buffer.from('<html>')), /Keine ZIP-Datei/)
  assert.throws(() => xmlAusZip(zip([['bild.jpg', 'x']])), /Keine XML-Datei/)
})
test('Namen und Kurztitel werden aus den Listen der Quellen gelesen', () => {
  assert.deepEqual(namenAusListe('<p><a href="./probeg/index.html"><abbr title="x"> ProbeG </abbr></a><br />\nProbe &amp; Gesetz&nbsp;<a>PDF</a>'), [['probeg', 'ProbeG', 'Probe & Gesetz']])
  assert.deepEqual(kurztitelAusSeite({ member: [{ item: { abbreviation: 'ProbeG', alternateName: 'Leuchtturmgesetz' } }, { item: { abbreviation: 'X' } }] }), [['ProbeG', 'Leuchtturmgesetz']])
})
test('Gliederung, eingebettete Absätze und amtliche Fußnoten bleiben erhalten', () => {
  const g = gesetzAusXml(GESETZE.probeg, 'probeg')
  assert.deepEqual(g.vorschriften.map((v) => [v.bez, v.titel, g.gliederung[v.gliederung].bez]), [['§ 1', 'Zweck & Ziel', 'Abschnitt 1'], ['§ 2', 'Anstrich', 'Abschnitt 2']])
  assert.deepEqual(absaetze(g, '§ 1').map((a) => a.nr), ['1', '2', '2a'])
  assert.equal(absaetze(g, '§ 1')[1].text, 'Es gilt: 1. eins.')
  assert.match(absaetze(g, '§ 1')[2].text, /^Zusätzlich gilt § 2\.\nFußnote \*: Amtlicher Hinweis\.$/)
})
test('Artikel mit eigenen Paragrafen und Artikel mit eigenem Text gehen nicht verloren', () => {
  const g = gesetzAusXml(GESETZE.probegeg, 'probegeg')
  assert.deepEqual(g.vorschriften.map((v) => v.bez), ['Art 1', 'Art 2 § 1', 'Art 3'])
  assert.equal(absaetze(g, 'Art 3')[0].text, 'Dieser Artikel trägt seinen Text selbst.')
})
test('Text ohne eigene Bezeichnung bekommt eine verständliche', () => {
  const mit = (bez) => gesetzAusXml(GESETZE.probegeg.replace('>Art 3<', `>${bez}<`), 'probegeg').vorschriften.at(-1).bez
  assert.equal(mit('Titel 1'), 'Zu Titel 1')
  assert.equal(mit('-'), 'Eingangsformel')
})
test('Die Textdatei gibt genau das eingelesene Gesetz zurück', async (t) => {
  const pfad = await bestand(t)
  assert.deepEqual(alleKuerzel(pfad), ['probeg', 'probegeg'])
  for (const k of alleKuerzel(pfad)) assert.deepEqual(gesetzLesen(pfad, k), JSON.parse(JSON.stringify(gesetzAusXml(GESETZE[k], k))))
  assert.equal(standLesen(pfad).gesetze, 2)
  assert.equal(standLesen(pfad).pruefsumme, pruefsumme(pfad))
})
test('Aktualisieren fragt nach Änderungen, lädt Geändertes und entfernt Entfallenes', async (t) => {
  const pfad = await bestand(t), vorher = standLesen(pfad), gefragt = []
  // Neun unveränderte Gesetze, damit eines entfallen darf.
  const viele = Object.fromEntries(['probeg', 'probegeg', ...'abcdefgh'].map((k) => [k, GESETZE[k] ?? GESETZE.probeg]))
  await aktualisieren({ ordner: pfad, quelle: quelle(viele), pause: 0, melden: () => {} })
  const { probegeg, ...rest } = viele
  const ergebnis = await aktualisieren({ ordner: pfad, pause: 0, melden: () => {}, quelle: { ...quelle(rest), gesetzXml: async (k, seit) => {
    gefragt.push(seit)
    return k === 'probeg' ? GESETZE.probeg.replace('Erster Satz', 'Neuer Satz') : null
  } } })
  assert.deepEqual(ergebnis, { geladen: 1, entfallen: ['probegeg'], fehler: [] })
  assert.ok(gefragt.every((seit) => seit >= vorher.abgerufen))
  assert.equal(existsSync(gesetzDatei(pfad, 'probegeg')), false)
  assert.equal(absaetze(gesetzLesen(pfad, 'probeg'), '§ 1')[0].text, 'Neuer Satz.')
  assert.notEqual(standLesen(pfad).pruefsumme, vorher.pruefsumme)
})
test('Nach einem Fehler bleibt der alte Zeitpunkt, damit nichts übersehen wird', async (t) => {
  const pfad = await bestand(t), { abgerufen } = standLesen(pfad)
  const ergebnis = await aktualisieren({ ordner: pfad, pause: 0, melden: () => {}, quelle: { ...quelle(), gesetzXml: async (k) => { if (k === 'probeg') throw new Error('HTTP 500'); return null } } })
  assert.deepEqual(ergebnis.fehler, ['probeg'])
  assert.equal(standLesen(pfad).abgerufen, abgerufen)
  assert.equal(gesetzLesen(pfad, 'probeg').vorschriften.length, 2)
})
test('Ein unvollständiges Verzeichnis löscht keine Gesetze', async (t) => {
  const pfad = await bestand(t)
  await assert.rejects(aktualisieren({ ordner: pfad, quelle: quelle({ probeg: GESETZE.probeg }), pause: 0, melden: () => {} }), /Nichts geändert/)
  await assert.rejects(aktualisieren({ ordner: ordner(t), quelle: quelle({}), pause: 0, melden: () => {} }), /Nichts geändert/)
  assert.equal(alleKuerzel(pfad).length, 2)
})
