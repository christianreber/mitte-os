// Run only on staging.mitte.de. The public website has its own service.
const source='https://staging.mitte.de'
const target='https://mitte-os-test-4ghk.onrender.com'
const isPrivate={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}

// Sign-in and redirect are browser pages. The app has its own namespace
// without session cookies. Unknown methods stay blocked.
const appRoutes = {
  GET: /^(?:app-config\/ios|auth\/devices|me|home|tasks|discussions|messages|members|projects|teams|documents|decisions|search|polls|events|calls|media\/[a-f0-9]{16}|events\/[\da-f-]{36}\/calendar|(?:tasks|discussions|polls|events|calls)\/[\da-f-]{36})$/,
  PUT: /^(?:home\/read|tasks\/[\da-f-]{36}(?:\/status)?|discussions\/[\da-f-]{36}\/(?:preferences|vote)|messages\/[\da-f-]{36}\/read|(?:polls|events)\/[\da-f-]{36})$/,
  POST: /^(?:auth\/(?:token|revoke|devices\/[\da-f-]{36}\/revoke)|tasks|messages|discussions|events|calls|tasks\/[\da-f-]{36}\/comments|discussions\/[\da-f-]{36}\/replies|events\/[\da-f-]{36}\/join|calls\/[\da-f-]{36}\/(?:join|end))$/
}
function appRequest(url, method) {
  if (!url.pathname.startsWith('/api/v1/')) return false
  const path = url.pathname.slice(8)
  if (path === 'auth/authorize' || path === 'auth/callback') return false
  return Object.hasOwn(appRoutes, method) && appRoutes[method].test(path) ? true : null
}
const appHeader = ['Accept','Content-Type','Authorization','X-Mitte-Build','Idempotency-Key','Range']

// The MCP and the OAuth interfaces use their own credentials, never browser cookies.
const mcpRoutes = new Set(['/mcp', '/oauth/register', '/oauth/token', '/oauth/revoke',
  '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server'])
function jumpBack(url, method, place) {
  if (method !== 'POST' || url.pathname !== '/oauth/freigabe') return false
  const target = new URL(place)
  return target.searchParams.get('iss') === url.origin && !target.username && !target.password &&
    (target.protocol === 'https:' || (target.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)))
}

export default {
  async fetch(request,environment={}) {
    const url=new URL(request.url)
    const {method,body}=request
    const write=method==='POST'||method==='PUT'
    const mcp=mcpRoutes.has(url.pathname)
    const app = appRequest(url, method)
    if (app === null) return new Response(null, {status: 404, headers: isPrivate})
    // Fetch joins multiple values of the same header with a comma.
    if (app && ['Authorization','Content-Type','X-Mitte-Build','Idempotency-Key'].some(name => request.headers.get(name)?.includes(','))) {
      return Response.json({code: 'INVALID_REQUEST'}, {status: 400, headers: isPrivate})
    }
    const provenance=request.headers.get('Origin')
    if (url.origin!==source || (mcp||app?provenance!==null && provenance!==source:write && provenance!==source) ||
        (!write && !['GET','HEAD'].includes(method))) {
      return new Response('Zugriff verweigert.',{status:403,headers:isPrivate})
    }
    const headers=new Headers()
    for (const name of app ? appHeader : mcp?['Accept','Content-Type','Authorization','MCP-Protocol-Version','Mcp-Method','Mcp-Name']:['Content-Type','Range','X-Mitte-Profil']) {
      if (request.headers.has(name)) headers.set(name,request.headers.get(name))
    }
    if (environment.MITTE_WEITERLEITUNG) {
      headers.set('X-Mitte-Herkunft',environment.MITTE_WEITERLEITUNG)
      const ip=request.headers.get('CF-Connecting-IP')
      if (ip) headers.set('X-Mitte-Besucher',ip)
    }
    if (write) headers.set('Origin',target)
    const isStatic = !write && /^\/os\/(?:[\w-]+\/)*[\w.-]+\.(js|css|svg|woff2|webp|png)$/.test(url.pathname) &&
      /^\?v=[a-f0-9]{20}$/.test(url.search) || !write && /^\/os\/(?:_expo|assets)\//.test(url.pathname)
    // Pages need the browser name too: the service keeps the previous interface for the desktop apps.
    if ((write ? ['/zweiter-faktor', '/api/sitzung'].includes(url.pathname) : url.pathname.startsWith('/os/') && !isStatic) &&
        request.headers.has('User-Agent')) {
      headers.set('User-Agent', request.headers.get('User-Agent'))
    }
    const cookies=(request.headers.get('Cookie')||'').split(/;\s*/)
      .filter(k=>/^__Host-mitte-test-(sitzung|anmeldung|passkey|bestaetigung)=[a-f0-9]{64}$/.test(k))
    if (cookies.length && !isStatic && !mcp && !app) headers.set('Cookie',cookies.join('; '))
    try {
      const r=await fetch(target+url.pathname+url.search,{method,headers,body,redirect:'manual',cache:'no-store'})
      const place=r.headers.get('Location')
      if (place && !jumpBack(url,method,place) && (!place.startsWith('/') || new URL(place,target).origin!==target)) throw new Error()
      const reply=new Response(r.body,r)
      if (app) reply.headers.delete('Set-Cookie')
      reply.headers.delete('X-Render-Origin-Server')
      reply.headers.delete('Rndr-Id')
      for (const [name,value] of Object.entries(isPrivate)) reply.headers.set(name,value)
      if (isStatic && r.status === 200 && !r.headers.has('Set-Cookie') &&
          /^(?:private|public), max-age=31536000, immutable$/.test(r.headers.get('Cache-Control'))) {
        reply.headers.set('Cache-Control', 'private, max-age=31536000, immutable')
      }
      return reply
    } catch {
      return new Response('Die Testversion ist gerade nicht erreichbar.',{status:503,headers:isPrivate})
    }
  }
}
