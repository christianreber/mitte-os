// Baut aus den Textdateien den Graphen: Gesetze, Gliederung, Vorschriften und Absätze sind Knoten, Verweise sind Kanten.
// Die Datenbank liegt im Zwischenspeicher des Geräts, nicht im Repository.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { BESTAND, alleKuerzel, gesetzLesen, listeLesen, standLesen } from './bestand.mjs'
import { namensverzeichnis } from './namen.mjs'
import { erkennen, gliederungName, umgebung, vorschriftName } from './verweise.mjs'

export const SPEICHER = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'mitte-os', 'gesetze')

// status: vorhanden, fehlt (das Gesetz nennt die Stelle nicht oder nicht mehr), unklar (Gesetz nicht sicher bestimmt), extern (EU-Recht und Verträge)
const TABELLEN = `
PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;
CREATE TABLE angabe(name TEXT PRIMARY KEY, wert TEXT) WITHOUT ROWID;
CREATE TABLE gesetz(kuerzel TEXT PRIMARY KEY, abk TEXT, jurabk TEXT, titel TEXT, kurztitel TEXT, ausfertigung TEXT, fundstelle TEXT, stand TEXT) WITHOUT ROWID;
CREATE TABLE name(form TEXT, gesetz TEXT, PRIMARY KEY(form, gesetz)) WITHOUT ROWID;
CREATE TABLE knoten(nr INTEGER PRIMARY KEY, id TEXT NOT NULL, art TEXT NOT NULL, gesetz TEXT NOT NULL, eltern INTEGER, vorschrift INTEGER, bez TEXT, titel TEXT, text TEXT);
CREATE TABLE verweis(von INTEGER NOT NULL, nach INTEGER, ziel TEXT, status TEXT NOT NULL, frueher INTEGER NOT NULL, wortlaut TEXT NOT NULL);
CREATE TABLE nachbar(von INTEGER, nach INTEGER, PRIMARY KEY(von, nach)) WITHOUT ROWID;
CREATE VIEW suchtext AS SELECT k.nr, g.abk || ' ' || coalesce(g.kurztitel, '') || ' ' || g.titel AS gesetz, k.bez, k.titel,
  coalesce(k.text, '') || ' ' || coalesce((SELECT group_concat(a.text, ' ' ORDER BY a.nr) FROM knoten a WHERE a.eltern = k.nr), '') AS text
  FROM knoten k JOIN gesetz g ON g.kuerzel = k.gesetz WHERE k.art = 'vorschrift';
CREATE VIRTUAL TABLE suche USING fts5(gesetz, bez, titel, text, content = 'suchtext', content_rowid = 'nr', tokenize = 'unicode61 remove_diacritics 2');`
const INDIZES = `
CREATE UNIQUE INDEX knoten_id ON knoten(id);
CREATE INDEX knoten_eltern ON knoten(eltern);
CREATE INDEX verweis_von ON verweis(von);
CREATE INDEX verweis_nach ON verweis(nach);
INSERT OR IGNORE INTO nachbar SELECT v.vorschrift, coalesce(n.vorschrift, n.nr) FROM verweis JOIN knoten v ON v.nr = verweis.von JOIN knoten n ON n.nr = verweis.nach
  WHERE verweis.status = 'vorhanden' AND verweis.frueher = 0 AND v.vorschrift IS NOT n.vorschrift;
ANALYZE;`

// Kurzer Name in der Kennung: „§ 433“ → „433“, „Art 229 § 5“ → „229§5“.
const kennung = (bez) => {
  const doppelt = bez.match(/^Art(?:ikel|\.)? ?(\d+[a-z]*|[IVX]+) §§? ?(\d+[a-z]*)/)
  return (doppelt ? `${doppelt[1]}§${doppelt[2]}` : vorschriftName(bez)).replaceAll('/', '-') || 'Text'
}
// „§§ 5 bis 9“ nennt auch die Vorschriften dazwischen.
const spanne = (reihe, von, bis) => {
  const i = reihe.indexOf(von), j = reihe.indexOf(bis)
  return i >= 0 && j >= i ? reihe.slice(i, j + 1) : [von, bis]
}
const oberhalb = (teil) => { const liste = []; for (let t = teil; t; t = t.oben) liste.push(t); return liste }

