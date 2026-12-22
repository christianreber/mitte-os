// Lädt Gesetze und Gesetzesnamen von gesetze-im-internet.de und dem Rechtsinformationsportal des Bundes.
import { inflateRawSync } from 'node:zlib'

const GII = 'https://www.gesetze-im-internet.de/', PORTAL = 'https://testphase.rechtsinformationen.bund.de/v1/legislation'
const GROESSTE_DATEI = 100e6

const ZEICHEN = { amp: '&', quot: '"', lt: '<', gt: '>', nbsp: ' ' }
const klartext = (html) => html.replace(/<[^>]+>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))
  .replace(/&(\w+);/g, (ganz, n) => ZEICHEN[n] ?? ganz)
  .replace(/\s+/g, ' ').trim()

async function holen(url, kopfzeilen, erlaubt = []) {
  const antwort = await fetch(url, { headers: kopfzeilen, signal: AbortSignal.timeout(60_000) })
  if (!antwort.ok && !erlaubt.includes(antwort.status)) throw new Error(`${url}: HTTP ${antwort.status}`)
  return antwort
}

// Liest die eine XML-Datei aus dem ZIP. Bilder und Namen aus dem Archiv werden nicht verwendet.
export function xmlAusZip(zip) {
  const ende = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]))
  if (ende < 0) throw new Error('Keine ZIP-Datei')
  let p = zip.readUInt32LE(ende + 16)
  for (let i = zip.readUInt16LE(ende + 10); i; i--) {
    const verfahren = zip.readUInt16LE(p + 10), gepackt = zip.readUInt32LE(p + 20), namenlaenge = zip.readUInt16LE(p + 28), kopf = zip.readUInt32LE(p + 42)
    const name = zip.toString('utf8', p + 46, p + 46 + namenlaenge)
    if (name.endsWith('.xml')) {
      const von = kopf + 30 + zip.readUInt16LE(kopf + 26) + zip.readUInt16LE(kopf + 28), daten = zip.subarray(von, von + gepackt)
      return (verfahren === 0 ? daten : inflateRawSync(daten, { maxOutputLength: GROESSTE_DATEI })).toString('utf8')
    }
    p += 46 + namenlaenge + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32)
  }
  throw new Error('Keine XML-Datei im ZIP')
}

export async function verzeichnis() {
  const xml = await (await holen(GII + 'gii-toc.xml')).text()
  return [...new Set([...xml.matchAll(/gesetze-im-internet\.de\/([a-z0-9_-]+)\/xml\.zip/g)].map((m) => m[1]))].sort()
}

// Liefert null, wenn sich das Gesetz seit dem genannten Zeitpunkt nicht geändert hat.
export async function gesetzXml(kuerzel, seit) {
  const antwort = await holen(`${GII}${kuerzel}/xml.zip`, seit ? { 'If-Modified-Since': new Date(seit).toUTCString() } : {}, [304])
  return antwort.status === 304 ? null : xmlAusZip(Buffer.from(await antwort.arrayBuffer()))
}

export const namenAusListe = (html) => [...html.matchAll(
  /<p><a href="\.\/([^/"]+)\/index\.html"><abbr title="[^"]*">\s*(.*?)\s*<\/abbr><\/a><br \/>\s*(.*?)&nbsp;/gs)]
  .map(([, kuerzel, abk, lang]) => [kuerzel, klartext(abk), klartext(lang)])
export const kurztitelAusSeite = (seite) => (seite.member ?? []).map((m) => m.item ?? m)
  .filter((e) => e.abbreviation && e.alternateName).map((e) => [e.abbreviation, e.alternateName])

export async function namenLaden() {
  const namen = []
  for (const zeichen of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    // Nicht zu jedem Zeichen gibt es eine Liste.
    const antwort = await holen(`${GII}Teilliste_${zeichen}.html`, {}, [404])
    if (antwort.ok) namen.push(...namenAusListe(new TextDecoder('latin1').decode(await antwort.arrayBuffer())))
  }
  return namen
}
export async function kurztitelLaden() {
  const liste = []
  for (let i = 0, seiten = 1; i < seiten; i++) {
    const seite = await (await holen(`${PORTAL}?pageIndex=${i}&size=100`)).json()
    seiten = Math.ceil(seite.totalItems / 100)
    liste.push(...kurztitelAusSeite(seite))
  }
  return liste
}
