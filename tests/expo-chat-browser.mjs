// Checks direct messages and group chats of the Expo app in several windows. All people and contents are invented.
// Start: build the export, start a test database (see CONTRIBUTING.md), then run this file.
// With MITTE_EXPO_SHOTS=<folder> it also takes the screenshots.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { chromium } from 'playwright-core'
import { onSignIn, revision } from '../apps/staging/participation.mjs'
import { testEnvironment } from './test-environment.mjs'

process.env.MITTE_WEB='expo'
const port=await new Promise((resolve,reject)=>{
  const probe=createServer().once('error',reject).listen(0,'127.0.0.1',()=>{
    const {port}=probe.address()
    probe.close(()=>resolve(port))
  })
})
const end=[],problems=[],shots=process.env.MITTE_EXPO_SHOTS
const u=await testEnvironment({after:fn=>end.push(fn)},port)
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'})
const password=randomUUID(),accounts={}
if (shots) await mkdir(shots,{recursive:true})
const shot=async(page,name)=>{
  if (!shots) return
  // Dialogs and icons need a moment until they are fully visible.
  await page.waitForTimeout(250)
  await page.screenshot({path:`${shots}/web-chat-${name}.png`,animations:'disabled'})
}
const step=async(name,run)=>{ await run(); console.log('✔ '+name) }

