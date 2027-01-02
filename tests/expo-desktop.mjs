import assert from 'node:assert/strict'

// Exercise both halves of the opt-in renderer contract without launching an installed shell.
export async function runDesktop({kim,origin,step}) {
  await step('Only a compatible desktop preview gets Expo and account-bound notification navigation',async()=>{
    const page=await kim.context().browser().newPage({
      storageState:await kim.context().storageState(),userAgent:'Electron/40 Chrome/140 MitteExpo/1'
    })
    try {
      const room='nachrichten/mitglied-Alex%20Muster'
      const profile={id:77,name:'Pat Beispiel',mail:'pat@example.org',verwaltung:false,hinweise:[{id:'98',art:'antwort',ziel:'frage/test'}]}
      const message={id:'message',an:profile.name,von:'Alex Muster',zeit:Date.now(),gelesen:[],inhalt:'Nur für Pat'}
      const result={
        profil:profile,
        daten:{konten:[{konto:77,name:profile.name,status:'aktiv'},{konto:78,name:message.von,status:'aktiv'}],fragen:[],aufgaben:[],nachrichten:[message],dokumente:[],feedback:[],teams:[],projekte:[]},
        fassungen:{},version:1
      }
      await page.route(origin+'/api/stand**',route=>route.request().method()==='GET'?route.fulfill({json:result}):route.abort())
      await page.addInitScript(()=>window.addEventListener('mitte-read',()=>{window.readEvent=true}))
      await page.goto(origin+'/os/start')
      await page.waitForFunction(()=>window.readEvent && window.mitteDesktop?.state)
      const state=await page.evaluate(()=>window.mitteDesktop.state)
      assert.deepEqual(state.post,[{id:message.id,ziel:room}])
      assert.deepEqual(state.hinweise,profile.hinweise)
      assert.doesNotMatch(JSON.stringify(state),/Nur für Pat|pat@example|Pat Beispiel/)
      await page.evaluate(path=>window.mitteDesktop.open(path,17),room)
      await page.evaluate(()=>window.mitteDesktop.open('https://example.org/',77))
      assert.equal(page.url(),origin+'/os/home')
      await page.evaluate(path=>window.mitteDesktop.open(path,77),room)
      await page.waitForURL(origin+'/os/messages/member-Alex%20Muster')
      await page.waitForFunction(()=>window.mitteDesktop?.state.offen?.id==='message')
      assert.equal(await page.evaluate(()=>window.mitteDesktop.state.post.length),0)
    } finally { await page.close() }
  })
}
