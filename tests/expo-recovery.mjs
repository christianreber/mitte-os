import assert from 'node:assert/strict'
import { greeting } from './expo-home.mjs'

// Fault injection stays in a disposable browser page. No broken record reaches the service.
export async function runRecovery({kim,origin,step}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const page=await kim.context().newPage()
  const button=name=>page.getByRole('button',{name,exact:true})
  const field=name=>page.getByRole('textbox',{name,exact:true})
  const writes=[]
  let corrupt=true
  await page.route(origin+'/api/stand**',async route=>{
    const request=route.request()
    if(request.method()!=='GET') {
      writes.push(request.method())
      return route.abort()
    }
    const response=await route.fetch({url:origin+'/api/stand?abgleich=1'})
    const json=await response.json()
    if(corrupt)json.daten.feedback=[{id:'broken',erledigt:false,titel:'Private test value',kommentare:null}]
    return route.fulfill({response,json})
  })
  const fail=async()=>{
    corrupt=true
    await page.goto(origin+'/os/support')
    await button('Erneut versuchen').waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(),/Private test value|TypeError|findLast/)
  }
  try {
    await step('A screen can recover after a rendering error while the workspace stays usable',async()=>{
      await fail()
      await page.getByRole('navigation',{name:'Hauptnavigation'}).waitFor()
      corrupt=false
      await button('Erneut versuchen').click()
      await page.getByRole('heading',{name:'Feedback',exact:true}).waitFor()
      await fail()
      await button('Zur Startseite').click()
      await greeting(page,'Kim').waitFor()
    })
    await step('Error reporting is explicit, editable and contains no member data or exception',async()=>{
      await fail()
      await button('Fehlerbericht vorbereiten').click()
      assert.equal(await field('Titel').inputValue(),'Anzeigefehler (web)')
      assert.equal(await field('Beschreibung').evaluate(node=>node.value??node.textContent),'')
      assert.ok(await button('Ticket erstellen').isDisabled())
      await page.getByText('Für alle Mitglieder sichtbar',{exact:true}).waitFor()
      await field('Beschreibung').fill('Test')
      await button('Entwurf verwerfen').click()
      assert.deepEqual(writes,[])
    })
  } finally { await page.close() }
}
