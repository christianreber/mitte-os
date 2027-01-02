import assert from 'node:assert/strict'

// This tab uses synthetic snapshots. No real notifications, calls or conference tabs are created.
export async function runAlerts({kim,origin,step}) {
  await step('Browser alerts are opt-in, private and deduplicated. Call actions use the signed-in account.',async()=>{
    const page=await kim.context().browser().newPage({storageState:await kim.context().storageState()})
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const id=77
    const name='Pat Beispiel'
    const peer='Alex Muster'
    const call='11111111-abcd-4123-beef-001122334455'
    const missed='22222222-abcd-4123-beef-001122334455'
    const accepted='33333333-abcd-4123-beef-001122334455'
    const topic=(id,replies)=>({id,titel:'Thema '+id,grund:'',projekt:'',entwurf:'',verlauf:[],person:peer,zeit:1,
      beitraege:Array.from({length:replies},(_,i)=>({person:peer,zeit:i+2,anzahl:0,zustimmung:[],inhalt:'Antwort'}))})
    // Several notices about one topic count once. The bell skips entries that no longer exist.
    const notices=[
      {id:'one',art:'antwort',ziel:'frage/test?kommentar=1'},
      {id:'more',art:'antwort',ziel:'frage/test?kommentar=2'},
      {id:'removed',art:'antwort',ziel:'frage/removed?kommentar=1'}
    ]
    const signal=number=>({id:number,von:78,name:peer})
    const result={
      profil:{id,name,mail:'pat@example.org',verwaltung:false,konferenz:'lokal',hinweise:notices},
      daten:{konten:[{konto:id,name,status:'aktiv'},{konto:78,name:peer,status:'aktiv'}],fragen:[topic('test',2),topic('private',0)],aufgaben:[],nachrichten:[],dokumente:[],feedback:[],teams:[],projekte:[]},
      fassungen:{},version:1
    }
    const mutate=()=>{
      result.version++
      result.profil.hinweise.push({id:'two',art:'erwaehnung',ziel:'frage/private'})
      result.daten.nachrichten.push({id:'message',an:name,von:peer,zeit:Date.now(),gelesen:[],inhalt:'Nur für Pat'})
    }
    let incoming=signal(call)
    const declined=[]
    await page.addInitScript(()=>{
      window.notices=[]
      window.asks=0
      window.Notification=class {
        static permission='default'
        static async requestPermission() { window.asks++; return this.permission='granted' }
        constructor(title,options) { window.notices.push({title,options}) }
        close() {}
      }
      window.open=url=>{ window.opened=url;return window.blocked?null:{} }
      document.hasFocus=()=>false
    })
    await page.route(origin+'/api/**',async route=>{
      const req=route.request()
      const {pathname,searchParams}=new URL(req.url())
      if (pathname==='/api/stand') return route.fulfill({json:result})
      if (pathname==='/api/anwesenheit') return route.fulfill({json:[]})
      if (pathname==='/api/sitzung') return route.fulfill({status:204})
      if (req.headers()['x-mitte-profil']!==String(id)) return route.fulfill({status:401})
      if (pathname==='/api/anrufe') {
        if (searchParams.get('kennt')===(incoming?.id??'')) await new Promise(done=>setTimeout(done,150))
        return route.fulfill({json:{anruf:incoming}})
      }
      if (pathname==='/api/anrufe/'+call+'/beenden' && req.method()==='POST') {
        declined.push(call)
        incoming=null
        return route.fulfill({json:{grund:'abgelehnt'}})
      }
      if (pathname==='/api/anrufe/'+missed) return route.fulfill({json:{grund:'verpasst'}})
      if (pathname==='/api/anrufe/'+call) return route.fulfill({json:{grund:'abgelehnt'}})
      return route.fulfill({status:404})
    })
    try {
      await page.goto(origin+'/os/account/notifications')
      const card=page.getByRole('alertdialog')
      await card.getByText('ruft dich an').waitFor()
      assert.equal(await page.evaluate(()=>document.body.dataset.anruf),call)
      assert.equal(await page.evaluate(()=>window.asks),0)
      await card.getByRole('button',{name:'Ablehnen'}).click()
      await card.waitFor({state:'hidden'})
      assert.deepEqual(declined,[call])
      const bell=page.getByRole('button',{name:'Posteingang',exact:true})
      await bell.getByText('1',{exact:true}).waitFor()
      assert.match(await page.title(),/^\(1\) /)
      await page.getByLabel('Browser – Direkt- und Gruppennachrichten',{exact:true}).click()
      await page.waitForFunction(()=>window.asks===1)
      assert.deepEqual(await page.evaluate(()=>window.notices),[])
      mutate()
      await page.waitForFunction(()=>window.notices.length===1)
      // Two topics beside the bell and one message beside the messages link.
      await bell.getByText('2',{exact:true}).waitFor()
      await page.getByRole('link',{name:'Nachrichten',exact:true}).getByText('1',{exact:true}).waitFor()
      assert.match(await page.title(),/^\(3\) /)
      const [notice]=await page.evaluate(()=>window.notices)
      assert.deepEqual(notice,{title:'MITTE OS',options:{body:'Neue Nachricht',tag:'mitte-nachrichten-'+id}})
      incoming=signal(missed)
      await card.getByText('ruft dich an').waitFor()
      incoming=null
      await card.getByText('Verpasster Anruf').waitFor()
      assert.equal(await page.evaluate(()=>document.body.dataset.anruf),undefined)
      await card.getByRole('button',{name:'Schließen'}).click()
      incoming=signal(accepted)
      await page.evaluate(()=>{window.blocked=true})
      await card.getByRole('button',{name:'Annehmen'}).click()
      await card.getByText(/neue Tabs zu öffnen/).waitFor()
      await page.evaluate(()=>{window.blocked=false})
      await card.getByRole('button',{name:'Annehmen'}).click()
      await card.waitFor({state:'hidden'})
      assert.equal(await page.evaluate(()=>window.opened),'/os/konferenz/'+accepted+'#direkt')
      assert.equal(await page.evaluate(()=>window.notices.length),1)
      assert.deepEqual(errors,[])
    } finally { await page.close() }
  })
}
