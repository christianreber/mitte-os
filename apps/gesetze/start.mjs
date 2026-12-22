import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { abfragen } from './abfragen.mjs'
import { BESTAND } from './bestand.mjs'
import { bereitstellen, SPEICHER } from './datenbank.mjs'
import { gesetzeDienst } from './dienst.mjs'

const ordner = process.env.GESETZE_ORDNER || BESTAND, speicher = process.env.GESETZE_SPEICHER || SPEICHER
const [auftrag] = process.argv.slice(2)
if (auftrag === 'einrichten') {
  let zuletzt = -1
  const datei = await bereitstellen({ ordner, speicher, melden: (anteil) => {
    const prozent = Math.floor(anteil * 10) * 10
    if (prozent > zuletzt) console.log(`Datenbank erstellen: ${zuletzt = prozent} %`)
  } })
  const { stand, schliessen } = abfragen(datei)
  schliessen()
  console.log(`Bereit: ${stand.gesetze.toLocaleString('de-DE')} Gesetze, abgerufen am ${stand.abgerufen}.\n${datei}`)
} else if (auftrag) {
  console.error('Möglich ist: einrichten. Ohne Angabe startet der MCP-Server.')
  process.exitCode = 1
} else {
  // stdout gehört dem Protokoll. Meldungen gehen nach stderr.
  let stand = 0
  const dienst = serveStdio(gesetzeDienst({ bereit: bereitstellen({ ordner, speicher, melden: (anteil) => { stand = anteil } }), stand: () => stand }))
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void dienst.close())
}
