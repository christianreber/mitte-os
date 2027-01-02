import { testEnvironment } from './test-environment.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const end=[],error=[]
// WebAuthn requires a name instead of an IP address.
const u=await testEnvironment({after:fn=>end.push(fn)},4351,false,false,'localhost')
const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})
let password=randomUUID()
const uid=randomUUID(),mail='kim@example.org'
u.konten.set(uid,password)
u.faktoren.add(uid)
await u.pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,'Kim',$2,$3)",[mail,uid,onSignIn({meinungen:revision})])

// Each device has its own cookies and its own virtual authenticator.
async function device(viewport={width:1280,height:880},hasTouch=false) {
  const context=await browser.newContext({viewport,hasTouch})
  const p=await context.newPage()
  p.setDefaultTimeout(5000)
  p.on('pageerror',e=>error.push(e.message))
  await p.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>{throw new Error('Verstoß gegen '+e.violatedDirective)}))
  // The virtual device would also confirm suggestions automatically. In the test we
  // choose between a suggestion and the explicit button press, as in the browser.
  await p.addInitScript(()=>{
    if (!navigator.credentials) return
    const fetchData=navigator.credentials.get.bind(navigator.credentials)
    navigator.credentials.get=options=>{
      if (options.mediation!=='conditional') {
        window.directSelection=window.event?.type
        return fetchData(options)
      }
      return new Promise((ok,error)=>{
        window.chooseSuggestion=()=>ok(fetchData(options))
        options.signal.addEventListener('abort',()=>{
          delete window.chooseSuggestion
          error(options.signal.reason)
        },{once:true})
      })
    }
  })
  const cdp=await context.newCDPSession(p)
  await cdp.send('WebAuthn.enable')
  const {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',
    hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}})
  const userCheck=isUserVerified=>cdp.send('WebAuthn.setUserVerified',{authenticatorId,isUserVerified})
  const saved=async()=>(await cdp.send('WebAuthn.getCredentials',{authenticatorId})).credentials.length
  return {p,nutzerpruefung: userCheck,gespeichert: saved,schliessen:()=>context.close()}
}
// Even a late renewal must not restore the session after sign-out.
async function signOut(p) {
  await p.goto('about:blank')
  const signOut=await p.request.post(u.ort+'/abmelden',{
    headers:{Origin:u.ort},form:{},maxRedirects:0
  })
  assert.equal(signOut.status(),303)
  assert.equal(signOut.headers().location,'/')
}
async function withPassword(p,address=mail) {
  await p.goto(u.ort+'/anmelden')
  await p.fill('[name=mail]',address)
  await p.fill('[name=passwort]',password)
  await p.click('form button.weiter[type=submit]')
  await p.fill('input[name=code]','123456')
  await p.click('form button.weiter[type=submit]')
  await p.waitForURL(u.ort+'/os/')
}
async function withPasskey(p,next='/os/') {
  await p.goto(u.ort+'/anmelden'+(next==='/os/'?'':'?weiter='+encodeURIComponent(next)))
  await p.click('#passkey-anmelden')
}
async function security(p) {
  await p.goto(u.ort+'/os/konto/sicherheit')
  await p.waitForSelector('#seite:not([aria-busy])')
  await p.locator('#passkey-neu').waitFor()
  assert.equal(await p.title(),'Sicherheit · MITTE OS')
}
const statusMessage=(p,value)=>p.locator('#passkeyinfo',{hasText:value}).waitFor()
async function confirm(p,button=false) {
  await p.fill('#bestaetigung-passwort',password)
  await p.fill('#bestaetigung-code','123456')
  if (button) await p.press('#bestaetigung-code','Enter')
  else await p.click('#bestaetigen')
}
async function setUp(p,button) {
  await security(p)
  await p.click('#passkey-neu')
  await confirm(p,button)
  await statusMessage(p,'Du kannst den Passkey jetzt einrichten')
  assert.equal(await p.inputValue('#bestaetigung-passwort'),'')
  assert.equal(await p.inputValue('#bestaetigung-code'),'')
  assert.equal(await p.evaluate(()=>syncPossible()),false)
  // The last click must open the password manager within the same event.
  await p.evaluate(()=>{
    const create=navigator.credentials.create.bind(navigator.credentials)
    navigator.credentials.create=options=>{
      window.inClick=!!window.event && window.event.type==='click'
      return create(options)
    }
  })
  if (button) await p.keyboard.press('Enter')
  else await p.click('#passkey-neu')
  await statusMessage(p,'Passkey eingerichtet')
  assert.equal(await p.evaluate(()=>window.inClick),true)
}
async function interruption(address) {
  const attempt=await device({width:360,height:800}),a=attempt.p
  await withPassword(a,address)
  await security(a)
  const confirmation=a.locator('#passkey-bestaetigung')
  // A dropped connection after successful confirmation must not reopen the form.
  await a.click('#passkey-neu')
  await confirmation.waitFor()
  await a.route('**/api/passkeys/vorbereiten',r=>r.abort(),{times:1})
  await confirm(a)
  await statusMessage(a,'Bitte versuche es erneut')
  assert.equal(await confirmation.isVisible(),false)
  await a.click('#passkey-neu')
  await statusMessage(a,'Du kannst den Passkey jetzt einrichten')
  await photo(a,'passkey-bereit')
  // A canceled device dialog can be reopened right away.
  await a.evaluate(()=>{
    const create=navigator.credentials.create.bind(navigator.credentials)
    navigator.credentials.create=()=>{
      navigator.credentials.create=create
      return Promise.reject(new DOMException('Abbruch','NotAllowedError'))
    }
  })
  await a.click('#passkey-neu')
  await statusMessage(a,'Abgebrochen')
  assert.equal(await a.locator('#passkey-neu').textContent(),'Passkey jetzt einrichten')
  await a.click('#passkey-abbrechen')
  assert.equal(await attempt.gespeichert(),0)
  // An approval that expired after the device dialog does not start a loop
  // either.
  await a.click('#passkey-neu')
  await statusMessage(a,'Du kannst den Passkey jetzt einrichten')
  await a.route('**/api/passkeys/einrichten',r=>r.fulfill({status:403}),{times:1})
  await a.click('#passkey-neu')
  await statusMessage(a,'Bestätigung ist nicht mehr gültig')
  assert.equal(await confirmation.isVisible(),false)
  assert.equal(await a.locator('#passkey-neu').textContent(),'Passkey hinzufügen')
  await attempt.schliessen()
}

