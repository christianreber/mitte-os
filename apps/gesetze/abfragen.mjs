// Beantwortet Fragen an den Graphen: Fundstellen verstehen, suchen, lesen, Verweisen folgen und Wege finden.
import { DatabaseSync } from 'node:sqlite'
import { staemme } from './namen.mjs'

// Eine Meldung, mit der ein Agent etwas anfangen kann. Alles andere ist ein Programmfehler.
export class Hinweis extends Error {}

const SEITE = 50
const LAENGE = 40_000
const SCHRITTE = 6
// Eine Vorschrift mit ihren Absätzen.
const TEILE = "(SELECT ?1 UNION ALL SELECT nr FROM knoten WHERE eltern = ?1 AND art = 'absatz')"
const ROEMISCH = { I: 1, V: 5, X: 10 }
const zahl = (roemisch) => [...roemisch].reduce((summe, z, i, alle) => summe + (ROEMISCH[z] < (ROEMISCH[alle[i + 1]] ?? 0) ? -1 : 1) * ROEMISCH[z], 0)
const STATUS = {
  fehlt: 'Diese Stelle gibt es im heutigen Text nicht.',
  unklar: 'Das Ziel ließ sich nicht sicher bestimmen.',
  extern: 'EU-Recht oder Vertrag, nicht Teil dieser Sammlung.',
}
// Diese Wörter stehen in fast jeder Vorschrift und helfen bei der Suche nicht.
const FUELLWOERTER = new Set(('aber als am an auch auf aus bei beim bin darf das dass dem den der des die ein eine einem einen einer eines er es für gibt habe haben hat ich im in ist ' +
  'kann können man mein mit muss nach nicht oder sich sie sind so über um und vom von wann was welche welcher welches wenn wer werden wie wird wo zu zum zur').split(' '))

