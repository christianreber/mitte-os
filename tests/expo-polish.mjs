import assert from 'node:assert/strict'

// Runs inside expo-browser against the isolated preview. Lea signs in here so ending sessions never affects other steps.
export async function runPolish({origin,signedIn,step,shot}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const button=(page,name)=>page.getByRole('button',{name,exact:true})
  const title=(page,name)=>page.getByRole('heading',{name,exact:true,level:1}).waitFor()
  const settings=page=>page.getByRole('button',{name:/Einstellungen$/})
  const open=async(page,name)=>{
    await settings(page).click()
    await page.getByRole('navigation',{name:'Einstellungen',exact:true}).getByRole('link',{name,exact:true}).click()
  }
  const lea=await signedIn('lea')
  try {
    await step('A new message can be written before choosing a recipient and names appear only while typing',async()=>{
      await lea.goto(origin+'/os/messages/new')
      const search=lea.getByRole('combobox',{name:'Mitglieder suchen'})
      const option=lea.getByRole('option')
      await search.and(lea.locator(':focus')).waitFor()
      assert.equal(await option.count(),0)
      assert.equal(await lea.getByText(/können das Gespräch lesen|Gespräch öffnen/).count(),0)
      const text='Zuerst geschrieben, dann adressiert'
      const message=lea.getByTestId('composer')
      await message.fill(text)
      await message.press('Enter')
      await lea.getByText('Wähle zuerst aus, wer die Nachricht bekommt.').first().waitFor()
      await search.fill('jonas')
      await option.first().waitFor()
      assert.equal(await option.count(),1)
      await search.press('Escape')
      await option.first().waitFor({state:'detached'})
      await search.fill('beispiel')
      await option.nth(1).waitFor()
      await shot(lea,'new-message')
      // A half-typed name must not be dropped when sending.
      await search.fill('kim')
      await message.press('Enter')
      await lea.getByText(/Wähle den Namen aus der Liste/).first().waitFor()
      await search.press('Enter')
      await button(lea,'Kim Beispiel entfernen').waitFor()
      // A member leaving mid-draft must not turn a group message into a direct message.
      await search.fill('jonas')
      await option.first().click()
      const recipients=lea.getByRole('button',{name:/ entfernen$/})
      assert.match(await recipients.last().getAttribute('aria-label'),/^Jonas /)
      const snapshot=await lea.evaluate(()=>fetch('/api/stand?abgleich=1').then(reply=>reply.json()))
      snapshot.daten.konten=snapshot.daten.konten.filter(member=>!member.name.startsWith('Jonas '))
      await lea.route('**/api/stand**',route=>route.fulfill({json:snapshot}))
      const missing=button(lea,'Mitglied nicht mehr verfügbar entfernen')
      await missing.waitFor()
      await message.press('Enter')
      await lea.getByText(/Prüfe die Empfänger vor dem Senden/).first().waitFor()
      await search.press('Backspace')
      await missing.waitFor({state:'detached'})
      await lea.unroute('**/api/stand**')
      await button(lea,'Kim Beispiel entfernen').waitFor()
      assert.equal(await message.evaluate(node=>node.value??node.textContent),text)
      await message.press('Enter')
      await lea.waitForURL(origin+'/os/messages/member-Kim%20Beispiel')
      await lea.getByTestId('messages').or(lea.getByRole('main')).getByText(text,{exact:true}).first().waitFor()
    })

    await step('The settings open as a popup and return focus on Escape',async()=>{
      await settings(lea).click()
      const menu=lea.getByRole('navigation',{name:'Einstellungen',exact:true})
      await menu.waitFor()
      assert.deepEqual((await menu.getByRole('link').allTextContents()).map(text=>text.trim()),
        ['Mein Profil','Benachrichtigungen','Sicherheit','Feedback','Neuigkeiten','Über MITTE OS'])
      await menu.getByRole('button',{name:'Abmelden'}).waitFor()
      await shot(lea,'settings')
      // A phone on its side is the lowest screen. Every entry has to stay reachable.
      await lea.setViewportSize({width:844,height:390})
      for (const entry of await menu.getByRole('link').or(menu.getByRole('button')).all()) {
        await entry.scrollIntoViewIfNeeded()
        const box=await entry.boundingBox()
        assert.ok(box.y>=0 && box.y+box.height<=390,await entry.textContent()+' at '+box.y)
      }
      await lea.setViewportSize({width:1280,height:820})
      await lea.keyboard.press('Escape')
      await menu.waitFor({state:'hidden'})
      await settings(lea).and(lea.locator(':focus')).waitFor()
      await open(lea,'Mein Profil')
      await title(lea,'Mein Profil')
      await lea.getByRole('textbox',{name:'Telefon',exact:true}).waitFor()
    })

    await step('The desktop apps can be downloaded from the settings',async()=>{
      await lea.route('**/os/download/stand',route=>route.fulfill({json:{mac:'1.2.3',windows:{version:'1.2.4',beta:false}}}))
      await settings(lea).click()
      await button(lea,'Mitte App laden').click()
      const dialog=lea.getByRole('dialog',{name:'Mitte App laden'})
      await dialog.getByText(/Version 1\.2\.3/).waitFor()
      await dialog.getByText(/Version 1\.2\.4/).waitFor()
      const links=dialog.getByRole('link')
      assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(node=>[node.getAttribute('href'),node.target,node.rel])),
        ['windows','windows-x64','windows-arm64','mac-arm64','mac-x64'].map(file=>['/os/download/'+file,'_blank','noopener noreferrer']))
      await shot(lea,'download')
      await lea.keyboard.press('Escape')
      await dialog.waitFor({state:'hidden'})
      await settings(lea).and(lea.locator(':focus')).waitFor()
      // Without version details, the fixed links still lead to the current files.
      await lea.unroute('**/os/download/stand')
      await lea.route('**/os/download/stand',route=>route.fulfill({json:{mac:null,windows:null}}))
      await lea.setViewportSize({width:390,height:844})
      await button(lea,'Menü öffnen').click()
      await settings(lea).click()
      await button(lea,'Mitte App laden').click()
      await dialog.getByText(/unsignierten Beta/).waitFor()
      assert.equal(await links.count(),4)
      await shot(lea,'download-narrow')
      await button(dialog,'Schließen').last().click()
      await dialog.waitFor({state:'hidden'})
      await lea.setViewportSize({width:1280,height:820})
      await lea.unroute('**/os/download/stand')
    })

    await step('Changing one notification leaves the others untouched and keeps the last choice',async()=>{
      await open(lea,'Benachrichtigungen')
      await lea.getByRole('heading',{name:'Systembenachrichtigungen im Browser'}).waitFor()
      const first=lea.getByRole('switch',{name:'Direkt- und Gruppennachrichten',exact:true})
      await first.waitFor()
      const before=await first.isChecked()
      await lea.route('**/api/persoenlich',async route=>{
        await new Promise(resolve=>setTimeout(resolve,200))
        await route.continue()
      })
      await first.evaluate(chosen=>{
        window.states=new Set()
        const sample=()=>{
          window.states.add([...document.querySelectorAll('[role=switch]')].filter(node=>node!==chosen)
            .map(node=>node.disabled+getComputedStyle(node.parentElement).opacity+getComputedStyle(node.parentElement.firstChild).backgroundColor).join())
          window.sampling=requestAnimationFrame(sample)
        }
        sample()
      })
      let saves=0
      const count=response=>{ if (response.url()===origin+'/api/persoenlich') saves++ }
      lea.on('response',count)
      for (let index=0;index<3;index++) await first.click()
      assert.equal(await first.isChecked(),!before)
      await lea.waitForTimeout(1200)
      lea.off('response',count)
      assert.ok(saves>0)
      const states=await lea.evaluate(()=>{ cancelAnimationFrame(window.sampling); return [...window.states] })
      assert.equal(states.length,1,JSON.stringify(states))
      await lea.unroute('**/api/persoenlich')
      await lea.reload()
      await first.waitFor()
      assert.equal(await first.isChecked(),!before)
    })

    await step('One click ends every other session of the account',async()=>{
      const other=await signedIn('lea')
      await open(lea,'Sicherheit')
      await lea.getByRole('button',{name:/^Sitzung beenden/}).first().waitFor()
      await button(lea,'Alle anderen Sitzungen beenden').click()
      await button(lea,'Alle anderen Sitzungen beenden').waitFor({state:'detached'})
      assert.equal(await lea.getByRole('button',{name:/^Sitzung beenden/}).count(),0)
      await lea.getByText('Diese Sitzung',{exact:true}).waitFor()
      assert.equal(await other.evaluate(()=>fetch('/api/stand').then(reply=>reply.status)),401)
      assert.equal(await lea.evaluate(()=>fetch('/api/stand').then(reply=>reply.status)),200)
      await other.context().close()
    })

    await step('The changelog shows every version with its films and sources',async()=>{
      const google=[]
      lea.on('request',request=>{ if (/youtube|google/.test(new URL(request.url()).hostname)) google.push(request.url()) })
      await open(lea,'Neuigkeiten')
      await title(lea,'Neuigkeiten')
      assert.equal(await button(lea,'Einklappen').count(),0)
      const films=lea.getByRole('button',{name:/^Video abspielen/})
      assert.ok(await films.count()>1)
      assert.ok(await lea.locator('a[href*="/commit/"],a[href*="/pull/"]').count()>10)
      assert.deepEqual(google,[],'Nothing reaches Google before the click')
      await shot(lea,'changelog')
      await lea.route(/youtube-nocookie\.com/,route=>route.fulfill({contentType:'text/html',body:'<title>Film</title>'}))
      await films.first().click()
      const frame=lea.locator('iframe.release-film')
      assert.match(await frame.getAttribute('src'),/^https:\/\/www\.youtube-nocookie\.com\/embed\//)
      await lea.waitForFunction(()=>document.querySelector('iframe.release-film'))
      await lea.waitForTimeout(200)
      assert.equal(google.length,1,'The content security policy allows the film')
    })
  } finally { await lea.context().close() }
}

