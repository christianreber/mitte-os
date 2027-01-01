import assert from 'node:assert/strict'

// runWorkspace created this ticket as Kim and posted a reply as Max.
export async function runFeed({kim,origin,step,shot}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  await step('Confirmed activity survives a reload, clears the badge and opens without another receipt',async()=>{
    const writes=[]
    const collect=request=>{
      if (request.url()!==origin+'/api/persoenlich' || request.method()!=='PUT') return
      const change=request.postDataJSON()
      if (change.art==='post') writes.push(change.nummern)
    }
    kim.on('request',collect)
    try {
      await kim.goto(origin+'/os/inbox')
      await kim.getByRole('button',{name:/^Ungelesen .*Synthetisches Ticket/}).waitFor()
      await kim.getByRole('button',{name:'Alle als gelesen markieren'}).click()
      await kim.getByRole('button',{name:/^Gelesen .*Synthetisches Ticket/}).waitFor()
      assert.equal(await kim.getByRole('button',{name:/als gelesen markieren/i}).count(),0)
      await kim.reload()
      await kim.getByRole('button',{name:/^Gelesen .*Synthetisches Ticket/}).waitFor()
      await kim.goto(origin+'/os/home')
      const bell=kim.getByRole('button',{name:'Posteingang',exact:true})
      assert.doesNotMatch(await bell.innerText(),/\d/)
      await bell.click()
      const panel=kim.getByRole('dialog',{name:'Posteingang'})
      const row=panel.getByRole('button',{name:/^Gelesen .*Synthetisches Ticket/})
      await row.waitFor()
      assert.equal(await panel.getByRole('button',{name:/als gelesen markieren/i}).count(),0)
      const viewport=kim.viewportSize()
      for (const [label,width,height] of [['desktop',1424,810],['duo',900,632],['phone',402,874]]) {
        await kim.setViewportSize({width,height})
        await kim.waitForFunction(width=>window.innerWidth===width,width)
        await row.scrollIntoViewIfNeeded()
        const box=await row.boundingBox()
        assert.ok(box.x>=0 && box.x+box.width<=width && box.y+box.height<=height)
        await shot(kim,'inbox-history-'+label)
      }
      await kim.setViewportSize(viewport)
      await row.click()
      await kim.getByRole('heading',{name:'Synthetisches Ticket',exact:true}).waitFor()
      assert.equal(writes.length,1)
      assert.ok(writes[0].length>0)
    } finally { kim.off('request',collect) }
  })
}