async function photo(p,name) {
  if (process.env.MITTE_VORSCHAU) await p.screenshot({path:process.env.MITTE_VORSCHAU+'/'+name+'.png',fullPage:true,animations:'disabled'})
}
async function withoutOverflow(p) {
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
}

try {
  // A browser without passkey support must be able to open the account without
  // restrictions.
  const without=await device(),uidWithout=randomUUID()
  u.konten.set(uidWithout,password)
  u.faktoren.add(uidWithout)
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,'Max',$2,$3)",['max@example.org',uidWithout,onSignIn({meinungen:revision})])
  await without.p.addInitScript(()=>Object.defineProperty(window,'PublicKeyCredential',{value:undefined,configurable:true}))
  await without.p.goto(u.ort+'/anmelden')
  assert.equal(await without.p.locator('#passkey-anmelden').isVisible(),false)
  // The password alternative remains usable as a foldable changes width mid-entry.
  const login=without.p
  const mark=login.locator('.account-brand img')
  await mark.evaluate(image=>image.decode())
  const field=login.locator('#current-password')
  await field.fill('test draft')
  for (const [width,height] of [[320,568],[402,874],[640,450],[900,632],[834,1194],[1440,900]]) {
    await login.setViewportSize({width,height})
    const layout=await login.evaluate(()=>{
      const photo=getComputedStyle(document.body,'::before')
      return [document.documentElement.scrollWidth<=innerWidth,photo.backgroundImage,document.activeElement.id]
    })
    assert.deepEqual(layout,[true,`url("${u.ort}/medien/${width>=640?'morgen-hochformat':'morgen'}.webp")`,'current-password'])
    assert.equal(await field.inputValue(),'test draft')
    assert.ok(Math.abs((await mark.boundingBox()).x-(await field.boundingBox()).x)<1)
  }
  await login.getByRole('button',{name:'Passwort anzeigen'}).click()
  assert.equal(await field.getAttribute('type'),'text')
  await login.getByRole('button',{name:'Passwort verbergen'}).click()
  assert.equal(await field.getAttribute('type'),'password')
  assert.equal(await field.inputValue(),'test draft')
  assert.equal(await login.locator('#anmeldung .weiter').isVisible(),true)
  await withPassword(without.p,'max@example.org')
  await without.p.goto(u.ort+'/os/konto/sicherheit')
  await statusMessage(without.p,'Hier sind keine Passkeys verfügbar')
  assert.equal(await without.p.locator('#passkey-neu').isVisible(),false)
  await without.schliessen()
  await interruption('max@example.org')

  const old=await device(),a=old.p
  // Even on a slow connection, the passkey offer must run before autofocus.
  const request=Promise.withResolvers()
  await a.route('**/api/passkeys/anmelden',route=>request.resolve(route),{times:1})
  await a.goto(u.ort+'/anmelden')
  const isOpen=await request.promise
  assert.equal(await a.locator('#username').evaluate(f=>f.matches(':focus')),false)
  await isOpen.continue()
  assert.equal(await a.locator('#passkey-anmelden').isVisible(),true)
  assert.equal(await a.locator('#username').getAttribute('autocomplete'),'username webauthn')
  await a.waitForFunction(()=>!!window.chooseSuggestion && document.activeElement.id==='username')
  assert.equal(await a.evaluate(()=>window.directSelection),undefined)
  await photo(a,'passkey-anmelden')

  // Without a passkey, the sign-in page remains usable.
  await a.keyboard.press('Shift+Tab')
  assert.equal(await a.evaluate(()=>document.activeElement.id),'passkey-anmelden')
  await a.keyboard.press('Enter')
  await a.locator('[role=alert]',{hasText:'kein Passkey verwendet'}).waitFor()
  assert.equal(await a.evaluate(()=>window.directSelection),'click')
  assert.equal(await a.locator('#passkey-anmelden').isEnabled(),true)

  // A late response must not pull anyone out of the password field.
  const secondRequest=Promise.withResolvers()
  await a.route('**/api/passkeys/anmelden',route=>secondRequest.resolve(route),{times:1})
  await a.reload()
  await a.fill('#current-password','angefangen')
  await (await secondRequest.promise).continue()
  await a.waitForFunction(()=>!!window.chooseSuggestion)
  await a.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>ok())))
  assert.equal(await a.evaluate(()=>document.activeElement.id),'current-password')
  assert.equal(await a.inputValue('#current-password'),'angefangen')

  // Setup: only after confirmation, a wrong code is not enough.
  await withPassword(a)
  await security(a)
  await statusMessage(a,'Du hast noch keinen Passkey')
  await a.click('#passkey-neu')
  assert.equal(await a.locator('#mit-passkey').isVisible(),false)
  const confirmation=a.locator('form#passkey-bestaetigung[method=post]')
  assert.equal(await confirmation.locator('[autocomplete=username]').inputValue(),mail)
  assert.equal(await confirmation.locator('[name=password][autocomplete=current-password]').count(),1)
  assert.equal(await confirmation.locator('[data-1p-ignore][autocomplete=one-time-code]').count(),1)
  assert.equal(await a.locator('#konto-formular input[type=password]').count(),0)
  await confirmation.waitFor()
  await photo(a,'bestaetigung')
  await a.fill('#bestaetigung-passwort',password)
  await a.fill('#bestaetigung-code','000000')
  await a.click('#bestaetigen')
  await statusMessage(a,'Das hat nicht gepasst')
  assert.equal(await old.gespeichert(),0)
  await a.click('#bestaetigung-abbrechen')
  assert.equal(await a.locator('#passkey-bestaetigung').isVisible(),false)
  assert.equal(await a.inputValue('#bestaetigung-passwort'),'')
  await setUp(a,true)
  assert.equal(await a.locator('#passkeyliste .geraet').count(),1)
  assert.equal(await old.gespeichert(),1)
  // The same device does not store a second passkey.
  await a.click('#passkey-neu')
  await a.getByText('Passkey jetzt einrichten',{exact:true}).click()
  await statusMessage(a,'bereits ein Passkey')

  // Rename, also with the Enter key. The name stays plain text.
  await a.click('#passkeyliste [data-tat=umbenennen]')
  await a.fill('#passkeyliste input','<b>Laptop</b>')
  await a.press('#passkeyliste input','Enter')
  await statusMessage(a,'Name gespeichert')
  assert.equal(await a.locator('#passkeyliste strong').innerText(),'<b>Laptop</b>')
  await photo(a,'passkey-konto')
  assert.equal(await a.locator('#passkey-direkt').count(),0)

  // A working passkey confirms backup codes and the loss of the app.
  await a.click('[data-weg=codes]')
  await a.click('#nachweis button[value=passkey]')
  await a.locator('#nachweis pre').waitFor()
  await a.click('#nachweis button.primaer')
  await a.click('[data-weg=wechsel]')
  await a.fill('#nachweis [name=password]',password)
  await a.click('#nachweis button[value=passkey]')
  await a.waitForURL(u.ort+'/zweiter-faktor')
  await a.fill('input[name=code]','123456')
  await a.click('form button.weiter[type=submit]')
  await a.getByText('Neue App aktiviert',{exact:true}).first().waitFor()

  // A suggestion leads to the requested destination only after
  // it is selected.
  await signOut(a)
  await a.goto(u.ort+'/anmelden?weiter=%2Fos%2Ffragen')
  await a.waitForFunction(()=>!!window.chooseSuggestion)
  await a.evaluate(()=>window.chooseSuggestion())
  await a.waitForURL(u.ort+'/os/fragen')

  // A renewal already in progress could set the old cookie again after sign-out.
  const previous=(await a.context().cookies(u.ort)).filter(k=>k.name.endsWith('sitzung'))
  assert.equal(previous.length,1)
  await signOut(a)
  await a.context().addCookies(previous)
  assert.deepEqual(await (await a.request.get(u.ort+'/api/sitzung')).json(),{id:0})

  // Signing in leads to the desired destination, but not in without user
  // verification.
  await withPasskey(a,'/os/aufgaben')
  await a.waitForURL(u.ort+'/os/aufgaben')
  await signOut(a)
  await old.nutzerpruefung(false)
  await withPasskey(a)
  await a.locator('[role=alert]',{hasText:'kein Passkey verwendet'}).waitFor()
  await old.nutzerpruefung(true)
  await a.click('#passkey-anmelden')
  await a.waitForURL(u.ort+'/os/')

  // Device switch: The new phone gets its own passkey and removes the old one.
  const fresh=await device({width:360,height:740},true),n=fresh.p
  await n.goto(u.ort+'/anmelden')
  await n.waitForFunction(()=>!!window.chooseSuggestion)
  await n.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>ok())))
  assert.equal(await n.locator('#username').evaluate(f=>f.matches(':focus')),false)
  await withoutOverflow(n)
  await photo(n,'passkey-anmeldung-schmal')
  await withPassword(n)
  await setUp(n)
  assert.equal(await n.locator('#passkeyliste .geraet').count(),2)
  await withoutOverflow(n)
  await security(n)
  const age=n.locator('#passkeyliste .geraet',{hasText:'Laptop'})
  await age.locator('[data-tat=entfernen]').click()
  await photo(n,'passkey-handy')
  await withoutOverflow(n)
  await age.locator('[data-tat=abbrechen]').click()
  await age.locator('[data-tat=entfernen]').click()
  await age.locator('[data-tat=entfernen]').click()
  await statusMessage(n,'Passkey entfernt')
  assert.equal(await n.locator('#passkeyliste .geraet').count(),1)
  await signOut(a)
  await withPasskey(a)
  await a.locator('[role=alert]',{hasText:'hat nicht geklappt'}).waitFor()
  await old.schliessen()

  // After signing in again, the passkey confirms the removal.
  await signOut(n)
  await withPasskey(n)
  await n.waitForURL(u.ort+'/os/')
  await security(n)
  await n.locator('#passkeyliste [data-tat=entfernen]').click()
  await n.locator('#passkeyliste [data-tat=entfernen]').click()
  await n.locator('#mit-passkey button').waitFor()
  await photo(n,'passkey-bestaetigen')
  await withoutOverflow(n)
  await n.click('#mit-passkey button')
  await statusMessage(n,'Passkey entfernt')
  assert.equal(await n.locator('#passkeyliste .geraet').count(),0)
  await fresh.schliessen()

  // Even after removing the last passkey, regular sign-in remains possible.
  const lost=await device()
  await withPassword(lost.p)
  await security(lost.p)
  await statusMessage(lost.p,'Du hast noch keinen Passkey')

  // Loss of the last device: new password by email, then the code from the app.
  await setUp(lost.p)
  const replacement=await device({width:390,height:844}),e=replacement.p
  await e.goto(u.ort+'/passwort')
  await e.fill('[name=mail]',mail)
  await e.click('form button.weiter[type=submit]')
  await e.fill('[name=code]',u.post.at(-1).text.match(/\d{6}/)[0])
  await e.click('form button.weiter[type=submit]')
  await e.waitForURL(u.ort+'/passwort/abschliessen')
  password=randomUUID()
  await e.fill('[name=passwort]',password)
  await e.click('form button.weiter[type=submit]')
  await e.waitForURL(url=>!url.pathname.startsWith('/passwort'))
  await signOut(lost.p)
  await withPasskey(lost.p)
  await lost.p.locator('[role=alert]',{hasText:'hat nicht geklappt'}).waitFor()
  await withPassword(e)
  await security(e)
  await statusMessage(e,'Du hast noch keinen Passkey')
  await setUp(e)
  await signOut(e)
  await withPasskey(e)
  await e.waitForURL(u.ort+'/os/')

  // Delete the account permanently. A wrong code and missing approval change nothing. A second
  // person, because sign-in attempts are limited per address.
  const nora=randomUUID(),noraMail='nora@example.org'
  u.konten.set(nora,password)
  u.faktoren.add(nora)
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,'Nora',$2,$3)",[noraMail,nora,onSignIn({meinungen:revision})])
  await signOut(e)
  await withPassword(e,noraMail)
  await setUp(e)
  const remove=e.locator('#kontoloeschung')
  await remove.getByRole('button',{name:'Konto löschen',exact:true}).press('Enter')
  assert.equal(await e.evaluate(()=>document.activeElement.name),'password')
  await photo(e,'konto-loeschen-handy')
  await withoutOverflow(e)
  await e.setViewportSize({width:1280,height:900})
  await photo(e,'konto-loeschen')
  await withoutOverflow(e)
  await e.setViewportSize({width:390,height:844})
  await remove.getByRole('button',{name:'Abbrechen'}).click()
  assert.equal(await e.evaluate(()=>document.activeElement.dataset.weg),'loeschen')
  await remove.getByRole('button',{name:'Konto löschen',exact:true}).click()
  await remove.locator('[name=password]').fill(password)
  await remove.locator('[name=code]').fill('000000')
  await remove.getByRole('button',{name:'Endgültig löschen'}).click()
  assert.equal(await remove.locator('#loeschinfo').innerText(),'')
  await remove.getByRole('checkbox').check()
  await remove.getByRole('button',{name:'Endgültig löschen'}).click()
  await remove.locator('#loeschinfo',{hasText:'Prüfe deine Anmeldung'}).waitFor()
  await remove.getByRole('checkbox').check()
  await remove.getByRole('button',{name:'Mit Passkey löschen'}).click()
  await e.waitForURL(u.ort+'/anmelden?geloescht=1')
  await e.locator('[role=status]',{hasText:'Dein Konto wurde gelöscht.'}).waitFor()
  await photo(e,'konto-geloescht')
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.konto WHERE mail=$1',[noraMail])).rowCount,0)
  assert.ok(!u.konten.has(nora) && u.konten.has(uid))

  assert.deepEqual(error,[])
  console.log('Passkeys funktionieren im Browser: Einrichten, Anmelden, Entfernen, Gerätewechsel, Geräteverlust und Löschen des Kontos.')
} finally {
  if (error.length) console.log(error)
  await browser.close()
  for (const fn of end.reverse()) await fn()
}
