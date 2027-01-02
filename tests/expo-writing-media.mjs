import assert from 'node:assert/strict'
import { examplePdf } from './pdf.mjs'

export async function runMedia({kim,origin,step,discussion}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  await step('Posted media stays between paragraphs, previews PDFs locally and defers large downloads',async()=>{
    const page=await kim.context().newPage()
    const requests=[],errors=[]
    const pdf='1111222233334444',large='5555666677778888',image='aaaabbbbccccdddd',video='0000111122223333'
    const content=[
      'Vor der Vorschau', '![Plan.pdf](pdf:'+pdf+')', 'Nach der Vorschau',
      '![Foto](bild:'+image+')', '![Film](video:'+video+')', '![Bericht.pdf](pdf:'+large+')',
      '![Fremdes Bild](https://example.org/test.png) · [@Alt](/os/mitglieder/1)'
    ].join('\n\n')
    page.on('pageerror',error=>errors.push(error.message))
    await page.addInitScript(()=> {
      window.blocked=[]
      document.addEventListener('securitypolicyviolation',event=>window.blocked.push(event.violatedDirective))
    })
    await page.route('https://example.org/**',route=>{
      errors.push('External image request')
      return route.abort()
    })
    await page.route(origin+'/api/stand**',async route=>{
      const response=await route.fetch()
      if(response.status()!==200)return route.fulfill({response})
      const json=await response.json()
      const entry=json.daten?.fragen?.find(item=>item.id===discussion)
      if(entry)entry.grund=content
      return route.fulfill({response,json})
    })
    for(const id of [pdf,large])await page.route(origin+'/api/bilder/'+id,route=>{
      const method=route.request().method()
      requests.push([id,method])
      const bytes=examplePdf()
      const size=id===large?2*1024*1024:bytes.length
      return route.fulfill({contentType:'application/pdf',headers:{'Content-Length':String(size)},
        body:method==='HEAD'?'':Buffer.concat([bytes,Buffer.alloc(size-bytes.length,32)])})
    })
    await page.route(origin+'/api/bilder/'+image,route=>route.fulfill({path:'apps/web/media/favicon.png'}))
    await page.route(origin+'/api/bilder/'+video,route=>{
      errors.push('Unrequested video download')
      return route.abort()
    })
    try {
      await page.goto(origin+'/os/question/'+discussion)
      const first=page.locator('canvas[aria-label="Plan.pdf · Seite 1"]')
      const last=page.locator('canvas[aria-label="Plan.pdf · Seite 2"]')
      const pixel=canvas=>canvas.evaluate(node=>[...node.getContext('2d').getImageData(node.width/2,node.height/2,1,1).data])
      await first.waitFor()
      const green=await pixel(first)
      assert.ok(green[1]>green[0])
      assert.ok(await first.evaluate(el=>document.body.innerText.indexOf('Vor der Vorschau')<document.body.innerText.indexOf('Plan.pdf')
        &&document.body.innerText.indexOf('Plan.pdf')<document.body.innerText.indexOf('Nach der Vorschau')))
      await page.getByRole('button',{name:'Nächste Seite'}).click()
      await last.waitFor()
      const orange=await pixel(last)
      assert.ok(orange[0]>orange[1])
      const photo=page.getByRole('img',{name:'Foto',exact:true})
      await photo.scrollIntoViewIfNeeded()
      assert.equal(await photo.evaluate(node=>node.closest('a')?.href),origin+'/api/bilder/'+image)
      await page.waitForFunction(()=>document.querySelector('img[alt="Foto"]')?.naturalWidth>0)
      const film=page.locator('video[controls][playsinline][aria-label="Film"]')
      assert.equal(await film.getAttribute('src'),'/api/bilder/'+video)
      assert.equal(await film.getAttribute('preload'),'none')
      assert.equal(await page.getByRole('link',{name:'Fremdes Bild'}).getAttribute('href'),'https://example.org/test.png')
      assert.equal(await page.getByRole('link',{name:'@Kim Beispiel',exact:true}).first().getAttribute('href'),'/os/mitglieder/1')
      const largeFile=page.getByRole('link',{name:/Bericht.pdf/})
      assert.equal(await largeFile.getAttribute('href'),'/api/bilder/'+large)
      await largeFile.scrollIntoViewIfNeeded()
      const show=page.getByRole('button',{name:/Vorschau laden/})
      await show.waitFor()
      assert.deepEqual(requests.filter(([id])=>id===large),[[large,'HEAD']])
      await show.click()
      await page.locator('canvas[aria-label="Bericht.pdf · Seite 1"]').waitFor()
      await page.setViewportSize({width:390,height:844})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      assert.deepEqual(await page.evaluate(()=>window.blocked),[])
      assert.deepEqual(errors,[])
    } finally { await page.close() }
  })
}
