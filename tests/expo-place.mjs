import assert from 'node:assert/strict'

// Back keeps the reading position on pages that are not lists. Lists are covered in expo-performance.mjs.
export async function runPlace({kim,origin,step,discussion}) {
  const original=kim.viewportSize()
  const view=()=>kim.evaluateHandle(()=>[...document.querySelectorAll('[role=main] *')]
    .find(node=>/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight>node.clientHeight+80))
  const top=async()=>(await view()).evaluate(node=>node.scrollTop)
  const toEnd=async()=>(await view()).evaluate(node=>{ node.scrollTop=node.scrollHeight;return node.scrollTop })
  const settled=()=>kim.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,100)))))
  const question=()=>kim.getByRole('heading',{name:'Was brauchen wir für unser nächstes Treffen?',level:1})
  const start=()=>kim.getByRole('heading',{name:'Meine Aufgaben'})
  const sidebar=kim.getByRole('navigation',{name:'Hauptnavigation'})
  try {
    await kim.setViewportSize({width:1280,height:420})
    await step('Back returns to the same place on the start page, the menu opens it at the top',async()=>{
      await kim.goto(origin+'/os/home')
      await start().waitFor()
      const before=await toEnd()
      assert.ok(before>80)
      await sidebar.getByRole('link',{name:'Aufgaben',exact:true}).click()
      await kim.getByRole('heading',{name:'Aufgaben',level:1}).waitFor()
      await kim.goBack()
      await start().waitFor()
      await settled()
      assert.ok(Math.abs(await top()-before)<2)
      await sidebar.getByRole('link',{name:'Aufgaben',exact:true}).click()
      await kim.getByRole('heading',{name:'Aufgaben',level:1}).waitFor()
      await sidebar.getByRole('link',{name:'Start',exact:true}).click()
      await start().waitFor()
      await settled()
      assert.equal(await top(),0)
    })
    await step('Back returns to the same place in a discussion, even after following a link to a comment',async()=>{
      for (const query of ['','?comment=1']) {
        await kim.goto(origin+'/os/question/'+discussion+query)
        await question().waitFor()
        await settled()
        const before=await toEnd()
        assert.ok(before>80)
        await kim.getByRole('navigation',{name:'Seitenpfad'}).getByRole('link',{name:'Diskussionen',exact:true}).click()
        await kim.getByRole('heading',{name:'Diskussionen',level:1}).waitFor()
        await kim.goBack()
        await question().waitFor()
        await settled()
        assert.ok(Math.abs(await top()-before)<2,'Place lost with "'+query+'"')
      }
    })
  } finally { await kim.setViewportSize(original) }
}
