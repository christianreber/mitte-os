import assert from 'node:assert/strict'

// Use the same synthetic member in an independent browser context. Never touch
// credentials outside the isolated fixture or forward a request to another host.
export async function runDraftRecovery({kim,origin,step}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const context=await kim.context().browser().newContext({storageState:await kim.context().storageState()})
  const page=await context.newPage()
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const endpoint=origin+'/api/stand'
  let writes=0,drop=false
  await page.route(endpoint,async route=>{
    if (route.request().method()!=='PUT') return route.continue()
    writes++
    if (!drop) return route.continue()
    drop=false
    const saved=await route.fetch()
    assert.equal(saved.status(),200)
    await route.abort()
  })
  const chat=origin+'/os/messages/member-Max%20Beispiel'
  const read=input=>input.evaluate(node=>node.value??node.textContent)
  const field=page.getByRole('textbox',{name:'Nachricht an Max Beispiel'})
  try {
    await step('A lost comment acknowledgement is reconciled, an intentional repeat is saved',async()=>{
      await page.goto(origin+'/os/tasks/all')
      await page.getByRole('link',{name:/Lizenz mit dem Kernteam festlegen/}).click()
      const text='Gleiches Anliegen'
      const input=page.getByRole('textbox',{name:'Kommentar schreiben'})
      const comments=page.getByRole('article').getByText(text,{exact:true})
      await input.fill(text)
      drop=true
      await input.press('Control+Enter')
      await page.getByText(/Keine Bestätigung erhalten/).waitFor()
      await comments.waitFor()
      assert.equal(await read(input),text)
      await input.press('Control+Enter')
      await page.waitForFunction(()=>{
        const node=document.querySelector('[data-testid="composer"]')
        return node && (node.value??node.textContent)===''
      })
      assert.equal(writes,1)
      assert.equal(await comments.count(),1)
      await input.fill(text)
      const committed=page.waitForResponse(r=>r.url()===endpoint && r.request().method()==='PUT' && r.ok())
      await input.press('Control+Enter')
      await committed
      await page.reload()
      await comments.nth(1).waitFor()
      assert.equal(await comments.count(),2)
    })
    await step('A message without confirmation survives a reload and is sent only once',async()=>{
      await page.goto(chat)
      const row=text=>page.locator('.message.own').filter({hasText:text})
      const block=route=>route.request().method()==='PUT'?route.abort():route.fallback()
      const first='Ohne Netz geschrieben',second='Während des Sendens neu geladen'
      await page.route(endpoint,block)
      await field.fill(first)
      await field.press('Enter')
      await row(first).getByRole('button',{name:'Erneut senden'}).waitFor()
      await page.reload()
      await row(first).getByRole('button',{name:'Erneut senden'}).waitFor()
      assert.equal(await read(field),'')
      await page.unroute(endpoint,block)
      await row(first).getByRole('button',{name:'Erneut senden'}).click()
      await row(first).getByText(/ · (Gesendet|Gelesen)$/).waitFor()

      // The service stores the message, but the page is gone before the answer arrives.
      let arrived
      const stored=new Promise(resolve=>{arrived=resolve})
      const hold=async route=>{
        if (route.request().method()!=='PUT') return route.fallback()
        await route.fetch()
        arrived()
      }
      await page.route(endpoint,hold)
      await field.fill(second)
      await field.press('Enter')
      await stored
      await page.reload()
      await row(second).getByText(/ · (Gesendet|Gelesen)$/).waitFor()
      await page.unroute(endpoint,hold)
      await page.reload()
      for (const text of [first,second]) {
        await row(text).waitFor()
        assert.equal(await row(text).count(),1)
        assert.equal(await row(text).getByRole('button',{name:'Erneut senden'}).count(),0)
      }

      // A discarded message does not return.
      await page.route(endpoint,block)
      await field.fill('Doch nicht')
      await field.press('Enter')
      await row('Doch nicht').getByRole('button',{name:'Verwerfen'}).click()
      await page.unroute(endpoint,block)
      await page.reload()
      await row(second).waitFor()
      assert.equal(await row('Doch nicht').count(),0)
    })
    await step('A delivered message clears its failed status after a lost acknowledgement',async()=>{
      const text='Nachricht mit verlorener Bestätigung'
      await field.fill(text)
      const before=writes
      drop=true
      await field.press('Enter')
      const row=page.locator('.message.own').filter({hasText:text})
      await row.getByText(/ · (Gesendet|Gelesen)$/).waitFor()
      assert.equal(await row.count(),1)
      assert.equal(await row.getByRole('button',{name:'Erneut senden'}).count(),0)
      assert.equal(writes,before+1)
    })
    await step('A fresh sign-in and renewed consent recover expired composer text once',async()=>{
      const text='Vor der Anmeldung geschrieben'
      await field.fill(text)
      await context.clearCookies()
      await page.waitForURL(/\/anmelden/,{timeout:40000})
      const account=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('mitte.expo.drafts.v1')).account)
      await page.route(endpoint+'?*',route=>route.fulfill({
        status:412,json:{nurKonto:{id:account,mail:'kim@example.org'}}
      }),{times:1})
      await page.route(origin+'/api/teilnahme',route=>route.fulfill({
        json:{fassung:'test',wortlaut:'Testbedingungen akzeptieren',stand:null}
      }))
      await page.fill('[name=mail]','kim@example.org')
      await page.fill('[name=passwort]','Mitte-Roadmap-2026!')
      await page.click('button[type=submit]')
      await page.fill('[name=code]','123456')
      await page.click('button[type=submit]')
      await page.waitForURL(/\/os\//)
      await page.getByRole('checkbox',{name:'Testbedingungen akzeptieren'}).waitFor()
      assert.equal(await field.count(),0)
      assert.equal(await page.getByText(text).count(),0)
      await page.getByRole('checkbox',{name:'Testbedingungen akzeptieren'}).click()
      await page.getByRole('button',{name:'Einwilligen und fortfahren'}).click()
      // Some authentication flows return to the start screen instead of the original conversation.
      if (page.url()!==chat) {
        await page.getByRole('link',{name:'Nachrichten',exact:true}).click()
        await page.getByRole('link',{name:/Max Beispiel/}).first().click()
      }
      await field.waitFor()
      assert.equal(await read(field),text)
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('mitte.expo.drafts.v1')),null)
      await page.reload()
      await field.waitFor()
      assert.equal(await read(field),text)
      assert.deepEqual(errors,[])
    })
  } finally { await context.close() }
}
