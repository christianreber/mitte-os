// MITTE login, disposable PostgreSQL databases, the Expo export and a separate
// manager endpoint. Set DEVELOPMENT_DOCKER=1 to run the real OpenCode rehearsal
// and DEVELOPMENT_REAL_BUILD=1 alongside it for an isolated Expo build.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdir} from 'node:fs/promises'
import {createServer} from 'node:net'
import {chromium} from 'playwright-core'
import {createManager} from '../apps/development/sessions.mjs'
import {managerServer} from '../apps/development/server.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {pilotDatabase} from './development-fixture.mjs'
import {testEnvironment} from './test-environment.mjs'
import {choose} from './expo-choice.mjs'

const accounts=new Map(['Kim','Max','Lea'].map(name=>[randomUUID(),name+' Beispiel']))
const invites=new Map([...accounts].slice(0,2))
const baseCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const shots=process.env.MITTE_EXPO_SHOTS
const problems=[]
const dispose=[]
const docker=process.env.DEVELOPMENT_DOCKER==='1'
const realBuild=process.env.DEVELOPMENT_REAL_BUILD==='1'
assert.ok(!realBuild || docker,'DEVELOPMENT_REAL_BUILD=1 requires DEVELOPMENT_DOCKER=1')
let server,browser,manager,stopDev,page
let clockOffset=0
const activity=[]
const builds=[]
const offline=Promise.withResolvers()
const token=randomUUID()

async function startDev() {
  const close=[]
  stopDev=async()=>{while (close.length) await close.pop()()}
  const probe=createServer().listen(0,'127.0.0.1')
  await once(probe,'listening')
  const {port}=probe.address()
  await new Promise(resolve=>probe.close(resolve))
  process.env.MITTE_WEB='expo'
  process.env.DEVELOPMENT_MANAGER_TOKEN=token
  process.env.DEVELOPMENT_MANAGER_URL='http://127.0.0.1:'+server.address().port
  const u=await testEnvironment({after:fn=>close.push(fn)},port,false,false,'127.0.0.1',undefined,undefined,true,true)
  for (const [uid,name] of accounts) {
    const mail=name.split(' ')[0].toLowerCase()+'@example.org'
    await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4)',
      [mail,name,uid,onSignIn({meinungen:revision})])
    u.konten.set(uid,'Mitte-Roadmap-2026!')
    u.faktoren.add(uid)
  }
  return u.ort
}

