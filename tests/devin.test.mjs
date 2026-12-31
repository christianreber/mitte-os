import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {BotError,devinAdapter,devinEnvironment,stateV1,stateV3} from '../apps/api/devin.mjs'
import {introduction,continuation,bundle,linked} from '../apps/api/bot-history.mjs'
import {mentionedAccounts} from '../apps/api/notifications.mjs'
import {pollInterval,retryDelay} from '../apps/staging/bot-service.mjs'
import messageRules from '../apps/web/read-state.js'
import {conversations} from '../apps/mcp/presentation.mjs'
import {devinMock} from './devin-mock.mjs'

const request={identifier:'abc',title:'Test',text:'Hallo'}

test('v3 uses the organization from the environment and reads only new replies from Devin',async t=>{
  const d=await devinMock(t),a=devinAdapter(d.env)
  assert.equal(a.isConfigured(),true)
  const {id,url}=await a.onMention(request)
  assert.match(url,/^https:/)
  d.latest().pageSize=2
  for (const text of ['Eins','Zwei','Drei']) d.reply(text)
  d.latest().prs.push('https://github.com/beispiel/projekt/pull/1','javascript:alert(1)')
  const r=await a.poll({session:id})
  assert.deepEqual(r.replies.map(m=>m.text),['Eins','Zwei','Drei'])
  assert.deepEqual(r.links,['https://github.com/beispiel/projekt/pull/1'])
  assert.equal(r.status,'arbeitet')
  assert.deepEqual((await a.poll({session:id,bookmark:r.bookmark})).replies,[])
  await a.onThreadMessage({session:id,text:'Weiter'})
  assert.equal(d.requests.at(-1).path,'/v3/organizations/org-test/sessions/devin-'+id+'/messages')
  assert.ok(!d.requests.some(x=>x.path==='/v3/self'))
  await a.archive(id)
  assert.ok(d.latest().archived && !d.latest().ended)
  await a.end(id)
  assert.ok(d.latest().ended)
})

test('Without DEVIN_ORG_ID, /v3/self names the organization, once and again after a fault',async t=>{
  const d=await devinMock(t),{DEVIN_ORG_ID,...env}=d.env,a=devinAdapter(env)
  d.faults.push({method:'GET',path:/self$/,before:true,status:503})
  await assert.rejects(a.onMention(request),{kind:'nicht erreichbar'})
  await a.onMention(request)
  await a.onMention(request)
  assert.equal(d.requests.filter(x=>x.path==='/v3/self').length,2)
  const without=devinAdapter(env,{retrieval:async()=>Response.json({principal_type:'service_user',org_id:null})})
  await assert.rejects(without.onMention(request),{kind:'Zugang abgelehnt'})
})

test('v1 remains usable for older keys without an organization',async t=>{
  const d=await devinMock(t,{key:'apk_test'}),a=devinAdapter(d.env)
  const {id}=await a.onMention(request)
  assert.equal(d.requests[0].path,'/v1/sessions')
  assert.equal(d.requests[0].data.idempotent,true)
  d.reply('Fertig',{status:'finished',pr:'https://github.com/beispiel/projekt/pull/2'})
  const r=await a.poll({session:id})
  assert.deepEqual([r.status,r.idle,r.replies.length,r.links.length],['fertig',true,1,1])
  await a.onThreadMessage({session:id,text:'Weiter'})
  assert.equal(d.requests.at(-1).path,'/v1/sessions/'+id+'/message')
})

test('A lost response does not create a second session',async t=>{
  const d=await devinMock(t),a=devinAdapter(d.env)
  d.faults.push({method:'POST'})
  await assert.rejects(a.onMention(request),{kind:'nicht erreichbar',status:0})
  const s=await a.findAgain(request.identifier)
  assert.equal(d.sessions.size,1)
  assert.equal(s.id,d.latest().id)
  assert.equal(await a.findAgain('unknown'),null)
})

test('Errors name neither key nor response text and distinguish the cause',async t=>{
  const d=await devinMock(t),a=devinAdapter(d.env)
  for (const [status,kind] of [[429,'nicht erreichbar'],[500,'nicht erreichbar'],[401,'Zugang abgelehnt'],[403,'Zugang abgelehnt'],[422,'Anfrage abgelehnt']]) {
    d.faults.push({method:'POST',before:true,status,header:{'Retry-After':'90'}})
    await assert.rejects(a.onMention(request),e=>{
      assert.ok(e instanceof BotError)
      assert.deepEqual([e.kind,e.status],[kind,status])
      assert.equal(e.wait,kind==='nicht erreichbar'?90:undefined)
      assert.ok(!JSON.stringify({...e,m:e.message,s:e.stack}).includes(d.env.DEVIN_API_KEY))
      return true
    })
  }
  const slow=devinAdapter(d.env,{timeout:20,retrieval:(_,{signal})=>new Promise((_,ab)=>signal.addEventListener('abort',()=>ab(signal.reason)))})
  // Keeps the process alive until the timeout applies.
  const hold=setTimeout(()=>{},1000)
  await assert.rejects(slow.onMention(request),{kind:'nicht erreichbar'})
  clearTimeout(hold)
})

