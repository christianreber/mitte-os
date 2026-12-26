import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { randomUUID, createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { pruefumgebung } from './pruefumgebung.mjs'

const ende=[],fehler=[]
const u=await pruefumgebung({after:fn=>ende.unshift(fn)},4354)
const browser=await chromium.launch({channel:'chrome',headless:true})
const empfang=createServer((req,res)=>res.end('Anmeldung abgeschlossen'))
await new Promise(ok=>empfang.listen(0,'127.0.0.1',ok))
const ziel='http://127.0.0.1:'+empfang.address().port+'/antwort'
const pruefen=async(p,name)=>{
  await p.evaluate(()=>document.fonts.ready)
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  if (process.env.MITTE_VORSCHAU) await p.screenshot({path:process.env.MITTE_VORSCHAU+'/'+name+'.png',fullPage:true})
}
try {
  const uid=randomUUID(),mail='kim@example.org',passwort=randomUUID()
  u.konten.set(uid,passwort)
  u.faktoren.add(uid)
  await u.pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES($1,$2,$3)',[mail,'Kim Beispiel',uid])
  const registrierung=await fetch(u.ort+'/oauth/register',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({redirect_uris:[ziel]})})
  const {client_id}=await registrierung.json()
  for (const width of [360,1280]) {
    const p=await browser.newPage({viewport:{width,height:860}})
    p.setDefaultTimeout(5000)
    p.on('pageerror',e=>fehler.push(e.message))
    await p.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>{throw new Error(e.violatedDirective)}))
    const code_verifier=randomUUID()+randomUUID()
    const code_challenge=createHash('sha256').update(code_verifier).digest('base64url')
    await p.goto(u.ort+'/oauth/authorize?'+new URLSearchParams({response_type:'code',client_id,redirect_uri:ziel,
      state:'test',code_challenge_method:'S256',code_challenge,resource:u.ort+'/mcp'}))
    await p.fill('[name=mail]',mail)
    await p.fill('[name=passwort]',passwort)
    await p.click('form button.weiter[type=submit]')
    await p.fill('input[name=code]','123456')
    await p.click('form button.weiter[type=submit]')
    await p.waitForURL(u.ort+'/os/verbinden/*')
    await p.locator('[name=morgen]').waitFor()
    assert.equal(await p.locator(':checked').count(),0)
    await p.getByText('Umfragen einbeziehen',{exact:false}).first().waitFor()
    assert.ok(await p.locator('[name=releases]').isHidden())
    await p.locator('[name=schreiben]').check()
    await p.locator('[name=releases]').focus()
    await p.keyboard.press('Space')
    await p.locator('[name=umfragen]').check()
    await pruefen(p,'freigabe-'+width)
    await p.focus('[name=morgen]')
    await p.keyboard.press('Space')
    await p.keyboard.press('Tab')
    await p.keyboard.press('Enter')
    await p.waitForURL(url=>url.href.startsWith(ziel+'?'))
    const code=new URL(p.url()).searchParams.get('code')
    assert.ok(code)
    const token=await fetch(u.ort+'/oauth/token',{method:'POST',
      body:new URLSearchParams({client_id,redirect_uri:ziel,code,code_verifier,grant_type:'authorization_code'})})
    assert.equal(token.status,200)
    const {access_token,scope}=await token.json()
    assert.ok(scope.includes('mitte.umfragen') && scope.includes('mitte.releases'))
    assert.ok(!scope.includes('mitte.nachrichten'))
    await p.goto(u.ort+'/os/konto/sicherheit')
    await p.locator('#sitzungen').waitFor()
    assert.equal(await p.locator('main a[href="/os/verbindungen"]').count(),0)
    if (!await p.locator('#profilknopf').isVisible()) await p.click('header [data-aktion=menue]')
    await p.click('#profilknopf')
    await pruefen(p,'kontomenue-'+width)
    await p.locator('#profilmenue').getByRole('link',{name:'MCP-Verbindungen'}).press('Enter')
    await p.waitForURL(u.ort+'/os/verbindungen')
    await p.getByRole('heading',{name:'MCP-Verbindungen'}).waitFor()
    const trennen=p.getByRole('button',{name:/trennen/i})
    await trennen.waitFor()
    await p.getByText(/Umfragen · Releaseplanung/).waitFor()
    await pruefen(p,'verbindungen-'+width)
    await trennen.click()
    await p.getByText('Du hast noch keine App verbunden.').waitFor()
    assert.equal((await fetch(u.ort+'/mcp',{headers:{authorization:'Bearer '+access_token}})).status,401)
    await p.getByText('E-Mail-Rückblicke verwalten',{exact:false}).click()
    const morgen=p.locator('[data-mail=morgen]')
    await morgen.waitFor()
    assert.ok(await morgen.isChecked())
    const tag=p.locator('[data-mail=tag]')
    const schalten=async feld=>{
      await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/persoenlich') && r.ok()),feld.click()])
      await p.locator('[data-mail=morgen]:enabled').waitFor()
    }
    await schalten(tag)
    assert.ok(!(await morgen.isChecked()))
    await schalten(morgen)
    assert.ok(await tag.isChecked())
    await schalten(morgen)
    await pruefen(p,'rueckblicke-'+width)
    await p.close()
  }
  assert.deepEqual(fehler,[])
  assert.equal(u.post.length,0)
  console.log('MCP-Freigabe, Rücksprung und E-Mail-Auswahl auf Handy und Desktop geprüft.')
} finally {
  empfang.close()
  await browser.close()
  for (const fn of ende) await fn()
}
