import {paths, browserPaths} from '../desktop/web-targets.mjs'

const components = [
  ...browserPaths.map(path => ({'/': path, exclude: true})),
  ...paths.map(path => ({'/': path}))
]

// Both association files stay public and independent of accounts and sessions.
export default {
  fetch(request, {MITTE_MAC_KENNUNG: MITTE_MAC_IDENTIFIER, MITTE_WINDOWS_PAKETFAMILIE: MITTE_WINDOWS_PACKAGE_FAMILY, MITTE_IOS_KENNUNG: MITTE_IOS_IDENTIFIER}) {
    const windows = request.url === 'https://mitte.de/.well-known/windows-app-web-link'
    if (!windows && request.url !== 'https://mitte.de/.well-known/apple-app-site-association') {
      return new Response(null, {status: 404})
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, {status: 405, headers: {Allow: 'GET, HEAD'}})
    }
    if (windows ? !/^Mitte\.Weblinks_[a-z0-9]{13}$/.test(MITTE_WINDOWS_PACKAGE_FAMILY)
      : !/^[A-Z0-9]{10}\.de\.mitte\.os$/.test(MITTE_MAC_IDENTIFIER)) return new Response(null, {status: 503})
    const data = windows ? [{packageFamilyName: MITTE_WINDOWS_PACKAGE_FAMILY, paths: paths, excludePaths: browserPaths}] : {
      webcredentials: {apps: [MITTE_MAC_IDENTIFIER]},
      applinks: {details: [{appIDs: [MITTE_MAC_IDENTIFIER], components}]}
    }
    // A missing iPhone configuration leaves the desktop association unchanged.
    if (!windows && /^[A-Z0-9]{10}\.de\.mitte\.os\.iphone$/.test(MITTE_IOS_IDENTIFIER)) {
      const single = ['aufgabe','frage','termine','konferenz','projekt','wissen','teams','entscheidung','aufgaben/roadmap']
      const targets = ['/api/v1/auth/callback','/os/start','/os/aufgaben','/os/aufgaben/roadmap',
        '/os/fragen','/os/nachrichten','/os/termine','/os/abstimmungen','/os/mitglieder',
        '/os/posteingang','/os/wissen','/os/projekte','/os/teams','/os/entscheidungen',
        ...single.map(part => '/os/' + part + '/????????-????-????-????-????????????')]
      data.webcredentials.apps.push(MITTE_IOS_IDENTIFIER)
      data.applinks.details.push({appIDs:[MITTE_IOS_IDENTIFIER],components:targets.map(path=>({'/':path}))})
    }
    return new Response(request.method === 'HEAD' ? null : JSON.stringify(data), {
      headers: {'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300'}
    })
  }
}
