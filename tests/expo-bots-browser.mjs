// Checks the bot in the group chats and discussions of the Expo app with a mock Devin service. All people and contents are invented.
// Start: build the export, start a test database (see CONTRIBUTING.md), then run this file.
// With MITTE_EXPO_SHOTS=<folder> it also takes the screenshots.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { chromium } from 'playwright-core'
import { botRegistry, botReply, createBots } from '../apps/staging/bots.mjs'
import { botService } from '../apps/staging/bot-service.mjs'
import { karmaService } from '../apps/staging/karma.mjs'
import { onSignIn, revision } from '../apps/staging/participation.mjs'
import { devinMock } from './devin-mock.mjs'
import { testEnvironment } from './test-environment.mjs'

process.env.MITTE_WEB='expo'
const port=await new Promise((resolve,reject)=>{
  const probe=createServer().once('error',reject).listen(0,'127.0.0.1',()=>{
    const {port}=probe.address()
    probe.close(()=>resolve(port))
  })
})
const end=[],problems=[],shots=process.env.MITTE_EXPO_SHOTS
const t={after:fn=>end.push(fn)}
const devin=await devinMock(t)
const u=await testEnvironment(t,port,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,undefined,undefined,
  pool=>botService(pool,botRegistry(devin.env),{tick:200,interval:()=>0.3,gracePeriod:0}))
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'})
const password=randomUUID(),accounts={}
if (shots) await mkdir(shots,{recursive:true})
const shot=async(page,name,prefix='bot-')=>{
  if (!shots) return
  await page.waitForTimeout(250)
  await page.screenshot({path:`${shots}/web-${prefix}${name}.png`,animations:'disabled'})
}
const step=async(name,run)=>{ await run(); console.log('✔ '+name) }

