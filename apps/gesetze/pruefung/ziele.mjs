// Zählt, wie viele Verweise ein Ziel haben. Aufruf: node apps/gesetze/pruefung/ziele.mjs [Anzahl Beispiele]
// Ein fehlendes Ziel ist kein Beweis für einen Fehler: Gesetze verweisen auch auf Aufgehobenes.
import { DatabaseSync } from 'node:sqlite'
import { BESTAND } from '../bestand.mjs'
import { bereitstellen, SPEICHER } from '../datenbank.mjs'

const beispiele = Number(process.argv[2] ?? 0)
const db = new DatabaseSync(await bereitstellen({ ordner: process.env.GESETZE_ORDNER || BESTAND, speicher: process.env.GESETZE_SPEICHER || SPEICHER }), { readOnly: true })
const zahlen = db.prepare('SELECT status, frueher, count(*) n FROM verweis GROUP BY 1, 2 ORDER BY n DESC').all(), summe = zahlen.reduce((s, z) => s + z.n, 0)
console.log(`${summe} Verweise`)
for (const z of zahlen) console.log(`${String(z.n).padStart(7)}  ${(100 * z.n / summe).toFixed(1).padStart(4)} %  ${z.status}${z.frueher ? ' (frühere Fassung)' : ''}`)
if (beispiele) for (const status of ['fehlt', 'unklar']) {
  console.log(`\n${status}`)
  for (const z of db.prepare('SELECT k.id, v.ziel, v.wortlaut FROM verweis v JOIN knoten k ON k.nr = v.von WHERE v.status = ? AND v.frueher = 0 ORDER BY random() LIMIT ?').all(status, beispiele)) console.log(`${z.id} → ${z.ziel ?? '?'}  «${z.wortlaut.slice(0, 140)}»`)
}
