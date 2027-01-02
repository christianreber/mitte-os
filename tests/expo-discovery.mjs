import assert from 'node:assert/strict'

const searchLink=page=>page.getByRole('navigation',{name:'Hauptnavigation'}).getByRole('link',{name:'Suche',exact:true})
const searchField=page=>page.getByRole('textbox',{name:'Arbeitsbereich durchsuchen'})
const onlineButton=page=>page.getByRole('button',{name:/online · Mitglieder anzeigen/})

export async function runDiscovery({kim,step,shot}) {
  const original=kim.viewportSize()
  const home=kim.url()
  const inbox=kim.getByRole('dialog',{name:'Posteingang'})
  const online=kim.getByRole('dialog',{name:'Gerade online'})
  const search=kim.getByRole('dialog',{name:'Suche'})
  const bell=kim.getByRole('button',{name:'Posteingang',exact:true})
  const menu=kim.getByRole('button',{name:'Menü öffnen'})

  for (const [label,width,height] of [['desktop',1424,716],['duo',900,632],['phone',402,874]]) {
    const capture=async(panel,name)=>{
      assert.equal(kim.url(),home)
      const surface=panel.getByTestId('morning-panel')
      // The entrance translates the sheet by 4 px. Measure its final bounds even on fast runners.
      await surface.evaluate(node=>Promise.all(node.getAnimations().map(animation=>animation.finished)))
      const box=await surface.boundingBox()
      assert.ok(box.width>=280 && box.height>=(name==='online'?54:80) &&
        box.x>=-1 && box.x+box.width<=width+1 && box.y>=-1 && box.y+box.height<=height+1,
        name+' fits the '+label+' viewport')
      if (name==='search') {
        assert.ok(Math.abs(box.x+box.width/2-width/2)<2 && box.height>=320,'Search is centered with room for results')
        if (label==='phone') assert.ok(box.width>=width-2 && box.height>=height-2,'Search fills the phone')
        else assert.ok(box.width>=500 && box.width<=width*0.75 && box.y>0,'Search floats above the workspace')
      } else if (label==='phone') assert.ok(box.y>0 && height-box.y-box.height<40,name+' opens as a bottom sheet')
      else assert.ok(box.x>width/3 && width-box.x-box.width<80 && box.y>=40 && box.y<80,name+' opens below the header actions')
      await shot(kim,'discovery-'+name+'-'+label)
      if (name==='online' && label!=='phone') {
        // Move focus as soon as the dialog leaves the DOM, before the next
        // paint. A late focus restore must not steal it from the bell.
        await bell.evaluate(button=>{
          const dialog=document.querySelector('[role=dialog]')
          const observer=new MutationObserver(()=>{
            if (dialog.isConnected) return
            observer.disconnect()
            button.focus()
          })
          observer.observe(document.body,{childList:true,subtree:true})
        })
      }
      if (name==='online') await kim.mouse.click(5,5)
      else await panel.getByRole('button',{name:'Schließen',exact:true}).click()
      await panel.waitFor({state:'hidden'})
      assert.equal(kim.url(),home)
    }

    await step('Search, inbox and online members open over home on '+label,async()=>{
      await kim.setViewportSize({width,height})
      if (label==='phone') await menu.click()
      await searchLink(kim).click()
      await searchField(kim).fill('App')
      await search.getByRole('link',{name:/App/}).nth(1).waitFor()
      await capture(search,'search')
      if (label==='phone') await menu.waitFor()

      await bell.click()
      for (const [name,path] of [
        ['Vollständigen Posteingang öffnen','/os/inbox'],
        ['Vorstellungen','/os/questions/introductions'],
        ['Neu in MITTE OS','/os/updates']
      ]) {
        const href=await inbox.getByRole('link',{name}).getAttribute('href')
        assert.equal(new URL(href,home).pathname,path)
      }
      await capture(inbox,'inbox')

      assert.match(await onlineButton(kim).innerText(),/^\d+ online$/)
      assert.equal(await onlineButton(kim).locator('img').count(),0)
      await onlineButton(kim).click()
      assert.equal(await online.getByRole('heading').count(),0)
      await online.getByRole('link',{name:'Kim Beispiel (du)'}).waitFor()
      assert.equal(await online.getByRole('link',{name:'Nachricht an Kim Beispiel'}).count(),0)
      await capture(online,'online')
    })
    if (label!=='phone') await step('Online preview preserves focus and stays open across the header gap on '+label,async()=>{
      const trigger=onlineButton(kim)
      const member=online.getByRole('link',{name:'Kim Beispiel (du)'})
      assert.ok(await bell.evaluate(node=>node===document.activeElement))
      await trigger.hover()
      await member.hover()
      // Remain over the profile beyond the production 250 ms dismissal delay.
      await kim.waitForTimeout(300)
      assert.ok(await member.isVisible())
      assert.equal(await trigger.getAttribute('aria-expanded'),'true')
      assert.ok(await bell.evaluate(node=>node===document.activeElement))
      await kim.mouse.move(20,300)
      await online.waitFor({state:'hidden'})
      assert.equal(await trigger.getAttribute('aria-expanded'),'false')

      await trigger.hover()
      await member.waitFor()
      await kim.keyboard.press('Escape')
      await online.waitFor({state:'hidden'})
      assert.ok(await bell.evaluate(node=>node===document.activeElement))

      await trigger.focus()
      await kim.keyboard.press('Enter')
      await online.and(kim.locator('[aria-modal=true]')).waitFor()
      await kim.keyboard.press('Escape')
      await online.waitFor({state:'hidden'})
      await trigger.and(kim.locator(':focus')).waitFor()
      assert.equal(kim.url(),home)
    })
  }
  await kim.setViewportSize(original)
  await searchLink(kim).waitFor()

  await step('Search restores focus on Escape and follows the selected result after a fold',async()=>{
    // Keep the main session on home for the first-navigation check.
    const page=await kim.context().newPage()
    try {
      await page.goto(home)
      const dialog=page.getByRole('dialog',{name:'Suche'})
      const previous=page.getByRole('button',{name:'Posteingang',exact:true})
      const field=searchField(page)
      const event=page.getByRole('main').getByRole('link',{name:/Treffen vor Ort|Videoraum ausprobieren/})
      const title=await event.getByText(/Treffen vor Ort|Videoraum ausprobieren/).innerText()
      const href=await event.getAttribute('href')
      await previous.focus()
      await page.keyboard.press('Control+k')
      await dialog.waitFor()
      await field.and(page.locator(':focus')).waitFor()
      await field.fill(title)
      const result=dialog.getByRole('link',{name:title})
      assert.equal(await result.getAttribute('href'),href)
      await dialog.getByRole('button',{name:'Suchtext löschen'}).click()
      await result.waitFor({state:'hidden'})
      await field.and(page.locator(':focus')).waitFor()
      assert.equal(await field.inputValue(),'')
      await page.keyboard.press('Escape')
      await dialog.waitFor({state:'hidden'})
      await previous.and(page.locator(':focus')).waitFor()
      assert.equal(page.url(),home)

      await searchLink(page).click()
      await field.fill('MIT-0')
      const second=dialog.getByRole('link').nth(1)
      await second.waitFor()
      const destination=new URL(await second.getAttribute('href'),home)
      assert.match(destination.pathname,/^\/os\/task\//)
      for (const [width,height,size] of [[402,874,14],[900,632,14]]) {
        await page.setViewportSize({width,height})
        await page.waitForFunction(size=>getComputedStyle(document.body).fontSize===size+'px',size)
        assert.equal(await field.inputValue(),'MIT-0')
        assert.ok(await field.evaluate(node=>node===document.activeElement))
        assert.equal(page.url(),home)
      }
      await page.keyboard.press('ArrowDown')
      await second.and(page.locator('[aria-current=true]')).waitFor()
      await page.keyboard.press('Enter')
      await page.waitForURL(destination.href)
      await dialog.waitFor({state:'hidden'})
    } finally { await page.close() }
  })

  await step('Members can call from presence, directory and direct messages without changing routes',async()=>{
    // Only this disposable context sees video support. No request reaches a call service.
    const origin=new URL(home).origin
    assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
    const context=await kim.context().browser().newContext({storageState:await kim.context().storageState()})
    try {
      const page=await context.newPage()
      const id='aa5fd100-04fc-4829-979c-bee3be248ac2'
      const calls=[]
      await context.route('**/api/anrufe**',route=>{
        const request=route.request()
        if (request.method()!=='POST' || request.url()!==origin+'/api/anrufe') return route.abort()
        calls.push([request.headers()['x-mitte-profil'],request.postDataJSON()])
        return route.fulfill({json:calls.length===1?{status:'besetzt'}:{id}})
      })
      await context.route('**/os/konferenz/**',route=>route.fulfill({contentType:'text/html',body:'Test room'}))
      let online=[1,2]
      let conference='lokal'
      await page.route('**/api/anwesenheit',route=>route.fulfill({json:online}))
      await page.route('**/api/stand**',async route=>{
        if (route.request().method()!=='GET') return route.abort()
        if (route.request().url().includes('seit=')) return route.fulfill({status:204})
        const state=await (await route.fetch()).json()
        state.profil.konferenz=conference
        return route.fulfill({json:state})
      })
      await page.goto(home)
      await onlineButton(page).click()
      const dialog=page.getByRole('dialog',{name:'Gerade online'})
      const call=dialog.getByRole('button',{name:'Max Beispiel anrufen'})
      await call.waitFor()
      assert.equal(await dialog.getByRole('link').last().getAttribute('aria-label'),'Kim Beispiel (du)')
      await shot(page,'online-actions')
      const direct=await dialog.getByRole('link',{name:'Nachricht an Max Beispiel'}).getAttribute('href')
      assert.equal(new URL(direct,home).pathname,'/os/messages/member-Max%20Beispiel')
      assert.equal(await dialog.getByRole('button',{name:'Kim Beispiel anrufen'}).count(),0)
      await call.click()
      await dialog.getByRole('alert').filter({hasText:'Dieses Mitglied ist gerade in einem anderen Anruf.'}).waitFor()
      const [room]=await Promise.all([context.waitForEvent('page'),call.click()])
      await room.waitForURL(origin+'/os/konferenz/'+id+'#direkt')
      assert.deepEqual(calls,[['1',{an:2}],['1',{an:2}]])
      assert.equal(page.url(),home)
      await room.close()

      // Offline members can still receive a missed call. A missing video service disables the action.
      online=[1]
      conference='fehlt'
      const maxCall=page.getByRole('button',{name:'Max Beispiel anrufen'})
      await page.goto(origin+'/os/members')
      await maxCall.waitFor()
      assert.equal(await maxCall.isDisabled(),true)
      assert.equal(await page.getByRole('button',{name:'Kim Beispiel anrufen'}).count(),0)

      // The desktop shell rejects blank tabs and handles the private room URL itself.
      await page.addInitScript(()=>{
        Object.defineProperty(navigator,'userAgent',{value:navigator.userAgent+' Electron/1'})
        window.opened=[]
        window.open=url=>{window.opened.push(url);return null}
      })
      conference='cloud'
      await page.reload()
      await maxCall.click()
      const directRoom='/os/konferenz/'+id+'#direkt'
      await page.waitForFunction(()=>window.opened.length>0)
      assert.deepEqual(await page.evaluate(()=>window.opened),[directRoom])
      assert.equal(page.url(),origin+'/os/members')

      await page.goto(origin+'/os/messages')
      const rooms=page.getByRole('navigation',{name:'Gespräche'})
      await rooms.getByRole('button',{name:'Max Beispiel anrufen'}).click()
      await page.waitForFunction(()=>window.opened.length>0)
      assert.equal(page.url(),origin+'/os/messages')
      await rooms.getByRole('link',{name:/Max Beispiel/}).click()
      await page.getByRole('textbox',{name:'Nachricht an Max Beispiel'}).waitFor()
      await page.setViewportSize({width:402,height:874})
      await rooms.waitFor({state:'hidden'})
      await maxCall.press('Enter')
      await page.waitForFunction(()=>window.opened.length>1)
      assert.deepEqual(await page.evaluate(()=>window.opened),[directRoom,directRoom])
      assert.deepEqual(calls.slice(2),[['1',{an:2}],['1',{an:2}],['1',{an:2}]])
    } finally { await context.close() }
  })
}
