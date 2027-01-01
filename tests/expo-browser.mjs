// Checks the web export of apps/expo in a real browser against the PostgreSQL service with invented data.
// Start: build the export, start a test database (see CONTRIBUTING.md), then run this file.
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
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
const workshop=process.argv.includes('--workshop')
const projects=process.argv.includes('--projects')
const service=spawn(process.execPath,['tests/collaboration-preview.mjs',String(port),...(workshop?['--workshop']:projects?['--projects']:[])],{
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
const step=async(name,run)=>{ await run(); console.log('✔ '+name) }

try {
  await ready
  const [kim,max]=await Promise.all([signedIn('kim'),signedIn('max')])

  if (workshop) {
    const {checkWorkshop}=await import('./expo-workshop.mjs')
    await checkWorkshop({kim,max,origin,shot,step})
  } else if (projects) {
    const {checkProjects}=await import('./expo-projects.mjs')
    await checkProjects({kim,max,origin,shot,step})
  } else await checkWorkspace(kim,max)
  assert.deepEqual(problems.filter(text=>!/status of (?:401|412)/.test(text)),[])
} catch (error) {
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

async function checkWorkspace(kim,max) {
  await step('The start page shows the workspace after signing in',async()=>{
    await kim.getByRole('heading',{name:'Hallo, Kim'}).waitFor()
    await kim.getByRole('heading',{name:'Meine Aufgaben'}).waitFor()
    assert.equal(await kim.evaluate(()=>getComputedStyle(document.querySelector('main,[role=main]')).flexGrow),'1','styles apply under the content security policy')
    await shot(kim,'home')
  })

  await step('Tasks can be filtered and change their status for everyone',async()=>{
    await kim.goto(origin+'/os/tasks/all')
    await kim.getByRole('tab',{name:'Alle',selected:true}).waitFor()
    await shot(kim,'tasks')
    await kim.getByRole('link',{name:/Lizenz mit dem Kernteam festlegen/}).click()
    await kim.getByRole('tab',{name:'In Arbeit'}).click()
    await kim.getByRole('tab',{name:'In Arbeit',selected:true}).waitFor()
    await kim.getByRole('textbox',{name:'Kommentar schreiben'}).fill('Ich kümmere mich darum.')
    await kim.keyboard.press('Enter')
    await kim.getByRole('article').getByText('Ich kümmere mich darum.').waitFor()
    await max.goto(kim.url())
    await max.getByRole('tab',{name:'In Arbeit',selected:true}).waitFor()
    await max.getByRole('article').getByText('Ich kümmere mich darum.').waitFor()
  })

  await step('Two people reply and vote at the same time without losing anything',async()=>{
    await Promise.all([kim,max].map(page=>page.goto(origin+'/os/question/'+discussion)))
    await Promise.all([kim,max].map(page=>page.getByRole('heading',{name:'Was brauchen wir für unser nächstes Treffen?',level:1}).waitFor()))
    await Promise.all([[kim,'Antwort von Kim'],[max,'Antwort von Max']].map(async([page,text])=>{
      await page.getByRole('textbox',{name:'Antwort schreiben'}).fill(text)
      await page.keyboard.press('Enter')
    }))
    for (const page of [kim,max]) for (const text of ['Antwort von Kim','Antwort von Max']) await page.getByRole('article').getByText(text,{exact:true}).waitFor()
    await kim.getByRole('button',{name:'Dafür stimmen'}).nth(1).click()
    await kim.getByRole('button',{name:'Dafür stimmen',pressed:true}).waitFor()
    await shot(kim,'discussion')
  })

  await step('A poll accepts a vote',async()=>{
    await kim.goto(origin+'/os/questions')
    await kim.getByRole('link',{name:/Was wollen wir beim nächsten Treffen vertiefen/}).click()
    await kim.getByRole('checkbox',{name:'KI für eine verständliche Verwaltung'}).click()
    await kim.getByRole('button',{name:'Abstimmen'}).click()
    await kim.getByText('3 Personen haben abgestimmt').waitFor()
    await shot(kim,'poll')
  })

  await step('Messages arrive, are marked as read and survive a lost connection',async()=>{
    const send=async(page,text)=>{
      await page.getByRole('textbox',{name:/^Nachricht an/}).fill(text)
      await page.keyboard.press('Enter')
      await page.getByRole('log').getByText(text,{exact:true}).waitFor()
    }
    await kim.goto(origin+'/os/messages/member-Max%20Beispiel')
    await kim.getByRole('textbox',{name:'Nachricht an Max Beispiel'}).waitFor()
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

  // Replies, reactions and typing need the chat service of pull request 112.
  const chat=await kim.evaluate(async()=>(await (await fetch('/api/stand?abgleich=1')).json()).profil.chat===true)
  if (!chat) console.log('– Replies, reactions and typing skipped, the service does not support them yet')
  else await step('Replies, reactions and typing reach the other person',async()=>{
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

  await step('Areas that are not ported open the previous interface',async()=>{
    const calendar=await kim.context().newPage()
    await calendar.goto(origin+'/os/home')
    await calendar.getByRole('button',{name:'Termine'}).click()
    await calendar.waitForURL(origin+'/os/termine')
    await calendar.locator('#seite').waitFor()
    await calendar.close()
  })

  await step('Previous addresses lead to the English ones',async()=>{
    const page=await kim.context().newPage()
    await page.goto(origin+'/os/frage/'+discussion+'?kommentar=1')
    assert.equal(page.url(),origin+'/os/question/'+discussion+'?comment=1')
    await page.getByRole('heading',{name:'Was brauchen wir für unser nächstes Treffen?',level:1}).waitFor()
    await page.close()
  })

  await step('The narrow layout has a menu and never scrolls sideways',async()=>{
    await max.setViewportSize({width:390,height:844})
    for (const path of ['start','aufgaben','frage/'+discussion,'nachrichten','nachrichten/mitglied-Kim%20Beispiel','mitglieder','konto']) {
      await max.goto(origin+'/os/'+path)
      await max.getByRole('button',{name:'Menü öffnen'}).waitFor()
      assert.ok(await max.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path)
    }
    await max.goto(origin+'/os/home')
    await max.getByRole('heading',{name:'Hallo, Max'}).waitFor()
    await shot(max,'narrow')
    await max.getByRole('button',{name:'Menü öffnen'}).click()
    await max.getByRole('link',{name:'Aufgaben'}).click()
    await max.waitForURL(/\/os\/tasks/)
  })

  await step('Without consent only the consent page opens',async()=>{
    const jonas=await signedIn('jonas')
    await jonas.getByRole('heading',{name:'Deine Einwilligung'}).waitFor()
    const accept=jonas.getByRole('button',{name:'Einwilligen und fortfahren'})
    assert.ok(await accept.isDisabled())
    await jonas.getByRole('checkbox').click()
    await accept.click()
    await jonas.getByRole('heading',{name:'Hallo, Jonas'}).waitFor()
  })

  await step('Signing out in one window locks the other',async()=>{
    const second=await kim.context().newPage()
    await second.goto(origin+'/os/account')
    await second.getByRole('button',{name:'Abmelden'}).click()
    await second.waitForURL(origin+'/')
    await kim.waitForURL(/\/anmelden/,{timeout:40000})
  })
}