export function link(kuerzel, bez, id = '') {
  const seite = `https://www.gesetze-im-internet.de/${kuerzel}/`
  if (!bez || id.includes('~')) return seite
  const paragraf = bez.match(/^§ (\d+[a-z]*)$/), artikel = bez.match(/^Art (\d+[a-z]*)(?: § (\d+[a-z]*))?$/), anlage = bez.match(/^Anlage(?: (\d+[a-z]?|[IVX]+))?(?= \(|$)/)
  if (paragraf) return `${seite}__${paragraf[1]}.html`
  if (artikel) return `${seite}art_${artikel[1]}${artikel[2] ? `__${artikel[2]}` : ''}.html`
  if (anlage) return `${seite}anlage${anlage[1] ? `_${anlage[1].toLowerCase()}` : ''}.html`
  return seite
}

// „§ 433 Abs. 1 Satz 2 BGB“ → { vorschrift: '433', absatz: '1', gesetz: 'BGB' }
export function fundstelleZerlegen(text) {
  let rest = text.replace(/\s+/g, ' ').trim(), vorschrift = null, absatz = null
  const heraus = (muster, nehmen) => { const m = rest.match(muster); if (m) { rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`; nehmen?.(m) } return m }
  heraus(/(?:§§?|\b[Aa]rt(?:ikels?|\.)?|\b[Pp]aragra(?:f|ph)(?:en|s)?) ?(\d+(?:\.\d{2})?(?: ?[a-z])?)(?![\wäöüß])(?: ?§§? ?(\d+[a-z]?)(?![\wäöüß]))?(?: ([IVX]+[a-z]?)(?= |$))?/, (m) => {
    vorschrift = m[1].replace(' ', '') + (m[2] ? `§${m[2]}` : '')
    if (m[3]) absatz = String(zahl(m[3].replace(/[a-z]/, ''))) + (m[3].match(/[a-z]/)?.[0] ?? '')
  }) ?? heraus(/\b(Anlage|Anhang)(?: ((?:\d+|[IVX]+|[A-Z])[a-zA-Z]?)(?![\wäöüß]))?/, (m) => { vorschrift = m[1] + (m[2] ? ` ${m[2]}` : '') })
  if (vorschrift) {
    heraus(/\b[Aa]bs(?:atz(?:es)?|\.)? ?(\d+[a-z]?)(?![\wäöüß])|\((\d+[a-z]?)\)/, (m) => { absatz = m[1] ?? m[2] })
    while (heraus(/\b(?:Satz|S\.|Nr\.?|Nummer|Buchst(?:abe|\.)|[Ll]it\.|Halbsatz|Hs\.|Alt(?:ernative|\.)) ?\d*[a-z]{0,2}(?![\wäöüß])/));
  }
  const gesetz = rest.replace(/\s+/g, ' ').replace(/^[\s,;]*(?:(?:im|in|aus|de[srm]|die|das) )*/, '').replace(/[\s,;.]+$/, '')
  return { vorschrift, absatz, gesetz }
}

export function abfragen(datei) {
  const db = new DatabaseSync(datei, { readOnly: true }), vorbereitet = new Map()
  const befehl = (sql) => vorbereitet.get(sql) ?? vorbereitet.set(sql, db.prepare(sql)).get(sql)
  const alle = (sql, ...werte) => befehl(sql).all(...werte), eine = (sql, ...werte) => befehl(sql).get(...werte)
  const { abgerufen, gesetze } = JSON.parse(eine("SELECT wert FROM angabe WHERE name = 'stand'").wert)
  const tag = abgerufen.slice(0, 10)

  const kopf = (kuerzel) => eine('SELECT * FROM gesetz WHERE kuerzel = ?', kuerzel)
  const knoten = (nr) => eine('SELECT * FROM knoten WHERE nr = ?', nr)
  const zurKennung = (id) => eine('SELECT * FROM knoten WHERE id = ?', id)
  const gesetzKurz = (g) => ({ kennung: g.kuerzel, abkuerzung: g.abk, titel: g.kurztitel ?? g.titel })
  // Anzeige für Menschen: „§ 433 Abs. 1 BGB“.
  const zeigen = (k) => {
    const { abk } = kopf(k.gesetz)
    if (k.art === 'gesetz') return abk
    if (k.art === 'absatz') return `${knoten(k.eltern).bez} Abs. ${k.bez.slice(1, -1)} ${abk}`
    return `${k.bez} ${abk}`
  }
  const angaben = (k) => ({ fundstelle: zeigen(k), kennung: k.id, ...(k.titel && { titel: k.titel }) })
  const herkunft = (kuerzel) => ({ abgerufen: tag, hinweis: 'Nicht amtliche Fassung von gesetze-im-internet.de. Maßgeblich ist das Bundesgesetzblatt.', ...(kuerzel && { stand: kopf(kuerzel).stand || null }) })

  function gesetzeMitWorten(text, anzahl) {
    const worte = text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((w) => !FUELLWOERTER.has(w)) ?? []
    if (!worte.length) return []
    const inhalt = "' ' || lower(abk || ' ' || coalesce(kurztitel, '') || ' ' || titel)"
    return alle(`SELECT * FROM gesetz WHERE ${worte.map(() => `instr(${inhalt}, ?)`).join(' AND ')} ORDER BY length(titel) LIMIT ?`, ...worte, anzahl).map(gesetzKurz)
  }

  function gesetzFinden(name) {
    const klein = name.toLowerCase().trim()
    if (!klein) throw new Hinweis('Das Gesetz fehlt. Beispiel: „§ 433 Abs. 1 BGB“.')
    if (kopf(klein)) return klein
    const treffer = (bedingung, wert) => alle(`SELECT DISTINCT gesetz FROM name JOIN gesetz ON kuerzel = gesetz WHERE ${bedingung}`, wert).map((z) => z.gesetz)
    const sgb = name.match(/^SGB[ -]?([IVX]+)$/i)
    const ohneKlammer = klein.replace(/\s*\(.*$/, '')
    for (const suche of [
      () => treffer('form = ?', sgb ? `sgb ${zahl(sgb[1].toUpperCase())}` : klein),
      () => treffer('form = ?', staemme(name).join(' ')),
      () => treffer('form = ?', staemme(ohneKlammer).join(' ')),
      // „StVO“ heißt in der Quelle „StVO 2013“.
      () => treffer("form GLOB ? || ' [12][0-9][0-9][0-9]'", klein.replace(/[*?[\]]/g, '')),
    ]) {
      const gefunden = suche()
      if (gefunden.length === 1) return gefunden[0]
      if (gefunden.length) {
        const genau = gefunden.filter((k) => [kopf(k).abk, kopf(k).jurabk].includes(name))
        if (genau.length === 1) return genau[0]
        throw new Hinweis(`„${name}“ ist nicht eindeutig. Gemeint sein kann: ${gefunden.map((k) => `${k} (${kopf(k).kurztitel ?? kopf(k).titel})`).join('; ')}. Verwende die Kennung.`)
      }
    }
    const aehnlich = gesetzeMitWorten(name, 5)
    throw new Hinweis(`Das Gesetz „${name}“ wurde nicht gefunden.${aehnlich.length ? ` Ähnlich: ${aehnlich.map((g) => `${g.kennung} (${g.titel})`).join('; ')}.` : ''} Mit „suchen“ findest du Gesetze nach Stichwort.`)
  }

  function finden(fundstelle) {
    const direkt = zurKennung(fundstelle.trim())
    if (direkt) return direkt
    const { vorschrift, absatz, gesetz } = fundstelleZerlegen(fundstelle), k = gesetzFinden(gesetz)
    if (!vorschrift) return zurKennung(k)
    const v = zurKennung(`${k}/${vorschrift}`)
    if (!v) throw new Hinweis(`${kopf(k).abk} enthält keine Vorschrift „${vorschrift}“. Den Aufbau zeigt „gesetz_ansehen“.`)
    if (!absatz) return v
    const a = zurKennung(`${v.id}/${absatz}`)
    if (!a) throw new Hinweis(`${zeigen(v)} hat keinen Absatz ${absatz}. Die Vorschrift hat die Kennung „${v.id}“.`)
    return a
  }

  function suchen({ text, gesetz, anzahl = 10 }) {
    const k = gesetz ? gesetzFinden(gesetz) : null
    let direkt
    try { direkt = finden(text) } catch (fehler) { if (!(fehler instanceof Hinweis)) throw fehler }
    const worte = [...new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => !FUELLWOERTER.has(w))
    // Der Wortstamm findet auch andere Formen: „Kündigungsfristen“ → „kündigungsfrist…“.
    const formen = worte.map((w) => `"${w.length > 5 ? w.replace(/(?:es|en|er|em|e|n|s)$/, '') : w}"*`)
    const abfrage = (verbindung) => alle(`SELECT k.*, snippet(suche, 3, '', '', ' … ', 30) AS auszug FROM suche JOIN knoten k ON k.nr = suche.rowid
      WHERE suche MATCH ? AND k.bez NOT LIKE 'Inhalts%' ${k ? 'AND k.gesetz = ?' : ''} ORDER BY bm25(suche, 3, 1, 8, 1) LIMIT ?`, ...[formen.join(verbindung), k, anzahl].filter((w) => w !== null))
    const vollstaendig = formen.length ? abfrage(' AND ') : []
    // Wenige Treffer mit allen Wörtern sind oft Zufall. Dann folgen Vorschriften, die nur einige davon enthalten.
    const weitere = formen.length > 1 && vollstaendig.length < anzahl
      ? abfrage(' OR ').filter((t) => !vollstaendig.some((v) => v.nr === t.nr)).slice(0, anzahl - vollstaendig.length) : []
    return {
      ...(direkt && { direkt: { ...angaben(direkt), link: link(direkt.gesetz, direkt.art === 'absatz' ? knoten(direkt.eltern).bez : direkt.bez, direkt.id) } }),
      ...(!k && { gesetze: gesetzeMitWorten(text, 5) }),
      ...(weitere.length > 0 && { hinweis: `${['Keine Vorschrift enthält', 'Nur die erste Vorschrift enthält'][vollstaendig.length] ?? `Nur die ersten ${vollstaendig.length} Vorschriften enthalten`} alle Wörter. Die übrigen Treffer enthalten einige davon.` }),
      vorschriften: [...vollstaendig, ...weitere].map((t) => ({ ...angaben(t), auszug: t.auszug })),
      abgerufen: tag,
    }
  }

  function gesetzAnsehen({ gesetz, teil }) {
    const k = gesetzFinden(gesetz), g = kopf(k), wurzel = teil ? zurKennung(teil.startsWith(`${k}/`) ? teil : `${k}/${teil}`) : zurKennung(k)
    if (!wurzel || !['gesetz', 'gliederung'].includes(wurzel.art)) throw new Hinweis(`${g.abk} hat keinen Gliederungsteil „${teil}“. Ohne „teil“ siehst du die oberste Ebene.`)
    const kinder = (nr) => alle("SELECT * FROM knoten WHERE eltern = ? AND art <> 'absatz' ORDER BY nr", nr)
    const zaehlen = (nr) => eine(`WITH RECURSIVE t(nr) AS (SELECT ? UNION ALL SELECT k.nr FROM knoten k JOIN t ON k.eltern = t.nr WHERE k.art <> 'absatz')
      SELECT count(*) AS n FROM t JOIN knoten USING (nr) WHERE art = 'vorschrift'`, nr).n
    const anzahl = zaehlen(wurzel.nr)
    // Kleine Teile vollständig zeigen, große nur bis zur nächsten Gliederungsebene.
    const vollstaendig = anzahl <= 150
    const zeigenAb = (nr) => kinder(nr).map((kind) => kind.art === 'vorschrift'
      ? { kennung: kind.id, bezeichnung: kind.bez, ...(kind.titel && { titel: kind.titel }) }
      : { kennung: kind.id, bezeichnung: kind.bez, ...(kind.titel && { titel: kind.titel }), ...(vollstaendig ? { inhalt: zeigenAb(kind.nr) } : { vorschriften: zaehlen(kind.nr) }) })
    return {
      ...gesetzKurz(g), vollerTitel: g.titel, ausfertigung: g.ausfertigung, fundstelleImGesetzblatt: g.fundstelle,
      ...(teil && { teil: angaben(wurzel) }),
      vorschriften: anzahl, inhalt: zeigenAb(wurzel.nr),
      ...(!vollstaendig && { weiter: 'Einen Teil öffnest du mit „teil“ und seiner Kennung.' }),
      link: link(k), ...herkunft(k),
    }
  }

  function lesen({ fundstelle, ab = 0 }) {
    const k = finden(fundstelle)
    if (k.art === 'gesetz' || k.art === 'gliederung') throw new Hinweis(`„${zeigen(k)}“ ist keine einzelne Vorschrift. Den Inhalt zeigt „gesetz_ansehen“${k.art === 'gliederung' ? ` mit dem Teil „${k.id}“` : ''}.`)
    const v = k.art === 'absatz' ? knoten(k.eltern) : k
    const text = k.art === 'absatz' ? `${k.bez} ${k.text}`
      : [k.text, ...alle('SELECT bez, text FROM knoten WHERE eltern = ? ORDER BY nr', k.nr).map((a) => `${a.bez} ${a.text}`)].filter(Boolean).join('\n\n')
    const lage = []
    for (let t = knoten(v.eltern); t?.art === 'gliederung'; t = knoten(t.eltern)) lage.unshift([t.bez, t.titel].filter(Boolean).join(': '))
    const doppelt = alle('SELECT id FROM knoten WHERE id > ? AND id < ? ORDER BY nr', `${v.id}~`, `${v.id}~:`).map((z) => z.id)
    const bereich = k.art === 'absatz' ? 'von = ?1' : `von IN ${TEILE}`, ende = ab + LAENGE
    return {
      ...angaben(k), ...(k !== v && v.titel && { titel: v.titel }), gesetz: gesetzKurz(kopf(k.gesetz)),
      ...(lage.length && { gliederung: lage }),
      text: text.slice(ab, ende),
      ...(ende < text.length && { weiter: `Der Text ist länger. Rufe „lesen“ erneut mit ab: ${ende} auf.` }),
      ...(doppelt.length && { gleicheBezeichnung: doppelt }),
      verweise: {
        ausgehend: eine(`SELECT count(*) AS n FROM verweis WHERE ${bereich}`, k.nr).n,
        eingehend: eine(`SELECT count(*) AS n FROM verweis WHERE ${bereich.replace('von', 'nach')}`, k.nr).n,
      },
      link: link(k.gesetz, v.bez, v.id), ...herkunft(k.gesetz),
    }
  }

  function verweise({ fundstelle, richtung = 'ausgehend', seite = 1 }) {
    const k = finden(fundstelle), [hier, dort] = richtung === 'ausgehend' ? ['von', 'nach'] : ['nach', 'von']
    const versatz = (seite - 1) * SEITE
    if (k.art === 'gesetz') {
      const partner = alle(`SELECT d.gesetz, count(*) AS n FROM knoten h JOIN verweis v ON v.${hier} = h.nr JOIN knoten d ON d.nr = v.${dort}
        WHERE (h.id = ?1 OR h.id > ?1 || '/' AND h.id < ?1 || '0') AND d.gesetz <> ?1 GROUP BY d.gesetz ORDER BY n DESC, d.gesetz LIMIT ?2 OFFSET ?3`, k.id, SEITE, versatz)
      return { ...angaben(k), richtung, gesetze: partner.map((p) => ({ ...gesetzKurz(kopf(p.gesetz)), verweise: p.n })), ...(partner.length === SEITE && { naechsteSeite: seite + 1 }), abgerufen: tag }
    }
    const bereich = `v.${hier} ${k.art === 'vorschrift' ? `IN ${TEILE}` : '= ?1'}`
    const gruppe = 'v.von, v.nach, v.ziel, v.status, v.frueher'
    const gesamt = eine(`SELECT count(*) AS n FROM (SELECT 1 FROM verweis v WHERE ${bereich} GROUP BY ${gruppe})`, k.nr).n
    const zeilen = alle(`SELECT ${gruppe}, min(v.wortlaut) AS wortlaut, count(*) AS mal FROM verweis v WHERE ${bereich} GROUP BY ${gruppe} ORDER BY v.${hier}, min(v.rowid) LIMIT ?2 OFFSET ?3`, k.nr, SEITE, versatz)
    return {
      ...angaben(k), richtung, gesamt,
      verweise: zeilen.map((z) => {
        // Wer einen Absatz nennt, braucht die Überschrift der Vorschrift.
        const anderer = z[dort] && knoten(z[dort]), ueberschrift = anderer?.art === 'absatz' ? knoten(anderer.eltern).titel : anderer?.titel
        return {
          ...(k.art === 'vorschrift' && z[hier] !== k.nr && { absatz: knoten(z[hier]).bez }),
          ...(z.status === 'vorhanden' || richtung === 'eingehend' ? { fundstelle: zeigen(anderer), kennung: anderer.id, ...(ueberschrift && { titel: ueberschrift }) } : { ...(z.ziel && { ziel: z.ziel }) }),
          wortlaut: z.wortlaut, ...(z.mal > 1 && { mal: z.mal }),
          ...(z.status !== 'vorhanden' && { hinweis: STATUS[z.status] }),
          ...(z.frueher && { fruehereFassung: true }),
        }
      }),
      ...(versatz + zeilen.length < gesamt && { naechsteSeite: seite + 1 }), abgerufen: tag,
    }
  }

  // Kürzeste Kette von Verweisen. Beide Enden dürfen auch ganze Gesetze sein.
  function wegFinden({ von, nach }) {
    const stellen = (k) => {
      if (k.art === 'gliederung') throw new Hinweis('Ein Weg beginnt und endet bei einer Vorschrift oder einem Gesetz.')
      return k.vorschrift ? [k.vorschrift] : alle("SELECT nr FROM knoten WHERE id > ?1 || '/' AND id < ?1 || '0' AND art = 'vorschrift'", k.id).map((z) => z.nr)
    }
    const start = finden(von), ziel = finden(nach), ziele = new Set([...stellen(ziel), ziel.vorschrift ?? ziel.nr]), herkunftVon = new Map(stellen(start).map((nr) => [nr, null]))
    const angabe = { von: zeigen(start), nach: zeigen(ziel) }
    if ([...herkunftVon.keys()].some((nr) => ziele.has(nr))) throw new Hinweis('Start und Ziel liegen in derselben Vorschrift oder demselben Gesetz.')
    let rand = [...herkunftVon.keys()], ende
    for (let schritt = 0; schritt < SCHRITTE && rand.length && !ende; schritt++) {
      const naechste = []
      suche: for (const nr of rand) for (const { nach: n } of alle('SELECT nach FROM nachbar WHERE von = ?', nr)) {
        if (herkunftVon.has(n)) continue
        herkunftVon.set(n, nr)
        if (ziele.has(n)) { ende = n; break suche }
        naechste.push(n)
      }
      rand = naechste
    }
    if (!ende) return { ...angabe, weg: null, hinweis: `${rand.length ? `Kein Weg mit höchstens ${SCHRITTE} Verweisen in dieser Richtung.` : 'In dieser Richtung führt keine Kette von Verweisen zum Ziel.'} Versuche es mit vertauschtem Start und Ziel.`, abgerufen: tag }
    const kette = []
    for (let nr = ende; nr; nr = herkunftVon.get(nr)) kette.unshift(nr)
    return {
      ...angabe, schritte: kette.length - 1,
      weg: kette.slice(1).map((nr, i) => ({
        von: angaben(knoten(kette[i])), nach: angaben(knoten(nr)),
        wortlaut: eine(`SELECT wortlaut FROM verweis WHERE von IN ${TEILE} AND +nach IN ${TEILE.replaceAll('?1', '?2')} AND status = 'vorhanden' AND frueher = 0 LIMIT 1`, kette[i], nr).wortlaut,
      })),
      abgerufen: tag,
    }
  }

  return { stand: { abgerufen: tag, gesetze }, suchen, gesetzAnsehen, lesen, verweise, wegFinden, schliessen: () => db.close() }
}
