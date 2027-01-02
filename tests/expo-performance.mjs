import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'

async function checkHistory(page,section) {
  const list=page.url()
  const [detail,tab,next]=section==='fragen'?['question','Abgeschlossen','/os/closed']:['task','Meine Aufgaben','/os/tasks/mine']
  const index=section==='fragen'?37:166
  const path='/os/'+detail+'/row-'+index
  const link=page.locator('a[href="'+path+'"]')
  // Reach a row outside the initial render window, then fold while its detail is open.
  const viewport=page.viewportSize()
  const view=await page.locator('[data-row]').first().evaluateHandle(el=>{
    while(el && getComputedStyle(el).overflowY!=='auto')el=el.parentElement
    return el
  })
  await page.waitForFunction(({view,path})=>{
    const row=document.querySelector('a[href="'+path+'"]')
    if(!row) {view.scrollTop=view.scrollHeight;return false}
    view.scrollTop+=row.getBoundingClientRect().top-215
    return Math.abs(row.getBoundingClientRect().top-215)<1
  },{view,path})
  const position=await link.evaluate(el=>el.getBoundingClientRect().top)
  await link.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('heading',{name:'Testzeile '+index,level:1}).waitFor()
  if(index>64)await page.setViewportSize({width:390,height:800})
  await page.goBack()
  await page.waitForURL(list)
  await link.waitFor()
  await page.waitForFunction(({path,position})=>document.activeElement?.pathname===path &&
    Math.abs(document.activeElement.getBoundingClientRect().top-position)<2,{path,position})
  if(index>64)await page.setViewportSize(viewport)
  const filter=page.getByRole('tab',{name:tab,exact:true})
  await filter.click()
  await page.waitForURL('**'+next)
  await page.goBack()
  await page.waitForURL(list)
  await link.waitFor()
}

// CI runs these checks against the production export, not the development server.
export async function runPerformance({kim,origin,step}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  await step('Initial web scripts fit the compressed download budget',async()=>{
    const root=new URL('../apps/expo/dist/',import.meta.url)
    const html=await readFile(new URL('index.html',root),'utf8')
    const scripts=[...html.matchAll(/<script[^>]+src="\/os\/(_expo\/static\/js\/web\/[\w.-]+\.js)"/g)]
    assert.ok(scripts.length,'No entry script in the exported HTML')
    let bytes=0
    for(const [,file] of scripts) bytes+=gzipSync(await readFile(new URL(file,root))).length
    console.log('Initial web scripts, gzip:',bytes,'bytes')
    assert.ok(bytes<=540*1024,'Initial web scripts exceed 540 KiB gzip')
  })
  for(const [path,section] of [['questions','fragen'],['tasks/all','aufgaben']]) {
    await step('1,000 entries in '+path+' keep unchanged rows stable and restore focus and position on Back',async()=>{
      // Playwright's clock affects the whole context. Keep it away from the two live sessions.
      const page=await kim.context().browser().newPage({storageState:await kim.context().storageState()})
      const now=Date.now()
      // Count reads on an already mounted row, not milliseconds on a shared runner.
      // Only this disposable page sees the synthetic data.
      await page.addInitScript(section=>{
        const json=Response.prototype.json
        Response.prototype.json=async function(...args) {
          const value=await json.apply(this,args)
          const row=value?.daten?.[section]?.[1]
          if(row?.titel==='Testzeile 1') {
            window.titleReads=0
            Object.defineProperty(row,'titel',{get(){ window.titleReads++;return 'Testzeile 1' }})
          }
          return value
        }
      },section)
      const entries=Array.from({length:1000},(_,i)=>({
        id:'row-'+i,titel:'Testzeile '+i,person:'Kim Beispiel',projekt:'',
        ...(section==='fragen'?{zeit:i?1700000000000-i:now,beitraege:[],verlauf:[],grund:'',entwurf:''}:
          {nummer:1000-i,inhalt:'',erstelltVon:'Kim Beispiel',status:'offen',prioritaet:'normal',fertig:false,kommentare:[]})
      }))
      const revisions=Object.fromEntries(entries.map(entry=>[section+'/'+entry.id,1]))
      let change=false
      const result={
        profil:{id:1,name:'Kim Beispiel',mail:'kim@example.org',verwaltung:false},
        daten:{konten:[],fragen:[],aufgaben:[],nachrichten:[],dokumente:[],feedback:[],teams:[],projekte:[],[section]:entries},
        fassungen:revisions,version:1
      }
      await page.route(origin+'/api/stand**',async route=>{
        const req=route.request()
        if(req.method()!=='GET')return route.abort()
        const since=new URL(req.url()).searchParams.get('seit')
        if(!since)return route.fulfill({json:result})
        if(!change||since!=='1')return route.fulfill({status:204})
        return route.fulfill({json:{...result,basis:1,version:2,
          fassungen:{...revisions,[section+'/row-0']:2},
          daten:{...result.daten,[section]:entries.map((row,i)=>i?row.id:{...row,titel:'Aktualisiert'})}
        }})
      })
      try {
        if(section==='fragen')await page.clock.install({time:now})
        await page.goto(origin+'/os/'+path)
        const stable=page.getByText('Testzeile 1',{exact:true})
        await stable.waitFor()
        const row=await stable.elementHandle()
        const reads=await page.evaluate(()=>window.titleReads)
        assert.ok(reads>0)
        change=true
        await page.getByText('Aktualisiert',{exact:true}).waitFor()
        if(section==='fragen') {
          await page.getByText('Gerade eben').waitFor()
          await page.clock.fastForward(61_000)
          await page.getByText('Vor 1 Min.').waitFor({timeout:5000})
        }
        assert.ok(await row.evaluate(node=>node.isConnected))
        assert.equal(await page.evaluate(()=>window.titleReads),reads,'The unchanged title was recomputed')
        await checkHistory(page,section)
        if (section==='fragen') {
          await page.goto(origin+'/os/gibtesnicht')
          await page.getByRole('heading',{name:'Nicht gefunden',level:1}).waitFor()
          await page.getByText('Diese Seite gibt es nicht.').waitFor()
        }
      } finally { await page.close() }
    })
  }
}
