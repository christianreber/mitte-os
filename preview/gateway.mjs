import {createServer, request} from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {appSignIn} from './app-sign-in.mjs'

const entry=readFileSync(new URL('./entry.html',import.meta.url),'utf8')
const gallery=readFileSync(new URL('./sign-in.html',import.meta.url),'utf8')
const cookie='__Host-preview'
const options='; Secure; HttpOnly; SameSite=Lax; Path=/'
// Serve the pinned public site from the same isolated service as MITTE OS.
// Public pages never unlock private API reads or unauthenticated writes.
const publicFiles=new Set(['/','/robots.txt','/favicon.ico','/apple-touch-icon.png',
  '/konto.css','/konto.js','/api/sitzung','/api/bewerben','/os/apply.js','/os/inputs.js','/os/profile-image.js',
  '/os/media/logo.webp','/os/media/wordmark.png','/os/media/favicon.png','/os/media/geist.woff2'])
const website=path=>publicFiles.has(path) ||
  /^\/(?:registrieren|bibliothek|updates|datenschutz|impressum|teilnahme|statistik)\/?$/.test(path) ||
  /^\/(?:(?:medien|bibliothek|updates|statistik)\/(?:[\w-]+\/)*)?[\w.-]+\.(?:css|js|png|jpg|webp|svg|woff2|csv)$/.test(path)

// Only the signed-in browser may reuse immutable, content-addressed Expo code.
// Keep the default no-store policy for documents, attachments, redirects and API responses.
function immutableCode(url,{statusCode,headers}) {
  if (statusCode!==200 || headers['set-cookie'] || headers.location ||
      headers['cache-control']!=='public, max-age=31536000, immutable') return false
  const type=headers['content-type']?.split(';')[0]
  return (type==='text/javascript' && /^\/os\/_expo\/static\/js\/web\/[\w.\[\]-]+-[a-f0-9]{32}\.js$/.test(url)) ||
    (type==='text/css' && /^\/os\/_expo\/static\/css\/[\w.-]+-[a-f0-9]{32}\.css$/.test(url))
}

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