async function createAccount(name,administration=false) {
  const uid=randomUUID(),mail=name.split(' ')[0].toLowerCase()+'@example.org'
  u.konten.set(uid,password)
  const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,verwaltung,ort,teilnahme) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
    [mail,name,uid,administration,'Berlin',onSignIn({meinungen:revision})])
  accounts[name]=id
}
async function signedIn(name) {
  const context=await browser.newContext({viewport:{width:1280,height:820},locale:'de-DE',timezoneId:'Europe/Berlin',deviceScaleFactor:shots?2:1})
  const page=await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror',error=>problems.push(name+' '+error.message))
  page.on('console',message=>{ if (message.type()==='error' && !page.expectsErrors) problems.push(name+' '+message.text()+' '+message.location().url) })
  await page.goto(u.ort+'/anmelden')
  await page.fill('[name=mail]',name.split(' ')[0].toLowerCase()+'@example.org')
  await page.fill('[name=passwort]',password)
  await page.click('button[type=submit]')
  await page.fill('[name=code]','123456')
  await page.click('button[type=submit]')
  await page.waitForURL(/\/os\//)
  return page
}
const go=(page,path)=>page.goto(u.ort+'/os/'+path)
const field=page=>page.getByTestId('composer')
const notice=page=>page.getByTestId('transfer-notice')
const badge=place=>place.getByTestId('bot-badge')
const message=(page,text)=>page.locator('.message',{hasText:text}).last()
const post=(page,text)=>page.getByRole('article').filter({hasText:text}).last()
const row=(page,text)=>page.getByRole('link').filter({hasText:text}).first()
const received=async pattern=>{
  for (let i=0;i<50 && !pattern.test(devin.sent().at(-1));i++) await new Promise(resolve=>setTimeout(resolve,100))
  assert.match(devin.sent().at(-1),pattern)
}

try {
  const names=['Kim Beispiel','Max Muster','Lea Probe']
  for (const name of names) await createAccount(name,name==='Kim Beispiel')
  await createBots(u.pool)
  const {rows:[bot]}=await u.pool.query("SELECT id FROM mitte.konto WHERE bot='devin'")
  const first=randomUUID()
  await u.pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,weitere,inhalt,fassung) VALUES('nachrichten',$1,$2,$3,$4,$5,1)`,
    [first,accounts['Lea Probe'],accounts['Kim Beispiel'],[accounts['Max Muster']],
      {id:first,von:'Lea Probe',an:['Kim Beispiel','Max Muster'],inhalt:'Hier planen wir den Kalender.',zeit:Date.now()-60000,gelesen:[]}])
  await u.pool.query('UPDATE mitte.stand SET version=version+1')
  const [kim,max]=await Promise.all(names.slice(0,2).map(signedIn))
  const conversation='messages/group-'+first

  await step('The member list and the profile name the bot and what happens with the texts',async()=>{
    await go(kim,'members')
    await badge(row(kim,'mitgebaut')).waitFor()
    assert.equal(await badge(kim).count(),1)
    await shot(kim,'members')
    await row(kim,'mitgebaut').click()
    await kim.getByText(/Andere Gespräche und Diskussionen gehören nicht dazu/).waitFor()
    await kim.getByText('Eingerichtet',{exact:true}).waitFor()
    assert.equal(await kim.getByText('Nachricht schreiben').count(),0)
    await shot(kim,'profile')
  })

  await step('A direct conversation neither suggests nor informs the bot',async()=>{
    await go(kim,'messages/member-'+encodeURIComponent('Max Muster'))
    await field(kim).pressSequentially('@mitgebaut')
    await notice(kim).getByText('arbeitet nur in Gruppengesprächen und Diskussionen. Es geht nichts an Devin.').waitFor()
    assert.equal(await kim.getByRole('option').count(),0)
    await field(kim).fill('')
    await go(kim,'messages/member-mitgebaut')
    await kim.getByText(/Dieses Gespräch gibt es nicht mehr/).waitFor()
  })

  await step('A new conversation with the bot needs another person',async()=>{
    await go(max,'messages/new')
    await max.getByRole('button',{name:/mitgebaut/}).click()
    await max.getByText(/Füge mindestens eine weitere Person hinzu/).waitFor()
    const open=max.getByRole('button',{name:/öffnen$/})
    assert.ok(await open.isDisabled())
    await shot(max,'recipients')
    await max.getByRole('button',{name:/Lea Probe/}).click()
    await max.getByText('Erst eine Erwähnung mit @mitgebaut gibt das Gespräch an Devin weiter').waitFor()
    await open.click()
    await max.getByText('2 Personen und ein Bot').waitFor()
  })

  await step('Picking the bot shows who receives the text before sending',async()=>{
    await go(kim,conversation)
    await field(kim).fill('Der Kalender zeigt den falschen Wochentag.')
    assert.equal(await notice(kim).innerText(),'')
    await field(kim).press('Enter')
    await message(kim,'falschen Wochentag').getByText(/ · Gesendet$/).waitFor()
    await field(kim).pressSequentially('@mitge')
    await badge(kim.getByRole('option',{name:/mitgebaut/})).waitFor()
    await shot(kim,'mention')
    await kim.keyboard.press('Enter')
    await kim.keyboard.type('kannst du das bitte beheben?')
    await notice(kim).getByText(/gesamte bisherige Verlauf.*an Devin/).waitFor()
    await shot(kim,'notice')
    await kim.keyboard.press('Enter')
  })

  const working=page=>page.getByTestId('bot-status-arbeitet')
  await step('Status, answer and links arrive without reloading',async()=>{
    await working(kim).getByText('Arbeitet …').waitFor()
    assert.equal(await working(kim).locator('.typing-dots span').count(),3)
    await badge(message(kim,'Ich arbeite daran')).waitFor()
    const link=working(kim).getByRole('link',{name:'Devin-Sitzung'})
    assert.match(await link.getAttribute('href'),/^https:\/\/app\.devin\.ai\//)
    assert.equal(await link.getAttribute('target'),'_blank')
    assert.match(await link.getAttribute('rel'),/noopener/)
    await shot(kim,'working')
    await go(max,'messages')
    await badge(row(max,'Lea Probe')).waitFor()
    assert.equal(await max.getByRole('link').filter({hasText:'mitgebaut:'}).count(),1,'the answer of the guest opens no second conversation')
    await shot(max,'conversations')
  })

  await step('A second person answers without a mention and drafts stay',async()=>{
    devin.reply('Der erste Wochentag ist fest auf Sonntag gestellt. Soll die Woche überall am Montag beginnen?',{detail:'waiting_for_user'})
    await kim.getByTestId('bot-status-rueckfrage').getByText('Wartet auf eure Antwort').waitFor()
    await field(kim).fill('Mein Entwurf')
    await go(max,conversation)
    // Consecutive answers form one group, so only the first one carries the name.
    await message(max,'fest auf Sonntag').waitFor()
    await badge(message(max,'Ich arbeite daran')).waitFor()
    devin.latest().detail='working'
    await field(max).fill('Ja, überall am Montag.')
    await field(max).press('Enter')
    await message(kim,'Ja, überall am Montag.').waitFor()
    await received(/Max Muster:\nJa, überall am Montag/)
    devin.reply('Erledigt. Die Woche beginnt jetzt überall am Montag.\n\n[Pull Request #42](https://github.com/beispiel/kalender/pull/42)',
      {detail:'finished',pr:'https://github.com/beispiel/kalender/pull/42'})
    const done=kim.getByTestId('bot-status-fertig')
    assert.equal(await done.getByRole('link',{name:'Pull Request'}).getAttribute('href'),'https://github.com/beispiel/kalender/pull/42')
    assert.equal(await field(kim).inputValue(),'Mein Entwurf')
    await message(kim,'Erledigt. Die Woche').waitFor()
    await shot(kim,'group')
  })

  await step('Answers of the bot can be quoted and get reactions',async()=>{
    await message(kim,'Erledigt. Die Woche').hover()
    await message(kim,'Erledigt. Die Woche').getByRole('button',{name:'Auf Nachricht von mitgebaut antworten'}).click()
    await kim.getByText('Antwort an mitgebaut').waitFor()
    await field(kim).fill('Danke dir!')
    await field(kim).press('Enter')
    await badge(message(max,'Danke dir!')).waitFor()
    const answer=message(max,'fest auf Sonntag')
    await answer.hover()
    await answer.getByRole('button',{name:'Weitere Aktionen'}).click()
    await max.getByRole('menuitemcheckbox',{name:'Daumen hoch'}).click()
    await message(kim,'fest auf Sonntag').getByRole('button',{name:'Daumen hoch: Max Muster'}).waitFor()
  })

  const discussion=randomUUID()
  await step('A discussion suggests the bot and says that all members see the answers',async()=>{
    await go(max,'question/new')
    await max.getByRole('textbox',{name:'Deine Frage'}).fill('@mitgebaut Suche verbessern')
    await notice(max).getByText(/ganze Diskussion/).waitFor()
    await max.getByRole('textbox',{name:'Deine Frage'}).fill('')
    assert.equal(await notice(max).innerText(),'')
    await u.pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,inhalt,fassung) VALUES('fragen',$1,$2,$3,1)`,[discussion,accounts['Max Muster'],
      {id:discussion,titel:'Kalender beginnt am falschen Tag',grund:'In der Wochenansicht steht der Sonntag vorn.',projekt:'',entwurf:'',
        person:'Max Muster',zeit:Date.now(),beitraege:[],verlauf:[]}])
    await u.pool.query('UPDATE mitte.stand SET version=version+1')
    await go(kim,'question/'+discussion)
    await field(kim).pressSequentially('@mitge')
    await badge(kim.getByRole('option',{name:/mitgebaut/})).waitFor()
    await kim.keyboard.press('Enter')
    await kim.keyboard.type('kannst du das bitte ändern?')
    await notice(kim).getByText(/ganze Diskussion.*Devin.*alle Mitglieder/).waitFor()
    await shot(kim,'discussion-notice')
    await kim.keyboard.press('Enter')
    await working(kim).getByText('Arbeitet …').waitFor()
    await badge(post(kim,'Ich arbeite daran')).waitFor()
    await post(kim,'kannst du das bitte ändern?').getByRole('link',{name:'@mitgebaut'}).waitFor()
    assert.match(devin.latest().prompt,/Titel: Kalender beginnt am falschen Tag/)
    assert.doesNotMatch(devin.latest().prompt,/fest auf Sonntag/,'the group chat stays private')
  })

  await step('A post that crosses with the bot is kept and sent once',async()=>{
    await go(max,'question/'+discussion)
    await working(max).getByRole('link',{name:'Devin-Sitzung'}).waitFor()
    max.expectsErrors=true
    let crossed=false
    await max.route('**/api/stand',async route=>{
      if (route.request().method()==='PUT' && !crossed) {
        crossed=true
        const db=await u.pool.connect()
        try {
          await db.query('BEGIN')
          await db.query('SELECT version FROM mitte.stand FOR UPDATE')
          await botReply(db,bot.id,{diskussion:discussion},'Ich sehe mir schon die Einstellungen an.')
          await db.query('UPDATE mitte.stand SET version=version+1')
          await db.query('COMMIT')
        } finally { db.release() }
      }
      await route.continue()
    })
    await field(max).fill('Für alle, bitte.')
    await field(max).press('Enter')
    await post(kim,'Für alle, bitte.').waitFor()
    await max.unroute('**/api/stand')
    max.expectsErrors=false
    assert.ok(crossed)
    await received(/^Neue Beiträge aus der Diskussion:[^]*Max Muster:\nFür alle, bitte\.$/)
    devin.reply('Erledigt. Der Kalender beginnt jetzt für alle am Montag.\n\n[Pull Request #43](https://github.com/beispiel/kalender/pull/43)',
      {detail:'finished',pr:'https://github.com/beispiel/kalender/pull/43'})
    await kim.getByTestId('bot-status-fertig').getByRole('link',{name:'Pull Request'}).waitFor()
    await post(kim,'Der Kalender beginnt jetzt').waitFor()
    assert.equal(await kim.getByRole('article').filter({hasText:'Für alle, bitte.'}).count(),1)
    await kim.setViewportSize({width:1280,height:1080})
    await shot(kim,'discussion')
    await kim.setViewportSize({width:390,height:800})
    await kim.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth)
    await shot(kim,'narrow')
    await kim.setViewportSize({width:1280,height:820})
    await go(kim,'questions')
    await badge(row(kim,'Kalender beginnt am falschen Tag')).waitFor()
    await kim.getByText(/^Antwort von mitgebaut/).waitFor()
    await shot(kim,'discussions')
  })

  const karma=page=>page.getByTestId('karma')
  await step('A merge awards karma where the work began and updates open windows',async()=>{
    // One vote each by two others. The own vote of the author does not count.
    for (const page of [kim,max]) {
      await go(page,'question/'+discussion)
      await page.getByRole('button',{name:'Dafür stimmen'}).first().click()
      await page.getByRole('group',{name:'Bewertung'}).first().getByLabel(page===kim?'1 Punkt':'2 Punkte',{exact:true}).waitFor()
    }
    await u.pool.query("UPDATE mitte.eintrag SET inhalt=jsonb_set(inhalt,'{zustimmung}',(inhalt->'zustimmung')||'[\"Lea Probe\"]') WHERE id=$1",[discussion])
    await u.pool.query('UPDATE mitte.stand SET version=version+1')
    await field(kim).fill('Entwurf während des Merges')
    await go(max,'members/'+accounts['Max Muster'])
    await karma(max).waitFor()
    assert.equal(await karma(max).getAttribute('aria-label'),'2 Karma')
    assert.equal(await max.getByText(/gemergten Pull Request/).count(),0)
    assert.equal(await karmaService(u.pool,async()=>'gemergt',{onReply:circle=>u.bots.announce(circle)}).check(),2)
    const award=post(kim,'+14 Karma')
    await badge(award).waitFor()
    await award.getByText(/10 für den Merge und 4 für 2 Stimmen zur Diskussion/).waitFor()
    await award.getByRole('link',{name:'beispiel/kalender#43'}).waitFor()
    await award.getByRole('link',{name:'@Max Muster'}).waitFor()
    assert.equal(await field(kim).inputValue(),'Entwurf während des Merges')
    // The open profile updates on its own. Two points come from the votes themselves.
    await max.getByText('davon 14 aus einem gemergten Pull Request').waitFor()
    assert.equal(await karma(max).getAttribute('aria-label'),'16 Karma')
    await shot(max,'profile','karma-')
    await max.setViewportSize({width:390,height:800})
    await max.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth)
    await shot(max,'profile-narrow','karma-')
    await award.scrollIntoViewIfNeeded()
    await shot(kim,'discussion','karma-')
    await field(kim).fill('')
  })

  await step('The member list shows the karma, the group chat its own award',async()=>{
    const points=async page=>Promise.all(names.map(name=>karma(row(page,name)).getAttribute('aria-label')))
    await go(max,'members')
    await karma(row(max,'Max Muster')).waitFor()
    assert.deepEqual(await points(max),['10 Karma','16 Karma','0 Karma'])
    assert.equal(await karma(row(max,'mitgebaut')).count(),0,'bots collect no karma')
    await max.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth)
    await shot(max,'members-narrow','karma-')
    await max.setViewportSize({width:1280,height:820})
    await shot(max,'members','karma-')
    await go(max,conversation)
    const award=message(max,'+10 Karma')
    await award.getByRole('link',{name:'beispiel/kalender#42'}).waitFor()
    await award.getByRole('link',{name:'@Kim Beispiel'}).waitFor()
    assert.equal(await award.getByText(/Stimme/).count(),0,'a group brings no bonus')
    await shot(max,'group','karma-')
    await go(max,'messages')
    await row(max,'mitgebaut: PR gemergt: beispiel/kalender#42 +10 Karma für @Kim Beispiel.').waitFor()
    await go(max,'question/'+discussion)
  })

  await step('"stopp" ends the session without a notice',async()=>{
    await field(max).fill('@mitgebaut stopp')
    assert.equal(await notice(max).innerText(),'')
    await max.keyboard.press('Escape')
    await max.keyboard.press('Enter')
    await post(max,'Ich lese hier nicht mehr mit').waitFor()
    const ended=max.getByTestId('bot-status-beendet')
    await ended.getByText('Liest nicht mehr mit',{exact:true}).waitFor()
    assert.equal(await ended.getByText(/gehen auch an Devin/).count(),0)
  })

  await step('A blocked bot leaves the lists, but its answers stay marked',async()=>{
    await kim.goto(u.ort+'/verwaltung')
    await kim.getByText(/mitgebaut · Bot mit Devin · eingerichtet/).waitFor()
    await kim.getByRole('button',{name:'Bot sperren'}).click()
    await kim.getByText(/mitgebaut · Bot mit Devin · gesperrt/).waitFor()
    await go(kim,conversation)
    await badge(message(kim,'Ich arbeite daran')).waitFor()
    await field(kim).pressSequentially('@mitge')
    assert.equal(await kim.getByRole('option').count(),0)
    await go(kim,'members')
    await row(kim,'Max Muster').waitFor()
    assert.equal(await badge(kim).count(),0)
  })
  assert.deepEqual(problems,[])
} catch (error) {
  console.error('Problems of the pages:',problems)
  if (shots) for (const [index,page] of browser.contexts().flatMap(context=>context.pages()).entries()) await shot(page,'error-'+index)
  throw error
} finally {
  await browser.close()
  for (const close of end.reverse()) await close()
}
