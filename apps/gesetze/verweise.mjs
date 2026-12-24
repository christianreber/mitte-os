// Erkennt Verweise in deutschen Gesetzestexten. Ziel je Verweis: Gesetz, Vorschrift (auch Anlage oder Gliederung), Absatz.
import { ALLGEMEIN, ordnungszahl, stamm, titelAb } from './namen.mjs'

// Gesetz eines Ziels: '=' eigenes Gesetz, Kürzel von gesetze-im-internet.de, 'eu:2016/679', 'vertrag:EWR-Abkommen'
// oder '?name' für einen Namen, der nicht im Verzeichnis steht.

const ab = (regex, text, p) => { regex.lastIndex = p; return regex.exec(text); }
const NICHT_WEITER = '(?![\\wäöüßÄÖÜ-])'

// ---------- Welches Gesetz ist gemeint? ----------

const EU = /(?:(?:Delegierten?|Durchführungs-?) ?)?(?:Verordnung|Richtlinie|Rahmenbeschluss(?:es)?|Beschluss(?:es)?|Entscheidung|Empfehlung|verordnung|richtlinie|beschluss(?:es)?)(?:en)? (?:\((?:EU|EG|EWG|EGKS|Euratom|EU, Euratom|EG, Euratom|GASP)\) ?(?:(?:Nr\.|Nummer) ?)?(\d+\/\d+)|(?:(?:Nr\.|Nummer) ?)?(\d+\/\d+)\/(?:EG|EWG|EU|JI|Euratom|EGKS|GASP))/y
const EU_WEITER = /(?:,| und| oder| sowie) (?:der )?(?:\((?:EU|EG|EWG|Euratom)\) ?(?:(?:Nr\.|Nummer) ?)?(\d+\/\d+)(?!\/)|(\d+\/\d+)\/(?:EG|EWG|EU|JI|Euratom))/y

const VERTRAEGE = [
  ['eu:952/2013', /Zollkodex(?:es)? der Union|Unionszollkodex(?:es)?/y],
  ['eu:2016/679', /Datenschutz-Grundverordnung/y],
  ['EWR-Abkommen', /(?:Abkommens?|Vertrag(?:e?s)?) über den Europäischen Wirtschaftsraum|EWR-Abkommens?/y],
  ['AEUV', /Vertrag(?:e?s)? über die Arbeitsweise der Europäischen Union|AEUV/y],
  ['EUV', /Vertrag(?:e?s)? über die Europäische Union/y],
  ['EG-Vertrag', /Vertrag(?:e?s)? zur Gründung der Europäischen (?:Wirtschaftsg|G)emeinschaft|EG-Vertrag(?:e?s)?/y],
  ['Grundrechtecharta', /Charta der Grundrechte(?: der Europäischen Union)?/y],
  ['Genfer Flüchtlingskonvention', /Abkommens? (?:vom 28\. Juli 1951 )?über die Rechtsstellung der Flüchtlinge|Genfer Flüchtlingskonvention/y],
  ['EMRK', /(?:Europäischen? )?(?:Konvention|Menschenrechtskonvention)(?: vom 4\. November 1950)?(?: zum Schutze? der Menschenrechte(?: und Grundfreiheiten)?)?/y],
  ['Schengener Durchführungsübereinkommen', /Schengener Durchführungsübereinkommens?|Übereinkommens? zur Durchführung des Übereinkommens von Schengen/y],
]
function vertragAb(text, p) {
  for (const [name, regex] of VERTRAEGE) {
    const m = ab(regex, text, p)
    if (m && (name !== 'EMRK' || /Mensch|Grundfr/.test(m[0]))) return { gesetz: name.startsWith('eu:') ? name : `vertrag:${name}`, ende: p + m[0].length }
  }
  return null
}

const UNBEKANNT = new RegExp(`((?:[A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]*- und )?[A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]*(?:[Gg]esetz(?:e?s)?|gesetzbuch(?:e?s|e)?|[Oo]rdnung|[Tt]arifvertrag(?:e?s)?|vertrag(?:e?s)|abkommens?|übereinkommens?|satzung|statuts?))${NICHT_WEITER}`, 'y')
// Diese allgemeinen Wörter meinen nie das eigene Gesetz.
const NICHT_EIGEN = /^(?:Haushalts|Einführungs|Ausführungs|Änderungs|Zustimmungs)gesetz|^(?:Durchführungsver|Ausbildungs|Prüfungs|Geschäfts)ordnung/
const FREMD = new RegExp(`(?:[a-zäöüß]+ )?(Verfassung|Vertrag(?:e?s)|Abkommens|Übereinkommens|Protokolls|Charta|Konvention|Rahmenregelung|Leitlinien|Satzung|Statuts|Tarifvertrag(?:e?s))${NICHT_WEITER}`, 'y')

