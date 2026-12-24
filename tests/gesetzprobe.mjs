// Zwei erfundene Gesetze im Format von gesetze-im-internet.de und eine Quelle ohne Netz.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aktualisieren } from '../apps/gesetze/aktualisieren.mjs'

const kopf = (abk, titel) => `<?xml version="1.0"?><dokumente doknr="BJNR1" builddate="20260101"><norm><metadaten><jurabk>${abk}</jurabk><langue>${titel}</langue></metadaten></norm>`
const teil = (zahl, bez, titel, rest = '') => `<norm doknr="G${zahl}"><metadaten><gliederungseinheit><gliederungskennzahl>${zahl}</gliederungskennzahl><gliederungsbez>${bez}</gliederungsbez><gliederungstitel>${titel}</gliederungstitel></gliederungseinheit>${rest}`
const inhalt = (text, fussnote = '') => `<textdaten><text format="XML"><Content>${text}</Content>${fussnote}</text></textdaten></norm>`
const vorschrift = (bez, titel, text, fussnote) => `<norm doknr="E"><metadaten><enbez>${bez}</enbez><titel>${titel}</titel></metadaten>${inhalt(text, fussnote)}`

export const GESETZE = {
  probeg: kopf('ProbeG', 'Probegesetz')
    + teil('010', 'Abschnitt 1', 'Allgemeines') + '</metadaten></norm>'
    + vorschrift('§ 1', 'Zweck &amp; Ziel', '<P>(1) Erster Satz.</P><P>(2) Es gilt:<DL><DT>1.</DT><DD><LA>eins.</LA></DD></DL>(2a) Zusätzlich gilt § 2.</P>',
      '<Footnotes><Footnote FnZ="*" Postfix=")">Amtlicher Hinweis.</Footnote></Footnotes>')
    + teil('020', 'Abschnitt 2', 'Leuchttürme') + '</metadaten></norm>'
    + vorschrift('§ 2', 'Anstrich', '<P>Leuchttürme sind nach Artikel 2 § 1 Absatz 1 des Einführungsgesetzes zum Probegesetz zu streichen. § 99 bleibt unberührt.</P>')
    + '</dokumente>',
  probegeg: kopf('ProbeGEG', 'Einführungsgesetz zum Probegesetz')
    + vorschrift('Art 1', 'Inkrafttreten', '<P>Das Probegesetz tritt am Tag nach der Verkündung in Kraft.</P>')
    + teil('010', 'Art 2', 'Übergang', '<enbez>§ 1</enbez><titel>Farbe</titel></metadaten>') + inhalt('<P>(1) Die Farbe ist Rot.</P><P>(2) Absatz 1 gilt nicht im Nebel.</P>')
    + teil('020', 'Art 3', 'Schluss', '</metadaten>') + inhalt('<P>Dieser Artikel trägt seinen Text selbst.</P>')
    + '</dokumente>',
}

export const quelle = (gesetze = GESETZE) => ({
  verzeichnis: async () => Object.keys(gesetze).sort(),
  namenLaden: async () => [['probeg', 'ProbeG', 'Probegesetz'], ['probegeg', 'ProbeGEG', 'Einführungsgesetz zum Probegesetz']],
  kurztitelLaden: async () => [['ProbeG', 'Leuchtturmgesetz']],
  gesetzXml: async (kuerzel) => gesetze[kuerzel],
})

export function ordner(t) {
  const pfad = mkdtempSync(join(tmpdir(), 'mitte-gesetze-'))
  t.after(() => rmSync(pfad, { recursive: true, force: true }))
  return pfad
}
export async function bestand(t) {
  const pfad = ordner(t)
  await aktualisieren({ ordner: pfad, quelle: quelle(), pause: 0, melden: () => {} })
  return pfad
}
