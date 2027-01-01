import assert from 'node:assert/strict'

// Both profiles and browser sessions below come from the isolated fixture server.
export async function runDensity({max,origin,step}) {
  await step('Resizing keeps the focused input and adapts typography, targets and CSS menus',async()=>{
    await max.goto(origin+'/os/messages/member-Kim%20Beispiel')
    const composer=max.getByTestId('composer')
    const send=max.getByTestId('send')
    const menu=max.getByRole('button',{name:'Weitere Aktionen'}).first()
    await menu.waitFor()
    await composer.fill('Lokaler Entwurf')
    await max.keyboard.press('Control+k')
    const field=max.getByRole('textbox',{name:'Arbeitsbereich durchsuchen'})
    await field.fill('MIT-0')
    await max.keyboard.press('Escape')
    await field.waitFor({state:'hidden'})
    await composer.and(max.locator(':focus')).waitFor()
    for (const [width,size,target] of [[1280,14,32],[390,16,44],[1024,14,32]]) {
      await max.setViewportSize({width,height:820})
      await max.waitForFunction(size=>getComputedStyle(document.body).fontSize===size+'px',size)
      assert.equal(await composer.evaluate(node=>getComputedStyle(node).fontSize),size+'px')
      assert.equal(await composer.evaluate(node=>node===document.activeElement),true)
      assert.equal(await composer.inputValue(),'Lokaler Entwurf')
      for (const control of [send,menu]) {
        const rect=await control.boundingBox()
        assert.ok(rect.width>=target && rect.height>=target)
      }
    }
    await composer.fill('')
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
      const nav=tablet.getByRole('navigation',{name:'Hauptnavigation'})
      await nav.getByRole('link',{name:'Start',exact:true}).tap()
      const allTasks=tablet.getByRole('main').getByRole('link',{name:/^Alle (Aufgaben|\d+ ansehen)$/})
      await allTasks.waitFor()
      for (const width of [1180,900]) {
        await tablet.setViewportSize({width,height:632})
        for (const target of [nav.getByRole('link',{name:'Termine'}),nav.getByRole('link',{name:'Suche'}),
          tablet.getByRole('button',{name:'Posteingang',exact:true}),allTasks]) {
          const box=await target.boundingBox()
          assert.ok(box.width>=44 && box.height>=44,'Touch targets stay usable at '+width)
        }
      }
    } finally { await context.close() }
  })
}
