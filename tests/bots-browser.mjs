// Bot in conversation and discussion with a mock Devin service. MITTE_BILDER=<folder> creates the documentation images.
import {testEnvironment} from './test-environment.mjs'
import {devinMock} from './devin-mock.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {botReply,botRegistry,createBots} from '../apps/staging/bots.mjs'
import {botService} from '../apps/staging/bot-service.mjs'
import {karmaService} from '../apps/staging/karma.mjs'
import {chromium} from 'playwright-core'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const cleanup=[],errors=[]
const t={after:fn=>cleanup.push(fn)}
const devin=await devinMock(t)
const u=await testEnvironment(t,4384,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,undefined,undefined,
  pool=>botService(pool,botRegistry(devin.env),{tick:200,interval:()=>0.3,gracePeriod:0}))
const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true})
const password=randomUUID()
const shot=async(p,name)=>{ if (process.env.MITTE_BILDER) await p.screenshot({path:join(process.env.MITTE_BILDER,name+'.png')}) }

async function signIn(name,place,administration=false) {
  const uid=randomUUID(),mail=name.split(' ')[0].toLowerCase()+'@example.org'
  u.konten.set(uid,password)
  u.faktoren.add(uid)
  await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,verwaltung,ort,teilnahme) VALUES ($1,$2,$3,$4,$5,$6)',
    [mail,name,uid,administration,place,onSignIn({meinungen:revision})])
  const context=await browser.newContext({viewport:{width:1280,height:860},deviceScaleFactor:2,reducedMotion:'reduce'})
  const p=await context.newPage()
  p.setDefaultTimeout(8000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',r=>{ if (r.status()>=400) errors.push(r.status()+' '+r.url()) })
  await p.goto(u.ort+'/anmelden')
  await p.fill('[name=mail]',mail)
  await p.fill('[name=passwort]',password)
  await p.click('form button.weiter[type=submit]')
  await p.fill('input[name=code]','123456')
  await p.click('form button.weiter[type=submit]')
  await p.waitForURL(u.ort+'/os/')
  return p
}
const fitsWindow=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))

