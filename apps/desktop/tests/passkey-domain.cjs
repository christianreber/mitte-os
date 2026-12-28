const {resolve} = require('node:path')
const {pruefen} = require('../apple-profil.cjs')
const {pfade, browserpfade} = require('../webziele.mjs')

// Getrennt von den lokalen Anmeldetests. Nur die beiden öffentlichen Dateien abrufen.
async function abgleichen() {
  const chip = process.argv[2] || process.arch
  const programm = resolve('ausgabe', chip, chip === 'arm64' ? 'mac-arm64' : 'mac', 'Mitte.app')
  const kennung = pruefen(programm)
  for (const adresse of ['https://mitte.de/.well-known/apple-app-site-association',
    'https://app-site-association.cdn-apple.com/a/v1/mitte.de']) {
    const antwort = await fetch(adresse, {redirect: 'error', signal: AbortSignal.timeout(15000)})
    const json = antwort.status === 200 && /^application\/json(?:;|$)/i.test(antwort.headers.get('content-type'))
    const daten = json && await antwort.json()
    const apps = daten?.webcredentials?.apps
    const links = daten?.applinks?.details?.find(d => d.appIDs?.includes(kennung))
    if (!Array.isArray(apps) || !apps.includes(kennung) ||
        !browserpfade.every((pfad, i) => links?.components?.[i]?.['/'] === pfad && links.components[i].exclude === true) ||
        !pfade.every(pfad => links?.components?.some(e => e['/'] === pfad && !e.exclude))) {
      throw new Error('Die Zuordnung für Passkeys oder Weblinks fehlt auf ' + adresse + ' (HTTP ' + antwort.status + ').')
    }
    console.log(new URL(adresse).host + ' bestätigt die Zuordnung der signierten App.')
  }
}
abgleichen().catch(fehler => { console.error(fehler.message); process.exitCode = 1 })
