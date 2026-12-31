import {pfade, browserpfade} from '../desktop/webziele.mjs'

const components = [
  ...browserpfade.map(pfad => ({'/': pfad, exclude: true})),
  ...pfade.map(pfad => ({'/': pfad}))
]

// Beide Zuordnungsdateien bleiben öffentlich und unabhängig von Konten und Sitzungen.
export default {
  fetch(anfrage, {MITTE_MAC_KENNUNG, MITTE_WINDOWS_PAKETFAMILIE, MITTE_IOS_KENNUNG}) {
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
    // Eine fehlende iPhone-Konfiguration lässt die Desktop-Zuordnung unverändert.
    if (!windows && /^[A-Z0-9]{10}\.de\.mitte\.os\.iphone$/.test(MITTE_IOS_KENNUNG)) {
      const einzeln = ['aufgabe','frage','termine','konferenz','projekt','wissen','teams','entscheidung','aufgaben/roadmap']
      const ziele = ['/api/v1/auth/callback','/os/start','/os/aufgaben','/os/aufgaben/roadmap',
        '/os/fragen/vorstellungen','/os/frage/????????-????-????-????-????????????/vorstellungen',
        '/os/wissen/????????-????-????-????-????????????/kommentare','/os/mitglieder/bewerbungen',
        '/os/mitglieder/bewerbungen/*','/os/fragen','/os/nachrichten','/os/termine','/os/abstimmungen','/os/mitglieder',
        '/os/posteingang','/os/wissen','/os/projekte','/os/teams','/os/entscheidungen',
        ...einzeln.map(teil => '/os/' + teil + '/????????-????-????-????-????????????')]
      daten.webcredentials.apps.push(MITTE_IOS_KENNUNG)
      daten.applinks.details.push({appIDs:[MITTE_IOS_KENNUNG],components:[{'/':'/os/mitglieder/bewerbungen/neu',exclude:true},...ziele.map(pfad=>({'/':pfad}))]})
    }
    return new Response(anfrage.method === 'HEAD' ? null : JSON.stringify(daten), {
      headers: {'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300'}
    })
  }
}