// Bekannter Titel. „Arzneimittelgesetz 1961“ ist nicht das heutige Arzneimittelgesetz von 1976.
function benanntAb(text, p, namen) {
  const t = titelAb(text, p, namen)
  if (!t) return null
  const jahr = ab(/ ((?:18|19|20)\d\d)(?![\d.])/y, text, t.ende)
  if (jahr && /_\d{4}$/.test(t.gesetz) && !t.gesetz.endsWith(jahr[1])) return { gesetz: `?${stamm(text.slice(p, t.ende))}_${jahr[1]}`, ende: t.ende + jahr[0].length }
  return t
}

const ROEMISCH = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIV: 14 }
function abkuerzungAb(text, p, namen) {
  const sgb = ab(/SGB ([IVX]+)(?![\wäöüß])/y, text, p)
  if (sgb && ROEMISCH[sgb[1]]) return { gesetz: namen.sgb[ROEMISCH[sgb[1]]], ende: p + sgb[0].length }
  const m = ab(/([A-ZÄÖÜ][A-Za-zÄÖÜäöüß]*(?:-[A-ZÄÖÜ][A-Za-zÄÖÜäöüß]*)?(?: \d+)?)(?![\wäöüß])/y, text, p)
  if (!m) return null
  for (const abk of [m[1], m[1].replace(/ \d+$/, '')]) if (/[A-ZÄÖÜ].*[A-ZÄÖÜ]/.test(abk) && namen.abkuerzung.has(abk)) return { gesetz: namen.abkuerzung.get(abk), ende: p + abk.length }
  return null
}

