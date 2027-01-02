import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createGateway } from '../preview/gateway.mjs'
import { screens } from '../preview/sign-in.mjs'

export async function checkSignInPreview(browser, port) {
  const unexpected=()=>assert.fail('The preview attempted to authenticate')
  const gateway=createGateway({begin:unexpected,finish:unexpected,account:unexpected},'',port,screens)
  gateway.listen(0,'127.0.0.1')
  await once(gateway,'listening')
  const local='http://127.0.0.1:'+gateway.address().port
  const page=await browser.newPage({viewport:{width:402,height:874}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  try {
    // Serve only the loopback gateway, including scripts, styles and images.
    await page.route('**/*',async route=>{
      const request=route.request()
      const url=new URL(request.url())
      if (request.method()!=='GET' || url.origin!==local || url.search) {
        errors.push('Unexpected request from the demo')
        return route.abort()
      }
      const response=await route.fetch({headers:{host:'dev.mitte.de'},maxRedirects:0})
      if (!response.ok() || response.headers()['set-cookie']) errors.push(url.pathname)
      await route.fulfill({response})
    })
    await page.goto(local+'/__preview/sign-in')
    const password=page.locator('#current-password')
    await password.fill('Fictional example')
    const family=()=>password.evaluate(field=>getComputedStyle(field).fontFamily)
    assert.match(await family(),/system-ui/)
    assert.doesNotMatch(await family(),/Geist/)
    await page.getByLabel('Passwort anzeigen').click()
    assert.equal(await password.getAttribute('type'),'text')
    await page.getByLabel('Passwort verbergen').click()
    assert.equal(await password.getAttribute('type'),'password')
    assert.equal(await password.inputValue(),'Fictional example')
    assert.doesNotMatch(await family(),/Geist/)
    await page.getByRole('link',{name:'Konto erstellen'}).click()
    await page.locator('#username').fill('test@example.org')
    await page.locator('#anzeigename').fill('Test Person')
    await page.locator('#new-password').fill('Another example')
    await page.locator('#wohnort').fill('Berlin')
    await page.locator('#beitrag').fill('Feedback')
    const chooser=page.waitForEvent('filechooser')
    // Click the plus inside the circular photo target, away from the label.
    await page.locator('#profilbild').click({position:{x:28,y:28}})
    await (await chooser).setFiles('apps/web/media/favicon.png')
    await page.getByText('Profilbild ändern').waitFor()
    assert.match(await page.locator('.fotokreis img').getAttribute('src'),/^blob:/)
    for (const box of await page.getByRole('checkbox').all()) await box.check()
    await page.getByRole('button',{name:'Konto erstellen'}).click()
    await page.getByText(/Vorschau beendet/).waitFor()
    assert.deepEqual(errors,[])
  } finally {
    await page.close()
    gateway.close()
  }
}
