import assert from 'node:assert/strict'
import { greeting } from './expo-home.mjs'

export async function runSkip({kim,origin,step}) {
  await step('The first Tab skips navigation without adding a history entry',async()=>{
    const page=await kim.context().newPage()
    try {
      const skip=page.getByRole('link',{name:'Zum Inhalt springen'})
      const focused=node=>node===document.activeElement
      for (const width of [1280,768,390]) {
        await page.setViewportSize({width,height:820})
        await page.goto(origin+'/os/home')
        const title=greeting(page,'Kim')
        await title.waitFor()
        const previous=await page.evaluate(()=>[location.href,history.length])
        assert.ok(await skip.evaluate(node=>node.getBoundingClientRect().bottom<=0))
        await page.keyboard.press('Tab')
        assert.ok(await skip.evaluate(focused))
        assert.ok(await skip.evaluate(node=>node.getBoundingClientRect().top>=0))
        await page.keyboard.press('Enter')
        assert.ok(await title.evaluate(focused))
        assert.deepEqual(await page.evaluate(()=>[location.href,history.length]),previous)
        await page.keyboard.press('Tab')
        assert.ok(await page.getByRole('main').evaluate(node=>node.contains(document.activeElement)))
      }
    } finally { await page.close() }
  })
}
