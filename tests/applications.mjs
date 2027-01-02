import { testEnvironment } from './test-environment.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

// Full run with invented applications. Sending is a mock.
const closing=[]
const u=await testEnvironment({after:fn=>closing.push(fn)},4349)
const {pool,ort: place,post: mails}=u
const pw=randomUUID(), error=[], pages=[]
const images=process.env.MITTE_TEST_BILDER
let browser
async function signIn(name) {
  const mail=name.toLowerCase()+'@example.org'
  const p=await (await browser.newContext({viewport:{width:1280,height:900}})).newPage()
  pages.push(p)
  p.setDefaultTimeout(4500)
  await p.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>{throw new Error('Verstoß gegen '+e.violatedDirective)}))
  p.on('pageerror',e=>error.push(e.message))
  const next=()=>p.click('form button.weiter[type=submit]')
  await p.goto(place+'/einladung')
  await p.fill('[name=mail]',mail)
  await next()
  await p.waitForSelector('#einmalcode')
  await p.fill('[name=code]',mails.at(-1).text.match(/\d{6}/)[0])
  await next()
  await p.waitForURL(place+'/einladung/abschliessen')
  await p.fill('[name=name]',name)
  await p.fill('[name=ort]','Berlin')
  await p.fill('[name=passwort]',pw)
  await p.check('[name=regeln]')
  await p.check('[name=meinungen]')
  await p.setInputFiles('[name=foto]','apps/web/media/favicon.png')
  await p.waitForSelector('.fotokreis img:visible')
  await next()
  await p.waitForURL(place+'/zweiter-faktor')
  await p.fill('[name=code]','123456')
  await next()
  await p.waitForURL(place+'/os/')
  await p.waitForSelector('#profilknopf')
  return p
}
try {
  browser=await chromium.launch({channel:'chrome',headless:true})
  await pool.query("INSERT INTO mitte.konto(mail,verwaltung) VALUES('kim@example.org',true),('kai@example.org',false)")
  const a=await signIn('Kim'), b=await signIn('Kai')
  mails.length=0
  const button=name=>a.getByRole('button',{name,exact:true})
  const state=value=>a.locator('.profilangaben dd').first().filter({hasText:new RegExp('^'+value+'$')}).waitFor()
  const image=async name=>{ if (images) await a.screenshot({path:images+'/'+name+'.png',fullPage:true}) }
  const register=async (name,mail)=>{
    await a.goto(place+'/os/mitglieder')
    await a.getByRole('link',{name:'Bewerbungen',exact:true}).click()
    await a.getByRole('link',{name:'Bewerbung eintragen'}).click()
    await a.fill('[name=name]',name)
    await a.fill('[name=mail]',mail)
    await a.fill('[name=eingang]','2026-01-15')
    await a.fill('[name=inhalt]','Ich möchte bei MITTE mitarbeiten.\n<b>Meine Themen</b> sind Bildung und Verwaltung.')
    await image('formular')
    await button('Bewerbung eintragen').click()
    await state('Eingegangen')
    assert.equal(await a.locator('.profilangaben b').count(),0)
    return a.url()
  }

  // Follow-up question and acceptance
  const nora=await register('Nora Beispiel','nora@example.org')
  await button('Prüfung beginnen').click()
  await state('In Prüfung')
  const step=a.locator('.bewerbungsschritt')
  assert.match(await step.innerText(),/keine E-Mail/)
  assert.match(await step.innerText(),/Antworten über den Link/)
  assert.equal(await step.locator('a[href^="mailto:"]').count(),0)
  await button('Rückfrage vermerken').click()
  await a.getByText('Bitte trage die Rückfrage ein.').waitFor()
  await a.fill('[name=notiz]','Woran möchtest du zuerst arbeiten?')
  assert.equal(await a.locator('#bewerbungsmeldung').textContent(),'')
  await a.setViewportSize({width:375,height:760})
  assert.equal(await step.evaluate(e=>e.scrollWidth<=e.clientWidth),true)
  await image('naechster-schritt-mobil')
  await a.setViewportSize({width:1280,height:900})
  await image('pruefung')
  await button('Rückfrage vermerken').click()
  await state('Rückfrage offen')
  assert.equal(await a.inputValue('[name=notiz]'),'')
  await a.fill('[name=notiz]','An der Recherche zur Verwaltung.')
  await button('Antwort vermerken').click()
  await state('In Prüfung')
  await button('Zusage vermerken').click()
  await state('Zugesagt')
  assert.equal(mails.length,0)
  assert.match(await step.innerText(),/nora@example.org[\s\S]*Antworten gehen an christian@mitte.de/)
  assert.equal(await step.locator('a').getAttribute('href'),'/api/einladung')
  await image('zusage')
  await button('Einladung senden').click()
  await state('Zugesagt · Eingeladen')
  assert.deepEqual(mails.map(p=>p.mail),['nora@example.org'])
  assert.match(mails[0].html,/einladung/)
  assert.doesNotMatch(mails[0].html,/Woran möchtest du|Recherche zur Verwaltung/)
  assert.equal(await button('Entscheidung wieder öffnen').count(),0)
  assert.deepEqual(await a.locator('.bewerbungsverlauf li strong').allInnerTexts(),
    ['Bewerbung eingetragen','Prüfung begonnen','Rückfrage vermerkt','Antwort eingetragen','Zugesagt','Einladung verschickt'])
  await image('eingeladen')
  await signIn('Nora')
  await a.reload()
  await state('Zugesagt · Beigetreten')
  assert.equal(await button('Einladung erneut senden').count(),0)
  mails.length=0
  console.log('Rückfrage, Zusage und Einladung ok')

  // Rejection, reopen, reject again
  const ben=await register('Ben Muster','ben@example.org')
  await button('Prüfung beginnen').click()
  await state('In Prüfung')
  await a.fill('[name=notiz]','Derzeit nicht.')
  await button('Absage vermerken').click()
  await state('Abgesagt')
  assert.equal(await button('Einladung senden').count(),0)
  await button('Entscheidung wieder öffnen').click()
  await state('In Prüfung')
  await button('Absage vermerken').click()
  await state('Abgesagt')
  await image('absage')
  assert.equal(mails.length,0)
  const guest=await (await browser.newContext()).newPage()
  assert.equal((await guest.request.post(place+'/registrieren',{form:{mail:'ben@example.org'}})).status(),403)
  await guest.goto(place+'/registrieren')
  assert.equal(await guest.locator('form').count(),0)
  assert.equal(mails.length,0)
  console.log('Absage ok, Registrierung bleibt gesperrt')

  // List, draft, duplicate application and narrow view
  await a.goto(place+'/os/mitglieder/bewerbungen')
  await a.getByText('Keine offenen Bewerbungen.').waitFor()
  assert.equal(await a.locator('.liste a.reihe').count(),2)
  const eva=await register('Eva Probe','eva@example.org')
  await a.goto(place+'/os/mitglieder/bewerbungen/neu')
  await a.fill('[name=name]','Eva Probe')
  await a.fill('[name=mail]','eva@example.org')
  await a.fill('[name=inhalt]','Noch einmal.')
  await button('Bewerbung eintragen').click()
  await a.getByText('Zu dieser Adresse gibt es schon eine offene Bewerbung.').waitFor()
  assert.equal(await a.inputValue('[name=inhalt]'),'Noch einmal.')
  for (const route of [place+'/os/mitglieder/bewerbungen',place+'/os/mitglieder/bewerbungen/neu',nora,ben,eva]) {
    await a.goto(route)
    await a.locator('h1').waitFor()
    for (const width of [320,390,768,1280]) {
      await a.setViewportSize({width,height:844})
      assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),route+' bei '+width+' Pixeln')
    }
  }
  await a.setViewportSize({width:390,height:844})
  await a.goto(nora)
  await a.locator('.bewerbungsverlauf').waitFor()
  await image('schmal')
  await a.goto(place+'/os/mitglieder/bewerbungen')
  await a.locator('.liste a.reihe').first().waitFor()
  await image('liste')
  await a.setViewportSize({width:1280,height:900})

  // The personal confirmation only applies to the specific message shown.
  await a.goto(eva)
  await button('Prüfung beginnen').click()
  await state('In Prüfung')
  const id=Number(eva.split('/').pop())
  const prepare=async()=>{
    const r=await a.request.put(place+'/api/bewerbungen/mcp?app=Beispiel',{headers:{Origin:place,'X-Mitte-Profil':'1'},
      data:{id,stand:2,art:'zusage',nachricht:'Wir freuen uns auf deine Ideen.'}})
    assert.equal(r.status(),200)
    await button('Aktualisieren').click()
    await a.locator('.ki-entwurf').waitFor()
    assert.match(await a.locator('.ki-entwurf').innerText(),/eva@example.org/)
  }
  await prepare()
  await button('Entwurf verwerfen').click()
  await a.locator('.ki-entwurf').waitFor({state:'detached'})
  assert.equal(mails.length,0)
  await a.setViewportSize({width:320,height:760})
  await prepare()
  assert.ok(await a.locator('.ki-entwurf').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await button('Zusage bestätigen und senden').click()
  await state('Zugesagt')
  assert.equal(mails.length,1)
  assert.match(mails[0].text,/Wir freuen uns auf deine Ideen/)
  await a.getByText('Entwurf von Lokal · Beispiel bestätigt.').waitFor()
  await a.setViewportSize({width:1280,height:900})

  // Without administration rights, neither reference nor content
  // is visible.
  await b.goto(place+'/os/mitglieder')
  await b.locator('h1').waitFor()
  assert.equal(await b.getByRole('link',{name:'Bewerbungen',exact:true}).count(),0)
  await b.goto(nora)
  await b.getByText('Nur die Verwaltung kann Bewerbungen sehen.').waitFor()
  assert.doesNotMatch(await b.locator('body').innerText(),/nora@example/)

  await a.goto(eva)
  await a.getByText('Bewerbung löschen',{exact:true}).click()
  await button('Endgültig löschen').click()
  await a.waitForURL(place+'/os/mitglieder/bewerbungen')
  await a.getByText('Keine offenen Bewerbungen.').waitFor()
  assert.equal((await pool.query("SELECT 1 FROM mitte.bewerbung WHERE mail='eva@example.org'")).rowCount,0)
  assert.deepEqual(error,[])
  console.log('Liste, Rechte, schmale Ansicht und Löschen ok')
} catch(e) {
  for (const p of pages) console.log(p.url(),(await p.locator('body').innerText()).slice(-500))
  throw e
} finally {
  await browser?.close()
  for (const fn of closing.reverse()) await fn()
}