test('Credentials come from the environment or the ignored file, the key travels only over https',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'mitte-devin-'))
  t.after(()=>rm(folder,{recursive:true}))
  const file=join(folder,'.env.local')
  assert.equal(devinAdapter(devinEnvironment({},file)).reason,'DEVIN_API_KEY fehlt.')
  await writeFile(file,'DEVIN_API_KEY=cog_file\nDEVIN_ORG_ID=org-file\nOTHER=secret\n')
  assert.deepEqual(devinEnvironment({DEVIN_ORG_ID:'org-environment'},file),{DEVIN_API_KEY:'cog_file',DEVIN_ORG_ID:'org-environment',DEVIN_API_BASE_URL:undefined})
  assert.equal(devinAdapter({DEVIN_API_KEY:'cog_x'}).isConfigured(),true)
  assert.match(devinAdapter({DEVIN_API_KEY:'cog_x',DEVIN_API_BASE_URL:'http://example.org'}).reason,/https/)
})

test('Every Devin state leads to polling, idling or ending',()=>{
  const v3=(status,status_detail)=>stateV3({status,status_detail})
  for (const s of ['new','claimed','running','resuming']) assert.deepEqual(v3(s),{status:'arbeitet'})
  assert.deepEqual(v3('running','waiting_for_user'),{status:'rueckfrage',idle:true})
  assert.deepEqual(v3('running','finished'),{status:'fertig',idle:true})
  assert.deepEqual(v3('suspended','inactivity'),{status:'pausiert',idle:true})
  assert.equal(v3('suspended','out_of_credits').reason,'quota')
  assert.deepEqual(v3('exit'),{status:'beendet',ended:true})
  assert.deepEqual(v3('error'),{status:'fehler',ended:true})
  assert.deepEqual([stateV1('working'),stateV1('blocked'),stateV1('expired')].map(s=>s.status),['arbeitet','rueckfrage','beendet'])
  assert.deepEqual([0,5*60000,60*60000].map(pollInterval),[5,15,60])
  assert.deepEqual([1,2,3,20].map(n=>retryDelay(n)),[5,10,20,300])
  assert.equal(retryDelay(1,120),120)
})

test('The history names people, times and attachments and leaves nothing out of long texts',()=>{
  const origin='https://mitte.de',time=Date.UTC(2026,0,2,3,4)
  assert.equal(linked('![Plan](bild:0123456789abcdef) [@Kim](/os/mitglieder/1)',origin),
    '![Plan](https://mitte.de/api/bilder/0123456789abcdef) [@Kim](https://mitte.de/os/mitglieder/1)')
  const messages=[{created:1,time,name:'Kim',content:'Kurz'},{created:2,time,name:'Max',content:'😀'.repeat(900)},{created:3,time,name:'Kim',content:'@mitgebaut los'}]
  const header=introduction({bot:'mitgebaut',participants:['Kim','Max'],request:messages[2],origin})
  assert.match(header,/privaten Gruppengespräch/)
  const open=introduction({bot:'mitgebaut',participants:['Kim'],request:messages[2],origin,discussion:true})
  assert.match(open,/Diskussion in MITTE OS.*alle Mitglieder/)
  assert.doesNotMatch(open,/privat/)
  let part=0,until=0,text='',first=true
  for (let i=0;i<20;i++) {
    const p=bundle({head:first?header:continuation,messages:messages.filter(m=>m.created>until),part,origin,limit:header.length+300})
    assert.ok(p.text.length<=header.length+300)
    assert.ok(p.text.isWellFormed())
    text+=p.text.slice(first?0:continuation.length)
    ;[part,until,first]=[p.part,p.until||until,false]
    if (p.complete) break
  }
  assert.equal(until,3)
  assert.ok(text.startsWith('Du antwortest als „mitgebaut“'))
  assert.match(text,/Auftrag von Kim:\n@mitgebaut los/)
  assert.match(text,/\[2026-01-02T03:04:00\.000Z\] Kim:\nKurz/)
  assert.equal(text.match(/😀/gu).length,900)
})

test('Only real mentions count',()=>{
  const accounts=[{konto:1,name:'Kim'},{konto:9,name:'mitgebaut',bot:'devin'}]
  const bot=text=>mentionedAccounts(text,accounts).has(9)
  for (const text of ['@mitgebaut bitte','Hallo [@mitgebaut](/os/mitglieder/9)!','@Mitgebaut, los']) assert.ok(bot(text),text)
  for (const text of ['mitgebaut','post@mitgebaut.de','`@mitgebaut`','> @mitgebaut','@mitgebauter']) assert.ok(!bot(text),text)
})

test('Guest replies stay in the group conversation of the people involved',()=>{
  const m=(id,von,an,mehr)=>({id,von,an,zeit:1,inhalt:'x',gelesen:[],...mehr})
  const nachrichten=[m('a','Kim','Max'),m('d','Kim',['Max','Lea']),m('e','mitgebaut',['Kim','Lea','Max'],{bot:'gast'}),m('f','mitgebaut',['Kim','Lea'],{bot:'mitglied'})]
  const self={id:2,name:'Max',persoenlich:{gruppen:{d:1}}}
  const rooms=messageRules.gespraeche(self,nachrichten,['Kim','Max','Lea','mitgebaut']).filter(g=>g.verlauf.length)
  assert.deepEqual(rooms.map(g=>[g.an.join(),g.verlauf.map(x=>x.id).join(''),g.neu.map(x=>x.id).join('')]),[['Kim','a','a'],['Kim,Lea','de','e']])
  const overview=conversations({ich:'Max',profil:self,daten:{nachrichten}},'https://mitte.de')
  assert.deepEqual(overview.map(g=>[[g.mit].flat().join(),g.nachrichten,g.ungelesen]),[['Kim',1,1],['Kim,Lea',2,1]])
})