try {
  const kim=await signIn('Kim Beispiel','Berlin',true)
  const max=await signIn('Max Beispiel','Bremen')
  const lea=await signIn('Lea Beispiel','Hamburg')
  await createBots(u.pool)
  const {rows:[bot]}=await u.pool.query("SELECT id FROM mitte.konto WHERE bot='devin'")

  // Member list and profile
  await kim.goto(u.ort+'/os/mitglieder')
  const line=kim.locator('tr.personenreihe',{hasText:'mitgebaut'})
  await line.locator('.botmarke').waitFor()
  assert.equal(await kim.locator('tr.personenreihe .botmarke').count(),1)
  await shot(kim,'bot-mitgliederliste')
  await line.locator('a.profilverweis').click()
  await kim.locator('h1 .botmarke').waitFor()
  await kim.getByText(/Andere Gespräche und Diskussionen gehören nicht dazu/).waitFor()
  assert.equal(await kim.locator('[data-aktion=anrufen]').count(),0)
  assert.equal(await kim.getByText('Nachricht schreiben').count(),0)
  await shot(kim,'bot-profil')

  // Mention with the keyboard, notice before sending
  const inputField=p=>p.locator('#direktnachricht .cm-content, #direktnachricht [contenteditable=true], #direktnachricht textarea').locator('visible=true').first()
  // In a direct message the bot is missing from the search. Typed by hand, the name has no effect.
  await kim.goto(u.ort+'/os/nachrichten/mitglied-'+encodeURIComponent('Lea Beispiel'))
  await inputField(kim).click()
  await kim.keyboard.type('@mitgebaut')
  await kim.locator('.bothinweis').getByText('arbeitet nur in Gruppengesprächen und Diskussionen. Es geht nichts an Devin.').waitFor()
  assert.equal(await kim.locator('#verweissuche [role=option]',{hasText:'mitgebaut'}).count(),0)
  assert.equal(await kim.locator('#direktnachricht [type=submit]').isEnabled(),true)
  await shot(kim,'bot-direktnachricht')
  await kim.keyboard.press('ControlOrMeta+A')
  await kim.keyboard.press('Backspace')

  // A group of three people
  const first=randomUUID()
  await lea.evaluate(id=>{
    data.nachrichten.push({id,von:'Lea Beispiel',an:['Kim Beispiel','Max Beispiel'],inhalt:'Hier planen wir den Kalender.',zeit:Date.now(),gelesen:[]})
    backUp()
  },first)
  await lea.waitForFunction(()=>!isOpen && !typing)
  const conversation='/os/nachrichten/gruppe-'+first
  await kim.goto(u.ort+conversation)
  const field=kim.locator('#direktnachricht .cm-content, #direktnachricht [contenteditable=true], #direktnachricht textarea').locator('visible=true').first()
  await field.click()
  await kim.keyboard.type('Der Kalender zeigt den falschen Wochentag.')
  assert.equal(await kim.locator('.bothinweis').innerText(),'')
  await kim.click('#direktnachricht [type=submit]')
  await kim.locator('.nachricht').getByText('falschen Wochentag').waitFor()
  await field.click()
  await kim.keyboard.type('@mitge')
  const suggestion=kim.locator('#verweissuche [role=option]',{hasText:'mitgebaut'})
  await suggestion.locator('.botmarke').waitFor()
  await shot(kim,'bot-erwaehnung')
  await kim.keyboard.press('Enter')
  await kim.keyboard.type('kannst du das bitte beheben?')
  await kim.locator('.bothinweis').getByText(/gesamte bisherige Verlauf.*an Devin/).waitFor()
  await kim.click('#direktnachricht [type=submit]')

  // Status, reply and read state arrive without reloading the page
  const bar=kim.locator('.botleiste')
  await bar.getByText('Arbeitet …').waitFor()
  await bar.locator('.botpuls').waitFor()
  const answer=kim.locator('.nachricht',{hasText:'Ich arbeite daran'})
  await answer.locator('.botmarke').waitFor()
  assert.match(await bar.getByText('Devin-Sitzung').getAttribute('href'),/^https:\/\/app\.devin\.ai\//)
  await shot(kim,'bot-arbeitet')
  await max.goto(u.ort+'/os/nachrichten')
  await max.locator('.gespraech',{hasText:'Lea Beispiel'}).locator('.ungelesen').waitFor()
  assert.equal(await max.locator('.gespraech').count(),1,'The guest reply opens no second conversation')
  devin.reply('Ich habe die Ursache gefunden: Der erste Wochentag ist fest auf Sonntag gestellt. Soll die Woche überall am Montag beginnen?',{detail:'waiting_for_user'})
  await bar.getByText('Wartet auf eure Antwort').waitFor()

  // The second person replies without a mention. A draft is kept meanwhile.
  await field.click()
  await kim.keyboard.type('Mein Entwurf')
  await max.locator('.gespraech').click()
  await max.locator('.nachricht',{hasText:'fest auf Sonntag'}).locator('.botmarke').waitFor()
  const maxField=inputField(max)
  await maxField.click()
  devin.latest().detail='working'
  await max.keyboard.type('Ja, überall am Montag.')
  await max.keyboard.press('ControlOrMeta+Enter')
  await kim.locator('.nachricht').getByText('Ja, überall am Montag.').waitFor()
  await bar.getByText('Arbeitet …').waitFor()
  for (let i=0;i<40 && !/überall am Montag/.test(devin.sent().at(-1));i++) await kim.waitForTimeout(100)
  assert.match(devin.sent().at(-1),/Max Beispiel:\nJa, überall am Montag/)
  devin.reply('Erledigt. Die Woche beginnt jetzt überall am Montag, die Tests laufen durch.\n\n[Pull Request #42](https://github.com/beispiel/kalender/pull/42)',
    {detail:'finished',pr:'https://github.com/beispiel/kalender/pull/42'})
  await bar.getByText('Fertig').waitFor()
  assert.equal(await bar.getByText('Pull Request').getAttribute('href'),'https://github.com/beispiel/kalender/pull/42')
  assert.match(await kim.locator('#direktnachricht').evaluate(f=>f.elements.inhalt.value),/Mein Entwurf/)
  assert.equal(await kim.locator('.nachricht').count(),7)
  await shot(kim,'bot-gespraech')
  // A reply only counts as read once it is displayed.
  await max.locator('.nachricht').getByText('beginnt jetzt überall am Montag').waitFor()
  await max.waitForFunction(()=>!isOpen && !typing && !shared.ungelesen())
  await max.goto(u.ort+'/os/nachrichten')
  await max.locator('.gespraech').waitFor()
  await max.waitForFunction(()=>!document.querySelector('.gespraech .ungelesen'))

  // Discussion: mention with the keyboard, notice about all members, reply and follow-up post
  await max.goto(u.ort+'/os/')
  await max.waitForFunction(()=>questions && version)
  const id=await max.evaluate(()=>{
    const f={id:crypto.randomUUID(),titel:'Kalender beginnt am falschen Tag',grund:'In der Wochenansicht steht der Sonntag vorn. Das verwirrt bei der Planung.',
      projekt:'',entwurf:'',person:profile().name,zeit:Date.now(),beitraege:[],verlauf:[]}
    questions.push(f)
    backUp()
    return f.id
  })
  await kim.waitForFunction(id=>questions?.some(f=>f.id===id),id)
  await kim.goto(u.ort+'/os/frage/'+id)
  const input=p=>p.locator('#beitrag [contenteditable=true], #beitrag textarea').locator('visible=true').first()
  await input(kim).click()
  assert.equal(await kim.locator('#beitrag .bothinweis').innerText(),'')
  await kim.keyboard.type('@mitge')
  await suggestion.locator('.botmarke').waitFor()
  await shot(kim,'bot-diskussion-erwaehnung')
  await kim.keyboard.press('Enter')
  await kim.keyboard.type('kannst du das bitte ändern?')
  await kim.locator('#beitrag .bothinweis').getByText(/ganze Diskussion.*Devin.*alle Mitglieder/).waitFor()
  await shot(kim,'bot-diskussion-hinweis')
  await kim.click('#beitrag [type=submit]')
  const state=kim.locator('#beitrag .botleiste')
  await state.getByText('Arbeitet …').waitFor()
  const postsOf=p=>p.locator('.austausch')
  await postsOf(kim).getByText('Ich arbeite daran').waitFor()
  await postsOf(kim).locator('.botmarke').first().waitFor()
  assert.equal(await kim.locator('#beitrag .bothinweis').innerText(),'')
  assert.match(devin.latest().prompt,/Titel: Kalender beginnt am falschen Tag/)
  assert.doesNotMatch(devin.latest().prompt,/Pull Request #42|fest auf Sonntag/)

  // The draft survives the reply. Max sees status and link without doing anything.
  await input(kim).click()
  await kim.keyboard.type('Mein Diskussionsentwurf')
  await max.goto(u.ort+'/os/frage/'+id)
  await max.locator('#beitrag .botleiste').getByText('Devin-Sitzung').waitFor()
  devin.reply('Die Woche beginnt fest am Sonntag. Soll der Montag für alle gelten oder einstellbar sein?',{detail:'waiting_for_user'})
  await state.getByText('Wartet auf eure Antwort').waitFor()
  await postsOf(max).getByText('Soll der Montag für alle gelten').waitFor()
  assert.match(await kim.locator('#beitrag').evaluate(f=>f.elements.inhalt.value),/Mein Diskussionsentwurf/)

  // If the bot writes while Max is sending, both posts are kept and Max sends exactly once.
  devin.latest().detail='working'
  let crossed=false
  await max.route('**/api/stand',async r=>{
    if (r.request().method()==='PUT' && !crossed) {
      crossed=true
      const db=await u.pool.connect()
      try {
        await db.query('BEGIN')
        await db.query('SELECT version FROM mitte.stand FOR UPDATE')
        await botReply(db,bot.id,{diskussion:id},'Ich sehe mir schon die Einstellungen an.')
        await db.query('UPDATE mitte.stand SET version=version+1')
        await db.query('COMMIT')
      } finally { db.release() }
    }
    await r.continue()
  })
  await input(max).click()
  await max.keyboard.type('Für alle, bitte.')
  await max.click('#beitrag [type=submit]')
  await postsOf(kim).getByText('Für alle, bitte.').waitFor()
  await max.unroute('**/api/stand')
  assert.ok(crossed)
  assert.deepEqual(errors.splice(0).map(f=>f.replace(/ .*/,'')),['409'],'The conflict resolves itself')
  assert.equal(await max.locator('#speicherhinweis').isHidden(),true)
  for (let i=0;i<40 && !/Für alle, bitte/.test(devin.sent().at(-1));i++) await kim.waitForTimeout(100)
  assert.match(devin.sent().at(-1),/^Neue Beiträge aus der Diskussion:[^]*Max Beispiel:\nFür alle, bitte\.$/)
  devin.reply('Erledigt. Der Kalender beginnt jetzt für alle am Montag.\n\n[Pull Request #43](https://github.com/beispiel/kalender/pull/43)',
    {detail:'finished',pr:'https://github.com/beispiel/kalender/pull/43'})
  await state.getByText('Fertig').waitFor()
  assert.equal(await state.getByText('Pull Request').getAttribute('href'),'https://github.com/beispiel/kalender/pull/43')
  assert.equal((await u.pool.query("SELECT jsonb_array_length(inhalt->'beitraege') AS n FROM mitte.eintrag WHERE id=$1",[id])).rows[0].n,6)
  await kim.setViewportSize({width:1280,height:1150})
  await kim.locator('.austausch').evaluate(e=>e.scrollIntoView({block:'start'}))
  await shot(kim,'bot-diskussion')
  await kim.setViewportSize({width:375,height:720})
  await fitsWindow(kim)
  await shot(kim,'bot-diskussion-schmal')
  await kim.setViewportSize({width:1280,height:860})
  await kim.goto(u.ort+'/os/fragen')
  await kim.getByText('Antwort von mitgebaut').first().waitFor()
  await kim.locator('.botmarke').first().waitFor()
  await shot(kim,'bot-diskussionsliste')

  // A merge rewards Max for the discussion and Kim for the request in the group.
  for (const p of [kim,lea]) {
    await p.goto(u.ort+'/os/frage/'+id)
    await p.getByRole('button',{name:'Dafür stimmen'}).first().click()
    await p.waitForFunction(()=>!isOpen && !typing)
  }
  await input(kim).click()
  await kim.keyboard.type('Entwurf während des Merges')
  await max.goto(u.ort+'/os/mitglieder/'+(await max.evaluate(()=>profile().id)))
  await max.locator('.profilangaben .karma').waitFor()
  assert.equal(await max.locator('.profilangaben').getByText('Pull Request').count(),0)
  const karma=karmaService(u.pool,async()=>'gemergt')
  assert.equal(await karma.check(),2)
  await postsOf(kim).getByText('+14 Karma').waitFor()
  assert.match(await kim.locator('#beitrag').evaluate(f=>f.elements.inhalt.value),/Entwurf während des Merges/)
  // The open profile updates without reloading. Two points come from the votes themselves.
  await max.locator('.profilangaben').getByText('davon 14 aus einem gemergten Pull Request').waitFor()
  assert.equal(await max.locator('.profilangaben .karma').innerText(),'16')
  await shot(max,'karma-profil')
  const offset=await max.locator('.profilangaben .karma').evaluate(k=>{
    const bottom=e=>{ const r=document.createRange(); r.selectNodeContents(e); return r.getClientRects()[0].bottom }
    return Math.abs(bottom(k.lastChild)-bottom(k.nextElementSibling))
  })
  assert.ok(offset<1,'Number and addition stand on one line')
  await max.setViewportSize({width:375,height:720})
  await fitsWindow(max)
  await max.waitForTimeout(500)
  await shot(max,'karma-profil-schmal')
  await max.setViewportSize({width:1280,height:860})
  await postsOf(kim).getByText('+14 Karma').evaluate(e=>e.scrollIntoView({block:'center'}))
  await shot(kim,'karma-diskussion')
  await lea.goto(u.ort+'/os/mitglieder')
  assert.deepEqual(await lea.locator('tr.personenreihe').evaluateAll(l=>l.map(z=>[z.dataset.leseziel,z.dataset.karma])),
    [['Kim Beispiel','10'],['Lea Beispiel','0'],['Max Beispiel','16'],['mitgebaut','0']])
  await shot(lea,'karma-mitgliederliste')
  await lea.goto(u.ort+conversation)
  await lea.locator('.nachricht',{hasText:'+10 Karma'}).locator('.botmarke').waitFor()
  await shot(lea,'karma-gespraech')
  await lea.goto(u.ort+'/os/')
  await kim.keyboard.press('ControlOrMeta+A')
  await kim.keyboard.press('Backspace')

  // The opening post of a new discussion also announces the transfer before sending.
  await max.goto(u.ort+'/os/fragen')
  await max.getByRole('button',{name:'Neue Frage'}).click()
  await max.fill('[name=titel]','@mitgebaut Suche verbessern')
  await max.locator('.bothinweis').getByText(/ganze Diskussion/).waitFor()
  await max.fill('[name=titel]','')
  await max.waitForFunction(()=>!document.querySelector('.bothinweis').textContent)

  // stopp in the browser: the reply appears without a conflict, the bar ends.
  await max.goto(u.ort+'/os/frage/'+id)
  await input(max).click()
  await max.keyboard.type('@mitgebaut stopp')
  await max.keyboard.press('Escape')
  await max.click('#beitrag [type=submit]')
  await postsOf(max).getByText('Ich lese hier nicht mehr mit').waitFor()
  await max.locator('#beitrag .botleiste[data-status=beendet]').waitFor()
  await max.goto(u.ort+'/os/')
  await kim.goto(u.ort+conversation)

  // Narrow, profile preview and recipient search
  await kim.setViewportSize({width:375,height:720})
  await fitsWindow(kim)
  await kim.locator('.nachricht a.profilverweis',{hasText:'mitgebaut'}).last().click()
  await kim.locator('dialog.profilvorschau .botmarke').waitFor()
  await shot(kim,'bot-schmal')
  await kim.keyboard.press('Escape')
  await max.goto(u.ort+'/os/nachrichten/neu')
  await max.fill('#empfang','mitgeb')
  await max.locator('#empfangsliste [role=option] .botmarke').waitFor()
  await max.keyboard.press('Enter')
  await max.locator('.ausgewaehlt .botmarke').waitFor()
  await max.locator('.bothinweis').getByText(/Füge mindestens eine weitere Person hinzu/).waitFor()
  await inputField(max).click()
  await max.keyboard.type('Hallo')
  assert.equal(await max.locator('#direktnachricht [type=submit]').isDisabled(),true)
  await max.fill('#empfang','Kim')
  await max.locator('#empfangsliste [role=option]').first().waitFor()
  await max.keyboard.press('Enter')
  await max.waitForFunction(()=>!document.querySelector('.bothinweis').textContent && !document.querySelector('#direktnachricht [type=submit]').disabled)

  // Bots cannot be chosen for tasks. The administration can create and block them.
  assert.equal(await max.evaluate(()=>teamNames().includes('mitgebaut')),false)
  await kim.setViewportSize({width:1280,height:860})
  await kim.goto(u.ort+'/verwaltung')
  await kim.getByText(/mitgebaut · Bot mit Devin · eingerichtet/).waitFor()
  await kim.locator('#bots').evaluate(el=>el.scrollIntoView({block:'start'}))
  await shot(kim,'bot-verwaltung')
  await kim.getByRole('button',{name:'Bot sperren'}).click()
  await kim.getByText(/mitgebaut · Bot mit Devin · gesperrt/).waitFor()
  await kim.goto(u.ort+conversation)
  // Earlier replies by a blocked bot stay recognizable as well.
  await kim.locator('.nachricht',{hasText:'fest auf Sonntag'}).locator('.botmarke').waitFor()
  assert.ok(bot.id)
  assert.deepEqual(errors,[])
  console.log('Bot in Nachrichten und Diskussionen erwähnen, Antwort, Rückfrage, Weiterarbeit, Lesestand und Verwaltung in Chrome geprüft.')
} catch (e) {
  console.error('Page errors',errors)
  for (const k of browser.contexts()) for (const p of k.pages()) if (process.env.MITTE_FEHLERBILD) await p.screenshot({path:join(process.env.MITTE_FEHLERBILD,'fehler-'+randomUUID().slice(0,4)+'.png')})
  throw e
} finally {
  await browser.close()
  for (const fn of cleanup.reverse()) await fn()
}