/** Opening an application keeps the surrounding workspace and never shows an empty main area. */
export async function runApplicationOpening({kim,origin,step}) {
  await step('Opening an application keeps the workspace on screen',async()=>{
    await kim.goto(origin+'/os/members')
    const applications=kim.getByRole('button',{name:'Bewerbungen',exact:true}).or(kim.getByRole('link',{name:'Bewerbungen',exact:true}))
    await applications.waitFor()
    assert.equal(await kim.getByRole('button',{name:'Mitglieder verwalten'}).count(),0,'The preview has no access to account administration')
    await applications.click()
    const entry=kim.getByRole('link',{name:/Nora Muster/})
    await entry.waitFor()
    await kim.waitForLoadState('networkidle')
    await kim.evaluate(()=>{
      window.blank=0
      window.before=document.querySelector('[aria-label="Hauptnavigation"]')
      const sample=()=>{
        if (document.querySelector('[aria-label="Ansicht laden"]') || !document.querySelector('[role=main],main')?.innerText.trim()) window.blank++
        window.sampling=requestAnimationFrame(sample)
      }
      sample()
    })
    await entry.click()
    await kim.getByRole('heading',{name:'Nora Muster',exact:true,level:1}).waitFor()
    const result=await kim.evaluate(()=>{
      cancelAnimationFrame(window.sampling)
      return {blank:window.blank,same:window.before===document.querySelector('[aria-label="Hauptnavigation"]')}
    })
    assert.deepEqual(result,{blank:0,same:true})
  })
}
