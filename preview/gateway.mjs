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
    if (response.status!==303) throw new Error('Sample account unavailable')
  }
  await submit('/anmelden',{mail,passwort:password})
  await submit('/zweiter-faktor',{code:'123456'})
  const session=tokens.get('mitte-sitzung')
  if (!session?.match(/^mitte-sitzung=[^;]+;/)) throw new Error('Missing test session')
  return safeCookie(session)
}

export function createGateway(hash,renderHost='',port=4328,sso=null,persistent=false) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Missing preview access hash')
  const expected=Buffer.from(hash,'hex')
  const hosts=new Set(['dev.mitte.de'])
  if (/^[a-z0-9-]+\.onrender\.com$/.test(renderHost)) hosts.add(renderHost)
  const tickets=new Map()
  const validCode=form=>timingSafeEqual(codeHash((form.get('code')||'').trim()),expected)
  const stateCookie=(state='')=>'__Host-preview-state='+state+options+'; Max-Age='+(state?600:0)
  const destination=path=>/^\/os\/[a-zA-Z0-9_/-]{1,250}$/.test(path) && !path.startsWith('/os/download')?path:'/os/home'
  const origin='http://127.0.0.1:'+port
  return createServer(async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    res.setHeader('X-Content-Type-Options','nosniff')
    const finish=(status,text='')=>{ res.writeHead(status); res.end(text) }
    const loginEnabled=sso && (req.headers.host==='dev.mitte.de' || req.headers['x-preview-site']==='https://dev.mitte.de')
    const showEntry=(status=200,next='/os/home',activation=false)=>{
      res.setHeader('Referrer-Policy','strict-origin')
      res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://mitte.de; frame-ancestors 'none'; base-uri 'none'")
      res.setHeader('Content-Type','text/html; charset=utf-8')
      let page=entry.replace('<!-- next -->',next).replace('<!-- storage -->',persistent?
        'Testdaten bleiben beim Neustart erhalten.':'Ein Neustart setzt alle Testdaten zurück.')
      if (activation) {
        page=page.replace(/<!-- examples -->[\s\S]*<!-- end -->/,`
          <p>Du bist bei MITTE angemeldet. Gib einmalig den Zugangscode ein, um dein persönliches Testprofil freizuschalten.</p>
          <form action="/__preview/activate" method="post">
          <label>Testzugang<input type="password" name="code" autocomplete="off" placeholder="Zugangscode" required maxlength="80"></label>
          <button>Testprofil freischalten</button></form>
          <small>Dein Testprofil startet ohne Produktionsdaten oder Verwaltungsrechte.</small>`)
      } else if (loginEnabled) {
        const {challenge,state}=sso.begin(next)
        res.setHeader('Set-Cookie',stateCookie(state))
        page=page.replace('<!-- sso -->',`
          <p>Deine Anmeldung bleibt bei MITTE. Hier arbeitest du mit einem separaten Testprofil und erfundenen Daten.</p>
          <form method="post" action="https://mitte.de/os/dev-login">
          <input type="hidden" name="challenge" value="${challenge}">
          <button>Mit mitte.de anmelden</button></form>
          <small>Beim ersten Mal brauchst du den Zugangscode.</small>`)
          .replace('<!-- examples -->','<details><summary>Mit einem Beispielkonto testen</summary>')
          .replace('<!-- end -->','</details>')
      }
      const error=status===403?'Bitte prüfe deinen Zugangscode.':'Die Anmeldung ist abgelaufen. Bitte starte erneut.'
      finish(status,page.replace('<!-- error -->',status===200?'':'<p role="alert">'+error+'</p>'))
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
      const url=new URL(req.url,origin),path=url.pathname
      const callback=path==='/__preview/finish'
      if (callback) {
        if (!loginEnabled || method!=='POST' || headers.origin!=='https://mitte.de' || url.search) return finish(403)
      } else if ((!read || headers.origin!==undefined) && headers.origin!=='https://'+headers.host) return finish(403)
      const cookies=(headers.cookie??'').split(/;\s*/)
      const get=name=>cookies.find(v=>v.startsWith(name+'='))?.slice(name.length+1)
      const state=get('__Host-preview-state')
      const ticket=get(cookie)
      if (method==='POST' && ['/__preview/login','/__preview/activate','/__preview/finish'].includes(path)) {
        if (headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded') return finish(415)
        let text=''
        for await (const chunk of req) {
          if (text.length+chunk.length>1024) return finish(413)
          text+=chunk
        }
        const form=new URLSearchParams(text)
        let next=destination(form.get('next')),credentials
        if (path==='/__preview/login') {
          const account=form.get('account')
          if (!validCode(form) || !accounts.includes(account)) return showEntry(403,next)
          credentials={mail:account+'@example.org',password:'Mitte-Roadmap-2026!'}
        } else {
          if (!loginEnabled) return finish(404)
          if (!callback && !validCode(form)) return showEntry(403,next,true)
          const verified=callback?await sso.finish(state,form.get('proof')):sso.activate(state)
          if (!verified) return showEntry(400)
          next=verified.next
          credentials=await sso.account(verified.subject,!callback)
          if (!credentials) {
            res.setHeader('Set-Cookie',stateCookie(sso.invite(verified)))
            return showEntry(200,next,true)
          }
        }
        const session=await signIn(origin,credentials)
        const grant=randomBytes(32).toString('hex')
        tickets.delete(ticket)
        const now=Date.now()
        for (const [k,v] of tickets) if (v.until<=now) tickets.delete(k)
        if (tickets.size>=4096) tickets.delete(tickets.keys().next().value)
        tickets.set(grant,{session:session.split(';')[0],until:now+28800000})
        res.setHeader('Set-Cookie',[cookie+'='+grant+options+'; Max-Age=28800',session,...(loginEnabled?[stateCookie()]:[])])
        return redirect(next)
      }
      if (read && ['/','/anmelden','/zweiter-faktor'].includes(path)) return showEntry(200,destination(url.searchParams.get('next')))
      const grant=tickets.get(ticket)
      if (!grant || grant.until<=Date.now() || !cookies.includes(grant.session)) {
        if (read && path.startsWith('/os')) return redirect(loginEnabled?'/?next='+encodeURIComponent(destination(path)):'/')
        return finish(401)
      }
      if (path==='/abmelden' && method==='POST') {
        tickets.delete(ticket)
        res.setHeader('Set-Cookie',[cookie+'='+options+'; Max-Age=0','__Host-mitte-sitzung='+options+'; Max-Age=0'])
      }
      if (path.startsWith('/os/download') || path.startsWith('/api/v1/') ||
          !/^\/(?:api\/|os(?:\/|$)|abmelden$|konto\.(?:css|js)$|medien\/)/.test(path)) return finish(404)
      // Forward only the local application's cookies and request headers. No
      // external destination, client-supplied forwarding headers or bearer tokens.
      const forward={cookie:grant.session.slice(7)}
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
