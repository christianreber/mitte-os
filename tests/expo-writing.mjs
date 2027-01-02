import assert from 'node:assert/strict'
import { examplePdf } from './pdf.mjs'
import { videoFile } from './expo-video.mjs'
import { readFile } from 'node:fs/promises'

export async function runWriting({kim,origin,step,discussion,shot}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const page=await kim.context().newPage()
  const button=name=>page.getByRole('button',{name,exact:true})
  const field=name=>page.getByRole('textbox',{name,exact:true})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  try {
    await step('Writing keeps Markdown behind the scenes and resolves people and pages at the cursor',async()=>{
      await page.goto(origin+'/os/question/new')
      const body=field('Hintergrund')
      await body.fill('Wichtig ')
      await page.keyboard.press('Control+a')
      await page.keyboard.press('Control+b')
      assert.equal(await body.locator('strong').textContent(),'Wichtig')
      for(const name of ['Fett','Formatierung','Markdown','Kursiv','Link','Liste']) assert.equal(await button(name).count(),0)
      await body.fill('')
      for (const [key,tag] of [['b','strong'],['i','em']]) {
        await page.keyboard.type('Ein ')
        await page.keyboard.press('Control+'+key)
        await page.keyboard.type('ganzer Satz')
        await page.keyboard.press('Control+'+key)
        await page.keyboard.type(' ohne Zeichen')
        assert.equal(await body.textContent(),'Ein ganzer Satz ohne Zeichen')
        assert.equal(await body.locator(tag).textContent(),'ganzer Satz')
        await body.fill('')
      }
      await page.keyboard.type('Hallo')
      await page.keyboard.press('Control+z')
      assert.equal(await body.textContent(),'')
      await page.keyboard.press('Control+Shift+z')
      assert.equal(await body.textContent(),'Hallo')
      await body.fill('**Hallo** [MITTE](https://mitte.de)')
      const run=await body.locator('strong').elementHandle()
      await body.evaluate(node=>{
        const from=node.querySelector('strong').firstChild
        const to=node.querySelector('.link').firstChild
        window.getSelection().setBaseAndExtent(from,2,to,3)
        const data=new DataTransfer()
        data.setData('text/plain','Text')
        node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}))
      })
      assert.equal(await body.locator('.link').textContent(),'TE')
      assert.equal(await run.evaluate(node=>node.isConnected),true)
      await body.fill('@')
      const list=page.getByRole('listbox',{name:'Mitglieder und Seiten'})
      await list.getByRole('group',{name:'Mitglieder'}).waitFor()
      await list.getByRole('group',{name:'Seiten'}).waitFor()
      await page.keyboard.press('ArrowDown')
      const active=list.getByRole('option',{selected:true})
      assert.equal(await active.getAttribute('id'),await body.getAttribute('aria-activedescendant'))
      await page.keyboard.press('Escape')
      await list.waitFor({state:'hidden'})
      await page.keyboard.type('Ki')
      assert.equal(await list.count(),0)
      await body.fill('')
      await body.fill('@Kim Bei')
      await list.getByRole('option',{name:'Kim Beispiel'}).waitFor()
      await shot?.(page,'editor-mention')
      await page.keyboard.press('Tab')
      assert.equal(await body.textContent(),'@Kim Beispiel ')
      await page.keyboard.type('@Lizenz')
      await list.getByRole('option',{name:/Lizenz mit dem Kernteam/}).click()
      assert.equal(await body.textContent(),'@Kim Beispiel Lizenz mit dem Kernteam festlegen ')
      assert.ok(await body.evaluate(node=>node===document.activeElement))
      await body.fill('')
    })
    await step('The plus menu, paste and drag insert editable inline previews without uploading',async()=>{
      const body=field('Hintergrund')
      await body.fill('VorherNachher')
      await body.evaluate(node=>{
        const text=node.firstChild.firstChild
        getSelection().setBaseAndExtent(text,6,text,6)
      })
      await button('Hinzufügen').click()
      const choose=page.waitForEvent('filechooser')
      await page.getByRole('menuitem',{name:'Datei anhängen'}).click()
      await (await choose).setFiles({name:'Plan.pdf',mimeType:'application/pdf',buffer:examplePdf()})
      const pdf=body.locator('canvas[aria-label="Plan.pdf · Seite 1"]')
      await pdf.waitFor()
      assert.deepEqual(await body.evaluate(node=>[node.firstChild.textContent,node.lastChild.textContent]),['Vorher','Nachher'])
      await shot?.(page,'editor-pdf')
      await page.keyboard.type('Ergänzung ')
      await page.keyboard.press('Control+a')
      await page.keyboard.press('Backspace')
      await pdf.waitFor({state:'detached'})
      await page.keyboard.press('Control+z')
      await pdf.waitFor()
      await button('Plan.pdf entfernen').click()
      assert.equal(await body.textContent(),'VorherErgänzung Nachher')
      await body.fill('VorherNachher')
      for (const kind of ['paste','drop']) {
        await body.evaluate((node,kind)=>{
          const canvas=document.createElement('canvas')
          const bytes=Uint8Array.from(atob(canvas.toDataURL().split(',')[1]),c=>c.charCodeAt(0))
          const files=new DataTransfer()
          files.items.add(new File([bytes],'Bild.png',{type:'image/png'}))
          const options={bubbles:true,cancelable:true}
          node.dispatchEvent(kind==='drop'?new DragEvent(kind,{...options,dataTransfer:files}):
            new ClipboardEvent(kind,{...options,clipboardData:files}))
        },kind)
        await body.getByRole('img',{name:'Bild.png'}).waitFor()
        await button('Bild.png entfernen').click()
        assert.equal(await body.textContent(),'VorherNachher')
      }
      await body.fill('')
    })
    await step('Discussion replies preserve newlines and keep focus after sending formatted text',async()=>{
      await page.goto(origin+'/os/question/'+discussion)
      const reply=field('Antwort schreiben')
      await reply.click()
      assert.deepEqual(await reply.evaluate(field=>[field,field.closest('#desktop-composer')].map(node=>getComputedStyle(node).outlineStyle)),['none','none'])
      await reply.fill('Erste Zeile')
      await page.keyboard.press('Enter')
      await page.keyboard.type('Zweite Zeile')
      assert.equal(await reply.textContent(),'Erste Zeile\nZweite Zeile')
      assert.equal(await button('Formatierung').count(),0)
      await reply.fill('**Erste Antwort im Editor**')
      await page.keyboard.press('Control+Enter')
      await page.getByRole('article').getByText('Erste Antwort im Editor',{exact:true}).waitFor()
      await page.waitForFunction(()=>document.querySelector('[data-testid=composer]')?.textContent==='')
      await page.keyboard.type('Noch eine Antwort')
      assert.equal(await reply.textContent(),'Noch eine Antwort')
      await reply.fill('')
      assert.deepEqual(errors,[])
    })
    await step('An inline photo and playable video survive sending a reply and reloading the discussion',async()=>{
      const reply=field('Antwort schreiben')
      const video=await videoFile(page)
      const photo={name:'Beispiel.png',mimeType:'image/png',buffer:await readFile('apps/web/media/favicon.png')}
      const before='Vor den Medien',after='Nach den Medien'
      await reply.fill(before+after)
      await reply.evaluate((node,pos)=>{
        const text=node.firstChild.firstChild
        getSelection().setBaseAndExtent(text,pos,text,pos)
      },before.length)
      await button('Hinzufügen').click()
      const choose=page.waitForEvent('filechooser')
      await page.getByRole('menuitem',{name:'Datei anhängen'}).click()
      await (await choose).setFiles([photo,video])
      const play=async container=>{
        const player=container.locator('video[controls][playsinline][aria-label="Beispiel.webm"]')
        await player.evaluate(element=>element.play())
        await page.waitForFunction(element=>element.currentTime>0 && element.videoWidth===160,await player.elementHandle())
      }
      await reply.getByRole('img',{name:photo.name}).waitFor()
      await play(reply)
      page.on('response',response=>{
        if(response.url().startsWith(origin+'/api/bilder/') && !response.ok()) errors.push('Media request failed: '+response.status())
      })
      const saved=page.waitForResponse(response=>response.url()===origin+'/api/stand' &&
        response.request().method()==='PUT' && response.request().postDataJSON().bilder?.length===2)
      await button('Antwort senden').click()
      assert.equal((await saved).status(),200)
      assert.deepEqual(errors,[],'New media must not be fetched before the upload is accepted')
      const post=page.getByRole('article').filter({hasText:before})
      const image=post.getByRole('img',{name:photo.name})
      const checkPhoto=async()=>{
        await image.scrollIntoViewIfNeeded()
        await image.evaluate(node=>node.decode())
        assert.match(await image.getAttribute('src'),/\/api\/bilder\/[a-f0-9]{16}$/)
      }
      await checkPhoto()
      await page.reload()
      await checkPhoto()
      await play(post)
      const top=async locator=>(await locator.boundingBox()).y
      assert.ok(await top(post.getByText(before,{exact:true}))<await top(image))
      assert.ok(await top(image)<await top(post.locator('video')))
      assert.ok(await top(post.locator('video'))<await top(post.getByText(after,{exact:true})))
      assert.deepEqual(errors,[])
    })
    await step('Formatted chat messages keep focus for the next message',async()=>{
      await page.goto(origin+'/os/messages/member-Max%20Beispiel')
      const input=field('Nachricht an Max Beispiel')
      await input.fill('**Kurze Rückfrage**')
      await input.locator('strong').waitFor()
      await page.keyboard.press('Enter')
      await page.keyboard.type('Zweite Nachricht')
      assert.equal(await input.textContent(),'Zweite Nachricht')
      assert.ok(await input.evaluate(node=>node===document.activeElement))
      await page.getByRole('log').getByText('Kurze Rückfrage',{exact:true}).waitFor()
      await input.fill('')
      assert.deepEqual(errors,[])
    })
  } finally { await page.close() }
}
