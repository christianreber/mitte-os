import {createServer, request} from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'

const entry=readFileSync(new URL('./entry.html',import.meta.url),'utf8')
const cookie='__Host-preview'
const options='; Secure; HttpOnly; SameSite=Lax; Path=/'
// Establish a regular local session with the isolated test provider. Only the
// opaque, revocable gateway ticket goes to the browser.
async function signIn(origin,{mail,password}) {
  const tokens=new Map()
  async function submit(path,fields) {
    const response=await fetch(origin+path,{
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(7000),
      headers:{origin,cookie:[...tokens.values()].map(item=>item.split(';')[0]).join('; ')},
      body:new URLSearchParams(fields)
    })
    for (const item of response.headers.getSetCookie()) tokens.set(item.split('=')[0],item)
    await response.body?.cancel()
    if (response.status!==303) throw new Error('Test profile unavailable')
  }
  await submit('/anmelden',{mail,passwort:password})
  await submit('/zweiter-faktor',{code:'123456'})
  const session=tokens.get('mitte-sitzung')
  if (!session?.match(/^mitte-sitzung=[^;]+;/)) throw new Error('Missing test session')
  return session.split(';')[0]
}

export function createGateway(sso,renderHost='',port=4328) {
  if (!sso?.begin || !sso.finish || !sso.account) throw new Error('Missing MITTE identity provider')
  const hosts=new Set(['dev.mitte.de'])
  if (/^[a-z0-9-]+\.onrender\.com$/.test(renderHost)) hosts.add(renderHost)
  const tickets=new Map()
  const stateCookie=(state='')=>'__Host-preview-state='+state+options+'; Max-Age='+(state?600:0)
  const destination=path=>/^\/os\/[a-zA-Z0-9_/-]{1,250}$/.test(path) && !path.startsWith('/os/download')?path:'/os/home'
  const origin='http://127.0.0.1:'+port
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    res.setHeader('X-Content-Type-Options','nosniff')
    const finish=(status,text='')=>{ res.writeHead(status); res.end(text) }
    const showEntry=(status=200,next='/os/home')=>{
      const {challenge,state}=sso.begin(next)
      res.setHeader('Set-Cookie',stateCookie(state))
      res.setHeader('Referrer-Policy','strict-origin')
      res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action https://mitte.de; frame-ancestors 'none'; base-uri 'none'")
      res.setHeader('Content-Type','text/html; charset=utf-8')
      const error=status===200?'':'<p role="alert">Die Anmeldung ist abgelaufen. Bitte starte erneut.</p>'
      finish(status,entry.replace('<!-- challenge -->',challenge).replace('<!-- error -->',error))
    }
    const redirect=location=>{res.setHeader('Location',location);finish(303)}
    try {
      const {method,headers}=req
      const read=method==='GET' || method==='HEAD'
      if (req.url==='/healthz' && read) {
        const check=await fetch(origin+'/gesundheit',{signal:AbortSignal.timeout(3000)})
        return check.ok && (await check.text()).trim()==='Bereit' ? finish(200,'Bereit') : finish(503)
      }
      if (!hosts.has(headers.host) || !/^\/(?!\/)/.test(req.url) || req.url.includes('\\')) return finish(403)
      if (headers.host!=='dev.mitte.de' && headers['x-preview-site']!=='https://dev.mitte.de') return finish(403)
      if (!read && !['POST','PUT'].includes(method)) return finish(405)
      const url=new URL(req.url,origin),path=url.pathname
      const callback=path==='/__preview/finish'
      if (callback) {
        if (method!=='POST' || headers.origin!=='https://mitte.de' || url.search) return finish(403)
      } else if ((!read || headers.origin!==undefined) && headers.origin!=='https://'+headers.host) return finish(403)
      const cookies=(headers.cookie??'').split(/;\s*/)
      const get=name=>cookies.find(v=>v.startsWith(name+'='))?.slice(name.length+1)
      const state=get('__Host-preview-state')
      const ticket=get(cookie)
      if (callback) {
        if (headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded') return finish(415)
        let text=''
        for await (const chunk of req) {
          if (text.length+chunk.length>1024) return finish(413)
          text+=chunk
        }
        const form=new URLSearchParams(text)
        if (form.size!==1) return finish(400)
        const verified=await sso.finish(state,form.get('proof'))
        if (!verified) return showEntry(400)
        const session=await signIn(origin,await sso.account(verified.subject))
        const grant=randomBytes(32).toString('hex')
        tickets.delete(ticket)
        const now=Date.now()
        for (const [k,v] of tickets) if (v.until<=now) tickets.delete(k)
        if (tickets.size>=4096) tickets.delete(tickets.keys().next().value)
        tickets.set(grant,{session,until:now+28800000})
        res.setHeader('Set-Cookie',[cookie+'='+grant+options+'; Max-Age=28800',stateCookie()])
        return redirect(verified.next)
      }
      if (path.startsWith('/__preview/')) return finish(404)
      const grant=tickets.get(ticket)
      if (read && ['/','/anmelden','/zweiter-faktor'].includes(path)) {
        const next=destination(url.searchParams.get('next'))
        return path==='/' && grant?.until>Date.now()?redirect(next):showEntry(200,next)
      }
      if (!grant || grant.until<=Date.now()) {
        if (read && path.startsWith('/os')) return redirect('/?next='+encodeURIComponent(destination(path)))
        return finish(401)
      }
      if (path==='/abmelden' && method==='POST') {
        tickets.delete(ticket)
        res.setHeader('Set-Cookie',[cookie+'='+options+'; Max-Age=0',stateCookie()])
      }
      if (path.startsWith('/os/download') || path.startsWith('/api/v1/') ||
          !/^\/(?:api\/|os(?:\/|$)|abmelden$|konto\.(?:css|js)$|medien\/)/.test(path)) return finish(404)
      // Forward only the local application's cookies and request headers. No
      // external destination, client-supplied forwarding headers or bearer tokens.
      const forward={cookie:grant.session}
      if (headers.origin) forward.origin=origin
      for (const name of ['accept','user-agent','content-type','content-length','x-mitte-profil','range','if-none-match']) {
        if (headers[name]) forward[name]=headers[name]
      }
      const upstream=request(origin+req.url,{method,headers:forward},response=>{
        const out={...response.headers}
        for (const key of ['connection','keep-alive','transfer-encoding','cache-control','referrer-policy']) delete out[key]
        if (out.location && !/^\/(?![\\/])/.test(out.location)) { response.destroy(); return finish(502) }
        delete out['set-cookie']
        if (response.statusCode===401) tickets.delete(ticket)
        res.writeHead(response.statusCode,out)
        response.on('error',()=>res.destroy()).pipe(res)
      })
      upstream.on('error',()=>{ if (!res.headersSent) finish(502); else res.destroy() })
      res.on('close',()=>upstream.destroy())
      req.pipe(upstream)
    } catch { if (!res.headersSent) finish(503); else res.destroy() }
  })
}
