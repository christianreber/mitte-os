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
    assert.deepEqual(sectionFont,[true,'Geist','615','none'])
    for (const [label,width,height,sidebar,inset,size,taskCount] of [
      ['desktop',1440,900,255,186.5,32,3],
      ['laptop',1424,716,255,178.5,32,3],
      ['duo',900,632,250,36,28,2],
      ['phone',402,874,0,20,30,2]
    ]) {
      await kim.setViewportSize({width,height})
      await kim.waitForFunction(expected=>{
        const title=document.querySelector('[role=main] [aria-level="1"]')
        return title && Math.abs(parseFloat(getComputedStyle(title).fontSize)-expected)<0.6
      },size)
      if (sidebar) {
        await checkToolbar()
        assert.equal((await navigation.boundingBox()).width,sidebar)
        assert.equal(await link('Start').getAttribute('aria-current'),'page')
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
        assert.ok((await sectionLink.boundingBox()).height>=(sidebar?32:44))
      }
      const taskRows=main.locator('a[href*="/task/"]')
      assert.equal(await taskRows.count(),taskCount)
      assert.equal(await main.getByText(/^MIT-\d+$/).count(),sidebar?taskCount:0)
      await button('Posteingang').waitFor()
      assert.ok(Math.abs(heading.x-sidebar-inset)<2,label+' greeting alignment')
      assert.ok(Math.abs(heading.x-section.x)<2,label+' section alignment')
      assert.ok(heading.y<meeting.y && meeting.y<section.y,label+' event comes before tasks')
      assert.ok(await fits(),label+' horizontal overflow')
      if (label==='laptop') {
        const start=await link('Start').boundingBox()
        const next=await link('Termine').boundingBox()
        assert.ok(start.y<100 && start.height>=32 && next.y-start.y<=35,'Compact navigation below the brand and search')
        const task=await taskRows.first().boundingBox()
        assert.ok(task.height>=40 && task.height<=44,'Compact single-line task')
        const topic=main.getByText('Was brauchen wir für unser nächstes Treffen?',{exact:true})
        const type=await topic.evaluate(node=>{
          const style=getComputedStyle(node)
          return [style.fontSize,style.fontWeight,style.fontSynthesisWeight]
        })
        assert.deepEqual(type,['14px','460','none'])
        const vote=await main.getByText('Abstimmen',{exact:true}).boundingBox()
        assert.ok(vote.y+vote.height<=height,'The poll follows the discussions within the first viewport')
      }
      if (!sidebar) assert.ok((await taskRows.first().boundingBox()).height>=44,'Phone task touch target')
      await shot(kim,'home-'+label)
    }
  })

  await step('The phone menu expands both groups and closes on Escape or a fold',async()=>{
    await button('Menü öffnen').click()
    await button('Menü schließen').waitFor()
    assert.equal((await navigation.boundingBox()).width,402)
    await checkToolbar()
    for (const name of ['Start','Termine','Abstimmungen','Diskussionen','Aufgaben','Dokumentation','Mitglieder','Nachrichten','Suche']) {
      assert.ok((await link(name).boundingBox()).height>=44,name+' phone touch target')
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
    await button('Seitenleiste ausblenden').waitFor()
    await kim.setViewportSize({width:402,height:874})
    await button('Menü öffnen').waitFor()
    assert.equal(await navigation.isVisible(),false)
    await title.waitFor()
    await kim.setViewportSize(original)
    await link('Start').waitFor()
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
