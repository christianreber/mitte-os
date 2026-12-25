// Nur auf staging.mitte.de ausführen. Die öffentliche Website hat einen eigenen Dienst.
const quelle='https://staging.mitte.de'
const ziel='https://mitte-os-test-4ghk.onrender.com'
const privat={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}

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
    const herkunft=anfrage.headers.get('Origin')
    if (url.origin!==quelle || (mcp?herkunft!==null && herkunft!==quelle:schreiben && herkunft!==quelle) ||
        (!schreiben && !['GET','HEAD'].includes(method))) {
      return new Response('Zugriff verweigert.',{status:403,headers:privat})
    }
    const headers=new Headers()
    for (const name of mcp?['Accept','Content-Type','Authorization','MCP-Protocol-Version','Mcp-Method','Mcp-Name']:['Content-Type','Range','X-Mitte-Profil']) {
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
    if (cookies.length && !statisch && !mcp) headers.set('Cookie',cookies.join('; '))
    try {
      const r=await fetch(ziel+url.pathname+url.search,{method,headers,body,redirect:'manual',cache:'no-store'})
      const ort=r.headers.get('Location')
      if (ort && !ruecksprung(url,method,ort) && (!ort.startsWith('/') || new URL(ort,ziel).origin!==ziel)) throw new Error()
      const antwort=new Response(r.body,r)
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
