// Checks the web export of apps/expo in a real browser against the PostgreSQL service with invented data.
// Start: build the export, start a test database (see CONTRIBUTING.md), then run this file.
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { choose, openChoice } from './expo-choice.mjs'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { checkSignInPreview } from './expo-sign-in.mjs'
import { runChatHistory } from './expo-chat-history.mjs'
import { runPlanning } from './expo-planning.mjs'
import { runParticipation } from './expo-participation.mjs'
import { runCommunity } from './expo-community.mjs'
import { runWorkspace } from './expo-workspace.mjs'
import { greeting, runHome } from './expo-home.mjs'
import { runDiscovery } from './expo-discovery.mjs'
import { runApplicationOpening, runPolish } from './expo-polish.mjs'
import { chromium } from 'playwright-core'

// Any free port, so the test never collides with other programs on this computer.
const port=await new Promise((resolve,reject)=>{
  const probe=createServer().once('error',reject).listen(0,'127.0.0.1',()=>{
    const {port}=probe.address()
    probe.close(()=>resolve(port))
  })
})
const origin='http://127.0.0.1:'+port
const shots=process.env.MITTE_EXPO_SHOTS
const discussion='04abcde0-1234-41bc-beef-001122334456'
const service=spawn(process.execPath,['tests/collaboration-preview.mjs',String(port)],{
  env:{...process.env,MITTE_WEB:'expo'},stdio:['ignore','pipe','inherit']})
const ready=new Promise((resolve,reject)=>{
  let output=''
  service.stdout.on('data',part=>{ output+=part; if (output.includes('/bewerbungen/1')) resolve() })
  service.once('exit',code=>reject(new Error('The preview service ended early with code '+code)))
})
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'})
const problems=[]

