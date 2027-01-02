import assert from 'node:assert/strict'

// Called only against the isolated fixture server with its synthetic members and in-memory mailbox.
export async function runChatHistory({max,origin,step}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const url=origin+'/os/messages/member-Lea%20Beispiel'
  const log=max.getByRole('log',{name:'Nachrichtenverlauf'})
  const rows=log.locator('.message')
  let entries
  await step('A long web conversation retains its viewport with a bounded number of messages',async()=>{
    entries=await max.evaluate(async()=>{
      const changes=Array.from({length:75},(_,i)=>({bereich:'nachrichten',fassung:0,wert:{
        id:crypto.randomUUID(),von:'Max Beispiel',an:'Lea Beispiel',zeit:Date.now(),gelesen:[],
        inhalt:'Langer Verlauf '+i+' – Wir besprechen die Vorbereitung und die Aufgaben beim nächsten Treffen.'
      }}))
      const result=await fetch('/api/stand',{method:'PUT',headers:{'X-Mitte-Profil':'2','Content-Type':'application/json'},
        body:JSON.stringify({aenderungen:changes,bilder:[]})})
      if(!result.ok) throw new Error('Could not seed chat history: '+result.status)
      const snapshot=await (await fetch('/api/stand?abgleich=1')).json()
      return snapshot.daten.nachrichten.filter(row=>row.an==='Lea Beispiel' && row.von==='Max Beispiel')
    })
    await max.goto(url)
    await log.getByText(entries.at(-1).inhalt,{exact:true}).waitFor()
    assert.ok(await rows.count()<entries.length)
    assert.equal(await log.getByText(entries[0].inhalt,{exact:true}).count(),0)
    await log.evaluate(el=>{el.scrollTop=0})
    await log.getByText(entries[0].inhalt,{exact:true}).waitFor()
    assert.ok(await log.evaluate(el=>el.scrollTop>0),'scroll position kept after loading older messages')
    await log.evaluate(el=>{el.scrollTop=el.scrollHeight})
    await log.getByText(entries.at(-1).inhalt,{exact:true}).waitFor()
    assert.ok(await rows.count()<entries.length)
  })
  await step('Reflow keeps the same message in view and still follows the end of the chat',async()=>{
    await max.bringToFront()
    const original=max.viewportSize()
    const painted=()=>max.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    const resize=async width=>{
      await max.setViewportSize({...original,width})
      await painted()
    }
    const row=log.locator('[data-row]').nth(32)
    const position=()=>row.evaluate(node=>node.getBoundingClientRect().top-node.closest('[role=log]').getBoundingClientRect().top)
    try {
      await log.evaluate(el=>{el.scrollTop=el.scrollHeight})
      await painted()
      for (const width of [390,1280]) {
        await resize(width)
        assert.ok(await log.evaluate(el=>el.scrollHeight-el.scrollTop-el.clientHeight<2),'pinned at '+width)
      }
      await row.evaluate(node=>{
        const view=node.closest('[role=log]')
        view.scrollTop+=node.getBoundingClientRect().top-view.getBoundingClientRect().top-12
      })
      await painted()
      const top=await position()
      const height=(await row.boundingBox()).height
      for (const width of [1024,960,959,820,819,640,639,480,390,480,640,820,960,1280]) {
        await resize(width)
        if (width===390) assert.ok((await row.boundingBox()).height>height,'the message wrapped')
        assert.ok(Math.abs(await position()-top)<2,'same reading position at '+width)
      }
    } finally { await max.setViewportSize(original) }
  })
  await runChatTransitions({max,step})
  if (process.env.MITTE_EXPO_WEBKIT==='1') {
    const {webkit}=await import('playwright-core')
    const browser=await webkit.launch()
    try {
      const page=await browser.newPage({storageState:await max.context().storageState()})
      await page.goto(url)
      await page.getByRole('log').getByText(entries.at(-1).inhalt,{exact:true}).waitFor()
      for (const [width,height] of [[1424,716],[900,632]]) {
        await page.setViewportSize({width,height})
        await page.getByRole('navigation',{name:'Gespräche'}).waitFor()
        await runChatTransitions({max:page,step:(name,run)=>step('WebKit '+width+' · '+name,run)})
      }
      await step('WebKit · Every section opens and formatted text is sent',()=>runSections(page,url))
    } finally { await browser.close() }
  }
  await step('A linked message outside the initial window supports a keyboard menu and restores focus',async()=>{
    await max.goto(url+'?message='+entries[0].id)
    const target=log.locator('.linked-message')
    await target.getByText(entries[0].inhalt,{exact:true}).waitFor()
    const trigger=target.getByRole('button',{name:'Weitere Aktionen'})
    await max.bringToFront()
    await trigger.press('Enter')
    const copy=max.getByRole('menuitem',{name:'Text kopieren'})
    await copy.waitFor()
    await max.keyboard.press('Escape')
    await copy.waitFor({state:'detached'})
    await max.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Weitere Aktionen')
    await trigger.click()
    await copy.click()
    assert.equal(await max.evaluate(()=>navigator.clipboard.readText()),entries[0].inhalt)
  })
  await step('A quote leads to its original outside the visible messages, also a second time',async()=>{
    await max.goto(url)
    await max.evaluate(async original=>{
      const result=await fetch('/api/stand',{method:'PUT',headers:{'X-Mitte-Profil':'2','Content-Type':'application/json'},
        body:JSON.stringify({aenderungen:[{bereich:'nachrichten',fassung:0,wert:{id:crypto.randomUUID(),von:'Max Beispiel',
          an:'Lea Beispiel',zeit:Date.now(),gelesen:[],inhalt:'Antwort auf den Anfang',antwortAuf:original}}],bilder:[]})})
      if(!result.ok) throw new Error('Could not seed the reply: '+result.status)
    },entries[0].id)
    await max.reload()
    const answer=rows.filter({hasText:'Antwort auf den Anfang'})
    const quote=answer.getByRole('button',{name:entries[0].inhalt})
    const original=log.locator('.linked-message').getByText(entries[0].inhalt,{exact:true})
    const inView=()=>original.evaluate(node=>{
      const box=node.getBoundingClientRect(),view=node.closest('[role=log]').getBoundingClientRect()
      return box.top>=view.top && box.bottom<=view.bottom
    })
    for (const open of [()=>quote.click(),()=>quote.press('Enter')]) {
      await quote.waitFor()
      assert.equal(await log.getByText(entries[0].inhalt,{exact:true}).count(),1,'only the quote is rendered')
      await open()
      await original.waitFor()
      assert.ok(await inView(),'the original is visible')
      assert.ok(await original.evaluate(node=>document.activeElement===node.closest('[data-row]')),'focus follows')
      // Paging moves the window on until the newest messages are rendered again.
      while (!await quote.count()) {
        await log.evaluate(el=>{el.scrollTop=el.scrollHeight})
        await max.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      }
    }
  })
}

