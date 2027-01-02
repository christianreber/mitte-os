import assert from 'node:assert/strict'

// Both profiles and browser sessions below come from the isolated fixture server.
export async function runDensity({max,origin,step}) {
  await step('Resizing preserves the composer, draft, cursor, desktop targets and menus',async()=>{
    await max.goto(origin+'/os/messages/member-Kim%20Beispiel')
    const composer=max.getByTestId('composer')
    const send=max.getByTestId('send')
    const menu=max.getByRole('button',{name:'Weitere Aktionen'}).first()
    await menu.waitFor()
    await composer.fill('Lokaler Entwurf')
    const face=send.locator('[data-primary]')
    assert.match(await face.evaluate(node=>getComputedStyle(node).backgroundImage),/^linear-gradient/)
    await max.keyboard.press('Control+k')
    const field=max.getByRole('textbox',{name:'Arbeitsbereich durchsuchen'})
    await field.fill('MIT-0')
    await max.keyboard.press('Escape')
    await field.waitFor({state:'hidden'})
    await composer.and(max.locator(':focus')).waitFor()
    const size=14
    const target=32
    await composer.evaluate(node=>{ const run=node.querySelector('span').firstChild; window.getSelection().setBaseAndExtent(run,3,run,6) })
    for (const width of [1280,960,959,820,819,768,640,639,390,480,640,820,1024]) {
      await max.setViewportSize({width,height:820})
      await max.waitForFunction(size=>getComputedStyle(document.body).fontSize===size+'px',size)
      assert.equal(await composer.evaluate(node=>getComputedStyle(node).fontSize),size+'px')
      const insets=await max.evaluate(()=>['.message-column','#chat-composer'].map(selector=>
        getComputedStyle(document.querySelector(selector)).paddingInlineStart))
      assert.equal(insets[0],insets[1],'Messages and input align at '+width)
      assert.equal(await composer.evaluate(node=>node===document.activeElement),true)
      assert.equal(await composer.textContent(),'Lokaler Entwurf')
      assert.deepEqual(await composer.evaluate(node=>[getSelection().anchorOffset,getSelection().focusOffset]),[3,6])
      for (const control of [send,menu]) {
        const rect=await control.boundingBox()
        assert.ok(rect.width===target && rect.height===target)
      }
    }
    await composer.fill('')
    assert.ok(await send.isDisabled())
    assert.equal(await face.evaluate(node=>getComputedStyle(node).backgroundImage),'none')
  })

  await step('The conversation filter and discussion editor keep focus through column changes',async()=>{
    const page=await max.context().newPage()
    try {
      for (const [path,label] of [['messages','Gespräche suchen'],['question/new','Hintergrund']]) {
        await page.goto(origin+'/os/'+path)
        const field=page.getByRole('textbox',{name:label,exact:true})
        await field.fill('Beispiel')
        const input=await field.elementHandle()
        const height=(await field.boundingBox()).height
        for (const width of [1024,820,640,390,820,1280]) {
          await page.setViewportSize({width,height:800})
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
          assert.ok(await input.evaluate(node=>node===document.activeElement),label+' focus at '+width)
          assert.equal(await field.evaluate(node=>node.value??node.textContent),'Beispiel')
          assert.equal((await field.boundingBox()).height,height)
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        }
        await field.fill('')
      }
    } finally { await page.close() }
  })

  await step('Member rows share the height of task rows, whatever their teams',async()=>{
    const page=await max.context().newPage()
    const heights=async selector=>{
      await page.locator(selector).first().waitFor()
      return page.locator(selector).evaluateAll(links=>links.map(link=>link.getBoundingClientRect().height))
    }
    try {
      await page.setViewportSize({width:1280,height:820})
      await page.goto(origin+'/os/tasks')
      const task=Math.min(...await heights('main a[href^="/os/task/"]'))
      await page.goto(origin+'/os/members')
      // Kim belongs to three teams, which used to wrap onto a second line.
      await page.getByRole('link',{name:/Kim Beispiel.*Offene Runde/}).filter({hasText:'Technik'}).filter({hasText:'Design & Engineering'}).waitFor()
      for (const [width,expected] of [[1280,task],[900,task],[390,48]]) {
        await page.setViewportSize({width,height:820})
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
        const members=await heights('main :has(> a[href^="/os/members/"]):has(> a[href*="/messages/"])')
        assert.ok(members.length>=3)
        assert.ok(members.every(height=>Math.abs(height-expected)<=1),width+': '+members)
      }
    } finally { await page.close() }
  })

  await step('A wide touch screen keeps native-sized inputs and honors a live palette change',async()=>{
    const context=await max.context().browser().newContext({
      hasTouch:true,viewport:{width:1180,height:820},storageState:await max.context().storageState()
    })
    try {
      const tablet=await context.newPage()
      await tablet.goto(origin+'/os/projects')
      const search=tablet.getByRole('textbox',{name:'Projekte suchen'})
      await search.waitFor()
      assert.equal(await search.evaluate(node=>getComputedStyle(node).fontSize),'16px')
      assert.ok((await search.boundingBox()).height>=44)
      const title=tablet.getByRole('link',{name:/MITTE OS.*Technik/}).getByText('MITTE OS',{exact:true})
      assert.equal(await title.evaluate(node=>getComputedStyle(node).fontWeight),'460')
      assert.equal(await title.evaluate(node=>getComputedStyle(node).fontSynthesisWeight),'none')
      const colors=await search.evaluate(node=>{
        document.documentElement.style.setProperty('--mitte-text','rgb(20, 40, 60)')
        return [getComputedStyle(node).color,getComputedStyle(document.body).color]
      })
      assert.deepEqual(colors,['rgb(20, 40, 60)','rgb(20, 40, 60)'])
      const trail=tablet.getByRole('navigation',{name:'Seitenpfad'})
      const start=await trail.getByRole('link',{name:'Start',exact:true}).boundingBox()
      assert.ok(start.width>=44 && start.height>=44,'The breadcrumb remains a touch target')
      await title.tap()
      await tablet.getByRole('heading',{name:'MITTE OS',level:1,exact:true}).waitFor()
      await tablet.setViewportSize({width:320,height:680})
      await tablet.getByRole('button',{name:'Menü öffnen'}).waitFor()
      assert.equal(await trail.locator('[aria-current=page]').innerText(),'MITTE OS')
      assert.ok(await trail.locator('[aria-current=page]').evaluate(node=>{
        const tail=node.parentElement
        return tail.clientWidth<=1 || node.scrollWidth<=node.clientWidth
      }),'A narrow path should not leave a stray title fragment')
      for (const name of ['Start','Projekte']) {
        const box=await trail.getByRole('link',{name,exact:true}).boundingBox()
        assert.ok(box.width>=44 && box.height>=44,name+' stays tappable in a narrow detail header')
      }
      assert.ok(await trail.evaluate(node=>node.scrollWidth<=node.clientWidth))
      await trail.getByRole('link',{name:'Projekte',exact:true}).tap()
      await search.waitFor()
      await tablet.setViewportSize({width:1180,height:820})
      const nav=tablet.getByRole('navigation',{name:'Hauptnavigation'})
      await nav.getByRole('link',{name:'Start',exact:true}).tap()
      const allTasks=tablet.getByRole('main').getByRole('link',{name:'Meine Aufgaben',exact:true})
      await allTasks.waitFor()
      for (const width of [1440,1180,900,819,760,633]) {
        await tablet.setViewportSize({width,height:632})
        for (const target of [nav.getByRole('link',{name:'Termine'}),nav.getByRole('link',{name:'Suche'}),
          tablet.getByRole('button',{name:'Posteingang',exact:true}),allTasks]) {
          const box=await target.boundingBox()
          assert.ok(box.width>=44 && box.height>=44,'Touch targets stay usable at '+width)
        }
      }
      await tablet.setViewportSize({width:402,height:874})
      const open=tablet.getByRole('button',{name:'Menü öffnen'})
      await open.waitFor()
      assert.equal(await tablet.getByRole('heading',{level:1}).evaluate(node=>getComputedStyle(node).fontSize),'30px')
      assert.ok((await allTasks.boundingBox()).height>=44)
      await open.tap()
      await nav.waitFor()
      assert.equal((await nav.boundingBox()).width,402)
      for (const name of ['Suche','Start','Nachrichten',/Einstellungen$/]) {
        const box=await nav.getByRole(name instanceof RegExp?'button':'link',{name,exact:true}).boundingBox()
        assert.ok(box.width>=44 && box.height>=44,name)
      }
      await tablet.keyboard.press('Escape')
      await nav.waitFor({state:'hidden'})
      await tablet.goto(origin+'/os/messages/member-Kim%20Beispiel')
      const composer=tablet.getByTestId('composer')
      const rooms=tablet.getByRole('navigation',{name:'Gespräche'})
      await composer.fill('Lokaler Entwurf')
      const send=await tablet.getByTestId('send').boundingBox()
      assert.ok(send.width>=44 && send.height>=44,'The primary send action stays tappable')
      const input=await composer.elementHandle()
      await input.evaluate(node=>{ const run=node.querySelector('span').firstChild; window.getSelection().setBaseAndExtent(run,3,run,6) })
      for (const width of [633,760,632,390,819,820,633,390]) {
        await tablet.setViewportSize({width,height:820})
        await rooms.waitFor({state:width>=633?'visible':'hidden'})
        if (width>=633) assert.ok(width-(await rooms.boundingBox()).width>=340)
        const state=await input.evaluate(node=>({
          focused:node===document.activeElement,
          text:node.textContent,
          selection:[getSelection().anchorOffset,getSelection().focusOffset],
          fits:document.documentElement.scrollWidth<=innerWidth
        }))
        assert.deepEqual(state,{focused:true,text:'Lokaler Entwurf',selection:[3,6],fits:true},'Touch resize at '+width)
      }
      await composer.fill('')
    } finally { await context.close() }
  })
}
