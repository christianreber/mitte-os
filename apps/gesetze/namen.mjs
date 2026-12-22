// Verzeichnis der Gesetzesnamen: ordnet Titel, Kurztitel und Abkürzungen dem Kürzel von gesetze-im-internet.de zu.

// „Gewerbeordnung“, „der Gewerbeordnung“, „Grundgesetzes“: auf eine gemeinsame Form bringen.
export const stamm = (wort) => {
  const klein = wort.toLowerCase().replace(/ß/g, 'ss')
  return klein.length > 4 ? klein.replace(/(es|en|er|em|s|e|n|m)$/, '') : klein
}
const WORT = /[A-Za-zÄÖÜäöüß0-9-]+/g
export const staemme = (text) => (text.match(WORT) ?? []).map(stamm)

// Allein stehend bezeichnen diese Wörter kein bestimmtes Gesetz.
export const ALLGEMEIN = new Set(['Verordnung', 'Gesetz', 'Rechtsverordnung', 'Anordnung', 'Ordnung', 'Geschäftsordnung', 'Rechtsordnung',
  'Rangordnung', 'Tagesordnung', 'Hausordnung', 'Bundesgesetz', 'Landesgesetz', 'Gesetzbuch', 'Grundbuch', 'Unordnung', 'Zuordnung',
  'Prüfungsordnung', 'Reichsgesetz', 'Einführungsgesetz', 'Ausführungsgesetz', 'Durchführungsverordnung', 'Ausbildungsordnung',
  'Haushaltsgesetz', 'Änderungsgesetz', 'Zustimmungsgesetz', 'Vertrag', 'Abkommen', 'Übereinkommen', 'Protokoll'].map(stamm))

const ORDNUNG = ['Erste', 'Zweite', 'Dritte', 'Vierte', 'Fünfte', 'Sechste', 'Siebte', 'Achte', 'Neunte', 'Zehnte', 'Elfte', 'Zwölfte',
  'Dreizehnte', 'Vierzehnte', 'Fünfzehnte', 'Sechzehnte']
// „Zweiten“ → 2, „8.“ → 8, „Zwölfter“ → 12.
export function ordnungszahl(wort) {
  if (/^\d+\.?$/.test(wort)) return parseInt(wort)
  const i = ORDNUNG.findIndex((o) => new RegExp(`^${o}[rsnm]?$`, 'i').test(wort.replace(/^Siebente/, 'Siebte')))
  return i < 0 ? null : i + 1
}

// namen: [Kürzel, Abkürzung, Titel] je Gesetz. kurztitel: [Abkürzung, Kurztitel] aus dem Rechtsinformationsportal. gesetze: die Kopfdaten.
export function namensverzeichnis({ namen, kurztitel, gesetze }) {
  const titel = new Map(), abkuerzung = new Map()
  const merken = (name, kuerzel, vorrang = false) => {
    const s = staemme(name)
    if (!s.length || (s.length === 1 && ALLGEMEIN.has(s[0]))) return
    const schluessel = s.join(' ')
    if (vorrang || !titel.has(schluessel)) titel.set(schluessel, kuerzel)
  }
  // Manche Namen gehören zu mehreren Gesetzen, „AEG“ zum Beispiel zu denen von 1951 und 1993. Dann gilt das neuere.
  // Eine Abkürzung gehört zuerst zu dem Gesetz, dessen Kürzel ihr entspricht: „BKV“ zu „bkv“, nicht zu „kraftfausbv_2001“.
  const vom = new Map(gesetze.map((g) => [g.kuerzel, g.ausfertigung ?? '']))
  const passt = ([kuerzel, abk]) => kuerzel.replace(/_\d{4}$/, '') === abk.toLowerCase()
  const nachDatum = namen.toSorted(([a], [b]) => (vom.get(b) ?? '').localeCompare(vom.get(a) ?? '') || a.localeCompare(b))
  for (const eintrag of [...nachDatum.filter(passt), ...nachDatum]) if (!abkuerzung.has(eintrag[1])) abkuerzung.set(eintrag[1], eintrag[0])
  for (const [kuerzel, , lang] of nachDatum) {
    merken(lang, kuerzel)
    merken(lang.replace(/\s*\(.*$/, ''), kuerzel)
  }
  for (const [abk, name] of kurztitel) if (abkuerzung.has(abk)) merken(name, abkuerzung.get(abk))
  for (const g of gesetze) {
    // Alte Kurztitel-Zusätze wie „(BGB)“ oder „- KWG“ gehören nicht zum Namen.
    for (const name of [g.titel, g.kurztitel, g.kurztitel?.replace(/\s*[(–-]\s*[A-ZÄÖÜ][\wÄÖÜäöü-]*\)?$/, '')]) if (name) merken(name, g.kuerzel, name !== g.titel)
    for (const abk of [g.abk, g.jurabk]) if (abk && !abkuerzung.has(abk)) abkuerzung.set(abk, g.kuerzel)
  }
  if (abkuerzung.has('GG')) merken('Grundgesetz', abkuerzung.get('GG'), true)
  // „Sozialgesetzbuch“ allein meint alle Bücher, nicht das Erste.
  titel.delete('sozialgesetzbuch')
  const sgb = {}
  for (let i = 1; i <= 14; i++) {
    sgb[i] = abkuerzung.get(`SGB ${i}`) ?? `sgb_${i}`
    for (const zusatz of ['', 'des ']) merken(`${ORDNUNG[i - 1]}n Buches ${zusatz}Sozialgesetzbuch`, sgb[i], true)
  }
  // Längste Wortzahl je Anfangswort, damit die Suche im Text kurz bleibt.
  const anfang = new Map()
  for (const schluessel of titel.keys()) {
    const w = schluessel.split(' ')
    anfang.set(w[0], Math.max(anfang.get(w[0]) ?? 0, w.length))
  }
  return { titel, abkuerzung, anfang, sgb }
}

// Längster bekannter Titel, der genau an Stelle p beginnt.
export function titelAb(text, p, namen) {
  const woerter = [...text.slice(p, p + 400).matchAll(WORT)]
  if (!woerter.length || woerter[0].index !== 0) return null
  const laenge = namen.anfang.get(stamm(woerter[0][0]))
  if (!laenge) return null
  const s = woerter.slice(0, laenge).map((w) => stamm(w[0]))
  for (let n = s.length; n; n--) {
    const kuerzel = namen.titel.get(s.slice(0, n).join(' '))
    if (kuerzel) return { gesetz: kuerzel, ende: p + woerter[n - 1].index + woerter[n - 1][0].length }
  }
  return null
}
