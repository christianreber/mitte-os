// Vergleicht den eingelesenen Text Buchstabe für Buchstabe mit dem XML der Quelle.
// Aufruf: node apps/gesetze/pruefung/verlust.mjs <Ordner mit einem Unterordner je Gesetz> [Teil] [Anzahl Teile]
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { gesetzAusXml } from '../einlesen.mjs'

const [ordner, teil = 0, teile = 1] = process.argv.slice(2)
const ZEICHEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const buchstaben = (s) => s.replace(/[^\p{L}\p{N}]/gu, '')
// Absichtlich einfach und unabhängig vom Einleser: Text ausschneiden, Tags entfernen, Zeichen entschlüsseln.
// Nicht übernommen werden Fundstellenvermerke der Dokumentation und Inhaltsübersichten außerhalb des Textes.
const ausQuelle = (norm) => {
  const inhalt = norm.match(/<textdaten>\s*<text(?: [^>/]*)?>([\s\S]*?)<\/text>/)?.[1] ?? ''
  const stuecke = inhalt.match(/<Content[^>]*>[\s\S]*?<\/Content>|<Footnotes>[\s\S]*?<\/Footnotes>/g) ?? []
  return buchstaben(stuecke.join('').replace(/<!--[\s\S]*?-->|<kommentar[ >][\s\S]*?<\/kommentar>/g, '').replace(/<Footnote(?: [^>]*?FnZ="([^"]*)")?(?![\w])[^>]*>/g, (_, n) => `Fußnote${n ?? ''}`)
    .replace(/<[^>]*>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&(\w+);/g, (g, n) => ZEICHEN[n] ?? g))
}

let gesetze = 0, zeichen = 0
const abweichungen = []
readdirSync(ordner).sort().forEach((k, i) => {
  if (i % teile !== +teil || k.endsWith('.neu')) return
  const datei = readdirSync(join(ordner, k)).find((n) => n.endsWith('.xml'))
  if (!datei) return
  const xml = readFileSync(join(ordner, k, datei), 'utf8')
  const quelle = xml.match(/<norm [\s\S]*?<\/norm>/g).slice(1).map(ausQuelle).join('')
  const gelesen = buchstaben(gesetzAusXml(xml, k).vorschriften.flatMap((v) => v.absaetze.map((a) => (a.nr ?? '') + a.text)).join(''))
  gesetze++; zeichen += quelle.length
  if (gelesen === quelle) return
  let stelle = 0
  while (gelesen[stelle] === quelle[stelle]) stelle++
  abweichungen.push({ gesetz: k, quelle: quelle.length, gelesen: gelesen.length, abQuelle: quelle.slice(stelle, stelle + 40), abGelesen: gelesen.slice(stelle, stelle + 40) })
})
console.log(JSON.stringify({ gesetze, zeichen, abweichungen: abweichungen.length, beispiele: abweichungen.slice(0, 6) }))