function gliederungFinden(teile, v, teil) {
  const [, dieses] = v.match(/^dieses (\S+)$/) ?? []
  if (dieses) return { treffer: oberhalb(teil).find((t) => t.name.startsWith(dieses + ' ')), status: 'unklar' }
  const namen = [...v.matchAll(/\S+ \S+/g)].map((m) => m[0]), letzter = namen.pop()
  const passend = teile.filter((t) => t.name === letzter && namen.every((n) => oberhalb(t).some((o) => o.name === n)))
  // „Abschnitt 2“ kommt in jedem Buch vor. Gemeint ist der nächstgelegene.
  for (const t of oberhalb(teil)) { const nah = passend.find((p) => oberhalb(p).includes(t)); if (nah) return { treffer: nah } }
  return { treffer: passend.length === 1 ? passend[0] : undefined, status: passend.length ? 'unklar' : 'fehlt' }
}

export function bauen(datei, { ordner = BESTAND, melden = () => {} } = {}) {
  const db = new DatabaseSync(datei)
  db.exec(TABELLEN)
  db.exec('BEGIN')
  const einfuegen = (tabelle, felder) => db.prepare(`INSERT OR IGNORE INTO ${tabelle} VALUES(${Array(felder).fill('?').join(',')})`)
  const gesetzNeu = einfuegen('gesetz', 8), knotenNeu = einfuegen('knoten', 9), verweisNeu = einfuegen('verweis', 6), nameNeu = einfuegen('name', 2)
  const sucheNeu = db.prepare('INSERT INTO suche(rowid, gesetz, bez, titel, text) VALUES(?, ?, ?, ?, ?)')
  const kuerzel = alleKuerzel(ordner), koepfe = [], aufbau = new Map(), vergeben = new Set()
  let nr = 0
  const knoten = (wunsch, art, gesetz, eltern, vorschrift, bez, titel, text) => {
    // Manche Gesetze verwenden eine Bezeichnung mehrfach. Ab der zweiten erhält die Kennung einen Zusatz: „~2“.
    let id = wunsch
    for (let i = 2; vergeben.has(id); i++) id = `${wunsch}~${i}`
    vergeben.add(id)
    knotenNeu.run(++nr, id, art, gesetz, eltern, vorschrift === true ? nr : vorschrift, bez, titel || null, text)
    return { nr, id }
  }

  // Erster Durchgang: alle Knoten. Erst danach stehen sämtliche Namen und Ziele fest.
  kuerzel.forEach((k, i) => {
    if (i % 100 === 0) melden(0.3 * i / kuerzel.length)
    const { gliederung, vorschriften, ...g } = gesetzLesen(ordner, k)
    koepfe.push(g)
    vergeben.clear()
    gesetzNeu.run(k, g.abk, g.jurabk, g.titel, g.kurztitel, g.ausfertigung, g.fundstelle, g.stand.join('\n'))
    const wurzel = knoten(k, 'gesetz', k, null, null, g.abk, g.kurztitel ?? g.titel, null)
    const teile = [], stellen = [], ziele = new Map()
    const teilAnlegen = ({ ebene, bez, titel }) => {
      const oben = teile.findLast((t) => t.ebene < ebene), name = gliederungName(bez)
      teile.push({ ebene, name, oben, ...knoten(`${oben?.id ?? k}/${name.replaceAll('/', '-') || 'Teil'}`, 'gliederung', k, oben?.nr ?? wurzel.nr, null, bez, titel, null) })
    }
    for (const v of vorschriften) {
      while (teile.length <= v.gliederung) teilAnlegen(gliederung[teile.length])
      const name = kennung(v.bez), ohneNummer = v.absaetze.filter((a) => a.nr === null).map((a) => a.text).join('\n') || null
      const hier = { ...knoten(`${k}/${name}`, 'vorschrift', k, teile[v.gliederung]?.nr ?? wurzel.nr, true, v.bez, v.titel, ohneNummer), teil: teile[v.gliederung], absaetze: new Map() }
      hier.quellen = v.absaetze.map((a) => {
        if (a.nr === null) return hier.nr
        const absatz = knoten(`${hier.id}/${a.nr}`, 'absatz', k, hier.nr, hier.nr, `(${a.nr})`, null, a.text)
        if (!hier.absaetze.has(a.nr)) hier.absaetze.set(a.nr, absatz.nr)
        return absatz.nr
      })
      sucheNeu.run(hier.nr, `${g.abk} ${g.kurztitel ?? ''} ${g.titel}`, v.bez, v.titel, v.absaetze.map((a) => a.text).join(' '))
      stellen.push(hier)
      if (!ziele.has(name)) ziele.set(name, hier)
    }
    while (teile.length < gliederung.length) teilAnlegen(gliederung[teile.length])
    aufbau.set(k, { nr: wurzel.nr, teile, stellen, ziele, reihe: [...ziele.keys()] })
  })

  // Liefert zu einem erkannten Verweis alle Ziele: [Knoten oder null, Beschreibung, falls der Knoten nicht genau das Ziel ist, Status].
  function aufloesen(z, k, hier) {
    const h = z.gesetz === '=' ? k : z.gesetz, absatz = z.abs ? `/${z.abs}${z.absBis ? `-${z.absBis}` : ''}` : ''
    const stelle = z.v ? `/${z.v}${z.vBis ? `-${z.vBis}` : ''}${absatz}` : ''
    if (h[0] === '?') return [[null, h.length > 1 ? h.slice(1) + stelle : null, 'unklar']]
    if (/^(?:eu|vertrag):/.test(h)) return [[null, h + stelle, 'extern']]
    const g = aufbau.get(h)
    if (!g) return [[null, h + stelle, 'fehlt']]
    if (!z.v) return [[g.nr, null, 'vorhanden']]
    if (/^(?:dieses |Buch |Teil |Kapitel |Abschnitt |Unterabschnitt |Titel |Untertitel )/.test(z.v)) {
      const { treffer, status } = gliederungFinden(g.teile, z.v, h === k ? hier.teil : undefined)
      return treffer ? [[treffer.nr, null, 'vorhanden']] : [[g.nr, h + stelle, status]]
    }
    // „Absatz 2“ ohne Paragraf meint die eigene Vorschrift, auch wenn ihre Bezeichnung mehrfach vorkommt.
    const eigene = h === k && z.eigene
    return (eigene ? [hier] : (z.vBis ? spanne(g.reihe, z.v, z.vBis) : [z.v]).map((v) => g.ziele.get(v) ?? v)).flatMap((v) => {
      if (typeof v === 'string') {
        // Artikel 229 EGBGB besteht aus eigenen Paragrafen und ist deshalb eine Gliederungseinheit.
        const artikel = !z.abs && g.teile.find((t) => t.name === `Art ${v}`)
        return artikel ? [[artikel.nr, null, 'vorhanden']] : [[g.nr, `${h}/${v}${absatz}`, 'fehlt']]
      }
      if (!z.abs) return [[v.nr, null, 'vorhanden']]
      return (z.absBis ? spanne([...v.absaetze.keys()], z.abs, z.absBis) : [z.abs])
        .map((a) => v.absaetze.has(a) ? [v.absaetze.get(a), null, 'vorhanden'] : [v.nr, `${v.id}/${a}`, 'fehlt'])
    })
  }

  // Zweiter Durchgang: Verweise in jedem Absatz erkennen und auflösen.
  const namen = namensverzeichnis({ namen: listeLesen(ordner, 'namen'), kurztitel: listeLesen(ordner, 'kurztitel'), gesetze: koepfe })
  kuerzel.forEach((k, i) => {
    if (i % 20 === 0) melden(0.3 + 0.6 * i / kuerzel.length)
    const g = gesetzLesen(ordner, k), eigen = umgebung(g, namen), { stellen } = aufbau.get(k)
    g.vorschriften.forEach((v, j) => v.absaetze.forEach((a, n) => {
      const umfeld = eigen(v.bez, a.nr)
      for (const z of erkennen(a.text, namen, umfeld)) {
        z.eigene = z.v === umfeld.vorschrift
        for (const [nach, ziel, status] of aufloesen(z, k, stellen[j])) verweisNeu.run(stellen[j].quellen[n], nach, ziel, status, z.fruehereFassung ? 1 : 0, z.wortlaut)
      }
    }))
  })
  melden(0.9)
  for (const [form, k] of namen.titel) nameNeu.run(form, k)
  // Dieselbe Abkürzung kann in anderer Schreibweise ein anderes Gesetz meinen. Dann bleiben beide Einträge.
  for (const [abk, k] of namen.abkuerzung) nameNeu.run(abk.toLowerCase(), k)
  einfuegen('angabe', 2).run('stand', JSON.stringify(standLesen(ordner)))
  db.exec('COMMIT')
  db.exec(INDIZES)
  db.close()
  melden(1)
}

