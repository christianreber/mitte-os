// Nur auf staging.mitte.de ausführen. Die öffentliche Website hat einen eigenen Dienst.
const quelle='https://staging.mitte.de'
const ziel='https://mitte-os-test-4ghk.onrender.com'
const privat={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}

// Anmeldung und Rücksprung sind Browserseiten. Die App hat einen eigenen
// Namensraum ohne Sitzungscookies. Unbekannte Methoden bleiben gesperrt.
const appWege = {
  GET: /^(?:app-config\/ios|auth\/devices|me|home|applications|sync|tasks|discussions|messages|members|projects|teams|documents|decisions|search|polls|events|calls|media\/[a-f0-9]{16}|events\/[\da-f-]{36}\/(?:calendar|recordings)|(?:tasks|discussions|polls|events|calls)\/[\da-f-]{36})$/,
  PUT: /^(?:applications|push|home\/read|tasks\/[\da-f-]{36}(?:\/status)?|discussions\/[\da-f-]{36}\/(?:preferences|vote)|messages\/[\da-f-]{36}\/read|(?:polls|events)\/[\da-f-]{36})$/,
  POST: /^(?:auth\/(?:token|revoke|devices\/[\da-f-]{36}\/revoke)|tasks|messages|discussions|events|calls|tasks\/[\da-f-]{36}\/comments|discussions\/[\da-f-]{36}\/replies|events\/[\da-f-]{36}\/join|calls\/[\da-f-]{36}\/(?:join|end))$/
}
function appAnfrage(url, method) {
  if (!url.pathname.startsWith('/api/v1/')) return false
  const pfad = url.pathname.slice(8)
  if (pfad === 'auth/authorize' || pfad === 'auth/callback') return false
  return Object.hasOwn(appWege, method) && appWege[method].test(pfad) ? true : null
}
const appHeader = ['Accept','Content-Type','Authorization','X-Mitte-Build','Idempotency-Key','Range']

// Der MCP und die OAuth-Schnittstellen nutzen eigene Zugangsbelege, nie Browser-Cookies.
const mcpWege = new Set(['/mcp', '/oauth/register', '/oauth/token', '/oauth/revoke',
  '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server'])
function ruecksprung(url, method, ort) {
  if (method !== 'POST' || url.pathname !== '/oauth/freigabe') return false
  const ziel = new URL(ort)
  return ziel.searchParams.get('iss') === url.origin && !ziel.username && !ziel.password &&
    (ziel.protocol === 'https:' || (ziel.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(ziel.hostname)))
}

export default {
  async fetch(anfrage,umgebung={}) {
    const url=new URL(anfrage.url)
    const {method,body}=anfrage
    const schreiben=method==='POST'||method==='PUT'
    const mcp=mcpWege.has(url.pathname)
    const app = appAnfrage(url, method)
    if (app === null) return new Response(null, {status: 404, headers: privat})
    // Fetch fasst mehrfache Angaben desselben Headers mit Komma zusammen.
    if (app && ['Authorization','Content-Type','X-Mitte-Build','Idempotency-Key'].some(name => anfrage.headers.get(name)?.includes(','))) {
      return Response.json({code: 'INVALID_REQUEST'}, {status: 400, headers: privat})
    }
    const herkunft=anfrage.headers.get('Origin')
    if (url.origin!==quelle || (mcp||app?herkunft!==null && herkunft!==quelle:schreiben && herkunft!==quelle) ||
        (!schreiben && !['GET','HEAD'].includes(method))) {
      return new Response('Zugriff verweigert.',{status:403,headers:privat})
    }
    const headers=new Headers()
    for (const name of app ? appHeader : mcp?['Accept','Content-Type','Authorization','MCP-Protocol-Version','Mcp-Method','Mcp-Name']:['Content-Type','Range','X-Mitte-Profil']) {
      if (anfrage.headers.has(name)) headers.set(name,anfrage.headers.get(name))
    }
    if (umgebung.MITTE_WEITERLEITUNG) {
      headers.set('X-Mitte-Herkunft',umgebung.MITTE_WEITERLEITUNG)
      const ip=anfrage.headers.get('CF-Connecting-IP')
      if (ip) headers.set('X-Mitte-Besucher',ip)
    }
    if (schreiben) headers.set('Origin',ziel)
    const statisch = !schreiben && /^\/os\/(?:[\w-]+\/)*[\w.-]+\.(js|css|svg|woff2|webp|png)$/.test(url.pathname) &&
      /^\?v=[a-f0-9]{20}$/.test(url.search)
    if (schreiben && ['/zweiter-faktor', '/api/sitzung'].includes(url.pathname) && anfrage.headers.has('User-Agent')) {
      headers.set('User-Agent', anfrage.headers.get('User-Agent'))
    }
    const cookies=(anfrage.headers.get('Cookie')||'').split(/;\s*/)
      .filter(k=>/^__Host-mitte-test-(sitzung|anmeldung|passkey|bestaetigung)=[a-f0-9]{64}$/.test(k))
    if (cookies.length && !statisch && !mcp && !app) headers.set('Cookie',cookies.join('; '))
    try {
      const r=await fetch(ziel+url.pathname+url.search,{method,headers,body,redirect:'manual',cache:'no-store'})
      const ort=r.headers.get('Location')
      if (ort && !ruecksprung(url,method,ort) && (!ort.startsWith('/') || new URL(ort,ziel).origin!==ziel)) throw new Error()
      const antwort=new Response(r.body,r)
      if (app) antwort.headers.delete('Set-Cookie')
      antwort.headers.delete('X-Render-Origin-Server')
      antwort.headers.delete('Rndr-Id')
      for (const [name,wert] of Object.entries(privat)) antwort.headers.set(name,wert)
      const cache = 'private, max-age=31536000, immutable'
      if (statisch && r.status === 200 && !r.headers.has('Set-Cookie') && r.headers.get('Cache-Control') === cache) {
        antwort.headers.set('Cache-Control', cache)
      }
      return antwort
    } catch {
      return new Response('Die Testversion ist gerade nicht erreichbar.',{status:503,headers:privat})
    }
  }
}
