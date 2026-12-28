import { pruefumgebung } from './pruefumgebung.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const ende=[],fehler=[]
// WebAuthn verlangt einen Namen statt einer IP-Adresse.
const u=await pruefumgebung({after:fn=>ende.push(fn)},4351,false,false,'localhost')
const browser=await chromium.launch({channel:'chrome',headless:true})
let passwort=randomUUID()
const uid=randomUUID(),mail='kim@example.org'
u.konten.set(uid,passwort)
u.faktoren.add(uid)
await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES($1,'Kim',$2)",[mail,uid])

// Jedes Gerät hat eigene Cookies und einen eigenen virtuellen Authenticator.
async function geraet(viewport={width:1280,height:880},hasTouch=false) {
  const kontext=await browser.newContext({viewport,hasTouch})
  const p=await kontext.newPage()
  p.setDefaultTimeout(5000)
  p.on('pageerror',e=>fehler.push(e.message))
  await p.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>{throw new Error('Verstoß gegen '+e.violatedDirective)}))
  // Das virtuelle Gerät würde auch Vorschläge automatisch bestätigen. Im Test wählen
  // wir wie im Browser zwischen einem Vorschlag und dem ausdrücklichen Knopfdruck.
  await p.addInitScript(()=>{
    if (!navigator.credentials) return
    const holen=navigator.credentials.get.bind(navigator.credentials)
    navigator.credentials.get=optionen=>{
      if (optionen.mediation!=='conditional') {
        window.direkteAuswahl=window.event?.type
        return holen(optionen)
      }
      return new Promise((ok,fehler)=>{
        window.vorschlagWaehlen=()=>ok(holen(optionen))
        optionen.signal.addEventListener('abort',()=>{
          delete window.vorschlagWaehlen
          fehler(optionen.signal.reason)
        },{once:true})
      })
    }
  })
  const cdp=await kontext.newCDPSession(p)
  await cdp.send('WebAuthn.enable')
  const {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',
    hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}})
  const nutzerpruefung=isUserVerified=>cdp.send('WebAuthn.setUserVerified',{authenticatorId,isUserVerified})
  const gespeichert=async()=>(await cdp.send('WebAuthn.getCredentials',{authenticatorId})).credentials.length
  return {p,nutzerpruefung,gespeichert,schliessen:()=>kontext.close()}
}
// Auch eine verspätete Verlängerung darf die Sitzung nach dem Abmelden nicht wiederherstellen.
async function abmelden(p) {
  await p.goto('about:blank')
  const abmeldung=await p.request.post(u.ort+'/abmelden',{
    headers:{Origin:u.ort},form:{},maxRedirects:0
  })
  assert.equal(abmeldung.status(),303)
  assert.equal(abmeldung.headers().location,'/')
}
async function mitPasswort(p,adresse=mail) {
  await p.goto(u.ort+'/anmelden')
  await p.fill('[name=mail]',adresse)
  await p.fill('[name=passwort]',passwort)
  await p.click('form button.weiter[type=submit]')
  await p.fill('input[name=code]','123456')
  await p.click('form button.weiter[type=submit]')
  await p.waitForURL(u.ort+'/os/')
}
async function mitPasskey(p,weiter='/os/') {
  await p.goto(u.ort+'/anmelden'+(weiter==='/os/'?'':'?weiter='+encodeURIComponent(weiter)))
  await p.click('#passkey-anmelden')
}
async function sicherheit(p) {
  await p.goto(u.ort+'/os/konto/sicherheit')
  await p.waitForSelector('#seite:not([aria-busy])')
  await p.locator('#passkey-neu').waitFor()
  assert.equal(await p.title(),'Sicherheit · MITTE OS')
}
const meldung=(p,wert)=>p.locator('#passkeyinfo',{hasText:wert}).waitFor()
async function bestaetigen(p,taste=false) {
  await p.fill('#bestaetigung-passwort',passwort)
  await p.fill('#bestaetigung-code','123456')
  if (taste) await p.press('#bestaetigung-code','Enter')
  else await p.click('#bestaetigen')
}
async function einrichten(p,taste) {
  await sicherheit(p)
  await p.click('#passkey-neu')
  await bestaetigen(p,taste)
  await meldung(p,'Du kannst den Passkey jetzt einrichten')
  assert.equal(await p.inputValue('#bestaetigung-passwort'),'')
  assert.equal(await p.inputValue('#bestaetigung-code'),'')
  assert.equal(await p.evaluate(()=>abgleichMoeglich()),false)
  // Der letzte Klick muss die Passwortverwaltung noch im selben Ereignis öffnen.
  await p.evaluate(()=>{
    const erstellen=navigator.credentials.create.bind(navigator.credentials)
    navigator.credentials.create=optionen=>{
      window.imKlick=!!window.event && window.event.type==='click'
      return erstellen(optionen)
    }
  })
  if (taste) await p.keyboard.press('Enter')
  else await p.click('#passkey-neu')
  await meldung(p,'Passkey eingerichtet')
  assert.equal(await p.evaluate(()=>window.imKlick),true)
}
async function unterbrechung(adresse) {
  const versuch=await geraet({width:360,height:800}),a=versuch.p
  await mitPasswort(a,adresse)
  await sicherheit(a)
  const bestaetigung=a.locator('#passkey-bestaetigung')
  // Ein Abbruch der Verbindung nach erfolgreicher Bestätigung darf das Formular nicht erneut öffnen.
  await a.click('#passkey-neu')
  await bestaetigung.waitFor()
  await a.route('**/api/passkeys/vorbereiten',r=>r.abort(),{times:1})
  await bestaetigen(a)
  await meldung(a,'Bitte versuche es erneut')
  assert.equal(await bestaetigung.isVisible(),false)
  await a.click('#passkey-neu')
  await meldung(a,'Du kannst den Passkey jetzt einrichten')
  await foto(a,'passkey-bereit')
  // Ein abgebrochener Gerätedialog lässt sich direkt erneut öffnen.
  await a.evaluate(()=>{
    const erstellen=navigator.credentials.create.bind(navigator.credentials)
    navigator.credentials.create=()=>{
      navigator.credentials.create=erstellen
      return Promise.reject(new DOMException('Abbruch','NotAllowedError'))
    }
  })
  await a.click('#passkey-neu')
  await meldung(a,'Abgebrochen')
  assert.equal(await a.locator('#passkey-neu').textContent(),'Passkey jetzt einrichten')
  await a.click('#passkey-abbrechen')
  assert.equal(await versuch.gespeichert(),0)
  // Auch eine abgelaufene Freigabe nach dem Gerätedialog startet keine Schleife.
  await a.click('#passkey-neu')
  await meldung(a,'Du kannst den Passkey jetzt einrichten')
  await a.route('**/api/passkeys/einrichten',r=>r.fulfill({status:403}),{times:1})
  await a.click('#passkey-neu')
  await meldung(a,'Bestätigung ist nicht mehr gültig')
  assert.equal(await bestaetigung.isVisible(),false)
  assert.equal(await a.locator('#passkey-neu').textContent(),'Passkey hinzufügen')
  await versuch.schliessen()
}

