import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { abmelden, anmelden, terminal } from './anmeldung.mjs'
import { mcpDienst } from './dienst.mjs'
import { ablage as sitzungen, adresse, Hinweis } from './sitzung.mjs'
import { befehl } from './verbindung.mjs'

const [auftrag,ziel]=process.argv.slice(2)
try {
  const ursprung=adresse(ziel || process.env.MITTE_ADRESSE || undefined), ablage=sitzungen(ursprung)
  if (auftrag==='anmelden') {
    const fragen=terminal()
    console.log('Anmeldung bei '+ursprung)
    await anmelden(ursprung,ablage,fragen,console.log)
    console.log('Angemeldet. Die Sitzung gilt 31 Tage ab der letzten Nutzung und liegt in '+ablage.datei)
    console.log('Tipp: Frage nach dem Morgenüberblick oder entdecke die Automationen. E-Mail-Rückblicke verwaltest du unter '+ursprung+'/os/konto/benachrichtigungen')
  } else if (auftrag==='abmelden') {
    console.log(await abmelden(ursprung,ablage)?'Abgemeldet.':'Du warst nicht angemeldet.')
  } else if (auftrag==='status') {
    const sitzung=ablage.lesen()
    console.log(sitzung?`Sitzung für ${ursprung} bis ${new Date(sitzung.bis).toLocaleString('de-DE')}`:`Nicht angemeldet bei ${ursprung}. Anmelden: ${befehl(ursprung)}`)
  } else if (auftrag) {
    throw new Hinweis('Möglich sind: anmelden, abmelden, status. Ohne Angabe startet der MCP-Server.')
  } else {
    // stdout gehört dem Protokoll. Meldungen gehen nach stderr.
    const dienst=serveStdio(mcpDienst({ursprung,ablage,
      bewerbungen:process.env.MITTE_BEWERBUNGEN==='1',
      auftraege:process.env.MITTE_AGENTEN==='1',
      privateUmfragen:process.env.MITTE_PRIVATE_UMFRAGEN==='1',
      umfragen:process.env.MITTE_UMFRAGEN==='1',releases:process.env.MITTE_RELEASES==='1',
      nurLesen:process.env.MITTE_SCHREIBEN!=='1' || process.env.MITTE_NUR_LESEN==='1'}))
    for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>void dienst.close())
  }
} catch (fehler) {
  if (!(fehler instanceof Hinweis)) throw fehler
  console.error(fehler.message)
  process.exitCode=1
}