export function createGateway(sso,renderHost='',port=4328,screens=new Map()) {
  if (!sso?.begin || !sso.finish || !sso.account) throw new Error('Missing MITTE identity provider')
  const hosts=new Set(['dev.mitte.de'])
  if (/^[a-z0-9-]+\.onrender\.com$/.test(renderHost)) hosts.add(renderHost)
  const tickets=new Map()
  const app=appSignIn()
  const stateCookie=(state='')=>'__Host-preview-state='+state+options+'; Max-Age='+(state?600:0)
  const destination=path=>/^\/os\/[a-zA-Z0-9_/-]{0,250}$/.test(path) && !path.startsWith('/os/download')?path:'/os/'
  const origin='http://127.0.0.1:'+port
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    res.setHeader('X-Content-Type-Options','nosniff')
    const finish=(status,text='')=>{ res.writeHead(status); res.end(text) }
    const signInThroughMitte=next=>{
      const nonce=randomBytes(24).toString('base64url')
      const {challenge,state}=sso.begin(next)
      res.setHeader('Set-Cookie',stateCookie(state))
      res.setHeader('Referrer-Policy','strict-origin')
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'nonce-"+nonce+"'; form-action https://mitte.de; frame-ancestors 'none'; base-uri 'none'")
      res.setHeader('Content-Type','text/html; charset=utf-8')
      finish(200,entry.replace('<!-- challenge -->',challenge).replace('<!-- nonce -->',nonce))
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
      const exchange=path==='/__preview/app/exchange'
      if (callback) {
        if (method!=='POST' || headers.origin!=='https://mitte.de' || url.search) return finish(403)
      } else if ((!read || headers.origin!==undefined) && headers.origin!=='https://'+headers.host) return finish(403)
      const cookies=(headers.cookie??'').split(/;\s*/)
      const get=name=>cookies.find(v=>v.startsWith(name+'='))?.slice(name.length+1)
      const state=get('__Host-preview-state')
      const ticket=get(cookie)
      if (path==='/__preview/app/start') {
        const next=app.begin(url.searchParams)
        if (method!=='GET' || !next) return finish(400)
        return signInThroughMitte(next)
      }
      if (callback || exchange) {
        if (method!=='POST' || url.search) return finish(400)
        if (headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded') return finish(415)
        let text=''
        for await (const chunk of req) {
          if (text.length+chunk.length>1024) return finish(413)
          text+=chunk
        }
        const form=new URLSearchParams(text)
        let subject,next
        if (exchange) {
          subject=app.exchange(form)
          if (!subject) return finish(401)
        } else {
          if (form.size!==1) return finish(400)
          const verified=await sso.finish(state,form.get('proof'))
          if (!verified) {
            res.setHeader('Content-Type','text/html; charset=utf-8')
            return finish(400,'<!doctype html><meta charset="utf-8">Die Anmeldung ist abgelaufen. <a href="/anmelden">Erneut anmelden</a>')
          }
          if (typeof verified.next==='object') {
            const {nonce,html}=app.complete(verified)
            res.setHeader('Set-Cookie',stateCookie())
            res.setHeader('Referrer-Policy','no-referrer')
            res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'nonce-"+nonce+"'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
            res.setHeader('Content-Type','text/html; charset=utf-8')
            return finish(200,html)
          }
          subject=verified.subject
          next=verified.next
        }
        const session=await signIn(origin,await sso.account(subject))
        const grant=randomBytes(32).toString('hex')
        tickets.delete(ticket)
        const now=Date.now()
        for (const [k,v] of tickets) if (v.until<=now) tickets.delete(k)
        if (tickets.size>=4096) tickets.delete(tickets.keys().next().value)
        tickets.set(grant,{session,until:now+28800000})
        res.setHeader('Set-Cookie',[cookie+'='+grant+options+'; Max-Age=28800',stateCookie()])
        return exchange?finish(204):redirect(next)
      }
      if (read && screens.has(req.url)) {
        const nonce=randomBytes(24).toString('base64url')
        res.setHeader('Content-Type','text/html; charset=utf-8')
        res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'self'; img-src 'self' blob:; font-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`)
        return finish(200,gallery.replaceAll('<!-- nonce -->',nonce).replace('<!-- screen -->',()=>screens.get(req.url)))
      }
      if (path.startsWith('/__preview/')) return finish(404)
      // Old comparison bookmarks still lead to their page, without switching the UI.
      if (read && path.startsWith('/os/') && /^\?ui=(expo|web)$/.test(url.search)) return redirect(path)
      const active=tickets.get(ticket)
      const grant=active?.until>Date.now()?active:null
      if (read && path==='/anmelden') {
        const next=destination(url.searchParams.get('weiter'))
        return grant?redirect(next):signInThroughMitte(next)
      }
      const publicRead=read && website(path)
      if (!publicRead && !grant) {
        if (read && (path==='/os' || path.startsWith('/os/'))) {
          return redirect('/anmelden?weiter='+encodeURIComponent(destination(path+url.search)))
        }
        return finish(401)
      }
      if (path==='/abmelden' && method==='POST') {
        tickets.delete(ticket)
        res.setHeader('Set-Cookie',[cookie+'='+options+'; Max-Age=0',stateCookie()])
      }
      if (path.startsWith('/os/download') || path.startsWith('/api/v1/') || path.startsWith('/os/verbinden/') ||
          path==='/os/verbindungen' || path==='/api/bewerben/post' ||
          (!publicRead && !/^\/(?:api\/|os(?:\/|$)|abmelden$)/.test(path))) return finish(404)
      // Forward only the local application's cookies and request headers. No
      // external destination, client-supplied forwarding headers or bearer tokens.
      const forward={}
      if (grant) forward.cookie=grant.session
      if (headers.origin) forward.origin=origin
      for (const name of ['accept','user-agent','content-type','content-length','x-mitte-profil','range','if-none-match']) {
        if (headers[name]) forward[name]=headers[name]
      }
      const upstream=request(origin+req.url,{method,headers:forward},response=>{
        const out={...response.headers}
        for (const key of ['connection','keep-alive','transfer-encoding','cache-control','referrer-policy']) delete out[key]
        if (out.location && !/^\/(?![\\/])/.test(out.location)) { response.destroy(); return finish(502) }
        if (read && grant && immutableCode(req.url,response)) {
          res.setHeader('Cache-Control','private, max-age=31536000, immutable')
        }
        delete out['set-cookie']
        // Avoid a redirect loop when the upstream session is revoked before the ticket expires.
        if (response.statusCode===401 || /^\/anmelden(?:\?|$)/.test(out.location)) tickets.delete(ticket)
        res.writeHead(response.statusCode,out)
        response.on('error',()=>res.destroy()).pipe(res)
      })
      upstream.on('error',()=>{ if (!res.headersSent) finish(502); else res.destroy() })
      res.on('close',()=>upstream.destroy())
      req.pipe(upstream)
    } catch { if (!res.headersSent) finish(503); else res.destroy() }
  })
}
