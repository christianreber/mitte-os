import assert from 'node:assert/strict'
import sharp from 'sharp'

// A new reply or comment must come to rest above the composer. Uses only synthetic entries of the fixture service.
export async function runSentComment({kim,max,origin,step,shot}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const endpoint=origin+'/api/stand'
  const line='Wir besprechen die Vorbereitung und die Aufgaben beim nächsten Treffen. '
  const page=await kim.context().newPage()
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const article=text=>page.getByRole('article').filter({hasText:text})
  const button=name=>page.getByRole('button',{name,exact:true})
  const field=name=>page.getByRole('textbox',{name,exact:true})
  // The page scrolls inside a container above the composer, not in the window.
  const scroller=async()=>page.getByRole('article').first().evaluateHandle(el=>{
    while(el && getComputedStyle(el).overflowY!=='auto') el=el.parentElement
    return el
  })
  const visible=async(text,view)=>page.waitForFunction(({node,view})=>{
    const box=node.getBoundingClientRect(),frame=view.getBoundingClientRect()
    return box.bottom<=frame.bottom+1 && view.scrollHeight-view.scrollTop-view.clientHeight<2
  },{node:await article(text).elementHandle(),view},{timeout:5000})
  const painted=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,50)))))
  const create=(section,value)=>kim.evaluate(async({section,value})=>{
    const id=crypto.randomUUID()
    const result=await fetch('/api/stand',{method:'PUT',headers:{'X-Mitte-Profil':'1','Content-Type':'application/json'},
      body:JSON.stringify({aenderungen:[{bereich:section,fassung:0,wert:{...value,id}}],bilder:[]})})
    if(!result.ok) throw new Error('Could not seed '+section+': '+result.status)
    return id
  },{section,value})
  async function hold() {
    const {promise,resolve}=Promise.withResolvers()
    const delayed=async route=>{ if(route.request().method()==='PUT') await promise; await route.continue() }
    await page.route(endpoint,delayed)
    return async()=>{
      const saved=page.waitForResponse(response=>response.url()===endpoint && response.request().method()==='PUT')
      resolve()
      assert.ok((await saved).ok())
      await page.unroute(endpoint,delayed)
    }
  }
  try {
    const now=Date.now()
    const discussion=await create('fragen',{titel:'Lange Diskussion zum Testen',person:'Kim Beispiel',zeit:now,projekt:'',
      grund:line.repeat(5),verlauf:[],entwurf:'',beitraege:[]})
    await page.goto(origin+'/os/question/'+discussion)
    const reply=field('Antwort schreiben')
    await step('A sent reply moves above the composer at once and stays there after delivery',async()=>{
      for(const [width,height] of [[1280,820],[390,844]]) {
        await page.setViewportSize({width,height})
        for(let i=1;i<=5;i++) {
          const text='Beitrag '+i+' bei '+width
          await reply.fill(text+'. '+line.repeat(4))
          const deliver=await hold()
          await page.keyboard.press('Control+Enter')
          await article(text).waitFor()
          const view=await scroller()
          await visible(text,view)
          await deliver()
          await button('Antwort senden').and(page.locator(':not([aria-busy=true])')).waitFor()
          await painted()
          await visible(text,view)
          assert.ok(await reply.evaluate(node=>document.activeElement===node),'Writing can continue')
        }
        const view=await scroller()
        await view.evaluate(node=>{node.scrollTop=0})
        await reply.fill('Von ganz oben bei '+width)
        await button('Antwort senden').click()
        await article('Von ganz oben bei '+width).waitFor()
        await visible('Von ganz oben bei '+width,view)
        await shot(page,'sent-reply-'+width)
      }
      await page.setViewportSize({width:1280,height:820})
    })
    await step('A photo that loads after delivery stays above the composer',async()=>{
      const photo={name:'Hochformat.png',mimeType:'image/png',
        buffer:await sharp({create:{width:300,height:480,channels:3,background:'#c86'}}).png().toBuffer()}
      await reply.fill('Mit Foto')
      await button('Hinzufügen').click()
      const choose=page.waitForEvent('filechooser')
      await page.getByRole('menuitem',{name:'Datei anhängen'}).click()
      await (await choose).setFiles(photo)
      await reply.getByRole('img',{name:photo.name}).waitFor()
      await button('Antwort senden').click()
      const image=article('Mit Foto').getByRole('img',{name:photo.name})
      await image.waitFor()
      await page.waitForFunction(node=>node.naturalHeight===480 && node.clientHeight>node.clientWidth,await image.elementHandle())
      await visible('Mit Foto',await scroller())
      await shot(page,'sent-photo')
    })
    await step('The page stays in place when the reader moves on or someone else replies',async()=>{
      const view=await scroller()
      const top=()=>view.evaluate(node=>node.scrollTop)
      await reply.fill('Beim Senden hochgescrollt')
      const deliver=await hold()
      await page.keyboard.press('Control+Enter')
      await article('Beim Senden hochgescrollt').waitFor()
      await visible('Beim Senden hochgescrollt',view)
      await view.evaluate(node=>{node.scrollTop=100})
      await deliver()
      await painted()
      assert.equal(await top(),100,'Delivery does not pull the reader back')
      await max.goto(origin+'/os/question/'+discussion)
      await max.getByRole('textbox',{name:'Antwort schreiben',exact:true}).fill('Antwort von Max im Hintergrund')
      await max.keyboard.press('Control+Enter')
      await article('Antwort von Max im Hintergrund').waitFor()
      await painted()
      assert.equal(await top(),100,'A reply from someone else does not move the page')
    })
    await step('A failed reply returns to the composer and a comment on a task behaves like a reply',async()=>{
      const fail=route=>route.request().method()==='PUT'?route.abort():route.continue()
      await page.route(endpoint,fail)
      await reply.fill('Ohne Verbindung')
      await page.keyboard.press('Control+Enter')
      await article('Ohne Verbindung').waitFor({state:'detached'})
      await page.getByText(/^Keine Bestätigung erhalten/).waitFor()
      assert.equal(await reply.textContent(),'Ohne Verbindung')
      await page.unroute(endpoint,fail)
      await page.keyboard.press('Control+Enter')
      await article('Ohne Verbindung').waitFor()
      await visible('Ohne Verbindung',await scroller())
      const task=await create('aufgaben',{titel:'Lange Aufgabe zum Testen',inhalt:(line.repeat(5)+'\n\n').repeat(8),projekt:'',person:'',
        erstelltVon:'Kim Beispiel',status:'offen',prioritaet:'normal',fertig:false,nummer:1,release:'',kommentare:[]})
      await page.goto(origin+'/os/task/'+task)
      await field('Kommentar schreiben').fill('Ein neuer Kommentar')
      await button('Kommentar senden').click()
      await article('Ein neuer Kommentar').waitFor()
      await visible('Ein neuer Kommentar',await scroller())
      assert.deepEqual(errors,[])
    })
  } finally { await page.close() }
}