async function signIn(origin,name,mobile=false) {
  const context=await browser.newContext({locale:'de-DE',permissions:['clipboard-write','clipboard-read'],
    viewport:mobile?{width:390,height:844}:{width:1440,height:940},hasTouch:mobile,isMobile:mobile})
  const client=await context.newPage()
  client.setDefaultTimeout(15000)
  client.on('pageerror',error=>problems.push(error.message))
  await client.goto(origin+'/os/start')
  await client.waitForURL(/\/anmelden/)
  await client.fill('[name=mail]',name+'@example.org')
  await client.fill('[name=passwort]','Mitte-Roadmap-2026!')
  await client.click('button[type=submit]')
  await client.fill('[name=code]','123456')
  await client.click('button[type=submit]')
  await client.waitForURL(/\/os\//)
  return client
}

const button=(name,client=page)=>client.getByRole('button',{name,exact:true})
async function capture(name) {
  await page.evaluate(()=>document.fonts.ready)
  if (shots) {
    await mkdir(shots,{recursive:true})
    await page.screenshot({path:shots+'/'+name+'.png'})
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'No horizontal document overflow')
}

async function plan(variant='original') {
  const prompt=page.getByRole('textbox',{name:'Auftrag',exact:true})
  await prompt.waitFor()
  assert.equal(await button('Neue Session').count(),0)
  assert.equal(await prompt.inputValue(),'')
  const original=button('Ausgangscommit anzeigen')
  const basis=button('Basis auf 10 Zeichen erweitern')
  if (!activity.length) {
    const viewport=page.viewportSize()
    await page.setViewportSize({width:320,height:viewport.height})
    await page.waitForFunction(()=>{
      const top=label=>document.querySelector('[aria-label="'+label+'"]')?.getBoundingClientRect().top
      return Math.abs(top('Auftrag senden')-top('Modelloptionen'))<5
    })
    await capture('narrow-compose')
    await page.setViewportSize(viewport)
    await capture('mobile-compose')
    await original.tap()
    const first=await prompt.inputValue()
    assert.match(first,/siebenstelligen/)
    await prompt.fill(first+' Bitte prüfen.')
    await button('Beispiele').tap()
    await basis.tap()
    const second=await prompt.inputValue()
    assert.match(second,/zehn Zeichen/)
    await prompt.fill(second+' Meine zweite Notiz.')
    await button('Beispiele').tap()
    await original.tap()
    assert.equal(await prompt.inputValue(),first+' Bitte prüfen.')
    await button('Beispiele').tap()
    await basis.tap()
    assert.equal(await prompt.inputValue(),second+' Meine zweite Notiz.')
    await button('Beispiele').tap()
    await original.tap()
    await capture('mobile-new')
  } else if (variant==='basis') {
    await basis.tap()
    await page.getByText('Basis '+baseCommit.slice(0,10),{exact:false}).first().waitFor()
    assert.match(await prompt.inputValue(),/zehn Zeichen/)
  } else await original.tap()
  await button('Planen').tap()
  await button('Plan erstellen').tap()
  await page.waitForURL(/\/os\/entwicklung\/[a-f0-9-]{36}$/)
  await button('Plan freigeben').waitFor()
  return new URL(page.url()).pathname
}

// The cancellation deliberately waits for abort. Only a successful build
// needs the isolated Expo export and screenshot capture.
async function buildPreview(job) {
  builds.push(job)
  if (builds.length===1 && !job.signal.aborted) await once(job.signal,'abort')
  job.signal.throwIfAborted()
  if (realBuild) {
    const adapter=await import('../apps/development/build/index.mjs')
    return adapter.buildPreview(job)
  }
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  return {mobile:png,desktop:png,checksum:'a'.repeat(64)}
}

async function inspectImage(client,device) {
  await client.getByRole('tab',{name:device,exact:true}).click()
  const screenshot=client.getByRole('img',{name:'Web-Vorschau · '+device,exact:true})
  await screenshot.scrollIntoViewIfNeeded()
  await screenshot.evaluate(image=>image.decode())
  const expected=realBuild?(device==='Mobil'?[390,844]:[1440,940]):[1,1]
  assert.deepEqual(await screenshot.evaluate(image=>[image.naturalWidth,image.naturalHeight]),expected)
}

async function fixtureWorker({signal,onProgress,authorizeModel}) {
  for (let turn=0;turn<3;turn++) await authorizeModel({signal})
  await onProgress('Commit prüfen')
  // Release the first result only after the viewer and the site have gone.
  // Later jobs wait until a stop or model disconnect actually reaches the worker.
  if (activity.length===1) await offline.promise
  else if (!signal.aborted) await once(signal,'abort')
  signal.throwIfAborted()
  return {candidateCommit:'b'.repeat(40),patch:'-previous\n+Ausgangscommit',tests:['Prüfung bestanden'],preview:'Ausgangscommit '+baseCommit.slice(0,7)}
}

try {
  const open=await pilotDatabase({after:fn=>dispose.push(fn)})
  const adapter=docker?await import('../apps/development/worker/index.mjs'):{runWorker:fixtureWorker,stopWorker:async()=>{}}
  manager=await createManager({store:await open(),invites:async()=>invites,baseCommit,branch:'app/entwicklung',buildPreview,stopWorker:adapter.stopWorker,now:()=>Date.now()+clockOffset,
    runWorker:options=>{
      activity.push(options)
      return adapter.runWorker(options)
    }})
  server=managerServer(manager,token).listen(0,'127.0.0.1')
  await once(server,'listening')
  let origin=await startDev()
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'})
  page=await signIn(origin,'kim',true)
  await page.goto(origin+'/os/entwicklung')
  const path=await plan()
  assert.equal(activity.length,0)
  assert.ok(await button('Plan freigeben').isDisabled())
  await page.getByText(/3 Modellanfragen pro Lauf/).waitFor()
  await page.getByText(/15 Min. nur für dich/).waitFor()
  await capture('mobile-disconnected')
  await button('Testmodell verbinden').tap()
  await page.getByText(/^Verbunden bis \d\d:\d\d Uhr$/).waitFor()
  assert.ok(await button('Plan freigeben').isEnabled())
  assert.equal(activity.length,0)
  await capture('mobile-plan')
  await button('Commit-ID kopieren').tap()
  await page.getByText('Kopiert',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),baseCommit)
  await button('Plan freigeben').tap()
  await button('Stoppen').waitFor()
  await page.context().close()
  await stopDev()
  offline.resolve()
  console.log('✔ Phone approved the plan. Browser and Dev service closed.')
  origin=await startDev()
  page=await signIn(origin,'kim')
  await page.goto(origin+path)
  await page.getByText('Abgeschlossen',{exact:true}).waitFor({timeout:95000})
  await page.getByText(/3 von 3 Modellanfragen/).waitFor()
  assert.equal(activity.length,1)
  assert.equal(activity[0].baseCommit,baseCommit)
  assert.equal(activity[0].variant,'original')
  await capture('desktop-result')
  await button('Commit-ID kopieren').press('Enter')
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),baseCommit)
  await page.getByRole('tab',{name:'Vorschau'}).click()
  await page.getByText('Komponentenvorschau',{exact:true}).waitFor()
  await button('Commit-ID in der Vorschau kopieren').click()
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),baseCommit)
  await capture('desktop-preview')
  await page.getByRole('tab',{name:'Tests'}).click()
  await page.getByRole('tab',{name:'Diff'}).click()
  await page.getByText(/\+.*Ausgangscommit/).first().waitFor()
  console.log('✔ New login on desktop recovered the diff, progress and original commit.')
  const images=[]
  page.on('request',req=>{
    if (new URL(req.url()).searchParams.has('image')) images.push(new URL(req.url()).searchParams.get('image'))
  })
  await button('Web-Build starten').press('Enter')
  await button('Build abbrechen').click()
  await button('Web-Build starten').waitFor()
  assert.ok(builds[0].signal.aborted)
  await button('Web-Build starten').click()
  await page.getByText('Web-Build geprüft',{exact:true}).waitFor({timeout:realBuild?250000:15000})
  assert.deepEqual(images,[])
  assert.equal(builds[1].baseCommit,baseCommit)
  assert.equal(builds[0].candidateCommit,builds[1].candidateCommit)
  assert.equal(await button('Änderung freigeben').count(),0)
  assert.equal(await button('Im Testkanal bereitstellen').count(),0)
  await page.getByRole('tab',{name:'Vorschau'}).click()
  await inspectImage(page,'Desktop')
  if (realBuild) await capture('desktop-web-build')
  await inspectImage(page,'Mobil')
  if (realBuild) await capture('desktop-web-phone')
  assert.deepEqual(images,['desktop','mobile'])
  await button('Originalgröße').click()
  await button('Einpassen').click()
  console.log('✔ Build cancellation, retry and authorized image retrieval on demand. Build: '+(realBuild?'isolated Expo':'fixture'))
  const outsider=await signIn(origin,'lea')
  assert.equal((await outsider.goto(origin+path)).status(),403)
  await outsider.context().close()
  const reviewer=await signIn(origin,'max',true)
  await reviewer.goto(origin+path)
  await reviewer.getByText('Kein Zugriff',{exact:true}).waitFor()
  // The trusted picker dismisses on document scroll. Settle the panel before
  // the click, rather than scrolling a clipped trigger as part of the click.
  await page.getByRole('combobox',{name:'Zur Prüfung einladen'}).evaluate(trigger=>{
    trigger.scrollIntoView({block:'center',behavior:'instant'})
    return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  })
  await choose(page,'Zur Prüfung einladen','Max Beispiel')
  await button('Zur Prüfung teilen').click()
  await button('Zugriff entziehen').waitFor()
  await reviewer.reload()
  await reviewer.getByText(/Du kannst diese Änderung prüfen/).waitFor()
  assert.equal(await reviewer.getByText(/Ergänze vor der siebenstelligen/).count(),0)
  assert.equal(await reviewer.getByText(/Modellanfragen/).count(),0)
  for (const name of ['Plan freigeben','Testmodell verbinden','Verbindung trennen','Web-Build starten','Im Testkanal bereitstellen','Zurücksetzen']) {
    assert.equal(await button(name,reviewer).count(),0)
  }
  await reviewer.getByRole('tab',{name:'Vorschau'}).tap()
  await inspectImage(reviewer,'Mobil')
  await inspectImage(reviewer,'Desktop')
  await reviewer.getByRole('tab',{name:'Session',exact:true}).tap()
  await button('Änderungen anfordern',reviewer).tap()
  await page.getByText(/Max Beispiel · Änderungen angefordert/).waitFor()
  assert.equal(await button('Im Testkanal bereitstellen').count(),0)
  await reviewer.getByRole('textbox',{name:'Kommentar schreiben'}).fill('Die Beschriftung stimmt.')
  await button('Kommentieren',reviewer).click()
  await page.getByText('Die Beschriftung stimmt.',{exact:true}).waitFor()
  await button('Änderung freigeben',reviewer).tap()
  await page.getByText(/Max Beispiel · Freigegeben/).waitFor()
  await button('Im Testkanal bereitstellen').click()
  await page.getByText(/Alle eingeladenen Testprofile sehen die Beschriftung/).waitFor()
  await button('Abbrechen').click()
  await button('Im Testkanal bereitstellen').click()
  await capture('desktop-confirmation')
  await button('Jetzt bereitstellen').click()
  await button('Zurücksetzen').waitFor()
  await page.goto(origin+'/os/entwicklung')
  await page.getByRole('tab',{name:'Deployments'}).click()
  await button('Commit-ID im Testkanal kopieren').getByText('Ausgangscommit '+baseCommit.slice(0,7),{exact:true}).waitFor()
  await button('Commit-ID im Testkanal kopieren').click()
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),baseCommit)
  await capture('desktop-channel')
  await page.getByRole('link',{name:/Zurücksetzen/}).click()
  await button('Zurücksetzen').click()
  await page.getByText(/siebenstellige ID ohne Beschriftung/).waitFor()
  await button('Jetzt zurücksetzen').click()
  await page.getByText('Prüfung offen',{exact:true}).waitFor()
  assert.equal(await button('Im Testkanal bereitstellen').count(),0)
  await page.goto(origin+'/os/entwicklung')
  await page.getByRole('tab',{name:'Deployments'}).click()
  await button('Commit-ID im Testkanal kopieren').getByText(baseCommit.slice(0,7),{exact:true}).waitFor()
  await page.getByText(/^Zurückgesetzt · /).waitFor()
  await page.goto(origin+path)
  console.log('✔ Mobile review, private delivery with confirmation and rollback to the default label.')
  await reviewer.getByRole('tab',{name:'Vorschau'}).tap()
  await inspectImage(reviewer,'Mobil')
  await button('Zugriff entziehen').click()
  await reviewer.getByText('Kein Zugriff',{exact:true}).waitFor()
  assert.equal(await reviewer.getByRole('img',{name:/Web-Vorschau/}).count(),0)
  await reviewer.goto(origin+'/os/entwicklung')
  await button('Modelloptionen',reviewer).tap()
  await button('Testmodell verbinden',reviewer).waitFor()
  assert.equal(await button('Verbindung trennen',reviewer).count(),0)
  await reviewer.context().close()
  console.log('✔ Direct-link denial, revision sharing, private instructions, comment and revocation.')
  await page.goto(origin+'/os/entwicklung')
  await page.getByRole('textbox',{name:'Auftrag',exact:true}).waitFor()
  await capture('desktop-compose')
  await button('Modelloptionen').click()
  await button('Verbindung trennen').press('Enter')
  await button('Abbrechen').click()
  await button('Verbindung trennen').click()
  await button('Jetzt trennen').click()
  await button('Testmodell verbinden').waitFor()
  await button('Testmodell verbinden').press('Enter')
  await button('Verbindung trennen').waitFor()
  assert.equal(activity.length,1)
  console.log('✔ Desktop disconnect and keyboard reconnection apply to the owner alone.')
  await page.context().close()
  page=await signIn(origin,'kim',true)
  await page.goto(origin+path)
  await page.getByText('Abgeschlossen',{exact:true}).waitFor()
  await capture('mobile-result')
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}))
  await button('Commit-ID kopieren').tap()
  await page.getByText(baseCommit,{exact:true}).waitFor()
  await page.getByRole('tab',{name:'Diff',exact:true}).tap()
  await page.getByText(/\+.*Ausgangscommit/).first().waitFor()
  await capture('mobile-diff')
  await page.goto(origin+'/os/entwicklung')
  await plan('basis')
  assert.ok(await button('Plan freigeben').isEnabled())
  clockOffset+=16*60*1000
  await page.getByText(/^Abgelaufen/).waitFor()
  assert.ok(await button('Plan freigeben').isDisabled())
  await button('Testmodell verbinden').tap()
  await button('Verbindung trennen').waitFor()
  await button('Plan freigeben').tap()
  await button('Stoppen').tap()
  await page.getByText('Gestoppt',{exact:true}).waitFor({timeout:95000})
  await page.reload()
  await page.getByText('Gestoppt',{exact:true}).waitFor({timeout:95000})
  assert.ok(activity[1].signal.aborted)
  assert.equal(activity[1].variant,'basis')
  await page.goto(origin+'/os/entwicklung')
  await plan()
  await button('Plan freigeben').tap()
  await button('Stoppen').waitFor()
  await button('Verbindung trennen').tap()
  await page.getByText(/Beim Trennen wird dein laufender Auftrag gestoppt/).waitFor()
  await button('Jetzt trennen').tap()
  await page.getByText('Gestoppt',{exact:true}).waitFor({timeout:95000})
  assert.ok(activity[2].signal.aborted)
  await page.goto(origin+'/os/entwicklung')
  await button('Modelloptionen').tap()
  await button('Testmodell verbinden').waitFor()
  console.log('✔ Expiry blocked approval. Disconnecting stopped the active job and cleared access.')
  await button('Modelloptionen').tap()
  const task=page.getByRole('textbox',{name:'Auftrag',exact:true})
  await task.fill('Bitte Basis mit zehn Zeichen anzeigen')
  await button('Auftrag senden').tap()
  await button('Stoppen').waitFor()
  const started=page.url()
  assert.equal(activity[3].variant,'basis')
  await button('Stoppen').tap()
  await page.getByText('Gestoppt',{exact:true}).waitFor({timeout:95000})
  const follow=page.getByRole('textbox',{name:'Folgeauftrag',exact:true})
  await follow.fill('Ausgangscommit mit sieben Zeichen')
  await button('Auftrag senden').tap()
  await button('Stoppen').waitFor()
  assert.notEqual(page.url(),started)
  assert.equal(activity[4].variant,'original')
  await button('Stoppen').tap()
  await page.getByText('Gestoppt',{exact:true}).waitFor({timeout:95000})
  await page.getByRole('link',{name:'Vorherige Session'}).tap()
  await page.waitForURL(started)
  await page.context().close()
  page=await signIn(origin,'kim')
  await page.goto(origin+'/os/entwicklung')
  await page.getByText('Letzte Sessions',{exact:true}).waitFor()
  const field=page.getByRole('textbox',{name:'Auftrag',exact:true})
  await field.fill('Ausgangscommit')
  await field.press('Shift+Enter')
  assert.equal(await field.inputValue(),'Ausgangscommit\n')
  await field.press('Enter')
  await button('Stoppen').waitFor()
  assert.equal(activity.length,6)
  await button('Stoppen').click()
  await page.getByText('Gestoppt',{exact:true}).waitFor({timeout:95000})
  console.log('✔ One-send mobile and desktop runs, private follow-up, history and Shift+Enter.')
  assert.deepEqual(problems,[])
  console.log('✔ Copy fallback and mobile stop survived refresh. Worker mode: '+(docker?'Docker with OpenCode and a synthetic model':'fixture'))
} catch (error) {
  if (page && !page.isClosed()) {
    console.error(new URL(page.url()).pathname,(await page.locator('body').innerText()).slice(-1000),problems)
    if (shots) await capture('failure')
  }
  throw error
} finally {
  await browser?.close()
  await stopDev?.()
  server?.close()
  await manager?.close()
  for (const close of dispose) await close()
}