async function runSections(page,conversation) {
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  for (const [path,title] of Object.entries({home:/^Guten /,inbox:'Posteingang',events:'Termine',polls:'Abstimmungen',
    questions:'Diskussionen',tasks:'Aufgaben',library:'Dokumentation',members:'Mitglieder',projects:'Projekte',
    'account/notifications':'Benachrichtigungen',updates:'Neuigkeiten'})) {
    await page.goto(new URL('/os/'+path,conversation).href)
    await page.getByRole('heading',{name:title,level:1}).waitFor()
  }
  await page.goto(conversation)
  await page.getByTestId('composer').click()
  await page.keyboard.type('Gesendet mit ')
  await page.keyboard.press('Control+b')
  await page.keyboard.type('zwei Wörtern')
  await page.keyboard.press('Enter')
  const sent=page.getByRole('log').locator('.message').last()
  await sent.getByText('zwei Wörtern',{exact:true}).waitFor()
  assert.match(await sent.innerText(),/^Gesendet mit zwei Wörtern$/m)
  // The next message starts without the style of the previous one.
  await page.keyboard.type('Ohne Fett')
  assert.equal(await page.getByTestId('composer').locator('strong').count(),0)
  await page.keyboard.press('Enter')
  await sent.getByText('Ohne Fett',{exact:true}).waitFor()
  assert.deepEqual(errors,[])
}

// Also runnable with an authenticated Playwright WebKit page after seeding the same fixture.
// Observe the chat pane itself. A visible navigation rail alone can mask a blank frame.
export async function runChatTransitions({max,step}) {
  await step('Room changes keep the conversation pane visible and the outer page still',async()=>{
    await max.bringToFront()
    const rooms=max.getByRole('navigation',{name:'Gespräche'})
    const monitor=await rooms.evaluateHandle(rail=>{
      const sample={frames:0,missing:0,moved:0,stopped:false}
      const top=rail.getBoundingClientRect().top
      function measure() {
        if(sample.stopped)return
        const log=document.querySelector('[role="log"]')
        const input=document.querySelector('[data-testid="composer"]')
        if(!rail.isConnected || !log?.clientHeight || !input?.clientHeight ||
          !log.querySelector('.message') || !rail.querySelector('[aria-current="page"]'))sample.missing++
        if(Math.abs(rail.getBoundingClientRect().top-top)>1 || window.scrollY!==0)sample.moved++
        sample.frames++
        requestAnimationFrame(measure)
      }
      measure()
      return sample
    })
    try {
      for(const name of ['Kim','Lea','Kim','Lea']) {
        await rooms.locator('a[href*="member-'+name+'"]').click()
        await max.getByRole('textbox',{name:'Nachricht an '+name+' Beispiel'}).waitFor()
      }
      const result=await monitor.evaluate(sample=>({...sample}))
      assert.ok(result.frames>1)
      assert.equal(result.missing,0,'empty history, selection or composer during a room change')
      assert.equal(result.moved,0,'scrolling was confined to the conversation')
    } finally {
      await monitor.evaluate(sample=>{sample.stopped=true})
      await monitor.dispose()
    }
  })
}
