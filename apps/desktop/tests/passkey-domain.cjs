const {resolve} = require('node:path')
const {pruefen: check} = require('../apple-profile.cjs')
const {pfade: paths, browserpfade: browserPaths} = require('../web-targets.mjs')

// Separate from the local login tests. Only fetch the two public files.
async function sync() {
  const chip = process.argv[2] || process.arch
  const program = resolve('ausgabe', chip, chip === 'arm64' ? 'mac-arm64' : 'mac', 'Mitte.app')
  const identifier = check(program)
  for (const address of ['https://mitte.de/.well-known/apple-app-site-association',
    'https://app-site-association.cdn-apple.com/a/v1/mitte.de']) {
    const reply = await fetch(address, {redirect: 'error', signal: AbortSignal.timeout(15000)})
    const json = reply.status === 200 && /^application\/json(?:;|$)/i.test(reply.headers.get('content-type'))
    const data = json && await reply.json()
    const apps = data?.webcredentials?.apps
    const links = data?.applinks?.details?.find(d => d.appIDs?.includes(identifier))
    if (!Array.isArray(apps) || !apps.includes(identifier) ||
        !browserPaths.every((path, i) => links?.components?.[i]?.['/'] === path && links.components[i].exclude === true) ||
        !paths.every(path => links?.components?.some(e => e['/'] === path && !e.exclude))) {
      throw new Error('Die Zuordnung für Passkeys oder Weblinks fehlt auf ' + address + ' (HTTP ' + reply.status + ').')
    }
    console.log(new URL(address).host + ' bestätigt die Zuordnung der signierten App.')
  }
}
sync().catch(error => { console.error(error.message); process.exitCode = 1 })
