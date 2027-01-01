import assert from 'node:assert/strict'

// Called only against the isolated fixture server with its synthetic members and in-memory mailbox.
export async function runChatHistory({max,origin,step}) {
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
  const url=origin+'/os/messages/member-Lea%20Beispiel'
  const log=max.getByRole('log',{name:'Nachrichtenverlauf'})
  const rows=log.locator('.message')
  let entries
  await step('A long web conversation retains its viewport with a bounded number of messages',async()=>{
    entries=await max.evaluate(async()=>{
      const changes=Array.from({length:75},(_,i)=>({bereich:'nachrichten',fassung:0,wert:{
        id:crypto.randomUUID(),von:'Max Beispiel',an:'Lea Beispiel',zeit:Date.now(),gelesen:[],inhalt:'Langer Verlauf '+i
      }}))
      const result=await fetch('/api/stand',{method:'PUT',headers:{'X-Mitte-Profil':'2','Content-Type':'application/json'},
        body:JSON.stringify({aenderungen:changes,bilder:[]})})
      if(!result.ok) throw new Error('Could not seed chat history: '+result.status)
      const snapshot=await (await fetch('/api/stand?abgleich=1')).json()
      return snapshot.daten.nachrichten.filter(row=>row.an==='Lea Beispiel' && row.von==='Max Beispiel')
    })
    await max.goto(url)
    await log.getByText(entries.at(-1).inhalt,{exact:true}).waitFor()
    assert.ok(await rows.count()<entries.length)
    assert.equal(await log.getByText(entries[0].inhalt,{exact:true}).count(),0)
    await log.evaluate(el=>{el.scrollTop=0})
    await log.getByText(entries[0].inhalt,{exact:true}).waitFor()
    assert.ok(await log.evaluate(el=>el.scrollTop>0),'scroll position kept after loading older messages')
    await log.evaluate(el=>{el.scrollTop=el.scrollHeight})
    await log.getByText(entries.at(-1).inhalt,{exact:true}).waitFor()
    assert.ok(await rows.count()<entries.length)
  })
  await step('A linked message outside the initial window supports a keyboard menu and restores focus',async()=>{
    await max.goto(url+'?message='+entries[0].id)
    const target=log.locator('.linked-message')
    await target.getByText(entries[0].inhalt,{exact:true}).waitFor()
    const trigger=target.getByRole('button',{name:'Weitere Aktionen'})
    await max.bringToFront()
    await trigger.press('Enter')
    const copy=max.getByRole('menuitem',{name:'Text kopieren'})
    await copy.waitFor()
    await max.keyboard.press('Escape')
    await copy.waitFor({state:'detached'})
    await max.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Weitere Aktionen')
    await trigger.click()
    await copy.click()
    assert.equal(await max.evaluate(()=>navigator.clipboard.readText()),entries[0].inhalt)
  })
}