async function createAccount(name) {
  const uid=randomUUID(),mail=name.split(' ')[0].toLowerCase()+'@example.org'
  u.konten.set(uid,password)
  const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ($1,$2,$3,$4) RETURNING id',
    [mail,name,uid,onSignIn({meinungen:revision})])
  accounts[name]=id
}
async function signedIn(name,options={}) {
  const context=await browser.newContext({viewport:{width:1280,height:820},locale:'de-DE',timezoneId:'Europe/Berlin',
    permissions:['clipboard-read','clipboard-write'],...options})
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
const field=page=>page.getByTestId('composer')
const message=(page,text)=>page.locator('.message',{hasText:text}).last()
const open=async(page,slug)=>{
  await page.goto(u.ort+'/os/messages/'+encodeURIComponent(slug))
  await field(page).waitFor()
}
async function write(page,text) {
  await field(page).fill(text)
  await field(page).press('Enter')
  await message(page,text).waitFor()
}
async function actions(page,text) {
  await message(page,text).hover()
  await message(page,text).getByRole('button',{name:'Weitere Aktionen'}).click()
}
async function history(list) {
  const ids=[]
  for (const [from,to,content,time] of list) {
    const id=randomUUID(),targets=[to].flat()
    await u.pool.query(`INSERT INTO mitte.eintrag(bereich,id,autor,empfang,weitere,inhalt,fassung) VALUES('nachrichten',$1,$2,$3,$4,$5,1)`,
      [id,accounts[from],accounts[targets[0]],targets.length>1?targets.slice(1).map(name=>accounts[name]):null,
        {id,von:from,an:to,inhalt:content,zeit:time,gelesen:[]}])
    ids.push(id)
  }
  await u.pool.query('UPDATE mitte.stand SET version=version+1')
  return ids
}

try {
  const names=['Kim Beispiel','Max Muster','Lea Probe']
  for (const name of names) await createAccount(name)
  const [kim,max,lea]=await Promise.all(names.map(name=>signedIn(name)))
  const typing=page=>page.locator('.typing')

  await step('An empty conversation invites to write, Enter sends and Shift+Enter starts a line',async()=>{
    await open(kim,'member-Max Muster')
    await kim.getByText('Schreibe Max Muster die erste Nachricht.').waitFor()
    await shot(kim,'empty')
    assert.ok(await kim.getByRole('button',{name:'Nachricht senden'}).isDisabled())
    await field(kim).press('Enter')
    assert.equal(await field(kim).inputValue(),'','an empty message creates no line')
    await field(kim).fill('Passt dir Donnerstag um 18 Uhr?')
    await field(kim).press('Shift+Enter')
    await field(kim).pressSequentially('Ich bringe den Entwurf mit.')
    assert.match(await field(kim).inputValue(),/Uhr\?\nIch/)
    assert.equal(await kim.locator('.message').count(),0)
    await field(kim).press('Enter')
    await kim.getByText(/ · Gesendet$/).waitFor()
    assert.equal(await field(kim).inputValue(),'')
    await open(max,'member-Kim Beispiel')
    await kim.getByText(/ · Gelesen$/).waitFor()
  })

  await step('The typing indicator appears, ends with sending and expires on its own',async()=>{
    await field(max).pressSequentially('Donnerstag passt gut')
    await typing(kim).getByText('Max Muster schreibt …').waitFor()
    assert.equal(await kim.locator('.typing-dots span').count(),3)
    assert.equal(await typing(max).innerText(),'','the own input is not mentioned')
    await shot(kim,'typing')
    await field(max).press('Enter')
    await message(kim,'Donnerstag passt gut').waitFor()
    await kim.waitForFunction(()=>!document.querySelector('.typing').textContent)
    await field(max).pressSequentially('Moment')
    await typing(kim).getByText('Max Muster schreibt …').waitFor()
    await kim.waitForFunction(()=>!document.querySelector('.typing').textContent,null,{timeout:9000})
    await field(max).fill('')
  })

  await step('A reply shows its original, Escape cancels it and the quote leads back',async()=>{
    const reply=async()=>{
      await message(max,'Passt dir Donnerstag').hover()
      await message(max,'Passt dir Donnerstag').getByRole('button',{name:/^Auf Nachricht von/}).click()
      await max.getByText('Antwort an Kim Beispiel').waitFor()
    }
    await reply()
    assert.ok(await field(max).evaluate(element=>element===document.activeElement))
    await field(max).press('Escape')
    await max.getByText('Antwort an Kim Beispiel').waitFor({state:'detached'})
    await reply()
    await field(max).fill('Super, dann lese ich ihn vorher.')
    await shot(max,'reply')
    await field(max).press('Enter')
    await max.getByText('Antwort an Kim Beispiel').waitFor({state:'detached'})
    await message(kim,'Super, dann lese ich').getByRole('button',{name:/Passt dir Donnerstag/}).click()
    await kim.waitForFunction(()=>document.activeElement.matches('.message') && document.activeElement.textContent.includes('Entwurf mit'))
    await shot(kim,'original')
    await max.reload()
    await message(max,'Super, dann lese ich').getByRole('button',{name:/Passt dir Donnerstag/}).waitFor()
  })

  await step('Reactions reach the other person, name the people and work with the keyboard',async()=>{
    await actions(kim,'Super, dann lese ich')
    await kim.getByRole('menuitemcheckbox',{name:'Daumen hoch'}).click()
    const chip=page=>message(page,'Super, dann lese ich').locator('.reaction')
    await chip(max).waitFor()
    assert.equal(await chip(max).getAttribute('aria-pressed'),'false')
    await chip(max).click()
    await chip(kim).getByText('2').waitFor()
    assert.equal(await chip(kim).getAttribute('aria-pressed'),'true')
    await max.mouse.move(5,5)
    await chip(max).hover()
    await max.locator('.tooltip').getByText('Kim Beispiel und Du').waitFor()
    await shot(max,'reaction-names')
    await chip(max).click()
    await chip(kim).getByText('2').waitFor({state:'detached'})
    await message(max,'Donnerstag passt gut').getByRole('button',{name:'Weitere Aktionen'}).focus()
    await max.keyboard.press('Enter')
    await max.getByRole('menuitemcheckbox',{name:'Daumen hoch'}).waitFor()
    await shot(max,'reaction-picker')
    await max.keyboard.press('ArrowDown')
    await max.keyboard.press('Enter')
    await message(kim,'Donnerstag passt gut').getByRole('button',{name:'Herz: Max Muster'}).waitFor()
    await max.reload()
    await message(max,'Donnerstag passt gut').getByRole('button',{name:'Herz: Du'}).waitFor()
  })

  await step('The menu copies the text, shows details and offers a report for messages from others',async()=>{
    await actions(kim,'Donnerstag passt gut')
    await kim.getByRole('menuitem',{name:'Nachricht melden'}).waitFor()
    await shot(kim,'menu')
    await kim.getByRole('menuitem',{name:'Text kopieren'}).click()
    await kim.getByText('Text kopiert.').waitFor()
    assert.equal(await kim.evaluate(()=>navigator.clipboard.readText()),'Donnerstag passt gut')
    await kim.getByRole('menu').waitFor({state:'detached'})
    // The reply from Max quotes the same text, so choose the own message.
    const own=kim.locator('.message.own',{hasText:'Ich bringe den Entwurf mit.'})
    await own.hover()
    await own.getByRole('button',{name:'Weitere Aktionen'}).click()
    await kim.getByRole('menuitem',{name:'Details anzeigen'}).waitFor()
    assert.equal(await kim.getByRole('menuitem',{name:'Nachricht melden'}).count(),0,'the own message cannot be reported')
    await kim.getByRole('menuitem',{name:'Details anzeigen'}).click()
    await kim.getByRole('dialog').getByText('Gelesen',{exact:true}).waitFor()
    await shot(kim,'details')
    await kim.keyboard.press('Escape')
    await kim.getByRole('dialog').waitFor({state:'detached'})
  })

  await step('Draft, cursor and an open menu survive an incoming message',async()=>{
    await field(kim).fill('Mein Entwurf')
    await field(kim).evaluate(element=>{ element.setSelectionRange(4,4); window.checkedField=element })
    await actions(kim,'Super, dann lese ich')
    await write(max,'Noch eine Frage zum Raum.')
    await message(kim,'Noch eine Frage zum Raum.').waitFor()
    assert.ok(await kim.getByRole('menuitem',{name:'Text kopieren'}).isVisible())
    await kim.keyboard.press('Escape')
    assert.deepEqual(await field(kim).evaluate(element=>[element===window.checkedField,element.value,element.selectionStart]),[true,'Mein Entwurf',4])
    await field(kim).fill('')
  })

  await step('A failed message stays with a retry and arrives only once',async()=>{
    kim.expectsErrors=true
    await kim.route('**/api/stand',route=>route.request().method()==='PUT'?route.abort():route.continue())
    await write(kim,'Ich reserviere den Raum.')
    await kim.getByRole('button',{name:'Erneut senden'}).waitFor()
    assert.equal(await message(kim,'Ich reserviere').getByRole('button',{name:/^Auf Nachricht von/}).count(),0)
    await shot(kim,'unsent')
    await kim.unroute('**/api/stand')
    await kim.getByRole('button',{name:'Erneut senden'}).click()
    await message(max,'Ich reserviere den Raum.').waitFor()
    assert.equal(await max.locator('.message',{hasText:'Ich reserviere'}).count(),1)
    await kim.getByRole('button',{name:'Erneut senden'}).waitFor({state:'detached'})
  })

  await step('Offline and an interrupted connection are explained and end at once',async()=>{
    await field(kim).fill('Bleibt hier')
    await kim.context().setOffline(true)
    await kim.getByText('Du bist offline. Dein Entwurf bleibt erhalten.').waitFor()
    await shot(kim,'offline')
    await kim.context().setOffline(false)
    await kim.getByText('Du bist offline.').waitFor({state:'detached'})
    assert.equal(await field(kim).inputValue(),'Bleibt hier')
    await field(kim).fill('')
    // The waiting request fails. After the return the server has to answer at once, although nothing changed.
    await kim.route('**/api/chat?*',route=>new URL(route.request().url()).searchParams.get('kennt')?route.abort():route.continue())
    await kim.reload()
    await kim.getByText('Verbindung unterbrochen.').waitFor()
    await shot(kim,'interrupted')
    await kim.unroute('**/api/chat?*')
    await kim.getByRole('button',{name:'Jetzt versuchen'}).click()
    await kim.getByText('Verbindung unterbrochen.').waitFor({state:'detached'})
    kim.expectsErrors=false
  })

  let group
  await step('A group shows days, new messages and keeps the reading position',async()=>{
    const noon=days=>{ const d=new Date(); d.setDate(d.getDate()-days); d.setHours(12,0,0,0); return d.getTime() }
    const today=Date.now()-60000,round=(from,text,time)=>[from,names.filter(name=>name!==from),text,time]
    const long='Hier ist mein Vorschlag für den Ablauf.\n\nZuerst sammeln wir offene Fragen. [@Kim Beispiel](/os/mitglieder/'+accounts['Kim Beispiel']+') stellt danach den Entwurf vor.\n\n'+
      Array.from({length:7},(_,i)=>'Punkt '+(i+1)+': Wir besprechen, was klar ist, was fehlt und wer den nächsten Schritt übernimmt. Danach halten wir das Ergebnis fest.').join('\n\n')
    const ids=await history([
      round('Kim Beispiel','Willkommen in der Runde für den ersten Besuch.',noon(1)),
      round('Max Muster','Schön, dass es klappt!',noon(1)+60000),
      round('Max Muster','Ich kümmere mich um den Raum.',noon(1)+90000),
      ...Array.from({length:14},(_,i)=>round(i%3?'Lea Probe':'Kim Beispiel','Notiz '+(i+1)+' von gestern',noon(1)+(5+i)*60000)),
      round('Lea Probe',long,today),
      round('Lea Probe','Was meint ihr?',today+1000)
    ])
    group='group-'+ids[0]
    await open(kim,group)
    await kim.getByText('Ab hier neu').waitFor()
    assert.deepEqual(await kim.locator('.day').allInnerTexts(),['Gestern','Heute'])
    const scroller=kim.locator('.message-scroller')
    await scroller.evaluate(view=>{ view.scrollTop=140 })
    await kim.getByRole('button',{name:'Zum Ende'}).waitFor()
    await kim.waitForFunction(()=>document.querySelector('.day').getBoundingClientRect().top-document.querySelector('.message-scroller').getBoundingClientRect().top<2)
    await open(max,group)
    await write(max,'Ich bin dabei!')
    await kim.getByRole('button',{name:'1 neue Nachricht'}).waitFor()
    assert.ok(Math.abs(await scroller.evaluate(view=>view.scrollTop)-140)<4,'the reading position stays')
    await shot(kim,'history')
    await kim.getByRole('button',{name:'1 neue Nachricht'}).click()
    await kim.getByRole('button',{name:'1 neue Nachricht'}).waitFor({state:'detached'})
    const more=kim.getByRole('button',{name:'Mehr anzeigen'})
    await more.scrollIntoViewIfNeeded()
    await shot(kim,'long-message')
    const height=()=>message(kim,'Hier ist mein Vorschlag').evaluate(element=>element.offsetHeight)
    const short=await height()
    await more.click()
    assert.ok(await height()>short*1.2)
    const mention=message(kim,'Hier ist mein Vorschlag').getByRole('link',{name:'@Kim Beispiel'})
    assert.equal(await mention.evaluate(element=>getComputedStyle(element).backgroundColor),'rgb(223, 234, 224)','the own mention stands out')
  })

  await step('A mention is picked with the keyboard before Enter sends the message',async()=>{
    await open(lea,group)
    await message(lea,'Ich bin dabei!').waitFor()
    const before=await lea.locator('.message').count()
    await field(lea).pressSequentially('Danke @')
    await lea.getByRole('listbox',{name:'Person erwähnen'}).waitFor()
    await lea.keyboard.press('ArrowDown')
    assert.equal(await lea.getByRole('option',{selected:true}).innerText().then(text=>text.trim().split('\n').at(-1)),'Max Muster')
    await shot(lea,'mention')
    await lea.keyboard.press('Escape')
    await lea.getByRole('listbox').waitFor({state:'detached'})
    assert.equal(await field(lea).inputValue(),'Danke @')
    await field(lea).fill('')
    await field(lea).pressSequentially('Danke @Ma')
    await lea.keyboard.press('Enter')
    await lea.getByRole('listbox').waitFor({state:'detached'})
    assert.equal(await field(lea).inputValue(),'Danke @Max Muster ')
    assert.equal(await lea.locator('.message').count(),before)
    await lea.keyboard.type('für den Raum!')
    await lea.keyboard.press('Enter')
    await message(max,'für den Raum!').getByRole('link',{name:'@Max Muster'}).waitFor()
    await message(lea,'für den Raum!').getByText(/ · Gesendet$/).waitFor()
    const {rows:[{inhalt: saved}]}=await u.pool.query("SELECT inhalt->>'inhalt' AS inhalt FROM mitte.eintrag WHERE inhalt->>'inhalt' LIKE '%Raum!'")
    assert.equal(saved,'Danke [@Max Muster](/os/mitglieder/'+accounts['Max Muster']+') für den Raum!')
  })

  await step('An image is attached, sent and shown to the others',async()=>{
    const image=Buffer.from(await lea.evaluate(()=>{
      const canvas=document.createElement('canvas')
      canvas.width=360; canvas.height=180
      const context=canvas.getContext('2d')
      context.fillStyle='#dbe7dd'; context.fillRect(0,0,360,180)
      context.fillStyle='#216850'; context.font='22px sans-serif'; context.fillText('Raumplan',30,60)
      return canvas.toDataURL('image/png').split(',')[1]
    }),'base64')
    const [chooser]=await Promise.all([lea.waitForEvent('filechooser'),lea.getByRole('button',{name:'Bild anhängen'}).click()])
    await chooser.setFiles({name:'Raumplan.png',mimeType:'image/png',buffer:image})
    await lea.getByRole('button',{name:'Raumplan.png entfernen'}).waitFor()
    await field(lea).press('Enter')
    // The sender sees the image at once, although the server does not know it yet.
    await lea.waitForFunction(()=>document.querySelector('.message-scroller img[alt="Raumplan.png"]')?.naturalWidth===360)
    await max.getByRole('log').getByRole('img',{name:'Raumplan.png'}).waitFor()
    await actions(max,'für den Raum!')
    await max.getByRole('menuitemcheckbox',{name:'Danke'}).click()
    await message(lea,'für den Raum!').getByRole('button',{name:'Danke: Max Muster'}).waitFor()
    await max.waitForFunction(()=>[...document.images].every(entry=>entry.complete))
    await max.mouse.move(5,5)
    await shot(max,'group')
  })

  await step('On a touch screen Enter starts a new line and the actions stay visible',async()=>{
    const phone=await signedIn('Max Muster',{viewport:{width:390,height:800},hasTouch:true,isMobile:true,deviceScaleFactor:shots?2:1})
    await open(phone,group)
    await message(phone,'für den Raum!').waitFor()
    assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert.equal(await phone.locator('.message-actions').last().evaluate(element=>getComputedStyle(element).opacity),'1')
    const before=await phone.locator('.message').count()
    await field(phone).fill('Unterwegs')
    await field(phone).press('Enter')
    assert.equal(await field(phone).inputValue(),'Unterwegs\n')
    assert.equal(await phone.locator('.message').count(),before)
    await field(phone).fill('')
    await shot(phone,'narrow')
    phone.expectsErrors=true
    await phone.route('**/api/chat?*',route=>route.fulfill({status:404}))
    await phone.reload()
    await phone.getByText('Du hast keinen Zugriff mehr auf dieses Gespräch.').waitFor()
    assert.ok(await phone.getByRole('button',{name:'Bild anhängen'}).isDisabled())
    await shot(phone,'denied')
    await phone.unroute('**/api/chat?*')
    await phone.getByRole('button',{name:'Erneut prüfen'}).click()
    await phone.getByText('Du hast keinen Zugriff mehr auf dieses Gespräch.').waitFor({state:'detached'})
    await phone.context().close()
  })

  await step('A reported message is hidden for everyone until the decision',async()=>{
    await actions(kim,'Was meint ihr?')
    await kim.getByRole('menuitem',{name:'Nachricht melden'}).click()
    const send=kim.getByRole('button',{name:'Meldung senden'})
    assert.ok(await send.isDisabled())
    await kim.getByRole('textbox',{name:'Was sollen wir prüfen?'}).fill('Erfundener Grund für den Test')
    await kim.getByRole('checkbox',{name:/nach bestem Wissen/}).click()
    await shot(kim,'report')
    await send.click()
    await kim.getByRole('dialog').waitFor({state:'detached'})
    for (const page of [kim,max]) {
      await page.getByRole('log').getByText('Nachricht in Prüfung').waitFor()
      assert.equal(await page.getByRole('log').getByText('Was meint ihr?').count(),0)
    }
  })

  await step('A conversation with a former member is closed for new messages',async()=>{
    // Her open window is signed out and may notice that at any time.
    lea.expectsErrors=true
    await u.pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[accounts['Lea Probe']])
    await u.pool.query('UPDATE mitte.stand SET version=version+1')
    await kim.reload()
    await kim.getByText(/Lea Probe ist nicht mehr aktiv/).waitFor()
    assert.ok(await kim.getByRole('button',{name:'Bild anhängen'}).isDisabled())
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