// Liest ab Stelle p „des Bundesdatenschutzgesetzes“, „BGB“, „der Verordnung (EU) 2016/679“ und Ähnliches.
function gesetzAb(text, p, namen, eigen, zuletzt) {
  let m
  if ((m = ab(/ (?:dieses (?:Gesetz(?:es|buch(?:e?s)?)|Grundgesetzes|Buches)|dieser (?:Verordnung|Richtlinie|Ordnung|Entscheidung))(?![\wäöüß-])/y, text, p))) {
    // „dieser Verordnung“ in einem Gesetz meint die zuletzt genannte EU-Verordnung.
    const fremd = /Richtlinie|Entscheidung/.test(m[0]) || (/Verordnung/.test(m[0]) && eigen.istVerordnung === false)
    return { gesetz: fremd ? zuletzt.eu ?? '?' : '=', ende: p + m[0].length }
  }
  if ((m = ab(/ (?:des (?:genannten|vorgenannten)|desselben|jenes) Gesetzes| (?:der (?:genannten|vorgenannten)|derselben|jener) (?:Verordnung|Richtlinie)/y, text, p))) {
    return { gesetz: (/Gesetzes/.test(m[0]) ? zuletzt.gesetz : zuletzt.eu ?? zuletzt.gesetz) ?? '?', ende: p + m[0].length }
  }
  if (text[p] === ' ') {
    const a = abkuerzungAb(text, p + 1, namen)
    if (a) return a
    // „§ 148 Absatz 1 Baugesetzbuch“
    if (ab(/ [A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]+(?:gesetz|gesetzbuch|ordnung)(?![\wäöüß-])/y, text, p)) { const t = benanntAb(text, p + 1, namen); if (t) return t; }
  }
  // „Anhang I der Richtlinie“ ohne Nummer meint den zuletzt genannten EU-Rechtsakt.
  if (zuletzt.eu && (m = ab(/ der (Richtlinie|Verordnung)(?! ?(?:\(|\d|Nr|über|zur|zum|des|der|vom|für))(?![\wäöüß-])/y, text, p)) && (m[1] === 'Richtlinie' || eigen.istVerordnung === false)) return { gesetz: zuletzt.eu, ende: p + m[0].length }
  if (!(m = ab(/ (?:des|der|dem|den|zum|zur) /y, text, p))) return null
  const q = p + m[0].length
  if ((m = ab(EU, text, q))) return { gesetz: `eu:${m[1] ?? m[2]}`, ende: q + m[0].length }
  const vertrag = vertragAb(text, q)
  if (vertrag) return vertrag
  const titel = benanntAb(text, q, namen)
  if (titel) return titel
  // Im Sozialgesetzbuch steht „des Zweiten Buches“ für das SGB II.
  if (eigen.gesetz?.startsWith('sgb_') && (m = ab(/([A-ZÄÖÜ][a-zäöüß]+) Buche?s(?: Sozialgesetzbuch)?/y, text, q)) && ordnungszahl(m[1])) {
    return { gesetz: namen.sgb[ordnungszahl(m[1])] ?? '?', ende: q + m[0].length }
  }
  const abk = abkuerzungAb(text, q, namen)
  if (abk) return abk
  // „§ 35 des Gesetzes“ in einer Verordnung zur Ausführung dieses Gesetzes.
  if ((m = ab(/Gesetzes(?! (?:über|zur|zum|vom|betreffend|gegen|für|zu|in|im|des|der))(?![\wäöüß-])/y, text, q))) return { gesetz: eigen.stammgesetz ?? zuletzt.gesetz ?? '?gesetz', ende: q + m[0].length }
  if ((m = ab(/(?:Gesetzes|Verordnung) (?:über|zur|zum|vom|betreffend|gegen|für|zu)/y, text, q))) return { gesetz: '?gesetz', ende: q + m[0].length }
  if ((m = ab(UNBEKANNT, text, q)) && (!ALLGEMEIN.has(stamm(m[1])) || NICHT_EIGEN.test(m[1]))) return { gesetz: `?${stamm(m[1])}`, ende: q + m[0].length }
  if ((m = ab(FREMD, text, q))) return { gesetz: `?${stamm(m[1])}`, ende: q + m[0].length }
  return null
}

// ---------- Aufzählungen von Paragrafen und Absätzen ----------

const START = /(§§?|Art\.|Art(?= \d)|Artikel[ns]?|Abs\.|Abs(?= \d)|Absatz(?:es)?|Absätzen?)\s*(?=\d)/g
const NUMMER = /(\d+[a-z]?)(?![\wäöüß/])(?!\.\d)/y
// Schifffahrtsrecht zählt „§ 16.06“.
const NUMMER_PUNKT = /(\d+\.\d{2}[a-z]?)(?![\wäöüß/])(?!\.\d)/y
const ABSATZ = /(?:Abs\.?|Absatz(?:es)?|Absätzen?)\s*(?=\d)/y
const UNTER = /(?:Satz(?:es)?|Sätzen?|Nr\.?|Nrn\.|Nummern?|Halbsatz|Halbs\.|Hs\.|Alternativen?|Alt\.|Unterabsatz|UAbs\.|Buchstaben?|Buchst\.|Doppelbuchstaben?|Dreifachbuchstaben?|Teilsatz|Spalten?|Spiegelstrich)\s*(?=[\da-z])/y
const ORDINAL = /(?:erster|zweiter|dritter|vierter|erste|zweite|dritte|letzter|letzte) (?:Halbsatz|Teilsatz|Alternative|Satz|Spiegelstrich)(?![a-zäöü])/y
const TRENNER = /\s*(?:,?\s*(?:und|oder|sowie|beziehungsweise|bzw\.|bis)|,)\s+/y

function aufzaehlung(text, p, art) {
  const an = (regex, q) => { const m = ab(regex, text, q); return m?.[0].length ? m : null; }
  const mehrere = art === '§§' || art === 'Artikeln', nurAbsatz = /^Abs/.test(art)
  const nummer = (q) => (/^§/.test(art) && ebene === 'vorschrift' ? an(NUMMER_PUNKT, q) : null) ?? an(NUMMER, q)
  const ziele = []
  let v = null, ebene = nurAbsatz ? 'absatz' : 'vorschrift', letzte = 0, ende = p, q = p, bis = false, komma = false, ohneTrenner = false, m
  const absatzMerken = (n) => {
    const z = ziele.at(-1)
    if (bis && z?.abs) z.absBis = n
    else if (z && z.v === v && !z.abs) z.abs = n
    else ziele.push({ v, abs: n })
  }
  // „§ 7 Abs. 2 und 3. Der …“: Die 3 mit Punkt kann eine Gliederungsnummer sein.
  // Sicher ist das, wenn die Nummer davor schon als Listennummer vorkam: „27. … nach § 50e Absatz 2 und 28. Entscheidungen“.
  const istGliederungsnummer = (ende, n) => q > p && ((komma ? /^\. / : /^\. [a-zäöü]/).test(text.slice(ende, ende + 3))
    || (n > 1 && /^\. [A-ZÄÖÜ]/.test(text.slice(ende, ende + 3)) && new RegExp(`(?:^|[,;:.] |und |oder )${n - 1}\\. [A-Za-zÄÖÜäöü]`).test(text.slice(0, p))))
  for (;;) {
    if ((m = an(ABSATZ, q))) {
      ebene = 'absatz'; q += m[0].length
      if (!(m = an(NUMMER, q))) break
      absatzMerken(m[1]); letzte = parseInt(m[1])
    } else if (v && /^Art/.test(art) && (m = an(/§§? ?(\d+[a-z]?)(?![\wäöüß])/y, q))) {
      v = ziele.at(-1).v = `${v}§${m[1]}`; ebene = 'vorschrift'
    } else if (ziele.length && (m = an(UNTER, q))) {
      ebene = 'unter'; q += m[0].length
      if (!(m = an(/(\d+[a-z]?|[a-z]{1,3})(?![\wäöüß])/y, q))) break
      letzte = parseInt(m[1]) || 0
    } else if (ziele.length && (m = an(ORDINAL, q))) {
      ebene = 'unter'
    } else if (!ohneTrenner && (m = nummer(q)) && !istGliederungsnummer(q + m[0].length, parseInt(m[1]))) {
      const n = parseInt(m[1])
      const neueVorschrift = !nurAbsatz && (ebene === 'vorschrift' || (mehrere && n > parseInt(v) && n !== letzte + 1 && !bis)
        || (art === 'Artikel' && ebene === 'absatz' && !bis && n > parseInt(v) && n > letzte + 9))
      if (neueVorschrift) {
        if (bis && ebene === 'vorschrift') ziele.at(-1).vBis = m[1]; else ziele.push({ v: m[1], abs: null })
        v = m[1]; ebene = 'vorschrift'
      } else if (ebene === 'absatz') absatzMerken(m[1])
      letzte = n
    } else if (ebene === 'unter' && !ohneTrenner && (m = an(/[a-z]{1,2}(?![\wäöüß.])/y, q)) && !/^(so|zu|an|in|im|am|es|er|ob|da|wo|um)$/.test(m[0])) {
      // weiterer Buchstabe
    } else break
    q += m[0].length; ende = q; bis = false
    if ((m = an(/ f{1,2}\./y, q))) { q += m[0].length; ende = q; }
    const trenner = an(TRENNER, q), leer = an(/\s+/y, q)
    ohneTrenner = !trenner
    if (trenner) { bis = /bis/.test(trenner[0]); komma = !/[a-z]/.test(trenner[0]); q += trenner[0].length; } else if (leer) q += leer[0].length; else break
  }
  return { ziele: ziele.filter((z) => z.v || z.abs), ende }
}

// ---------- Anlagen und Gliederungen ----------

const ANLAGE = /(?<![\wäöüß-])(Anlagen?|Anhang(?:e?s)?|Anhänge[n]?) ((?:\d+|[IVX]+|[A-Z])[a-zA-Z]?)(?![\wäöüß/])(?!\.\d)/g
const ANLAGE_OHNE = /(?<![\wäöüß-])(?:nach|gemäß|aus|laut|entsprechend|in Verbindung mit|in|Muster|zu|Tabelle \d+|Nummer \d+) (?:der|dem|des) (Anlage|Anhang(?:e?s)?)(?![\wäöüß-])(?! (?:\d|[IVX]+(?![a-zäöü])|[A-Z](?![\wäöüß])))/g
const ANLAGE_WEITER = /(,| und| oder| sowie| bis) (?:der |den |dem )?(?:Anlagen? |Anhang |Anhänge )?((?:\d+|[IVX]+|[A-Z])[a-zA-Z]?)(?![\wäöüß/])(?!\.\s?[a-zäöü\d])/y
const ANLAGE_UNTER = /,? (?:Teil|Abschnitt|Kapitel|Tabelle|Abs\.|Absatz|Nr\.|Nummern?|Buchstaben?|Buchst\.|Doppelbuchstabe|Satz|Spalten?|Liste|Ziffer)(?: (?:\d+(?:\.\d+)*[a-z]?|[IVX]+|[A-Za-z]{1,2}))(?![\wäöüß])(?:(?:,| und| oder| bis) (?:\d+(?:\.\d+)*[a-z]?|[a-z]{1,2})(?![\wäöüß.]))*/y

const EBENE = '(Buch|Teil|Kapitel|Abschnitt|Unterabschnitt|Titel|Untertitel)'
const GLIEDERUNG = new RegExp(`(?<![\\wäöüß-])(?:dieses (Buch|Teil|Kapitel|Abschnitt|Unterabschnitt|Titel|Untertitel)e?s|(?:de[sm]|im|zum|vom|das|den|der) ([A-ZÄÖÜ][a-zäöüß]+|\\d+\\.) ${EBENE}(?:e?s)?|${EBENE}(?:e?s|en?)? (\\d{1,2}[a-z]?|[IVX]+))(?![\\wäöüß/-])(?!\\.\\d)`, 'g')

const anlageName = (art, nummer) => `${/^Anl/.test(art) ? 'Anlage' : 'Anhang'}${nummer ? ` ${nummer}` : ''}`

function anlagenUndGliederungen(text, namen, eigen, gruppen, zuletzt, erwaehnt) {
  const neu = []
  const belegt = (p) => gruppen.some((g) => p >= g.von && p < g.ende) || neu.some((g) => p >= g.von && p < g.ende)
  const unterteilung = (p) => { let m; while ((m = ab(ANLAGE_UNTER, text, p))) p += m[0].length; return p; }
  for (const m of text.matchAll(ANLAGE)) {
    if (belegt(m.index)) continue
    const ziele = [{ v: anlageName(m[1], m[2]) }]
    let ende = unterteilung(m.index + m[0].length), w
    while ((w = ab(ANLAGE_WEITER, text, ende)) && !(/^[A-Z]$/.test(w[2]) && !/^[A-Z]$/.test(m[2]))) {
      if (w[1] === ' bis') ziele.at(-1).vBis = w[2]; else ziele.push({ v: anlageName(/Anl/.test(w[0]) ? 'Anlage' : /Anh/.test(w[0]) ? 'Anhang' : m[1], w[2]) })
      ende = unterteilung(ende + w[0].length)
    }
    const r = gesetzAb(text, ende, namen, eigen, zuletzt(m.index))
    neu.push({ von: m.index, ende: r?.ende ?? ende, art: 'Anlage', ziele, gesetz: r?.gesetz ?? null, benannt: Boolean(r) })
  }
  for (const m of text.matchAll(ANLAGE_OHNE)) {
    const von = m.index + m[0].length - m[1].length, name = anlageName(m[1])
    if (belegt(von)) continue
    const ende = von + m[1].length, r = gesetzAb(text, ende, namen, eigen, zuletzt(von))
    // „Anlage“ ist oft eine technische Anlage. Ohne Gesetzesname zählt sie nur, wenn das eigene Gesetz genau so eine Anlage hat.
    if (r || eigen.gibtEs?.(name)) neu.push({ von, ende: r?.ende ?? ende, art: 'Anlage', ziele: [{ v: name }], gesetz: r?.gesetz ?? null, benannt: Boolean(r) })
  }
  for (const m of text.matchAll(GLIEDERUNG)) {
    // „des Fünften Buches Sozialgesetzbuch“ ist ein Gesetz, keine Gliederung.
    if (belegt(m.index) || erwaehnt.some((e) => e.von < m.index + m[0].length && e.ende > m.index)) continue
    let ende = m.index + m[0].length, v
    if (m[1]) v = `dieses ${m[1]}`
    else {
      const nummer = m[2] ? ordnungszahl(m[2]) : m[5]
      if (!nummer) continue
      v = `${m[3] ?? m[4]} ${nummer}`
      let w
      // „Teil 1 Kapitel 2“ ist ein Ziel, nicht zwei.
      while ((w = ab(new RegExp(` ${EBENE}(?:e?s)? (\\d{1,2}[a-z]?|[IVX]+)(?![\\wäöüß/-])`, 'y'), text, ende))) { v += ` ${w[1]} ${w[2]}`; ende += w[0].length; }
    }
    const r = m[1] ? null : gesetzAb(text, ende, namen, eigen, zuletzt(m.index))
    // „Teil 1 der Abschlussprüfung“ ist keine Gliederung des Gesetzes.
    if (!r && (/^ (?:der|des) [A-ZÄÖÜ]/.test(text.slice(ende, ende + 6)) || !(m[1] || eigen.gibtEs?.(v)))) continue
    if (r && r.gesetz[0] === '?') continue
    neu.push({ von: m.index, ende: r?.ende ?? ende, art: 'Gliederung', ziele: [{ v }], gesetz: r?.gesetz ?? null, benannt: Boolean(r) })
  }
  return neu
}

// ---------- Zusammensetzen ----------

const NAECHSTES_GLIED = /^,? ?(?:(?:und|oder|sowie|bis|beziehungsweise) )?(?:auch )?(?:nach |gemäß |in |aus |mit |von )?(?:den |des |dem |der |die )?$/
const FRUEHERE_FASSUNG = /^[^.;§]{0,80}?in (?:der|ihrer|seiner) (?:(?:bis (?:zum|dahin|einschließlich)|vor dem|am|vom|ab dem|zuletzt)(?:[^.;§]|\d\.){0,60}?(?:geltenden |gültigen |anzuwendenden )?|damals geltenden |früheren |ursprünglichen )Fassung|^(?: des Gesetzes)? in der Fassung (?:(?:des|dieses) (?:Gesetzes|Artikels)|der (?:Bekanntmachung|Verordnung)) (?:vom )?\d/

export function erkennen(text, namen, eigen = {}) {
  // Ein Inhaltsverzeichnis zählt Überschriften auf und verweist nicht.
  if (/^Inhalts(?:übersicht|verzeichnis)/.test(eigen.vorschrift)) return []
  const gibtEs = eigen.gibtEs ?? (() => true)
  const fehlt = (g) => g.ziele.some((z) => z.v && !gibtEs(z.v, z.abs))
  const gruppen = []
  // Zuletzt vor Stelle p genanntes fremdes Gesetz und zuletzt genannter EU-Rechtsakt.
  const erwaehnt = []
  const zuletzt = (p) => {
    const vorher = erwaehnt.filter((e) => e.von < p)
    return { gesetz: vorher.findLast((e) => !/^(?:eu:|vertrag:|\?|=)/.test(e.gesetz))?.gesetz, eu: vorher.findLast((e) => e.gesetz.startsWith('eu:'))?.gesetz }
  }
  for (const w of text.matchAll(/(?<![\wäöüßÄÖÜ-])[A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]+/g)) {
    const eu = ab(EU, text, w.index)
    if (eu) {
      let ende = w.index + eu[0].length, m
      erwaehnt.push({ von: w.index, ende, gesetz: `eu:${eu[1] ?? eu[2]}` })
      while ((m = ab(EU_WEITER, text, ende))) { erwaehnt.push({ von: ende, ende: ende + m[0].length, gesetz: `eu:${m[1] ?? m[2]}` }); ende += m[0].length; }
      continue
    }
    if (erwaehnt.at(-1)?.ende > w.index) continue
    const vertrag = vertragAb(text, w.index)
    if (vertrag) { erwaehnt.push({ von: w.index, ...vertrag }); continue; }
    const t = titelAb(text, w.index, namen)
    if (t && /gesetz|ordnung|buch|vertrag|statut/i.test(text.slice(w.index, t.ende))) erwaehnt.push({ von: w.index, ...t })
  }
  // „des Vierten und des Siebten Buches Sozialgesetzbuch“, „des Fünften, Sechsten und Elften Buches Sozialgesetzbuch“
  for (const w of text.matchAll(/((?:[A-ZÄÖÜ][a-zäöüß]+(?:,| und| oder| sowie) (?:des |dem )?)+)[A-ZÄÖÜ][a-zäöüß]+ Buch(?:e?s)? (?:des )?Sozialgesetzbuch/g)) {
    for (const z of w[1].matchAll(/[A-ZÄÖÜ][a-zäöüß]+/g)) {
      const n = ordnungszahl(z[0]), von = w.index + z.index
      if (n && namen.sgb[n] && !erwaehnt.some((e) => von >= e.von && von < e.ende)) erwaehnt.push({ von, ende: von + z[0].length, gesetz: namen.sgb[n] })
    }
  }
  erwaehnt.sort((a, b) => a.von - b.von)
  const gesetz = (p, von) => gesetzAb(text, p, namen, eigen, zuletzt(von))

  let m
  START.lastIndex = 0
  while ((m = START.exec(text))) {
    const liste = aufzaehlung(text, m.index + m[0].length, m[1])
    if (!liste.ziele.length) continue
    const g = { von: m.index, ende: liste.ende, art: m[1][0] === '§' ? '§' : /^Art/.test(m[1]) ? 'Art' : 'Abs', ziele: liste.ziele, gesetz: null, benannt: false }
    let r = gesetz(g.ende, g.von)
    if (g.art === 'Abs') {
      // „Absatz 2 des § 5“, „Absatz 1 Satz 2 dieses Paragrafen“ oder „§ 66 Absatz 6 …, auch in Verbindung mit Absatz 7“.
      const vorschrift = ab(/ (?:des|der) (§|Artikels) (\d+[a-z]?)(?![\wäöüß])/y, text, g.ende), vor = gruppen.at(-1)
      if (vorschrift) {
        g.art = vorschrift[1] === '§' ? '§' : 'Art'
        g.ziele.forEach((z) => { z.v = vorschrift[2]; })
        g.ende += vorschrift[0].length
        r = gesetz(g.ende, g.von)
      } else if (vor && vor.art !== 'Abs' && vor.ziele.at(-1).v) {
        const dazwischen = text.slice(vor.ende, g.von)
        const angehaengt = !vor.benannt && vor.ziele.at(-1).abs && /^,? ?(?:(?:jeweils |auch |und |oder |jeweils auch )?in Verbindung mit|und|oder|sowie)(?: nach)?(?: de[mn])? $/.test(dazwischen)
        const fremdBenannt = r && r.gesetz !== '=' && dazwischen.length < 90
        if (angehaengt || fremdBenannt) {
          g.ziele.forEach((z) => { z.v = vor.ziele.at(-1).v; })
          g.art = vor.art
          if (fremdBenannt && !vor.benannt) vor.gesetz = r.gesetz
        } else r = null
      } else r = null
    }
    // „§ 34a Absatz 1, der Gewerbeordnung“: nur wenn es das Ziel im eigenen Gesetz nicht gibt.
    if (!r && g.art !== 'Abs' && text[g.ende] === ',' && fehlt(g)) r = gesetz(g.ende + 1, g.von)
    // „des Kreditwesengesetzes, soweit sie nach dessen § 2 …“
    if (!r && g.art !== 'Abs' && /(?:dessen|deren) $/.test(text.slice(Math.max(0, g.von - 7), g.von))) { const vorher = erwaehnt.findLast((e) => e.von < g.von); if (vorher) r = { gesetz: vorher.gesetz, ende: g.ende }; }
    if (r) { g.gesetz = r.gesetz; g.ende = r.ende; g.benannt = true; }
    gruppen.push(g)
    START.lastIndex = Math.max(g.ende, m.index + 1)
  }

  // „§ 5, § 7 und § 9 des X“: Das Gesetz gilt für alle Glieder der Aufzählung.
  for (let i = gruppen.length - 2; i >= 0; i--) {
    const a = gruppen[i], b = gruppen[i + 1]
    if (a.benannt || a.gesetz || !b.gesetz || a.art !== b.art || a.art === 'Abs') continue
    const dazwischen = text.slice(a.ende, b.von).replace(/^ ?\([^()]*\)/, '')
    // Fehlt das Ziel im eigenen Gesetz, darf der Name auch nach „in Verbindung mit …“ stehen.
    const weit = b.gesetz !== '=' && dazwischen.length < 80 && !/[.;:]/.test(dazwischen) && fehlt(a)
    if (NAECHSTES_GLIED.test(dazwischen) || weit) a.gesetz = b.gesetz
  }
  // „aus dem Waffengesetz: a) Straftaten nach § 51 …“: Das Gesetz steht vor der Liste.
  const listenkopf = erwaehnt.filter((e) => /^ ?(?:\([^()]*\) ?)?[^.;:§]{0,60}:/.test(text.slice(e.ende)) && !/^(?:eu:|vertrag:)/.test(e.gesetz))
    .map((e) => ({ ...e, sicher: /(?:aus|nach|in) (?:dem|der) $/.test(text.slice(Math.max(0, e.von - 9), e.von)) && /^ ?(?:\([^()]*\) ?)?:/.test(text.slice(e.ende)) }))
  for (const g of gruppen) {
    if (g.gesetz || g.art === 'Abs') continue
    const kopf = listenkopf.findLast((e) => e.ende <= g.von)
    if (kopf && !/[a-zäöüß)]\. [A-ZÄÖÜ]/.test(text.slice(kopf.ende, g.von)) && (kopf.sicher || fehlt(g))) g.gesetz = kopf.gesetz
  }
  // Artikel ohne Gesetz in einem Paragrafengesetz: „nach Artikel 4 und nach Artikel 8 der Verordnung (EU) …“ im selben Satz,
  // sonst der zuletzt genannte Rechtsakt mit Artikeln („Wer gegen die Verordnung (EU) … verstößt, indem er 1. entgegen Artikel 35 …“).
  if (eigen.art !== 'Art') gruppen.forEach((g, i) => {
    if (g.art !== 'Art' || g.gesetz) return
    const vorher = erwaehnt.findLast((e) => e.von < g.von && /^(?:eu:|vertrag:|gg$|bgbeg$)/.test(e.gesetz))
      ?? gruppen.slice(0, i).findLast((x) => x.art === 'Art' && x.gesetz && !/^\?$/.test(x.gesetz))
    const satzanfang = text.slice(0, g.von).search(/(?:[a-zäöüß)]\. (?=[A-ZÄÖÜ])|[;:] )(?!.*(?:[a-zäöüß)]\. (?=[A-ZÄÖÜ])|[;:] ))/s)
    const nachher = gruppen.slice(i + 1).find((x) => x.art === 'Art' && x.benannt)
    const imSatz = nachher && nachher.von - g.von < 300 && !/[a-zäöüß)]\. [A-ZÄÖÜ]|;/.test(text.slice(g.ende, nachher.von))
    g.gesetz = (imSatz && !(vorher && vorher.von > satzanfang) ? nachher : vorher ?? null)?.gesetz ?? null
  })
  // Tarifverträge und Tabellen in Anlagen haben eigene Paragrafen oder meinen ein anderes Gesetz: lieber offen lassen als falsch zuordnen.
  if (eigen.fremdeZaehlung) for (const g of gruppen) if (!g.gesetz && g.art !== 'Abs') g.gesetz = '?'

  gruppen.push(...anlagenUndGliederungen(text, namen, eigen, gruppen, zuletzt, erwaehnt))
  // Eine Anlage, die das eigene Gesetz nicht hat, gehört zu einem Gesetz, das später im Satz steht
  // („Anlage I Vorbemerkung Nummer 8 des Bundesbesoldungsgesetzes“), sonst zum zuletzt genannten EU-Rechtsakt.
  for (const g of gruppen) {
    if (g.gesetz || g.ziele.every((z) => gibtEs(z.v ?? eigen.vorschrift, z.abs))) continue
    if (g.art === 'Anlage') {
      const spaeter = erwaehnt.find((e) => e.von >= g.ende && e.von - g.ende < 130 && /(?:des|der) $/.test(text.slice(0, e.von)) && !/[a-zäöüß)]\. [A-ZÄÖÜ]|;/.test(text.slice(g.ende, e.von)))
      g.gesetz = spaeter?.gesetz ?? (g.ziele[0].v.startsWith('Anhang') ? zuletzt(g.von).eu : null) ?? '?'
    } else if (g.art === 'Abs' && /^(?:Anlage|Anhang)/.test(eigen.vorschrift)) g.gesetz = '?'
  }
  // „im folgenden Absatz“, „des vorstehenden Absatzes“
  for (const w of text.matchAll(/(?<![\wäöüß])(folgenden|nachfolgenden|nachstehenden|vorstehenden|vorhergehenden|vorigen|vorangehenden) Absatz(?:es)?(?![\wäöüß])/g)) {
    const jetzt = parseInt(eigen.absatz)
    if (jetzt) gruppen.push({ von: w.index, ende: w.index + w[0].length, art: 'Abs', ziele: [{ v: null, abs: String(jetzt + (/^(?:folg|nach)/.test(w[1]) ? 1 : -1)) }], gesetz: null })
  }
  gruppen.sort((a, b) => a.von - b.von)

  const aus = []
  for (const g of gruppen) for (const z of g.ziele) {
    const eigene = g.art === 'Abs' || g.art === 'Anlage' || g.art === 'Gliederung' || g.art === (eigen.art ?? '§')
    const ziel = g.gesetz === eigen.gesetz ? '=' : g.gesetz ?? (eigene ? '=' : '?')
    aus.push({
      gesetz: ziel, v: z.v ?? eigen.vorschrift, vBis: z.vBis ?? null, abs: z.abs ?? null, absBis: z.absBis ?? null,
      von: g.von, wortlaut: text.slice(g.von, g.ende), fruehereFassung: FRUEHERE_FASSUNG.test(text.slice(g.ende, g.ende + 220)),
    })
  }
  // Ganze Gesetze, EU-Rechtsakte und Verträge ohne Einzelvorschrift.
  for (const e of erwaehnt) {
    if (e.gesetz === eigen.gesetz || gruppen.some((g) => e.von >= g.von && e.von < g.ende)) continue
    aus.push({ gesetz: e.gesetz, v: null, vBis: null, abs: null, absBis: null, von: e.von, wortlaut: text.slice(e.von, e.ende).replace(/^(?:,| und| oder| sowie) /, ''), fruehereFassung: false })
  }
  return aus.sort((a, b) => a.von - b.von)
}