async function foto(p,name) {
  if (process.env.MITTE_VORSCHAU) await p.screenshot({path:process.env.MITTE_VORSCHAU+'/'+name+'.png',fullPage:true,animations:'disabled'})
}
async function ohneUeberlauf(p) {
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
}

try {
  // Ein Browser ohne Passkey-Unterstützung muss das Konto uneingeschränkt öffnen können.
  const ohne=await geraet(),uidOhne=randomUUID()
  u.konten.set(uidOhne,passwort)
  u.faktoren.add(uidOhne)
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES($1,'Max',$2)",['max@example.org',uidOhne])
  await ohne.p.addInitScript(()=>Object.defineProperty(window,'PublicKeyCredential',{value:undefined,configurable:true}))
  await ohne.p.goto(u.ort+'/anmelden')
  assert.equal(await ohne.p.locator('#passkey-anmelden').isVisible(),false)
  await mitPasswort(ohne.p,'max@example.org')
  await ohne.p.goto(u.ort+'/os/konto/sicherheit')
  await meldung(ohne.p,'Hier sind keine Passkeys verfügbar')
  assert.equal(await ohne.p.locator('#passkey-neu').isVisible(),false)
  await ohne.schliessen()
  await unterbrechung('max@example.org')

  const alt=await geraet(),a=alt.p
  // Auch bei langsamer Verbindung muss das Passkey-Angebot vor dem automatischen Fokus laufen.
  const anfrage=Promise.withResolvers()
  await a.route('**/api/passkeys/anmelden',route=>anfrage.resolve(route),{times:1})
  await a.goto(u.ort+'/anmelden')
  const offen=await anfrage.promise
  assert.equal(await a.locator('#username').evaluate(f=>f.matches(':focus')),false)
  await offen.continue()
  assert.equal(await a.locator('#passkey-anmelden').isVisible(),true)
  assert.equal(await a.locator('#username').getAttribute('autocomplete'),'username webauthn')
  await a.waitForFunction(()=>!!window.vorschlagWaehlen && document.activeElement.id==='username')
  assert.equal(await a.evaluate(()=>window.direkteAuswahl),undefined)
  await foto(a,'passkey-anmelden')

  // Ohne Passkey bleibt die Anmeldeseite bedienbar.
  await a.keyboard.press('Shift+Tab')
  assert.equal(await a.evaluate(()=>document.activeElement.id),'passkey-anmelden')
  await a.keyboard.press('Enter')
  await a.locator('[role=alert]',{hasText:'kein Passkey verwendet'}).waitFor()
  assert.equal(await a.evaluate(()=>window.direkteAuswahl),'click')
  assert.equal(await a.locator('#passkey-anmelden').isEnabled(),true)

  // Eine verspätete Antwort darf niemanden aus dem Passwortfeld holen.
  const zweiteAnfrage=Promise.withResolvers()
  await a.route('**/api/passkeys/anmelden',route=>zweiteAnfrage.resolve(route),{times:1})
  await a.reload()
  await a.fill('#current-password','angefangen')
  await (await zweiteAnfrage.promise).continue()
  await a.waitForFunction(()=>!!window.vorschlagWaehlen)
  await a.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>ok())))
  assert.equal(await a.evaluate(()=>document.activeElement.id),'current-password')
  assert.equal(await a.inputValue('#current-password'),'angefangen')

  // Einrichten: erst nach Bestätigung, ein falscher Code genügt nicht.
  await mitPasswort(a)
  await sicherheit(a)
  await meldung(a,'Du hast noch keinen Passkey')
  await a.click('#passkey-neu')
  assert.equal(await a.locator('#mit-passkey').isVisible(),false)
  const bestaetigung=a.locator('form#passkey-bestaetigung[method=post]')
  assert.equal(await bestaetigung.locator('[autocomplete=username]').inputValue(),mail)
  assert.equal(await bestaetigung.locator('[name=password][autocomplete=current-password]').count(),1)
  assert.equal(await bestaetigung.locator('[data-1p-ignore][autocomplete=one-time-code]').count(),1)
  assert.equal(await a.locator('#konto-formular input[type=password]').count(),0)
  await bestaetigung.waitFor()
  await foto(a,'bestaetigung')
  await a.fill('#bestaetigung-passwort',passwort)
  await a.fill('#bestaetigung-code','000000')
  await a.click('#bestaetigen')
  await meldung(a,'Das hat nicht gepasst')
  assert.equal(await alt.gespeichert(),0)
  await a.click('#bestaetigung-abbrechen')
  assert.equal(await a.locator('#passkey-bestaetigung').isVisible(),false)
  assert.equal(await a.inputValue('#bestaetigung-passwort'),'')
  await einrichten(a,true)
  assert.equal(await a.locator('#passkeyliste .geraet').count(),1)
  assert.equal(await alt.gespeichert(),1)
  // Dasselbe Gerät speichert keinen zweiten Passkey.
  await a.click('#passkey-neu')
  await a.getByText('Passkey jetzt einrichten',{exact:true}).click()
  await meldung(a,'bereits ein Passkey')

  // Umbenennen, auch mit der Eingabetaste. Der Name bleibt reiner Text.
  await a.click('#passkeyliste [data-tat=umbenennen]')
  await a.fill('#passkeyliste input','<b>Laptop</b>')
  await a.press('#passkeyliste input','Enter')
  await meldung(a,'Name gespeichert')
  assert.equal(await a.locator('#passkeyliste strong').innerText(),'<b>Laptop</b>')
  await foto(a,'passkey-konto')
  assert.equal(await a.locator('#passkey-direkt').count(),0)

  // Ein funktionsfähiger Passkey bestätigt Ersatzcodes und den Verlust der App.
  await a.click('[data-weg=codes]')
  await a.click('#nachweis button[value=passkey]')
  await a.locator('#nachweis pre').waitFor()
  await a.click('#nachweis button.primaer')
  await a.click('[data-weg=wechsel]')
  await a.fill('#nachweis [name=password]',passwort)
  await a.click('#nachweis button[value=passkey]')
  await a.waitForURL(u.ort+'/zweiter-faktor')
  await a.fill('input[name=code]','123456')
  await a.click('form button.weiter[type=submit]')
  await a.getByText('Neue App aktiviert',{exact:true}).first().waitFor()

  // Ein Vorschlag führt erst nach Auswahl ins angeforderte Ziel.
  await abmelden(a)
  await a.goto(u.ort+'/anmelden?weiter=%2Fos%2Ffragen')
  await a.waitForFunction(()=>!!window.vorschlagWaehlen)
  await a.evaluate(()=>window.vorschlagWaehlen())
  await a.waitForURL(u.ort+'/os/fragen')

  // Eine schon laufende Verlängerung könnte den alten Cookie nach der Abmeldung erneut setzen.
  const bisher=(await a.context().cookies(u.ort)).filter(k=>k.name.endsWith('sitzung'))
  assert.equal(bisher.length,1)
  await abmelden(a)
  await a.context().addCookies(bisher)
  assert.deepEqual(await (await a.request.get(u.ort+'/api/sitzung')).json(),{id:0})

  // Anmelden führt an das gewünschte Ziel, ohne Nutzerprüfung aber nicht hinein.
  await mitPasskey(a,'/os/aufgaben')
  await a.waitForURL(u.ort+'/os/aufgaben')
  await abmelden(a)
  await alt.nutzerpruefung(false)
  await mitPasskey(a)
  await a.locator('[role=alert]',{hasText:'kein Passkey verwendet'}).waitFor()
  await alt.nutzerpruefung(true)
  await a.click('#passkey-anmelden')
  await a.waitForURL(u.ort+'/os/')

  // Gerätewechsel: Das neue Handy erhält einen eigenen Passkey und entfernt den alten.
  const neu=await geraet({width:360,height:740},true),n=neu.p
  await n.goto(u.ort+'/anmelden')
  await n.waitForFunction(()=>!!window.vorschlagWaehlen)
  await n.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>ok())))
  assert.equal(await n.locator('#username').evaluate(f=>f.matches(':focus')),false)
  await ohneUeberlauf(n)
  await foto(n,'passkey-anmeldung-schmal')
  await mitPasswort(n)
  await einrichten(n)
  assert.equal(await n.locator('#passkeyliste .geraet').count(),2)
  await ohneUeberlauf(n)
  await sicherheit(n)
  const alter=n.locator('#passkeyliste .geraet',{hasText:'Laptop'})
  await alter.locator('[data-tat=entfernen]').click()
  await foto(n,'passkey-handy')
  await ohneUeberlauf(n)
  await alter.locator('[data-tat=abbrechen]').click()
  await alter.locator('[data-tat=entfernen]').click()
  await alter.locator('[data-tat=entfernen]').click()
  await meldung(n,'Passkey entfernt')
  assert.equal(await n.locator('#passkeyliste .geraet').count(),1)
  await abmelden(a)
  await mitPasskey(a)
  await a.locator('[role=alert]',{hasText:'hat nicht geklappt'}).waitFor()
  await alt.schliessen()

  // Nach neuer Anmeldung bestätigt der Passkey das Entfernen.
  await abmelden(n)
  await mitPasskey(n)
  await n.waitForURL(u.ort+'/os/')
  await sicherheit(n)
  await n.locator('#passkeyliste [data-tat=entfernen]').click()
  await n.locator('#passkeyliste [data-tat=entfernen]').click()
  await n.locator('#mit-passkey button').waitFor()
  await foto(n,'passkey-bestaetigen')
  await ohneUeberlauf(n)
  await n.click('#mit-passkey button')
  await meldung(n,'Passkey entfernt')
  assert.equal(await n.locator('#passkeyliste .geraet').count(),0)
  await neu.schliessen()

  // Auch nach Entfernen des letzten Passkeys bleibt die reguläre Anmeldung möglich.
  const verloren=await geraet()
  await mitPasswort(verloren.p)
  await sicherheit(verloren.p)
  await meldung(verloren.p,'Du hast noch keinen Passkey')

  // Verlust des letzten Geräts: neues Passwort per E-Mail, dann der Code aus der App.
  await einrichten(verloren.p)
  const ersatz=await geraet({width:390,height:844}),e=ersatz.p
  await e.goto(u.ort+'/passwort')
  await e.fill('[name=mail]',mail)
  await e.click('form button.weiter[type=submit]')
  await e.fill('[name=code]',u.post.at(-1).text.match(/\d{6}/)[0])
  await e.click('form button.weiter[type=submit]')
  await e.waitForURL(u.ort+'/passwort/abschliessen')
  passwort=randomUUID()
  await e.fill('[name=passwort]',passwort)
  await e.click('form button.weiter[type=submit]')
  await e.waitForURL(url=>!url.pathname.startsWith('/passwort'))
  await abmelden(verloren.p)
  await mitPasskey(verloren.p)
  await verloren.p.locator('[role=alert]',{hasText:'hat nicht geklappt'}).waitFor()
  await mitPasswort(e)
  await sicherheit(e)
  await meldung(e,'Du hast noch keinen Passkey')
  await einrichten(e)
  await abmelden(e)
  await mitPasskey(e)
  await e.waitForURL(u.ort+'/os/')

  // Das Konto endgültig löschen. Ein falscher Code und eine fehlende Zustimmung ändern nichts.
  // Eine zweite Person, weil die Anmeldeversuche je Adresse begrenzt sind.
  const nora=randomUUID(),noraMail='nora@example.org'
  u.konten.set(nora,passwort)
  u.faktoren.add(nora)
  await u.pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES($1,'Nora',$2)",[noraMail,nora])
  await abmelden(e)
  await mitPasswort(e,noraMail)
  await einrichten(e)
  const loeschen=e.locator('#kontoloeschung')
  await loeschen.getByRole('button',{name:'Konto löschen',exact:true}).press('Enter')
  assert.equal(await e.evaluate(()=>document.activeElement.name),'password')
  await foto(e,'konto-loeschen-handy')
  await ohneUeberlauf(e)
  await e.setViewportSize({width:1280,height:900})
  await foto(e,'konto-loeschen')
  await ohneUeberlauf(e)
  await e.setViewportSize({width:390,height:844})
  await loeschen.getByRole('button',{name:'Abbrechen'}).click()
  assert.equal(await e.evaluate(()=>document.activeElement.dataset.weg),'loeschen')
  await loeschen.getByRole('button',{name:'Konto löschen',exact:true}).click()
  await loeschen.locator('[name=password]').fill(passwort)
  await loeschen.locator('[name=code]').fill('000000')
  await loeschen.getByRole('button',{name:'Endgültig löschen'}).click()
  assert.equal(await loeschen.locator('#loeschinfo').innerText(),'')
  await loeschen.getByRole('checkbox').check()
  await loeschen.getByRole('button',{name:'Endgültig löschen'}).click()
  await loeschen.locator('#loeschinfo',{hasText:'Prüfe deine Anmeldung'}).waitFor()
  await loeschen.getByRole('checkbox').check()
  await loeschen.getByRole('button',{name:'Mit Passkey löschen'}).click()
  await e.waitForURL(u.ort+'/anmelden?geloescht=1')
  await e.locator('[role=status]',{hasText:'Dein Konto wurde gelöscht.'}).waitFor()
  await foto(e,'konto-geloescht')
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.konto WHERE mail=$1',[noraMail])).rowCount,0)
  assert.ok(!u.konten.has(nora) && u.konten.has(uid))

  assert.deepEqual(fehler,[])
  console.log('Passkeys funktionieren im Browser: Einrichten, Anmelden, Entfernen, Gerätewechsel, Geräteverlust und Löschen des Kontos.')
} finally {
  if (fehler.length) console.log(fehler)
  await browser.close()
  for (const fn of ende.reverse()) await fn()
}
