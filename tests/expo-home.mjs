import assert from 'node:assert/strict'

// Local time and line wrapping can change the greeting without changing the signed-in member.
export function greeting(page,firstName) {
  const name=new RegExp('^Guten (Morgen|Tag|Abend),\\s+'+firstName+'\\.$')
  return page.getByRole('heading',{level:1,name})
}

export async function runHome({kim,step,shot}) {
  const original=kim.viewportSize()
  const navigation=kim.getByRole('navigation',{name:'Hauptnavigation'})
  const link=name=>navigation.getByRole('link',{name,exact:true})
  const button=name=>kim.getByRole('button',{name,exact:true})
  const title=greeting(kim,'Kim')
  const tasks=kim.getByRole('heading',{name:'Meine Aufgaben',level:2})
  const event=kim.getByRole('link',{name:/Treffen vor Ort|Videoraum ausprobieren/})
  const fits=()=>kim.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)
  async function checkToolbar() {
    const search=link('Suche')
    assert.ok((await search.boundingBox()).width<=44,'Search stays an icon beside the wordmark')
    const site=link('MITTE-Website')
    assert.equal(await site.evaluate(node=>node.href),new URL('/#anfang',kim.url()).href)
  }

  await step('Home fits each reference size with one workspace and an adaptive menu',async()=>{
    await event.waitFor()
    await kim.getByRole('heading',{name:'Diskussionen',level:2}).waitFor()
    await kim.getByRole('heading',{name:/^Offene Abstimmung/,level:2}).waitFor()
    assert.match(await title.evaluate(node=>getComputedStyle(node).fontFamily),/^Georgia/)
    const sectionFont=await tasks.evaluate(async node=>{
      await document.fonts.ready
      const style=getComputedStyle(node)
      const loaded=[...document.fonts].some(face=>face.family==='Geist' && face.status==='loaded')
      return [loaded,style.fontFamily.split(',')[0],style.fontWeight,style.fontSynthesisWeight]
    })
    assert.deepEqual(sectionFont,[true,'Geist','525','none'])
    const topic=kim.getByRole('main').getByText('Was brauchen wir für unser nächstes Treffen?',{exact:true})
    const row=topic.locator('xpath=ancestor::a[1]')
    const typeOf=locator=>locator.evaluate(node=>{
      const style=getComputedStyle(node)
      return [style.fontSize,style.fontWeight,style.fontSynthesisWeight]
    })
    for (const [width,height] of [
      [1920,1080],[1440,900],[1424,716],[1280,800],[1200,800],[1199,800],[1100,800],[1024,768],
      [960,720],[959,720],[820,720],[819,720],[768,720],[640,720],[639,720],[480,720],[390,844]
    ]) {
      const label=width+'x'+height
      const sidebar=width>=960?224:width>=640?60:0
      const inset=Math.max(sidebar?20:16,(width-sidebar-780)/2)
      await kim.setViewportSize({width,height})
      await kim.waitForFunction(expected=>{
        const nav=document.querySelector('[aria-label="Hauptnavigation"][role=navigation]')
        return (nav?.getBoundingClientRect().width??0)===expected
      },sidebar)
      assert.equal((await typeOf(title))[0],'28px',label)
      assert.deepEqual(await typeOf(tasks),['16px','525','none'],label)
      assert.deepEqual(await typeOf(topic),['14px','460','none'],label)
      assert.equal(await row.evaluate(node=>getComputedStyle(node).minHeight),'52px',label)
      assert.equal(await row.evaluate(node=>node.firstElementChild.getBoundingClientRect().width),26,label)
      if (sidebar) {
        await checkToolbar()
        assert.equal((await navigation.boundingBox()).width,sidebar)
        assert.equal(await link('Start').getAttribute('aria-current'),'page')
        assert.equal((await link('Start').locator('svg').boundingBox()).width,16,label)
        assert.equal((await link('Start').boundingBox()).height,32,label)
        for (const name of ['Alle Projekte','Alle Teams','Nachrichten']) assert.ok(await link(name).isVisible(),name)
        assert.ok(await navigation.getByRole('button',{name:/Einstellungen$/}).isVisible())
        if (width===768) {
          const start=link('Start')
          // A pseudo-element can be present but hidden behind the content pane.
          const box=await start.boundingBox()
          const hint=()=>kim.screenshot({clip:{x:sidebar+10,y:Math.floor(box.y+8),width:28,height:16}})
          await kim.mouse.move(160,20)
          const background=await hint()
          await start.hover()
          assert.match(await start.evaluate(node=>getComputedStyle(node,'::after').content),/Start/)
          assert.ok(!background.equals(await hint()),'The hint is painted over the main pane')
          await kim.mouse.move(160,20)
        }
      } else {
        await button('Menü öffnen').waitFor()
        assert.equal(await navigation.isVisible(),false)
      }
      const heading=await title.boundingBox()
      const section=await tasks.boundingBox()
      const meeting=await event.boundingBox()
      const main=kim.getByRole('main')
      assert.equal(await main.getByText(/^Alle (Aufgaben|(?:\d+ )?ansehen)$/).count(),0)
      for (const [name,path] of [['Meine Aufgaben','tasks/mine'],['Diskussionen','questions'],['Offene Abstimmung','polls']]) {
        const sectionLink=main.getByRole('link',{name,exact:true})
        assert.equal(await sectionLink.evaluate(node=>new URL(node.href).pathname),'/os/'+path)
        assert.ok((await sectionLink.boundingBox()).height>=32)
      }
      const taskRows=main.locator('a[href*="/task/"]')
      assert.equal(await taskRows.count(),3)
      assert.equal(await main.getByText(/^MIT-\d+$/).count(),3)
      await button('Posteingang').waitFor()
      assert.ok(Math.abs(heading.x-sidebar-inset)<2,label+' greeting alignment')
      assert.ok(Math.abs(heading.x-section.x)<2,label+' section alignment')
      assert.ok(heading.y<meeting.y && meeting.y<section.y,label+' event comes before tasks')
      assert.ok(await fits(),label+' horizontal overflow')
      assert.equal(await taskRows.first().evaluate(node=>getComputedStyle(node).minHeight),'40px',label)
      assert.equal((await button('Posteingang').boundingBox()).height,32,label)
      if (width===1424) {
        const start=await link('Start').boundingBox()
        const next=await link('Termine').boundingBox()
        assert.ok(start.y<100 && start.height>=32 && next.y-start.y<=35,'Compact navigation below the brand and search')
        const task=await taskRows.first().boundingBox()
        assert.ok(task.height>=40 && task.height<=44,'Compact single-line task')
        const vote=await main.getByText('Abstimmen',{exact:true}).boundingBox()
        assert.ok(vote.y+vote.height<=height,'The poll follows the discussions within the first viewport')
      }
      if ([1440,1024,820,640,390].includes(width)) await shot(kim,'home-'+label)
    }
  })

  await step('The desktop drawer expands both groups and switches back to a rail or a full sidebar',async()=>{
    await button('Menü öffnen').click()
    await button('Menü schließen').waitFor()
    assert.equal((await navigation.boundingBox()).width,224)
    await checkToolbar()
    for (const name of ['Start','Termine','Abstimmungen','Diskussionen','Aufgaben','Dokumentation','Mitglieder','Nachrichten','Suche']) {
      assert.ok((await link(name).boundingBox()).height>=32,name+' desktop target')
    }
    for (const [group,entry] of [['Projekte','MITTE OS'],['Teams','Technik']]) {
      const toggle=navigation.getByRole('button',{name:group,exact:true})
      await toggle.click()
      await link(entry).waitFor()
      assert.equal(await toggle.getAttribute('aria-expanded'),'true')
      if (group==='Projekte') await shot(kim,'home-menu')
      await toggle.click()
      await link(entry).waitFor({state:'hidden'})
    }
    assert.ok(await fits())
    await kim.keyboard.press('Escape')
    await navigation.waitFor({state:'hidden'})
    await button('Menü öffnen').click()
    await button('Menü schließen').waitFor()
    await kim.setViewportSize({width:900,height:632})
    await button('Seitenleiste ausklappen').waitFor()
    await button('Seitenleiste ausklappen').click()
    await button('Seitenleiste einklappen').click()
    await kim.setViewportSize(original)
    await button('Seitenleiste einklappen').click()
    await button('Seitenleiste ausklappen').waitFor()
    assert.equal((await navigation.boundingBox()).width,60)
    await kim.reload()
    await button('Seitenleiste ausklappen').click()
    assert.equal((await navigation.boundingBox()).width,224)
    await kim.setViewportSize({width:402,height:874})
    await button('Menü öffnen').waitFor()
    assert.equal(await navigation.isVisible(),false)
    await title.waitFor()
    await kim.setViewportSize(original)
    await link('Start').waitFor()
  })
  await step('Primary actions match the Home vote link and respect reduced motion',async()=>{
    const appearance=control=>control.locator('[data-primary]').evaluate(node=>{
      const face=getComputedStyle(node)
      const text=getComputedStyle(node.lastElementChild)
      return [face.backgroundImage,face.height,face.paddingInlineStart,face.borderRadius,
        text.fontFamily,text.fontWeight,text.fontSize,text.letterSpacing,face.transition]
    })
    const vote=kim.getByRole('link',{name:/Abstimmen/})
    const reference=await appearance(vote)
    assert.match(reference[0],/^linear-gradient/)
    assert.equal(reference[1],'32px')
    assert.equal(await vote.getByRole('button').count(),0)
    const page=await kim.context().newPage()
    try {
      await page.goto(new URL('/os/tasks/all',kim.url()).href)
      const create=page.getByRole('button',{name:'Neue Aufgabe',exact:true})
      const face=create.locator('[data-primary]')
      assert.deepEqual(await appearance(create),reference)
      await create.hover()
      assert.equal(await face.evaluate(async node=>{
        await Promise.all(node.getAnimations().map(animation=>animation.finished))
        return getComputedStyle(node).opacity
      }),'0.8')
      assert.equal(await face.evaluate(node=>getComputedStyle(node).transitionDuration),'0.16s')
      await page.emulateMedia({reducedMotion:'reduce'})
      await page.mouse.move(1,1)
      assert.deepEqual(await face.evaluate(node=>{
        const style=getComputedStyle(node)
        return [style.transitionDuration,style.opacity]
      }),['0s','1'])
    } finally { await page.close() }
  })

  await step('The wordmark opens the current public site even with an active session',async()=>{
    const page=await kim.context().newPage()
    try {
      await page.goto(kim.url())
      await page.getByRole('link',{name:'MITTE-Website',exact:true}).click()
      await page.waitForURL(new URL('/#anfang',kim.url()).href)
      await page.locator('header a[href="/os/"]').first().waitFor({state:'attached'})
    } finally { await page.close() }
  })
}