export const schluessel = (z) => `${z.gesetz} ${z.v ?? ''}${z.vBis ? `-${z.vBis}` : ''}${z.abs ? `/${z.abs}${z.absBis ? `-${z.absBis}` : ''}` : ''}`.trim()

// ---------- Umgebung einer Vorschrift ----------

// Kurze Bezeichnung für Kennungen: „§ 5“ → „5“, „Art 6“ → „6“, „Anlage 1 (zu § 3)“ → „Anlage 1“.
export function vorschriftName(bez) {
  const p = bez.match(/^(?:§§?|Art\.?|Artikel) ?(\d+(?:\.\d{2})?[a-z]*)/)
  if (p) return p[1]
  const a = bez.match(/^(Anlage|Anhang)(?: ((?:\d+|[IVX]+|[A-Z])[a-zA-Z]?)(?![\wäöüß]))?/)
  return a ? `${a[1]}${a[2] ? ` ${a[2]}` : ''}` : bez
}
export function gliederungName(bez) {
  const nach = bez.match(new RegExp(`^${EBENE} (\\d+[a-z]?|[IVX]+)`)), vor = bez.match(new RegExp(`^(\\S+) ${EBENE}`))
  return nach ? `${nach[1]} ${nach[2]}` : vor && ordnungszahl(vor[1]) ? `${vor[2]} ${ordnungszahl(vor[1])}` : bez
}

