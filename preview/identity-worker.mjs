// Standalone Cloudflare Worker. Bind only the exact https://mitte.de/os/dev-login
// route. MITTE is a service binding to the existing production website worker.
// Its /api/sitzung endpoint is the only resource this worker can request.
const live='https://mitte.de'
const dev='https://dev.mitte.de'
const path='/os/dev-login'
const pending='__Host-dev-login'
const encoder=new TextEncoder()
const encode=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
const decode=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const keyType={name:'ECDSA',namedCurve:'P-256'}
const cookie=(nonce,seconds)=>pending+'='+nonce+'; Max-Age='+seconds+'; Path=/; HttpOnly; Secure; SameSite=Lax'

async function prove(env,account,challenge) {
  // A separate pseudonym key allows signing key rotation without losing test profiles.
  const subjectKey=decode(env.SUBJECT_KEY)
  if (subjectKey.length!==32) throw new Error('Invalid subject key')
  const alias=await crypto.subtle.importKey('raw',subjectKey,{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const sub=encode(await crypto.subtle.sign('HMAC',alias,encoder.encode(dev+'|'+account)))
  const key=await crypto.subtle.importKey('pkcs8',decode(env.SIGNING_KEY),keyType,false,['sign'])
  const iat=Math.floor(Date.now()/1000)
  const data=encoder.encode(JSON.stringify({iss:live,aud:dev,sub,challenge,iat,exp:iat+60}))
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,data)
  return encode(data)+'.'+encode(signature)
}

async function currentAccount(request,env) {
  const match=/(?:^|;\s*)(__Host-mitte-sitzung=[0-9a-f]{64})(?:;|$)/.exec(request.headers.get('Cookie')||'')
  if (!match) return 0
  const headers=new Headers({Cookie:match[1],Accept:'application/json'})
  const address=request.headers.get('CF-Connecting-IP')
  if (address) headers.set('CF-Connecting-IP',address)
  const response=await env.MITTE.fetch(new Request(live+'/api/sitzung',{
    headers,redirect:'manual',signal:AbortSignal.timeout(8000)
  }))
  if (response.status!==200 || !response.headers.get('content-type')?.startsWith('application/json')) throw new Error('Session service unavailable')
  const {id}=await response.json()
  if (!Number.isSafeInteger(id) || id<0) throw new Error('Invalid session response')
  return id
}

export default {
  async fetch(request,env) {
    const headers=new Headers({
      'Cache-Control':'private, no-store','Referrer-Policy':'strict-origin',
      'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow',
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    })
    const reply=(status,message='')=>new Response(message,{status,headers})
    if (request.url!==live+path) return reply(404)
    const post=request.method==='POST'
    if (post) {
      if (request.headers.get('Origin')!==dev) return reply(403)
      if (request.headers.get('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded') return reply(415)
      if (Number(request.headers.get('Content-Length')||0)>128) return reply(413)
    } else if (request.method!=='GET') return reply(405)
    try {
      let form
      if (post) {
        let data=''
        const decoder=new TextDecoder('utf-8',{fatal:true})
        if (!request.body) return reply(400)
        for await (const chunk of request.body) {
          if (data.length+chunk.length>128) return reply(413)
          data+=decoder.decode(chunk)
        }
        form=new URLSearchParams(data)
        if ([...form].length!==1) return reply(400)
      }
      const challenge=post ? form.get('challenge')
        : (request.headers.get('Cookie')||'').split(/;\s*/).find(c=>c.startsWith(pending+'='))?.slice(pending.length+1)
      if (!/^[\w-]{43}$/.test(challenge||'')) return reply(400,'Bitte starte die Anmeldung auf dev.mitte.de erneut.')
      const account=await currentAccount(request,env)
      if (!account) {
        if (!post) return reply(401,'Die Anmeldung ist abgelaufen. Bitte starte erneut auf dev.mitte.de.')
        headers.set('Set-Cookie',cookie(challenge,600))
        headers.set('Location','/anmelden?weiter='+encodeURIComponent(path))
        return reply(303)
      }
      const proof=await prove(env,account,challenge)
      const nonce=encode(crypto.getRandomValues(new Uint8Array(24)))
      headers.set('Set-Cookie',cookie('',0))
      headers.set('Content-Type','text/html; charset=utf-8')
      headers.set('Content-Security-Policy',"default-src 'none'; script-src 'nonce-"+nonce+"'; frame-ancestors 'none'; base-uri 'none'; form-action "+dev)
      // No credentials or assertions in links, logs, browser history or referrers.
      return reply(200,`<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>MITTE · Testversion</title><form method="post" action="${dev}/__preview/finish">
<input type="hidden" name="proof" value="${proof}"><button>Weiter zur Testversion</button></form>
<script nonce="${nonce}">document.forms[0].submit()</script></html>`)
    } catch { return reply(503,'Die Anmeldung ist gerade nicht verfügbar. Bitte versuche es später erneut.') }
  }
}
