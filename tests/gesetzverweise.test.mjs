// Regeln der Verweiserkennung an kurzen Sätzen.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { namensverzeichnis, stamm } from '../apps/gesetze/namen.mjs'
import { erkennen, schluessel } from '../apps/gesetze/verweise.mjs'

const TITEL = { 'Gewerbeordnung': 'gewo', 'Abgabenordnung': 'ao_1977', 'Kreditwesengesetzes': 'kredwg', 'Bundesbesoldungsgesetzes': 'bbesg',
  'Arzneimittelgesetzes': 'amg_1976', 'Fünften Buches Sozialgesetzbuch': 'sgb_5' }
const titel = new Map(Object.entries(TITEL).map(([t, k]) => [t.split(' ').map(stamm).join(' '), k])), anfang = new Map()
for (const t of titel.keys()) anfang.set(t.split(' ')[0], t.split(' ').length)
const namen = { titel, anfang, abkuerzung: new Map([['BGB', 'bgb']]), sgb: { 4: 'sgb_4', 5: 'sgb_5' } }
const ziele = (text, eigen = {}) => erkennen(text, namen, { gesetz: 'probe', art: '§', vorschrift: '1', istVerordnung: false, ...eigen }).map(schluessel)

for (const [name, text, soll, eigen] of [
  ['Verweis im eigenen Gesetz', 'Die Frist nach § 5 Absatz 2 gilt.', ['= 5/2']],
  ['Absatz der eigenen Vorschrift', 'Absatz 1 gilt entsprechend.', ['= 1/1']],
  ['Gesetz gilt für die ganze Aufzählung', 'nach den §§ 34a und 34c der Gewerbeordnung', ['gewo 34a', 'gewo 34c']],
  ['Bereich', 'die §§ 51 bis 68 der Abgabenordnung', ['ao_1977 51-68']],
  ['Abkürzung', 'nach § 433 Abs. 1 BGB', ['bgb 433/1']],
  ['Name mit Bindestrichen', 'nach § 50 Absatz 4 des Erneuerbare-Energien-Gesetzes', ['?erneuerbare-energien-gesetz 50/4']],
  ['früheres Gesetz mit Jahreszahl', '§ 19 Abs. 1 des Arzneimittelgesetzes 1961', ['?arzneimittelgesetz_1961 19/1']],
  ['Buch des Sozialgesetzbuchs ist ein Gesetz', 'Leistungen nach dem Fünften Buch Sozialgesetzbuch', ['sgb_5']],
  ['EU-Verordnung', 'nach Artikel 6 Absatz 1 der Verordnung (EU) 2016/679', ['eu:2016/679 6/1']],
  ['Artikel aus dem Einleitungssatz', 'Wer gegen die Verordnung (EU) 2017/625 verstößt, indem er 1. entgegen Artikel 35 handelt', ['eu:2017/625', 'eu:2017/625 35']],
  ['Listennummer ist kein Absatz', '27. Festlegungen nach § 50e Absatz 2 und 28. Entscheidungen der Behörde', ['= 50e/2']],
  ['Anlage mit späterem Gesetz', 'Zulagen nach Anlage I Vorbemerkung Nummer 8 des Bundesbesoldungsgesetzes', ['bbesg Anlage I', 'bbesg'], { gibtEs: () => false }],
  ['Inhaltsübersicht', '§ 1 Zweck § 2 Begriffe', [], { vorschrift: 'Inhaltsübersicht' }],
]) test(name, () => assert.deepEqual(ziele(text, eigen), soll))

test('Gehört ein Name zu mehreren Gesetzen, entscheidet nicht die Reihenfolge', () => {
  const namen = [['aeg', 'AEG', 'Allgemeines Eisenbahngesetz'], ['aeg_1994', 'AEG', 'Allgemeines Eisenbahngesetz'],
    ['bkv', 'BKV', 'Berufskrankheiten-Verordnung'], ['kraftfausbv_2001', 'BKV', 'Berufskraftfahrer-Ausbildungsverordnung']]
  const gesetze = [['aeg', '1951-03-29'], ['aeg_1994', '1993-12-27'], ['bkv', '1997-10-31'], ['kraftfausbv_2001', '2001-04-19']]
    .map(([kuerzel, ausfertigung]) => ({ kuerzel, ausfertigung, titel: '' }))
  for (const liste of [namen, namen.toReversed()]) {
    const n = namensverzeichnis({ namen: liste, kurztitel: [], gesetze })
    assert.equal(n.abkuerzung.get('AEG'), 'aeg_1994')
    assert.equal(n.abkuerzung.get('BKV'), 'bkv')
    assert.equal(n.titel.get('allgemein eisenbahngesetz'), 'aeg_1994')
  }
})
