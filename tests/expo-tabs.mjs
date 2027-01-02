import assert from 'node:assert/strict'

export async function runTabs({kim,origin,step}) {
  await step('Keyboard navigation previews filter tabs without changing the route, and selected rows retain AA contrast',async()=>{
    const page=await kim.context().browser().newPage({storageState:await kim.context().storageState()})
    try {
      await page.goto(origin+'/os/questions')
      const list=page.getByRole('tablist',{name:'Diskussionen filtern'})
      const first=list.getByRole('tab',{name:'Offene Fragen'})
      const last=list.getByRole('tab',{name:'Vorstellungen'})
      await first.focus()
      assert.equal(await list.locator('[tabindex="0"]').count(),1)
      for (const [key,expected] of [['ArrowLeft',last],['ArrowRight',first],['End',last],['Home',first]]) {
        await page.keyboard.press(key)
        assert.ok(await expected.evaluate(node=>document.activeElement===node))
      }
      await page.keyboard.press('End')
      assert.equal(page.url(),origin+'/os/questions')
      await page.keyboard.press('Space')
      await page.waitForURL(origin+'/os/questions/introductions')
      await last.and(page.locator('[aria-selected=true]')).waitFor()
      await last.focus()
      await page.keyboard.press('Home')
      await page.keyboard.press('Enter')
      await page.waitForURL(origin+'/os/questions')
      const contrast=await page.evaluate(()=>{
        const row=document.querySelector('[aria-label="Hauptnavigation"] [aria-current=page]')
        const color=getComputedStyle(document.documentElement).getPropertyValue('--mitte-textMuted').trim()
        const text=color.slice(1).match(/../g).map(pair=>parseInt(pair,16))
        const background=getComputedStyle(row).backgroundColor.match(/\d+/g).map(Number)
        const luminance=rgb=>rgb.reduce((sum,c,i)=>sum+[0.2126,0.7152,0.0722][i]*
          (c<=10?c/3294.6:((c/255+0.055)/1.055)**2.4),0.05)
        return luminance(background)/luminance(text)
      })
      assert.ok(contrast>=4.5,'Muted text on selected rows: '+contrast)
    } finally { await page.close() }
  })
}