// ---------- Fertige Datenbank finden oder bauen ----------

// Neue Texte und ein geändertes Programm ergeben einen neuen Namen und damit eine neue Datenbank.
export function datenbankDatei({ ordner = BESTAND, speicher = SPEICHER } = {}) {
  const h = createHash('sha256').update(standLesen(ordner).pruefsumme)
  for (const n of ['bestand', 'datenbank', 'namen', 'verweise']) h.update(readFileSync(new URL(`./${n}.mjs`, import.meta.url)))
  return join(speicher, `${h.digest('hex').slice(0, 16)}.sqlite`)
}

function aufraeumen(speicher, behalten) {
  for (const n of readdirSync(speicher)) {
    const datei = join(speicher, n)
    // Ein junger Rohbau gehört vielleicht zu einem anderen Agenten, der gerade baut.
    if (datei === behalten || !/^[0-9a-f]{16}\.sqlite(?:\.\d+\.bau)?$/.test(n) || (n.endsWith('.bau') && Date.now() - statSync(datei).mtimeMs < 3600e3)) continue
    try { rmSync(datei) } catch { /* Unter Windows ist eine geöffnete Datei gesperrt. */ }
  }
}

// Baut in einem eigenen Thread, damit der Server währenddessen antwortet.
export async function bereitstellen({ ordner = BESTAND, speicher = SPEICHER, melden = () => {} } = {}) {
  const datei = datenbankDatei({ ordner, speicher })
  if (existsSync(datei)) return datei
  mkdirSync(speicher, { recursive: true })
  const rohbau = `${datei}.${process.pid}.bau`
  rmSync(rohbau, { force: true })
  await new Promise((fertig, fehler) => {
    const arbeiter = new Worker(new URL(import.meta.url), { workerData: { gesetze: { rohbau, ordner } } })
    arbeiter.on('message', melden).on('error', fehler).on('exit', (code) => code ? fehler(new Error(`Aufbau abgebrochen (${code})`)) : fertig())
  })
  renameSync(rohbau, datei)
  aufraeumen(speicher, datei)
  return datei
}

if (!isMainThread && workerData?.gesetze) bauen(workerData.gesetze.rohbau, { ordner: workerData.gesetze.ordner, melden: (anteil) => parentPort.postMessage(anteil) })
