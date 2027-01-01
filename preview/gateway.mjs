import {createServer, request} from 'node:http'
import {createHash, randomBytes, timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'

const entry=readFileSync(new URL('./entry.html',import.meta.url),'utf8')
const cookie='__Host-preview'
const options='; Secure; HttpOnly; SameSite=Lax; Path=/'
const accounts=['kim','max','lea','jonas']
const codeHash=value=>createHash('sha256').update(value).digest()
const safeCookie=value=>'__Host-'+value+'; Secure'

// The sample accounts in collaboration-preview are public fixtures. The separate
// access code is never sent to that service or included in the exported app.
async function signIn(origin,account) {
  const tokens=new Map()
  async function submit(path,fields) {
    const response=await fetch(origin+path,{
      method:'POST', redirect:'manual', signal:AbortSignal.timeout(7000),
      headers:{origin,cookie:[...tokens.values()].map(item=>item.split(';')[0]).join('; ')},
      body:new URLSearchParams(fields)
    })
    for (const item of response.headers.getSetCookie()) tokens.set(item.split('=')[0],item)
    await response.body?.cancel()
    if (response.status!==303) throw new Error('Sample account unavailable')
  }
  await submit('/anmelden',{mail:account+'@example.org',passwort:'Mitte-Roadmap-2026!'})
  await submit('/zweiter-faktor',{code:'123456'})
  const session=tokens.get('mitte-sitzung')
  if (!session?.match(/^mitte-sitzung=[^;]+;/)) throw new Error('Missing test session')
  return safeCookie(session)
}

export function createGateway(hash,renderHost='',port=4328) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Missing preview access hash')
  const expected=Buffer.from(hash,'hex')
  const hosts=new Set(['dev.mitte.de'])
  if (/^[a-z0-9-]+\.onrender\.com$/.test(renderHost)) hosts.add(renderHost)
  const ticket=randomBytes(32).toString('hex')
  const origin='http://127.0.0.1:'+port
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    res.setHeader('X-Content-Type-Options','nosniff')
    const finish=(status,text='')=>{ res.writeHead(status); res.end(text) }
    const showEntry=(status=200)=>{
      res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
      res.setHeader('Content-Type','text/html; charset=utf-8')
      finish(status,entry.replace('<!-- error -->',status===200?'':'<p role="alert">Bitte prüfe deinen Zugangscode.</p>'))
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
      if (!read && !['POST','PUT'].includes(method)) return finish(405)
      if ((!read || headers.origin!==undefined) && headers.origin!=='https://'+headers.host) return finish(403)
      const path=new URL(req.url,origin).pathname
      if (path==='/__preview/login' && method==='POST') {
        if (headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded') return finish(415)
        let text=''
        for await (const chunk of req) {
          if (text.length+chunk.length>512) return finish(413)
          text+=chunk
        }
        const form=new URLSearchParams(text)
        const account=form.get('account')
        if (!timingSafeEqual(codeHash((form.get('code')||'').trim()),expected) || !accounts.includes(account)) return showEntry(403)
        const session=await signIn(origin,account)
        res.setHeader('Set-Cookie',[cookie+'='+ticket+options+'; Max-Age=28800',session])
        return redirect('/os/home')
      }
      if (read && ['/','/anmelden','/zweiter-faktor'].includes(path)) return showEntry()
      const cookies=(headers.cookie??'').split(/;\s*/)
      if (!cookies.includes(cookie+'='+ticket)) return read && path.startsWith('/os') ? redirect('/') : finish(401)
      if (path==='/abmelden' && method==='POST') {
        res.setHeader('Set-Cookie',[cookie+'='+options+'; Max-Age=0','__Host-mitte-sitzung='+options+'; Max-Age=0'])
      }
      if (path.startsWith('/os/download') || path.startsWith('/api/v1/') ||
          !/^\/(?:api\/|os(?:\/|$)|abmelden$|konto\.(?:css|js)$|medien\/)/.test(path)) return finish(404)
      // Forward only the local application's cookies and request headers. No
      // external destination, client-supplied forwarding headers or bearer tokens.
      const forward={cookie:cookies.filter(v=>v.startsWith('__Host-mitte-')).map(v=>v.slice(7)).join('; ')}
      if (headers.origin) forward.origin=origin
      for (const name of ['accept','user-agent','content-type','content-length','x-mitte-profil','range','if-none-match']) {
        if (headers[name]) forward[name]=headers[name]
      }
      const upstream=request(origin+req.url,{method,headers:forward},response=>{
        const out={...response.headers}
        for (const key of ['connection','keep-alive','transfer-encoding','cache-control','referrer-policy']) delete out[key]
        if (out.location && !/^\/(?![\\/])/.test(out.location)) { response.destroy(); return finish(502) }
        if (path==='/abmelden') delete out['set-cookie']
        else if (out['set-cookie']) out['set-cookie']=out['set-cookie'].map(safeCookie)
        res.writeHead(response.statusCode,out)
        response.on('error',()=>res.destroy()).pipe(res)
      })
      upstream.on('error',()=>{ if (!res.headersSent) finish(502); else res.destroy() })
      res.on('close',()=>upstream.destroy())
      req.pipe(upstream)
    } catch { if (!res.headersSent) finish(503); else res.destroy() }
  })
}