export function umgebung(g, namen) {
  const absaetze = new Map()
  for (const v of g.vorschriften) {
    const name = vorschriftName(v.bez)
    if (!absaetze.has(name)) absaetze.set(name, new Set())
    for (const a of v.absaetze) absaetze.get(name).add(a.nr)
  }
  // Anlagen, die selbst mit „§ 1“ beginnen oder überwiegend Paragrafen nennen, die das Gesetz nicht hat.
  const fremd = new Set()
  for (const v of g.vorschriften) if (/^(?:Anlage|Anhang)/.test(v.bez)) {
    const t = v.absaetze.map((a) => a.text).join(' '), genannt = [...t.matchAll(/§ (\d+[a-z]?)(?![\wäöüß])(?: (?:Absatz|Abs\.) (\d+[a-z]?))?/g)]
    const fehlend = genannt.filter(([, n, a]) => !absaetze.has(n) || (a && !absaetze.get(n).has(a)))
    if (/(?:^|[^a-zäöü,] )§ 1 [A-ZÄÖÜ]/.test(t) || (genannt.length > 2 && fehlend.length > genannt.length / 2)) fremd.add(v.bez)
  }
  const teile = new Set(g.gliederung.map((x) => gliederungName(x.bez)))
  const gibtEs = (v, abs) => {
    if (teile.has(v) || /^(?:Buch|Teil|Kapitel|Abschnitt|Unterabschnitt|Titel|Untertitel) /.test(v) && [...v.matchAll(/(\S+) (\S+)/g)].every((t) => teile.has(t[0]))) return true
    const a = absaetze.get(v)
    return Boolean(a) && (!abs || a.has(abs))
  }
  const art = g.kuerzel === 'gg' || g.vorschriften.filter((v) => /^Art/.test(v.bez)).length > g.vorschriften.filter((v) => /^§/.test(v.bez)).length ? 'Art' : '§'
  const istVerordnung = /verordnung|ordnung/i.test(g.titel.slice(0, 60)) && !/^(?:Gesetz|.*gesetz(?:buch)?(?: |$))/.test(g.titel)
  let stammgesetz = null
  if (istVerordnung) for (const w of g.titel.matchAll(/(?<=des )[A-ZÄÖÜ][\wäöüß-]+/g)) { const t = titelAb(g.titel, w.index, namen); if (t && t.gesetz !== g.kuerzel) { stammgesetz = t.gesetz; break; } }
  return (bez, absatz = null) => ({ gesetz: g.kuerzel, art: /^Art/.test(bez) ? 'Art' : art, vorschrift: vorschriftName(bez), absatz, gibtEs, istVerordnung, stammgesetz, fremdeZaehlung: fremd.has(bez) })
}
