import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { signOut, signIn, terminal } from './sign-in.mjs'
import { mcpService } from './service.mjs'
import { store as sessions, address, Notice } from './session.mjs'
import { command } from './connection.mjs'

const [job,target]=process.argv.slice(2)
try {
  const origin=address(target || process.env.MITTE_ADRESSE || undefined), store=sessions(origin)
  if (job==='anmelden') {
    const questions=terminal()
    console.log('Anmeldung bei '+origin)
    await signIn(origin,store,questions,console.log)
    console.log('Angemeldet. Die Sitzung gilt 31 Tage ab der letzten Nutzung und liegt in '+store.datei)
    console.log('Tipp: Frage nach dem Morgenüberblick oder entdecke die Automationen. E-Mail-Rückblicke verwaltest du unter '+origin+'/os/konto/benachrichtigungen')
  } else if (job==='abmelden') {
    console.log(await signOut(origin,store)?'Abgemeldet.':'Du warst nicht angemeldet.')
  } else if (job==='status') {
    const session=store.lesen()
    console.log(session?`Sitzung für ${origin} bis ${new Date(session.bis).toLocaleString('de-DE')}`:`Nicht angemeldet bei ${origin}. Anmelden: ${command(origin)}`)
  } else if (job) {
    throw new Notice('Möglich sind: anmelden, abmelden, status. Ohne Angabe startet der MCP-Server.')
  } else {
    // stdout belongs to the protocol. Messages go to stderr.
    const service=serveStdio(mcpService({ursprung: origin,ablage: store,
      bewerbungen:process.env.MITTE_BEWERBUNGEN==='1',
      privateUmfragen:process.env.MITTE_PRIVATE_UMFRAGEN==='1',
      umfragen:process.env.MITTE_UMFRAGEN==='1',releases:process.env.MITTE_RELEASES==='1',
      nurLesen:process.env.MITTE_SCHREIBEN!=='1' || process.env.MITTE_NUR_LESEN==='1'}))
    for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>void service.close())
  }
} catch (error) {
  if (!(error instanceof Notice)) throw error
  console.error(error.message)
  process.exitCode=1
}
