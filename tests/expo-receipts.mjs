import assert from 'node:assert/strict'
import { greeting } from './expo-home.mjs'

// Use the local collaboration preview's two synthetic member sessions.
export async function runReceipts({kim,max,origin,step}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  assert.equal(new URL(max.url()).origin,origin)
  const endpoint=origin+'/api/stand'
  await kim.goto(origin+'/os/tasks')
  const page=await kim.context().newPage()
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{
    if (message.type()==='error' && !message.text().includes('status of 429')) errors.push(message.text())
  })
  const writes=[]
  let throttle=false
  await page.route(endpoint,route=>{
    const request=route.request()
    if (request.method()!=='PUT') return route.continue()
    writes.push({at:Date.now(),changes:request.postDataJSON().aenderungen})
    if (throttle) {
      throttle=false
      return route.fulfill({status:429,headers:{'Retry-After':'2'},body:''})
    }
    return route.continue()
  })
  const send=async count=>{
    const status=await max.evaluate(async count=>{
      const changes=Array.from({length:count},(_,index)=>({
        bereich:'nachrichten',fassung:0,wert:{
          id:crypto.randomUUID(),von:'Max Beispiel',an:'Kim Beispiel',zeit:Date.now()-count+index,gelesen:[],
          inhalt:'Lesetest '+count+' · '+index
        }
      }))
      const answer=await fetch('/api/stand',{
        method:'PUT',headers:{'Content-Type':'application/json','X-Mitte-Profil':'2'},
        body:JSON.stringify({aenderungen:changes,bilder:[]})
      })
      return answer.status
    },count)
    assert.equal(status,200)
  }
  async function openConversation() {
    const saved=page.waitForResponse(response=>response.url()===endpoint && response.request().method()==='PUT' && response.ok())
    await page.goto(origin+'/os/messages/member-Max%20Beispiel')
    await saved
  }
  try {
    await step('Closing a home preview leaves incoming messages unread',async()=>{
      await page.goto(origin+'/os/home')
      await page.bringToFront()
      await greeting(page,'Kim').waitFor()
      await send(20)
      const close=page.getByRole('button',{name:'Vorschau schließen'})
      await close.click()
      await close.waitFor({state:'hidden'})
      assert.equal(writes.length,0)
    })
    await step('Twenty unread direct messages are confirmed with one write',async()=>{
      await openConversation()
      assert.equal(writes.length,1)
      const changes=writes[0].changes.filter(entry=>entry.wert.inhalt.startsWith('Lesetest 20'))
      assert.equal(changes.length,20)
      for (const change of changes) assert.deepEqual(change.wert.gelesen,['Kim Beispiel'])
    })
    await step('A rate-limited receipt waits for the server delay before retrying',async()=>{
      await page.goto(origin+'/os/tasks')
      await send(1)
      throttle=true
      await openConversation()
      assert.equal(writes.length,3)
      assert.ok(writes[2].at-writes[1].at>=1900)
      assert.equal(writes[2].changes.length,1)
      assert.equal(writes[2].changes[0].wert.inhalt,'Lesetest 1 · 0')
      assert.deepEqual(errors,[])
    })
  } finally { await page.close() }
}
