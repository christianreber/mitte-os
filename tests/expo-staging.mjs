import assert from 'node:assert/strict'
import { greeting } from './expo-home.mjs'

export async function runStaging({kim,origin,step}) {
  await step('Staging says on every width that it works with real data',async()=>{
    const page=await kim.context().newPage()
    const mark=page.getByText(/^Staging/)
    try {
      await page.goto(origin+'/os/home')
      await greeting(page,'Kim').waitFor()
      assert.equal(await mark.count(),0)
      await page.route('**/api/stand*',async route=>{
        const response=await route.fetch()
        if (response.status()!==200) return route.fulfill({response})
        const state=await response.json()
        if (state.profil) state.profil.testbetrieb=true
        return route.fulfill({response,json:state})
      })
      await page.reload()
      await greeting(page,'Kim').waitFor()
      for (const [width,text] of [[1280,'Staging · Echte Daten'],[390,'Staging']]) {
        await page.setViewportSize({width,height:820})
        await page.getByText(text,{exact:true}).waitFor()
        assert.equal(await mark.getAttribute('aria-label'),'Staging · Echte Daten')
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        if (process.env.MITTE_EXPO_SHOTS) await page.screenshot({path:process.env.MITTE_EXPO_SHOTS+'/staging-'+width+'.png'})
      }
    } finally { await page.close() }
  })
}