async function signedIn(name,viewport={width:1280,height:820}) {
  const context=await browser.newContext({viewport,locale:'de-DE',timezoneId:'Europe/Berlin',permissions:['clipboard-write','clipboard-read']})
  const page=await context.newPage()
  page.on('console',message=>{ if (message.type()==='error') problems.push(name+': '+message.text()) })
  page.on('pageerror',error=>problems.push(name+': '+error.message))
  await page.goto(origin+'/os/start')
  await page.waitForURL(/\/anmelden/)
  await page.fill('[name=mail]',name+'@example.org')
  await page.fill('[name=passwort]','Mitte-Roadmap-2026!')
  await page.click('button[type=submit]')
  await page.fill('[name=code]','123456')
  await page.click('button[type=submit]')
  await page.waitForURL(/\/os\//)
  return page
}
const shot=async(page,name)=>{ if (shots) { await mkdir(shots,{recursive:true}); await page.screenshot({path:`${shots}/web-${name}.png`}) } }
let currentStep='Start the isolated browser and sign in'
const step=async(name,run)=>{
  currentStep=name
  await run()
  console.log('✔ '+name)
  currentStep='Check the browser session between steps'
}

try {
  await ready
  await step('Sign-in preview edits fields and shows a local photo without submitting',()=>checkSignInPreview(browser,port))
  const [kim,max]=await Promise.all([signedIn('kim'),signedIn('max')])

  await (await import('./expo-performance.mjs')).runPerformance({kim,origin,step})

  await step('The start page shows the workspace after signing in',async()=>{
    await greeting(kim,'Kim').waitFor()
    await kim.getByRole('heading',{name:'Meine Aufgaben'}).waitFor()
    assert.equal(await kim.evaluate(()=>getComputedStyle(document.querySelector('main,[role=main]')).flexGrow),'1','styles apply under the content security policy')
    await shot(kim,'home')
  })

  await runHome({kim,step,shot})
  await (await import('./expo-skip.mjs')).runSkip({kim,origin,step})
  await (await import('./expo-staging.mjs')).runStaging({kim,origin,step})
  await runDiscovery({kim,step,shot})
  await (await import('./expo-place.mjs')).runPlace({kim,origin,step,discussion})

  await step('First navigation has no empty frame and switching rooms preserves the conversation list',async()=>{
    // Sample painted frames instead of asserting wall-clock thresholds on shared runners.
    const watch=await kim.evaluateHandle(()=>{
      const sample={empty:0,frames:0,stopped:false}
      function frame(){
        if (sample.stopped) return
        const main=document.querySelector('[role=main]')
        if (!main?.innerText.trim()) sample.empty++
        sample.frames++
        requestAnimationFrame(frame)
      }
      frame()
      return sample
    })
    await kim.getByRole('link',{name:'Nachrichten',exact:true}).click()
    const rooms=kim.getByRole('navigation',{name:'Gespräche'})
    const list=await rooms.elementHandle()
    for (const name of ['Max Beispiel','Lea Beispiel','Max Beispiel']) {
      const row=rooms.getByRole('link',{name:new RegExp(name)})
      await row.click()
      await kim.getByRole('textbox',{name:'Nachricht an '+name}).waitFor()
      assert.equal(await list.evaluate(node=>node.isConnected),true)
      assert.equal(await row.getAttribute('aria-current'),'page')
    }
    await kim.getByRole('link',{name:'Alle Projekte',exact:true}).click()
    await kim.getByRole('textbox',{name:'Projekte suchen'}).waitFor()
    const {empty,frames}=await watch.evaluate(sample=>{sample.stopped=true;return sample})
    await watch.dispose()
    await list.dispose()
    assert.ok(frames>1)
    assert.equal(empty,0,'The workspace went blank during navigation')
    const trail=kim.getByRole('navigation',{name:'Seitenpfad'})
    assert.equal(await trail.locator('[aria-current=page]').innerText(),'Projekte')
    await trail.getByRole('link',{name:'Start',exact:true}).click()
    await greeting(kim,'Kim').waitFor()
    assert.equal(await trail.locator('[aria-current=page]').innerText(),'Start')
    const current=trail.getByRole('link',{name:'Start',exact:true})
    assert.equal(await current.getAttribute('aria-current'),'page')
    assert.equal(await current.evaluate(node=>new URL(node.href).pathname),'/os/home')
    await current.click()
    await greeting(kim,'Kim').waitFor()
    await kim.goBack()
    await kim.getByRole('textbox',{name:'Projekte suchen'}).waitFor()
    await trail.getByRole('link',{name:'Start',exact:true}).click()
    await greeting(kim,'Kim').waitFor()
  })

  await step('Sidebar sections keep a home link and the current section in the header',async()=>{
    const sidebar=kim.getByRole('navigation',{name:'Hauptnavigation'})
    const trail=kim.getByRole('navigation',{name:'Seitenpfad'})
    const home=trail.getByRole('link',{name:'Start',exact:true})
    for (const section of ['Termine','Abstimmungen','Diskussionen','Aufgaben','Mitglieder','Dokumentation']) {
      await sidebar.getByRole('link',{name:section,exact:true}).click()
      await kim.getByRole('heading',{name:section,level:1,exact:true}).waitFor()
      assert.equal(await trail.locator('[aria-current=page]').innerText(),section)
      assert.equal(await home.evaluate(node=>new URL(node.href).pathname),'/os/home')
    }
    const viewport=kim.viewportSize()
    await kim.setViewportSize({width:390,height:844})
    await kim.getByRole('button',{name:'Menü öffnen'}).waitFor()
    assert.equal(await trail.locator('[aria-current=page]').innerText(),'Dokumentation')
    await home.click()
    await greeting(kim,'Kim').waitFor()
    assert.equal(await trail.locator('[aria-current=page]').innerText(),'Start')
    await kim.setViewportSize(viewport)
  })

  await step('Projects and the advanced editor use the same Expo workspace',async()=>{
    await kim.getByRole('link',{name:'Alle Projekte',exact:true}).click()
    await kim.waitForURL(origin+'/os/projects')
    const search=kim.getByRole('textbox',{name:'Projekte suchen'})
    await search.fill('Nicht vorhanden')
    await kim.getByText('Keine Projekte gefunden.').waitFor()
    await search.fill('technik')
    await kim.getByRole('link',{name:/MITTE OS.*Technik/}).click()
    await kim.waitForURL(/\/os\/project\/[a-f0-9-]+$/)
    const projectUrl=kim.url()
    const previous=projectUrl.replace('/project/','/projekt/')
    await kim.getByRole('heading',{name:'MITTE OS',level:1}).waitFor()
    await kim.getByText('Die Zusammenarbeit in MITTE OS verbessern.').waitFor()
    await kim.getByRole('button',{name:'Projekt bearbeiten'}).waitFor()
    const edge=async node=>Math.round((await node.boundingBox()).x)
    assert.equal(await edge(kim.getByText('Die Zusammenarbeit in MITTE OS verbessern.')),await edge(kim.getByRole('tab',{name:'Aufgaben',exact:true})),
      'The project description lines up with the tabs')
    assert.equal(await kim.getByRole('button',{name:'Projektoptionen'}).count(),0,'The person responsible cannot report their own project')
    await kim.getByRole('button',{name:'Neue Aufgabe'}).click()
    assert.equal(await kim.getByRole('combobox',{name:'Projekt',exact:true}).innerText(),'MITTE OS')
    await kim.getByRole('textbox',{name:'Titel'}).fill('Neue Projektaufgabe')
    await kim.getByRole('button',{name:'Aufgabe anlegen'}).click()
    await kim.getByRole('link',{name:'MITTE OS',exact:true}).click()
    await kim.waitForURL(projectUrl)
    await kim.getByRole('link',{name:/Neue Projektaufgabe/}).waitFor()
    await kim.getByRole('tab',{name:'Fragen',exact:true}).click()
    await kim.getByRole('link',{name:/Was wollen wir beim nächsten Treffen vertiefen/}).waitFor()
    await kim.getByRole('button',{name:'Neue Frage'}).click()
    await kim.getByRole('tab',{name:'MITTE OS',selected:true}).waitFor()
    await kim.goBack()
    await kim.waitForURL(projectUrl)
    await kim.getByRole('button',{name:'Projekt bearbeiten'}).click()
    await kim.waitForURL(projectUrl+'/edit')
    assert.equal(await kim.getByRole('textbox',{name:'Projektname'}).inputValue(),'MITTE OS')
    await kim.getByRole('combobox',{name:'Projektsymbol'}).waitFor()
    await kim.getByRole('button',{name:'Hinzufügen',exact:true}).waitFor()
    await kim.getByRole('textbox',{name:'Projektbeschreibung'}).fill('Die nächste Testversion vorbereiten.')
    await kim.getByRole('button',{name:'Speichern',exact:true}).click()
    await kim.waitForURL(projectUrl)
    await kim.getByText('Die nächste Testversion vorbereiten.').waitFor()

    await max.goto(previous+'?aus=projekte')
    await max.waitForURL(projectUrl+'?aus=projekte')
    await max.getByRole('heading',{name:'MITTE OS',level:1}).waitFor()
    assert.equal(await max.getByRole('button',{name:'Projekt bearbeiten'}).count(),0)
    await max.getByRole('button',{name:'Projektoptionen'}).click()
    await max.getByRole('menuitem',{name:'Melden'}).waitFor()
    await max.keyboard.press('Escape')
    await max.getByRole('link',{name:'Roadmap',exact:true}).click()
    await max.waitForURL(projectUrl.replace('/project/','/tasks/roadmap/'))
    await max.getByRole('heading',{name:'Roadmap',exact:true}).waitFor()
    await max.goto(previous+'/bearbeiten')
    await max.getByText('Dieses Projekt gibt es nicht mehr oder du kannst es nicht bearbeiten.').waitFor()
    assert.equal(await max.getByRole('textbox',{name:'Projektname'}).count(),0)
  })

  await step('Project creation preserves the draft and checks status and team access',async()=>{
    await max.goto(origin+'/os/projekte')
    await max.getByRole('button',{name:'Neues Projekt'}).click()
    await max.waitForURL(origin+'/os/project/new')
    const name=max.getByRole('textbox',{name:'Projektname'})
    await name.fill('Neues Testprojekt')
    await max.goBack()
    await max.getByRole('button',{name:'Neues Projekt'}).click()
    assert.equal(await name.inputValue(),'Neues Testprojekt')
    const teams=await openChoice(max,'Team')
    assert.equal(await teams.getByRole('option',{name:'Technik'}).count(),0)
    await max.keyboard.press('Escape')
    await teams.waitFor({state:'hidden'})
    const phase=max.getByRole('combobox',{name:'Status',exact:true})
    const create=max.getByRole('button',{name:'Projekt erstellen'})
    await phase.press('Enter')
    await phase.press('End')
    await phase.press('Escape')
    assert.equal(await phase.getAttribute('aria-expanded'),'false')
    assert.equal(await phase.innerText(),'Geplant')
    assert.ok(await phase.evaluate(button=>document.activeElement===button))
    await max.keyboard.press('ArrowDown')
    await max.keyboard.press('Enter')
    assert.equal(await phase.innerText(),'In Arbeit')
    assert.ok(await create.isDisabled())
    await choose(max,'Status','Geplant')
    await create.click()
    await max.waitForURL(/\/os\/project\/[a-f0-9-]+$/)
    await max.getByRole('heading',{name:'Neues Testprojekt',level:1}).waitFor()
    await max.getByRole('button',{name:'Projekt bearbeiten'}).waitFor()
    await kim.goto(max.url())
    await kim.getByRole('heading',{name:'Neues Testprojekt',level:1}).waitFor()
  })

  await step('Tasks can be filtered and change their status for everyone',async()=>{
    await kim.goto(origin+'/os/tasks/all')
    await kim.getByRole('tab',{name:'Alle',selected:true}).waitFor()
    await shot(kim,'tasks')
    await kim.getByRole('link',{name:/Lizenz mit dem Kernteam festlegen/}).click()
    await choose(kim,'Status','In Arbeit')
    await kim.getByRole('combobox',{name:'Status'}).getByText('In Arbeit').waitFor()
    await shot(kim,'task-detail')
    await kim.getByRole('textbox',{name:'Kommentar schreiben'}).fill('Ich kümmere mich darum.')
    await kim.keyboard.press('Control+Enter')
    await kim.getByRole('article').getByText('Ich kümmere mich darum.').waitFor()
    await max.goto(kim.url())
    await max.getByRole('combobox',{name:'Status'}).getByText('In Arbeit').waitFor()
    await max.getByRole('article').getByText('Ich kümmere mich darum.').waitFor()
  })

  await step('Two people reply and vote at the same time without losing anything',async()=>{
    await Promise.all([kim,max].map(page=>page.goto(origin+'/os/question/'+discussion)))
    await Promise.all([kim,max].map(page=>page.getByRole('heading',{name:'Was brauchen wir für unser nächstes Treffen?',level:1}).waitFor()))
    await Promise.all([[kim,'Antwort von Kim'],[max,'Antwort von Max']].map(async([page,text])=>{
      await page.getByRole('textbox',{name:'Antwort schreiben'}).fill(text)
      await page.keyboard.press('Control+Enter')
    }))
    for (const page of [kim,max]) for (const text of ['Antwort von Kim','Antwort von Max']) await page.getByRole('article').getByText(text,{exact:true}).waitFor()
    await kim.getByRole('button',{name:'Dafür stimmen'}).nth(1).click()
    await kim.getByRole('button',{name:'Dafür stimmen',pressed:true}).waitFor()
    await shot(kim,'discussion')
  })

  await step('Opening a discussion preserves the full path back to its section and home',async()=>{
    const trail=kim.getByRole('navigation',{name:'Seitenpfad'})
    assert.deepEqual(await trail.getByRole('link').allTextContents(),['Start','Diskussionen'])
    assert.equal(await trail.locator('[aria-current=page]').innerText(),'Was brauchen wir für unser nächstes Treffen?')
    await trail.getByRole('link',{name:'Diskussionen',exact:true}).click()
    await kim.waitForURL(origin+'/os/questions')
    assert.equal(await trail.locator('[aria-current=page]').innerText(),'Diskussionen')
    await trail.getByRole('link',{name:'Start',exact:true}).click()
    await greeting(kim,'Kim').waitFor()
  })

  await step('A poll accepts a vote',async()=>{
    await kim.goto(origin+'/os/questions')
    await kim.getByRole('link',{name:/Was wollen wir beim nächsten Treffen vertiefen/}).click()
    await kim.getByRole('checkbox',{name:'KI für eine verständliche Verwaltung'}).click()
    await kim.getByRole('button',{name:'Abstimmen'}).click()
    await kim.getByText('3 Personen haben abgestimmt').waitFor()
    const section=kim.getByRole('navigation',{name:'Hauptnavigation'}).locator('[aria-current=page]')
    assert.equal(await section.getAttribute('aria-label'),'Abstimmungen','The menu names the same section as the path')
    await shot(kim,'poll')
    await kim.goto(origin+'/os/home')
    const ballot=kim.getByRole('link',{name:/Was wollen wir beim nächsten Treffen vertiefen/})
    await ballot.getByText('3\u00a0Stimmen').waitFor()
    assert.equal(await ballot.getByText('Abstimmen',{exact:true}).count(),0,'Home no longer asks for a vote that is already cast')
  })

  await step('Messages arrive, are marked as read and survive a lost connection',async()=>{
    const send=async(page,text)=>{
      await page.getByRole('textbox',{name:/^Nachricht an/}).fill(text)
      await page.keyboard.press('Enter')
      await page.getByRole('log').getByText(text,{exact:true}).waitFor()
    }
    await kim.goto(origin+'/os/messages/member-Max%20Beispiel')
    const composer=kim.getByRole('textbox',{name:'Nachricht an Max Beispiel'})
    await composer.waitFor()
    await kim.getByText(/Bitte keine vertraulichen Inhalte senden\./).waitFor()
    assert.ok(await composer.evaluate(node=>node===document.activeElement))
    await send(kim,'Hallo Max, hast du kurz Zeit?')
    await kim.getByText(/ · Gesendet$/).waitFor()
    await max.goto(origin+'/os/messages')
    await max.getByRole('link',{name:/Kim Beispiel/}).click()
    await max.getByRole('log').getByText('Hallo Max, hast du kurz Zeit?').waitFor()
    await kim.getByText(/ · Gelesen$/).waitFor({timeout:15000})
    await send(max,'Klar, worum geht es?')
    await kim.getByRole('log').getByText('Klar, worum geht es?').waitFor({timeout:15000})
    await kim.route('**/api/stand',route=>route.request().method()==='PUT'?route.abort():route.continue())
    await send(kim,'Um das nächste Treffen.')
    await kim.getByRole('button',{name:'Erneut senden'}).waitFor()
    problems.length=0
    await kim.unroute('**/api/stand')
    await kim.getByRole('button',{name:'Erneut senden'}).click()
    await max.getByRole('log').getByText('Um das nächste Treffen.').waitFor({timeout:15000})
    assert.equal(await max.getByRole('log').getByText('Um das nächste Treffen.').count(),1)
    await shot(kim,'messages')
  })

  await step('Replies, reactions and typing reach the other person',async()=>{
    const history=max.getByRole('log')
    await kim.getByRole('textbox',{name:/^Nachricht an/}).pressSequentially('Moment')
    await history.getByText('Kim schreibt …').waitFor()
    await kim.getByRole('textbox',{name:/^Nachricht an/}).fill('')
    await history.getByText('Kim schreibt …').waitFor({state:'detached'})
    await history.getByText('Um das nächste Treffen.').hover()
    await max.getByRole('button',{name:'Auf Nachricht von Kim Beispiel antworten'}).last().click()
    await max.getByRole('textbox',{name:/^Nachricht an/}).fill('Dann gern morgen.')
    await max.keyboard.press('Enter')
    const answer=kim.locator('.message',{hasText:'Dann gern morgen.'})
    await answer.getByText('Um das nächste Treffen.').waitFor()
    await answer.hover()
    await answer.getByRole('button',{name:'Weitere Aktionen'}).click()
    await kim.getByRole('menuitemcheckbox',{name:'Daumen hoch'}).click()
    await history.getByRole('button',{name:'Daumen hoch: Kim Beispiel'}).waitFor()
    await kim.mouse.move(5,5)
    await shot(kim,'chat')
    await kim.getByRole('button',{name:'Daumen hoch: Kim Beispiel'}).click()
    await history.getByRole('button',{name:'Daumen hoch: Kim Beispiel'}).waitFor({state:'detached'})
  })

  await runChatHistory({max,origin,step})
  const context={kim,max,origin,signedIn,step,shot,discussion}
  await runApplicationOpening(context)
  await runPolish(context)
  await (await import('./expo-recovery.mjs')).runRecovery(context)
  await runPlanning(context)
  await runParticipation(context)
  await (await import('./expo-sent-comment.mjs')).runSentComment(context)
  await runCommunity(context)
  await (await import('./expo-draft-recovery.mjs')).runDraftRecovery(context)
  await runWorkspace(context)
  await (await import('./expo-feed.mjs')).runFeed(context)
  await (await import('./expo-receipts.mjs')).runReceipts(context)

  await step('Previous addresses lead to the English ones',async()=>{
    const page=await kim.context().newPage()
    await page.goto(origin+'/os/frage/'+discussion+'?kommentar=1')
    assert.equal(page.url(),origin+'/os/question/'+discussion+'?comment=1')
    await page.getByRole('heading',{name:'Was brauchen wir für unser nächstes Treffen?',level:1}).waitFor()
    await page.close()
  })

  await (await import('./expo-writing.mjs')).runWriting(context)
  await (await import('./expo-unsaved.mjs')).runUnsaved(context)
  await (await import('./expo-alerts.mjs')).runAlerts(context)
  await (await import('./expo-tabs.mjs')).runTabs(context)
  await (await import('./expo-desktop.mjs')).runDesktop(context)
  await (await import('./expo-writing-media.mjs')).runMedia(context)
  await (await import('./expo-density.mjs')).runDensity(context)

  await step('The narrow layout has a menu and never scrolls sideways',async()=>{
    await max.setViewportSize({width:390,height:844})
    for (const path of ['start','projekte','aufgaben','frage/'+discussion,'nachrichten','nachrichten/mitglied-Kim%20Beispiel','mitglieder','konto']) {
      await max.goto(origin+'/os/'+path)
      await max.getByRole('button',{name:'Menü öffnen'}).waitFor()
      assert.ok(await max.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path)
    }
    await max.goto(origin+'/os/home')
    await greeting(max,'Max').waitFor()
    await shot(max,'narrow')
    await max.getByRole('button',{name:'Menü öffnen'}).click()
    await max.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('link',{name:'Aufgaben',exact:true}).click()
    await max.waitForURL(/\/os\/tasks/)
  })

  await step('Granting consent starts polling and keyboard activity renews the session',async()=>{
    const jonas=await signedIn('jonas')
    await jonas.getByRole('heading',{name:'Deine Einwilligung'}).waitFor()
    const accept=jonas.getByRole('button',{name:'Einwilligen und fortfahren'})
    assert.ok(await accept.isDisabled())
    await jonas.getByRole('checkbox').click()
    await accept.click()
    await greeting(jonas,'Jonas').waitFor()
    // No click, tab switch or other wake event after consent.
    await jonas.waitForRequest(request=>request.url().startsWith(origin+'/api/stand?seit='),{timeout:10000})
    const renewal=jonas.waitForResponse(response=>response.url()===origin+'/api/sitzung' && response.request().method()==='PUT')
    await jonas.keyboard.press('Tab')
    assert.ok((await renewal).ok())
  })

  await step('Signing out in one window locks the other',async()=>{
    const second=await kim.context().newPage()
    await second.goto(origin+'/os/home')
    await second.getByRole('button',{name:/Einstellungen$/}).click()
    await second.getByRole('button',{name:'Abmelden'}).click()
    await second.waitForURL(origin+'/')
    await kim.waitForURL(/\/anmelden/,{timeout:40000})
  })
  currentStep='Check for unexpected browser errors'
  assert.deepEqual(problems.filter(text=>!/status of (?:401|412)/.test(text)),[])
} catch (error) {
  // Keep page content, request data and the full exception out of the check summary.
  if (process.env.GITHUB_ACTIONS==='true') {
    const source=error.stack?.match(/(tests\/expo-[\w-]+\.mjs):(\d+):/)
    const location=source?` file=${source[1]},line=${source[2]}`:''
    const reason=error.name==='TimeoutError'?'Timed out':'Failed'
    console.error(`::error${location}::${reason} · ${currentStep}`)
  }
  console.error('Console output of the page:',problems)
  if (shots) for (const [index,page] of browser.contexts().flatMap(context=>context.pages()).entries()) await shot(page,'error-'+index)
  throw error
} finally {
  await browser.close()
  service.removeAllListeners('exit')
  service.kill('SIGTERM')
  // An open long poll must not keep the service alive after the test.
  const forced=setTimeout(()=>service.kill('SIGKILL'),3000)
  if (service.exitCode===null) await new Promise(resolve=>service.once('exit',resolve))
  clearTimeout(forced)
}
