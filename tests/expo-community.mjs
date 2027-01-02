import assert from 'node:assert/strict'
import { choose } from './expo-choice.mjs'
import { videoFile } from './expo-video.mjs'

// Called only by the isolated collaboration preview. Its mailbox and all accounts are synthetic.
export async function runCommunity({kim,max,origin,step,shot,discussion}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const button=(page,name)=>page.getByRole('button',{name,exact:true})
  const field=(page,name)=>page.getByRole('textbox',{name,exact:true})
  const title=(page,name)=>page.getByRole('heading',{name,exact:true,level:1}).waitFor()

  await step('Applications remain private even when opening a direct link',async()=>{
    let requests=0
    const inspect=request=>{ if (new URL(request.url()).pathname==='/api/bewerbungen') requests++ }
    max.on('request',inspect)
    await max.goto(origin+'/os/mitglieder/bewerbungen/1')
    await max.waitForURL(origin+'/os/applications/1')
    await max.getByText('Nur die Verwaltung kann Bewerbungen sehen.').waitFor()
    max.off('request',inspect)
    assert.equal(requests,0)
    await kim.goto(origin+'/os/mitglieder/bewerbungen')
    await kim.waitForURL(origin+'/os/applications')
    await kim.getByRole('link',{name:/Nora Muster/}).click()
    await title(kim,'Nora Muster')
    await kim.getByText('Ich möchte den nächsten Bürgerdialog mitorganisieren.').waitFor()
    await shot(kim,'application')
  })

  await step('An internal approval is separate from mail and the invitation requires confirmation',async()=>{
    await kim.goto(origin+'/os/mitglieder/bewerbungen/neu')
    await field(kim,'Name').fill('Mika Probe')
    await field(kim,'E-Mail-Adresse').fill('mika-probe@example.org')
    await field(kim,'Bewerbungstext').fill('Ich möchte bei einem lokalen Treffen helfen.')
    await button(kim,'Bewerbung eintragen').click()
    await title(kim,'Mika Probe')
    await button(kim,'Prüfung beginnen').click()
    await button(kim,'Prüfung beginnen').click()
    await field(kim,'Rückfrage oder interne Begründung').fill('Interne Information')
    await button(kim,'Zusage vermerken').click()
    await kim.getByText('Interne Notiz · Interne Information').waitFor()
    const approval=kim.waitForRequest(request=>request.url()===origin+'/api/bewerbungen' && request.method()==='PUT')
    await button(kim,'Zusage vermerken').click()
    assert.equal((await approval).postDataJSON().aktion,'zusage')
    await kim.getByText('Zugesagt',{exact:true}).first().waitFor()
    await button(kim,'Einladung senden').click()
    await kim.getByText('Einladung an Mika Probe · mika-probe@example.org').waitFor()
    const invite=kim.waitForRequest(request=>request.url()===origin+'/api/bewerbungen' && request.method()==='PUT')
    await button(kim,'Einladung senden').click()
    assert.deepEqual(Object.keys((await invite).postDataJSON()).sort(),['aktion','id'])
    await kim.getByText('Zugesagt · Eingeladen',{exact:true}).waitFor()
    assert.equal(await button(kim,'Entscheidung wieder öffnen').count(),0)
  })

  await step('A personal invitation can be reviewed and cancelled without sending',async()=>{
    const link=max.waitForRequest(origin+'/api/einladungslink')
    await max.goto(origin+'/os/mitglieder/einladen')
    await max.waitForURL(origin+'/os/members/invite')
    assert.equal((await link).method(),'POST')
    assert.ok(!(await link).postData())
    await button(max,'Link kopieren').waitFor()
    await button(max,'Link erneuern').click()
    await button(max,'Neuen Link erstellen').waitFor()
    await button(max,'Zurück').click()
    await field(max,'E-Mail-Adresse').fill('gast@example.org')
    await button(max,'Einladung prüfen').click()
    await max.getByText('An gast@example.org').waitFor()
    await button(max,'Zurück').click()
    assert.equal(await field(max,'E-Mail-Adresse').inputValue(),'gast@example.org')
  })

  await step('Guests answer a private scheduling poll, the organizer fixes a time and cancels',async()=>{
    await kim.goto(origin+'/os/termine')
    await kim.waitForURL(origin+'/os/events')
    await button(kim,'Neuer Termin').click()
    await kim.getByRole('tab',{name:'Termin finden',exact:true}).click()
    await field(kim,'Titel').fill('Private Testrunde')
    await choose(kim,'Ort','Vor Ort')
    await field(kim,'Adresse').fill('Bürgerhaus · Raum 4')
    await field(kim,'Mitglied suchen').fill('Max')
    await kim.getByRole('button',{name:/Max Beispiel.*Bremen/}).click()
    await button(kim,'Termin prüfen').click()
    await kim.getByText('Gäste · Max Beispiel').waitFor()
    await button(kim,'Terminfindung starten').click()
    await title(kim,'Private Testrunde')
    const url=kim.url()
    await max.goto(url.replace('/events/','/termine/'))
    await max.waitForURL(url)
    await button(max,'Ja').first().click()
    await max.getByText('Max Beispiel · Ja',{exact:true}).waitFor()
    for (const label of ['Termin festlegen','Termin ändern']) assert.equal(await button(max,label).count(),0)
    await button(max,'Terminoptionen').press('Enter')
    await max.getByRole('menuitem',{name:'Melden',exact:true}).waitFor()
    await max.keyboard.press('Escape')
    await kim.reload()
    await kim.getByText('Max Beispiel · Ja',{exact:true}).waitFor()
    await shot(kim,'event')
    await button(kim,'Termin festlegen').click()
    await choose(kim,'Wähle eine Zeit',1)
    await button(kim,'Termin prüfen').click()
    await button(kim,'Änderung bestätigen').click()
    await button(kim,'In Kalender eintragen').waitFor()
    await max.reload()
    await button(max,'Zusagen').click()
    await max.getByText('Max Beispiel · Zugesagt',{exact:true}).waitFor()
    await kim.reload()
    await kim.getByText('Max Beispiel · Zugesagt',{exact:true}).waitFor()
    await button(kim,'Termin absagen').click()
    await button(kim,'Jetzt absagen').click()
    await button(kim,'Absage herunterladen').waitFor()
    await kim.goto(origin+'/os/termine/archiv')
    await kim.waitForURL(origin+'/os/events/archive')
    await kim.getByRole('link',{name:/Private Testrunde/}).waitFor()
  })

  await step('Scheduling from a discussion preselects only the people involved',async()=>{
    await kim.goto(origin+'/os/frage/'+discussion)
    const add=button(kim,'Hinzufügen')
    await add.waitFor()
    assert.equal(await button(kim,'Termin planen').count(),0)
    assert.equal(await button(kim,'Umfrage hinzufügen').count(),0)
    await add.press('Enter')
    const menu=kim.getByRole('menu',{name:'Hinzufügen'})
    await menu.getByRole('menuitem',{name:'Datei anhängen',exact:true}).waitFor()
    await menu.getByRole('menuitem',{name:'Umfrage hinzufügen',exact:true}).waitFor()
    assert.equal(await menu.getByRole('menuitem').count(),3)
    await shot(kim,'discussion-add')
    await kim.keyboard.press('Escape')
    await add.and(kim.locator(':focus')).waitFor()
    await add.click()
    await menu.getByRole('menuitem',{name:'Termin planen',exact:true}).click()
    await title(kim,'Termin planen')
    assert.ok((await field(kim,'Titel').inputValue()).length>0)
    await button(kim,'Max Beispiel entfernen').waitFor()
    await button(kim,'Entwurf verwerfen').click()
    await kim.waitForURL(/\/os\/question\//)
  })

  await step('A private recording plays inline, and the video button hands off only to the conference room',async()=>{
    // Simulate the video service on an isolated browser page. No camera, microphone, LiveKit or storage credentials.
    const context=max.context()
    const page=await context.newPage()
    const eventId='12345678-9abc-4def-b012-123456789abc'
    const recordingId='e977804b-c799-4fc6-9fe5-392f6dc49b63'
    const path=origin+'/api/termine/'+eventId
    const room=origin+'/os/konferenz/'+eventId
    const start=Math.floor(Date.now()/60000)*60000
    const meeting={id:eventId,titel:'Videorunde im Test',von:1,kreis:[1,2],ort:{art:'livekit'},
      zeit:start,zeiten:[start],dauer:45,version:0,folge:0,antworten:{}}
    const recording={id:recordingId,beginn:start,dauer:1,status:'fertig',abspielbar:true,loeschbar:true}
    const media=await videoFile(page)
    await page.route('**/api/stand*',async route=>{
      const response=await route.fetch()
      if (response.status()!==200) return route.fulfill({response})
      const json=await response.json()
      Object.assign(json.profil,{konferenz:'cloud',aufnahmen:true})
      return route.fulfill({response,json})
    })
    await page.route(path,route=>route.fulfill({json:meeting}))
    await page.route(path+'/aufnahme',route=>{
      if (route.request().method()==='POST') {
        assert.deepEqual(route.request().postDataJSON(),{aktion:'loeschen',aufnahme:recordingId})
        Object.assign(recording,{status:'geloescht',abspielbar:false,loeschbar:false})
      }
      return route.fulfill({json:{aufnahmen:[recording]}})
    })
    await page.route(path+'/aufnahme/'+recordingId+'.mp4',route=>route.fulfill({contentType:media.mimeType,body:media.buffer}))
    await context.route(room,route=>route.fulfill({contentType:'text/html',body:'Lokaler Testraum'}))
    try {
      await page.setViewportSize({width:390,height:844})
      await page.goto(origin+'/os/termine/'+eventId)
      await title(page,meeting.titel)
      const video=page.locator('video[controls]')
      await video.waitFor()
      await video.evaluate(video=>video.play())
      await page.waitForFunction(()=>document.querySelector('video')?.currentTime>0)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await shot(page,'recording-narrow')
      const opened=context.waitForEvent('page')
      await button(page,'Videoanruf beitreten').click()
      const popup=await opened
      await popup.waitForURL(room)
      await popup.close()
      await button(page,'Aufnahme löschen').click()
      assert.equal(recording.status,'fertig')
      await button(page,'Für alle löschen').click()
      await page.getByText(/^Gelöscht/).waitFor()
      assert.equal(await video.count(),0)
    } finally {
      await context.unroute(room)
      await page.close()
    }
  })
}
