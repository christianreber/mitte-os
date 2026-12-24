// Liest eine XML-Datei von gesetze-im-internet.de und liefert Gesetz, Gliederung, Vorschriften und Absätze.

const ZEICHEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const entschluesseln = (t) => t.replace(/&(#x?[0-9a-f]+|\w+);/gi, (ganz, n) => {
  if (n[0] !== '#') return ZEICHEN[n] ?? ganz
  return String.fromCodePoint(n[1].toLowerCase() === 'x' ? parseInt(n.slice(2), 16) : Number(n.slice(1)))
})

// Kleiner Baumleser. Das Format ist maschinell erzeugt und kommt ohne CDATA und eigene Entitäten aus.
export function baum(xml) {
  const wurzel = { name: '#', attr: {}, kinder: [] }
  const stapel = [wurzel]
  for (const [, kommentar, zu, name, attr, leer, text] of xml.matchAll(
    /(<!--[\s\S]*?-->|<[?!][^>]*>)|<(\/?)([\w:-]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (kommentar) continue
    const oben = stapel.at(-1)
    if (text !== undefined) { oben.kinder.push(entschluesseln(text)); continue; }
    if (zu) {
      if (oben.name !== name) throw new Error(`Unerwartetes Ende </${name}> in <${oben.name}>`)
      stapel.pop()
      continue
    }
    const knoten = { name, attr: {}, kinder: [] }
    for (const [, k, a, b] of attr.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) knoten.attr[k] = entschluesseln(a ?? b)
    oben.kinder.push(knoten)
    if (!leer) stapel.push(knoten)
  }
  if (stapel.length !== 1) throw new Error('Unvollständige XML-Datei')
  return wurzel
}

const kind = (k, name) => k?.kinder.find((e) => e.name === name)
const kinder = (k, name) => (k?.kinder ?? []).filter((e) => e.name === name)
const BLOCK = new Set(['Footnote', 'DT', 'DD', 'LA', 'DL', 'BR', 'entry', 'row', 'table', 'P', 'Title', 'pre'])
const OHNE = new Set(['FnR', 'FnArea', 'IMG', 'FILE', 'kommentar'])
const roh = (k) => typeof k === 'string' ? k : OHNE.has(k.name) ? ''
  : BLOCK.has(k.name) ? ` ${k.name === 'Footnote' ? `Fußnote${k.attr.FnZ ? ` ${k.attr.FnZ}` : ''}: ` : ''}${k.kinder.map(roh).join('')} ` : k.kinder.map(roh).join('')
export const text = (k) => k ? roh(k).replace(/\s+/g, ' ').trim() : ''

const absatzNummer = /^\((\d+[a-z]*)\)\s*/

// „2“ → „3“ oder „2a“, „2a“ → „2b“ oder „3“.
const folgtAuf = (neu, alt) => {
  const [, n, nb] = neu.match(/^(\d+)([a-z]*)$/), [, a, ab] = alt.match(/^(\d+)([a-z]*)$/)
  return n === a ? nb === (ab ? String.fromCharCode(ab.charCodeAt(0) + 1) : 'a') : Number(n) === Number(a) + 1 && !nb
}
// Manche Absätze stehen ohne eigenes Element mitten im vorigen: „…</DL>(2a) Zusätzlich …“.
function teilen(p) {
  const teile = [{ name: p.name, kinder: [] }]
  let nummer = text(p).match(absatzNummer)?.[1]
  p.kinder.forEach((k, i) => {
    const neu = nummer && i && typeof k === 'string' && typeof p.kinder[i - 1] !== 'string' && k.match(/^\s*\((\d+[a-z]?)\) [A-ZÄÖÜ]/)?.[1]
    if (neu && folgtAuf(neu, nummer)) { teile.push({ name: p.name, kinder: [] }); nummer = neu; }
    teile.at(-1).kinder.push(k)
  })
  return teile
}

function absaetze(inhalt, bez) {
  const liste = []
  for (const kindknoten of inhalt?.kinder ?? []) {
    if (typeof kindknoten === 'string') { if (kindknoten.trim()) liste.push({ nr: null, text: kindknoten.trim() }); continue; }
    for (const p of kindknoten.name === 'P' && /^(?:§|Art)/.test(bez) ? teilen(kindknoten) : [kindknoten]) {
      const t = text(p)
      if (!t) continue
      const nr = p.name === 'P' ? t.match(absatzNummer)?.[1] : null
      // Ein Textteil ohne eigene Nummer gehört zum Absatz davor.
      if (!nr && liste.length) liste.at(-1).text += `\n${t}`
      else liste.push({ nr: nr ?? null, text: nr ? t.replace(absatzNummer, '') : t })
    }
  }
  return liste
}

// Liefert Kopfdaten, Gliederung und Vorschriften. Eine Vorschrift nennt die Stelle ihrer Gliederungseinheit in der Liste.
export function gesetzAusXml(xml, kuerzel) {
  const [dok] = kinder(baum(xml), 'dokumente')
  const [kopf, ...rest] = kinder(dok, 'norm')
  const m = kind(kopf, 'metadaten')
  const fund = kinder(m, 'fundstelle').find((f) => f.attr.typ === 'amtlich') ?? kind(m, 'fundstelle')
  const gesetz = {
    kuerzel, abk: text(kind(m, 'amtabk')) || text(kind(m, 'jurabk')), jurabk: text(kind(m, 'jurabk')),
    titel: text(kind(m, 'langue')), kurztitel: text(kind(m, 'kurzue')) || null,
    ausfertigung: text(kind(m, 'ausfertigung-datum')),
    fundstelle: `${text(kind(fund, 'periodikum'))} ${text(kind(fund, 'zitstelle'))}`.trim(),
    stand: kinder(m, 'standangabe').map((s) => text(kind(s, 'standkommentar'))).filter(Boolean),
    gliederung: [], vorschriften: [],
  }
  for (const n of rest) {
    const md = kind(n, 'metadaten')
    const g = kind(md, 'gliederungseinheit'), teil = text(kind(g, 'gliederungsbez')), name = text(kind(md, 'enbez'))
    if (g) {
      // Je drei Ziffern der Kennzahl stehen für eine Ebene.
      const neu = { ebene: Math.ceil(text(kind(g, 'gliederungskennzahl')).length / 3), bez: teil, titel: text(kind(g, 'gliederungstitel')) }
      const letzter = gesetz.gliederung.at(-1), wiederholt = name && letzter?.ebene === neu.ebene && letzter.bez === neu.bez
      if (!wiederholt && (teil !== '-' || neu.titel)) gesetz.gliederung.push(neu)
    }
    // Manche Einträge sind Überschrift und Vorschrift zugleich: „Art 229“ mit „§ 5“ ist Art. 229 § 5, „Art 55“ trägt den Text selbst.
    // Bei anderen Überschriften ist der Text meist ein amtlicher Hinweis: „Zu Titel 1“.
    const bez = (/^Art/.test(teil) && name ? `${teil} ${name}` : name) || (g ? (/^Art/.test(teil) ? teil : /\p{L}/u.test(teil) ? `Zu ${teil}` : 'Eingangsformel') : text(kind(md, 'titel')))
    const quelle = kind(kind(n, 'textdaten'), 'text')
    // Amtliche Fußnoten stehen hinter dem Text und gehören zum letzten Absatz.
    const inhalt = absaetze({ kinder: [...kind(quelle, 'Content')?.kinder ?? [], ...kinder(quelle, 'Footnotes')] }, bez)
    if (g && !name && !inhalt.some((a) => a.text && a.text !== '-')) continue
    gesetz.vorschriften.push({ bez, titel: text(kind(md, 'titel')) || (g && !name ? text(kind(g, 'gliederungstitel')) : ''), gliederung: gesetz.gliederung.length - 1, absaetze: inhalt })
  }
  return gesetz
}
