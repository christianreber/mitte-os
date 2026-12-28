import {pfade, browserpfade} from '../desktop/webziele.mjs'

const components = [
  ...browserpfade.map(pfad => ({'/': pfad, exclude: true})),
  ...pfade.map(pfad => ({'/': pfad}))
]

// Beide Zuordnungsdateien bleiben öffentlich und unabhängig von Konten und Sitzungen.
export default {
  fetch(anfrage, {MITTE_MAC_KENNUNG, MITTE_WINDOWS_PAKETFAMILIE}) {
    const windows = anfrage.url === 'https://mitte.de/.well-known/windows-app-web-link'
    if (!windows && anfrage.url !== 'https://mitte.de/.well-known/apple-app-site-association') {
      return new Response(null, {status: 404})
    }
    if (!['GET', 'HEAD'].includes(anfrage.method)) {
      return new Response(null, {status: 405, headers: {Allow: 'GET, HEAD'}})
    }
    if (windows ? !/^Mitte\.Weblinks_[a-z0-9]{13}$/.test(MITTE_WINDOWS_PAKETFAMILIE)
      : !/^[A-Z0-9]{10}\.de\.mitte\.os$/.test(MITTE_MAC_KENNUNG)) return new Response(null, {status: 503})
    const daten = windows ? [{packageFamilyName: MITTE_WINDOWS_PAKETFAMILIE, paths: pfade, excludePaths: browserpfade}] : {
      webcredentials: {apps: [MITTE_MAC_KENNUNG]},
      applinks: {details: [{appIDs: [MITTE_MAC_KENNUNG], components}]}
    }
    return new Response(anfrage.method === 'HEAD' ? null : JSON.stringify(daten), {
      headers: {'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300'}
    })
  }
}
