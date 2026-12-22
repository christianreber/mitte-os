// Die Gesetze im Repository: je Gesetz eine Textdatei, eine Zeile je Überschrift, Vorschrift und Absatz.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BESTAND = fileURLToPath(new URL('../../quellen/gesetze/', import.meta.url))

const zeilen = (liste) => liste.map((z) => JSON.stringify(z) + '\n').join('')
const lesen = (datei) => readFileSync(datei, 'utf8').split('\n').filter(Boolean).map((z) => JSON.parse(z))

// GitHub zeigt höchstens 1.000 Einträge je Ordner, deshalb Unterordner nach dem ersten Zeichen.
export const gesetzDatei = (ordner, kuerzel) => join(ordner, 'texte', kuerzel[0], kuerzel + '.jsonl')

export function gesetzAlsText({ gliederung, vorschriften, ...kopf }) {
  const liste = [kopf]
  let naechste = 0
  for (const v of [...vorschriften, { gliederung: gliederung.length - 1 }]) {
    while (naechste <= v.gliederung) liste.push(gliederung[naechste++])
    if (v.bez !== undefined) liste.push({ bez: v.bez, titel: v.titel }, ...v.absaetze.map((a) => [a.nr, a.text]))
  }
  return zeilen(liste)
}

export function gesetzLesen(ordner, kuerzel) {
  const [kopf, ...rest] = lesen(gesetzDatei(ordner, kuerzel))
  const gesetz = { ...kopf, gliederung: [], vorschriften: [] }
  for (const z of rest) {
    if (Array.isArray(z)) gesetz.vorschriften.at(-1).absaetze.push({ nr: z[0], text: z[1] })
    else if (z.ebene !== undefined) gesetz.gliederung.push(z)
    else gesetz.vorschriften.push({ ...z, gliederung: gesetz.gliederung.length - 1, absaetze: [] })
  }
  return gesetz
}

export const alleKuerzel = (ordner) => readdirSync(join(ordner, 'texte')).sort()
  .flatMap((zeichen) => readdirSync(join(ordner, 'texte', zeichen))).filter((n) => n.endsWith('.jsonl')).map((n) => n.slice(0, -6)).sort()

export function schreiben(datei, inhalt) {
  mkdirSync(dirname(datei), { recursive: true })
  writeFileSync(datei, inhalt)
}
// Sortiert und ohne Dopplungen, damit die Versionsgeschichte nur echte Änderungen zeigt.
export const listeSchreiben = (ordner, name, liste) => {
  const eintraege = new Map(liste.map((e) => [JSON.stringify(e), e]))
  schreiben(join(ordner, name + '.jsonl'), zeilen([...eintraege.keys()].sort().map((k) => eintraege.get(k))))
}
export const listeLesen = (ordner, name) => lesen(join(ordner, name + '.jsonl'))

// Ändert sich ein Text oder ein Name, ändert sich die Prüfsumme und jedes Gerät baut seine Datenbank neu.
export function pruefsumme(ordner) {
  const h = createHash('sha256')
  for (const n of ['namen', 'kurztitel']) h.update(readFileSync(join(ordner, n + '.jsonl')))
  for (const k of alleKuerzel(ordner)) h.update(k + '\n').update(readFileSync(gesetzDatei(ordner, k)))
  return h.digest('hex')
}
export const standLesen = (ordner) => JSON.parse(readFileSync(join(ordner, 'stand.json'), 'utf8'))
