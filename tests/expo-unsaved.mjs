import assert from 'node:assert/strict'
import { examplePdf } from './pdf.mjs'

export async function runUnsaved({kim,origin,step}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const page=await kim.context().newPage()
  const button=name=>page.getByRole('button',{name,exact:true})
  const field=name=>page.getByRole('textbox',{name,exact:true})
  const warns=()=>page.evaluate(()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true})))
  try {
    await step('Reload warns for private and planning edits without storing them',async()=>{
      for (const [path,label] of [['team/new','Teamname'],['project/new','Projektname'],['events','Titel'],['account/profile','Ort']]) {
        await page.goto(origin+'/os/'+path)
        if (path==='events') await button('Termin finden').click()
        await field(label).waitFor()
        assert.equal(await warns(),false,path)
        await field(label).fill('Ungesicherte Eingabe')
        assert.equal(await warns(),true,path)
        assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(sessionStorage)),/Ungesicherte Eingabe/)
      }
      await button('Änderungen verwerfen').click()
      assert.equal(await warns(),false)
    })
    await step('Backed-up chat text can reload, missing files never become broken messages',async()=>{
      await page.goto(origin+'/os/messages/member-Max%20Beispiel')
      const body=field('Nachricht an Max Beispiel')
      await body.fill('Text im Entwurf')
      assert.equal(await warns(),false)
      await page.reload()
      await body.waitFor()
      assert.equal(await body.textContent(),'Text im Entwurf')
      await button('Hinzufügen').click()
      await page.getByRole('menuitem',{name:'Umfrage hinzufügen'}).click()
      await field('Frage der Umfrage').fill('Was fehlt?')
      assert.equal(await warns(),true)
      await button('Abbrechen').click()
      assert.equal(await warns(),false)
      const endpoint=origin+'/api/stand'
      await page.route(endpoint,route=>route.request().method()==='PUT'?route.abort():route.continue())
      const attach=async text=>{
        await body.fill(text)
        await button('Hinzufügen').click()
        const choose=page.waitForEvent('filechooser')
        await page.getByRole('menuitem',{name:'Datei anhängen'}).click()
        await (await choose).setFiles({name:'Plan.pdf',mimeType:'application/pdf',buffer:examplePdf()})
        await button('Plan.pdf entfernen').waitFor()
        assert.equal(await warns(),true)
        await button('Nachricht senden').click()
        await button('Erneut senden').waitFor()
        assert.equal(await warns(),true)
      }
      const reload=async()=>{
        await page.reload()
        await page.getByText(/Die Dateien fehlen nach dem Neuladen/).waitFor()
        assert.equal(await warns(),false)
      }
      await attach('')
      await reload()
      assert.equal(await button('Erneut senden').count(),0)
      await button('Verwerfen').click()
      await button('Verwerfen').waitFor({state:'detached'})
      await attach('Nur Text')
      await reload()
      await reload()
      const retry=page.waitForRequest(request=>request.url()===endpoint && request.method()==='PUT')
      await button('Erneut senden').click()
      const data=(await retry).postDataJSON()
      assert.equal(data.aenderungen[0].wert.inhalt,'Nur Text')
      assert.deepEqual(data.bilder,[])
      await page.getByText(/Die Dateien fehlen nach dem Neuladen/).waitFor()
    })
  } finally { await page.close() }
}
