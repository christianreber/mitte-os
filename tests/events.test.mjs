import test from 'node:test'
import assert from 'node:assert/strict'
import ICAL from 'ical.js'
import PostalMime from 'postal-mime'
import {calendarMail} from '../apps/api/delivery.mjs'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {registration} from './profile.mjs'
import {localService} from '../apps/api/service.mjs'
import {conferenceAccess,admission,waitingArea} from '../apps/api/conference.mjs'
import {newEvent,changeEvent,calendar,eventLetter} from '../apps/api/events.mjs'
import {checkPoll} from '../apps/api/polls.mjs'
import {pollReference} from '../apps/mcp/presentation.mjs'

const me={id:1,name:'Kim Beispiel',verwaltung:true}
const people=[me.name,'Max Beispiel','Lea Beispiel'].map((name,i)=>({name,konto:i+1,status:'aktiv'}))
const time=Math.ceil(Date.now()/60000)*60000+300000
const place={art:'livekit'}
const plan={titel:'Offene Runde',zeiten:[time,time+3600000],dauer:45,gaeste:[2],ort: place}
const create=(values={},data)=>newEvent({...plan,...values},me,data,people)
const fix={aktion:'festlegen',version:0,zeit: time,ort: place}

test('Central opinion polls require a deadline and a discussion. AI apps can read the label',()=>{
  const poll={optionen:['Ja','Nein'],zentral:true,mehrfach:false,ohneNamen:false,frist:time}
  const question={titel:'Ein Treffen?',person:me.name,umfrage: poll}
  checkPoll(question,null,me)
  assert.equal(pollReference('diskussionen','a',question).umfrage.zentral,true)
  assert.throws(()=>checkPoll({...question,umfrage:{...poll,frist:null}},null,me),{status:400})
  assert.throws(()=>checkPoll({...question},null,{...me,freigabe:true,rechte:['mitte.schreiben','mitte.umfragen']}),{status:403})
  assert.throws(()=>checkPoll({...question,umfrage:{...poll,titel:'Test'}},null,me,'nachrichten'),{status:400})
})

test('Event proposals, locations and invitations are checked on the server',()=>{
  for (const values of [{zeiten:[time,time]},{zeiten:[60000]},{gaeste:[1]},{gaeste:[9]},{gaeste:[2,2]},
    {ort:{art:'link',wert:'kein Link'}},{ort:{art:'link',wert:'http://example.org'}},{ort:{art:'link',wert:'https://kim@example.org'}},{titel:'A\r\nB'}]) {
    assert.throws(()=>create(values),{status:400})
  }
  assert.throws(()=>newEvent({...plan,gaeste:[2,3],alle:true},{...me,verwaltung:false},null,people),{status:403})
  assert.throws(()=>newEvent({...plan,gaeste:[2,3]},{...me,verwaltung:false},null,people),{status:403})
  const source={art:'chat',id:'a'}
  const data={nachrichten:[{id:'a',von:me.name,an:people[1].name}]}
  assert.deepEqual(create({quelle: source},data).kreis,[1,2])
  assert.throws(()=>create({quelle: source,gaeste:[3]},data),{status:403})
  assert.throws(()=>create({quelle: source},{nachrichten:[]}),{status:404})
})

test('A fixed event is confirmed immediately, a single proposal stays open',()=>{
  const source={art:'wissen',id:'artikel'}
  const data={dokumente:[{id:source.id}]}
  const single={zeiten:[time],quelle: source}
  const t=create({...single,fest:true},data)
  assert.equal(t.zeit,time)
  assert.equal(create(single,data).zeit,undefined)
  assert.equal(t.folge,0)
  assert.match(calendar(t,'https://example.org','test@example.org'),/STATUS:CONFIRMED/)
  assert.throws(()=>create({fest:true}),{status:400})
  assert.throws(()=>create({...single,fest:true},{}),{status:404})
  assert.throws(()=>changeEvent(t,{aktion:'antwort',version:0,werte:['ja']},2),{status:409})
  assert.equal(changeEvent(t,{...fix,zeit:time+60000},1).folge,1)
})

test('Concurrent replies are preserved. Only the inviting person may confirm the current state',()=>{
  const t=create()
  const b={aktion:'antwort',version:0,werte:['ja','nein'],vorher:null}
  const a=changeEvent(t,b,1)
  const c=changeEvent(a,{...b,werte:['nein','ja']},2)
  assert.deepEqual(c.antworten,{1:['ja','nein'],2:['nein','ja']})
  assert.equal(c.zeit,undefined)
  assert.throws(()=>changeEvent(c,b,2),{status:409})
  assert.throws(()=>changeEvent(c,fix,1),{status:409})
  assert.throws(()=>changeEvent(c,{...fix,version:2},2),{status:403})
  assert.throws(()=>changeEvent(c,{...fix,version:2,zeit:time+60000},1),{status:400})
  const fixed=changeEvent(c,{...fix,version:2},1)
  assert.throws(()=>changeEvent(fixed,{...b,version:3},2),{status:409})
  assert.throws(()=>changeEvent(fixed,{aktion:'absagen',version:3},3),{status:404})
})

test('Each time can be answered independently, even in two windows',()=>{
  const b={aktion:'antwort',zeit: time,wahl:'ja',vorher:null,version:0}
  const t=create()
  const a=changeEvent(t,b,2)
  assert.deepEqual(a.antworten[2],['ja',null])
  assert.equal(changeEvent(a,b,2).version,1)
  const c=changeEvent(a,{...b,zeit:plan.zeiten[1],wahl:'nein'},2)
  assert.deepEqual(c.antworten[2],['ja','nein'])
  assert.throws(()=>changeEvent(c,{...b,wahl:'vielleicht'},2),{status:409})
  const d=changeEvent(c,{...b,vorher:'ja',wahl:'vielleicht',version:2},2)
  assert.deepEqual(d.antworten[2],['vielleicht','nein'])
  assert.throws(()=>changeEvent(t,b,3),{status:404})
  assert.throws(()=>changeEvent(t,b,1,time),{status:409})
  assert.throws(()=>changeEvent(t,{...b,zeit:time+60000},1),{status:409})
  assert.throws(()=>changeEvent(changeEvent(t,fix,1),b,2),{status:409})
  assert.throws(()=>changeEvent({...t,abgesagt:true},b,1),{status:409})
})

test('Changed proposals keep only votes for unchanged times. Old windows must not shift them',()=>{
  const old={aktion:'antwort',version:0,werte:['ja','nein'],vorher:null}
  const a=changeEvent(create(),old,2)
  const fresh=time+60000
  const b={aktion:'vorschlaege',version:1,zeiten:[plan.zeiten[1],fresh,time]}
  const t=changeEvent(a,b,1)
  assert.deepEqual(t.zeiten,[time,fresh,plan.zeiten[1]])
  assert.deepEqual(t.antworten[2],['ja',null,'nein'])
  const replace=changeEvent(a,{...b,zeiten:[fresh,plan.zeiten[1]]},1)
  assert.deepEqual(replace.antworten[2],[null,'nein'])
  assert.throws(()=>changeEvent(replace,old,1),{status:409})
  assert.throws(()=>changeEvent(replace,{aktion:'antwort',version:1,zeit: time,wahl:'ja',vorher:null},1),{status:409})
  assert.deepEqual(changeEvent(replace,{...old,version:2},1).antworten[1],old.werte)
  assert.deepEqual(changeEvent(a,{...b,zeiten:[fresh]},1).antworten,{})
  assert.throws(()=>changeEvent(a,b,2),{status:403})
  assert.throws(()=>changeEvent(a,{...b,version:0},1),{status:409})
  for (const times of [[],[fresh,fresh],[fresh+1],[60000],Array.from({length:13},(_,i)=>fresh+60000*i)]) {
    assert.throws(()=>changeEvent(a,{...b,zeiten: times},1),{status:400})
  }
  assert.throws(()=>changeEvent(a,{...b,zeiten:[fresh]},1,time),{status:409})
  assert.deepEqual(changeEvent(a,b,1,time).antworten[2],['ja',null,'nein'])
  assert.throws(()=>changeEvent(a,b,1,plan.zeiten[1]),{status:409})
  assert.throws(()=>changeEvent({...a,abgesagt:true},b,1),{status:409})
  assert.throws(()=>changeEvent({...a,zeit: time},b,1),{status:409})
})

test('Fixed events separate attendance from the poll and keep acceptances only if the time is the same',()=>{
  const t=changeEvent(create(),fix,1)
  const yes={aktion:'teilnahme',wahl:'ja',vorher:null,version:1,folge:0}
  assert.throws(()=>changeEvent(t,yes,1),{status:403})
  assert.throws(()=>changeEvent(t,yes,3),{status:404})
  assert.throws(()=>changeEvent(t,{...yes,konto:1},2),{status:400})
  assert.throws(()=>changeEvent(t,yes,2,t.zeit+t.dauer*60000),{status:409})
  const accepted=changeEvent(t,yes,2)
  assert.equal(changeEvent(accepted,yes,2).version,2)
  assert.throws(()=>changeEvent(accepted,{...yes,wahl:'nein'},2),{status:409})
  const rescheduled=changeEvent(accepted,{...fix,version:2,ort:{art:'adresse',wert:'Forum'}},1)
  assert.equal(rescheduled.teilnahmen[2].wahl,'ja')
  const moved=changeEvent(rescheduled,{...fix,version:3,zeit:time+60000},1)
  assert.equal(moved.teilnahmen,undefined)
  assert.throws(()=>changeEvent(moved,yes,2),{status:409})
})

test('Invitations keep their ID on change and cancellation. The link contains no access key',()=>{
  const t=changeEvent(create({titel:'Änderung, '+'ü'.repeat(80)}),fix,1)
  const a=changeEvent(t,{...fix,zeit:time+60000,version:1},1)
  const b=changeEvent(a,{aktion:'absagen',version:2},1)
  for (const [sequence,event] of [t,a,b].entries()) {
    const ics=calendar(event,'http://127.0.0.1:4319','kim@example.org')
    assert.ok(ics.split('\r\n').every(z=>Buffer.byteLength(z)<=75))
    const content=ics.replaceAll('\r\n ','')
    assert.ok(content.includes('UID:'+t.id+'@mitte.de'))
    assert.ok(content.includes('SEQUENCE:'+sequence))
    assert.ok(content.includes(b===event?'METHOD:CANCEL':'METHOD:REQUEST'))
    assert.equal(content.includes('/os/konferenz/'+t.id),event!==b)
    assert.doesNotMatch(content,/token|secret|livekit\.cloud/i)
  }
  assert.throws(()=>changeEvent(b,{...fix,version:3},1),{status:409})
})

test('The calendar mail contains each link exactly once, no image and all guests only for the organizer',async()=>{
  const t=changeEvent(create({gaeste:[2,3]}),fix,1)
  const base='https://example.org'
  const people=[{id:2,name:'Mäx, Beispiel',mail:'max@example.org'},
    {id:3,name:'Lea"\r\nATTENDEE:abc',mail:'lea@example.org'}, {id:4,name:'Keine Einladung',mail:'andere@example.org'}]
  const file=(account,mail)=>calendar(t,base,mail,account,'antwort@example.org',false,people)
  const content=file(1,'kim@example.org')
  assert.ok(content.split('\r\n').every(z=>Buffer.byteLength(z)<=75))
  const entry=new ICAL.Component(ICAL.parse(content)).getFirstSubcomponent('vevent')
  const guests=entry.getAllProperties('attendee')
  assert.deepEqual(guests.map(g=>g.getFirstValue()),['mailto:kim@example.org','mailto:max@example.org','mailto:lea@example.org'])
  assert.deepEqual(guests.map(g=>g.getParameter('partstat')),['ACCEPTED','NEEDS-ACTION','NEEDS-ACTION'])
  assert.equal(guests[1].getParameter('cn'),'Mäx, Beispiel')
  assert.equal(entry.getFirstPropertyValue('location'),base+'/os/konferenz/'+t.id)
  assert.equal(entry.getFirstPropertyValue('description'),'Termindetails und Antworten in MITTE OS → '+base+'/os/termine/'+t.id)
  assert.equal(content.replaceAll('\r\n ','').split(base).length,3)
  assert.doesNotMatch(content,/RSVP=TRUE|andere@example/)
  assert.doesNotMatch(file(2,'max@example.org'),/kim@example|lea@example|andere@example/)
  const letter=eventLetter(t,base,'Kim',false,true)
  const mail=await PostalMime.parse(await calendarMail('kim@example.org',letter.titel,letter.text,letter.html,content,'antwort@example.org'))
  assert.doesNotMatch(mail.html,/cid:|data:image|<img\b/)
  assert.deepEqual(mail.attachments.map(a=>a.mimeType).sort(),['application/ics','text/calendar'])
  assert.equal(mail.attachments.find(a=>a.mimeType==='text/calendar').method,'REQUEST')
})

test('Only after the event ends may each invited person hide the entry for themselves',()=>{
  const t=changeEvent(create(),fix,1)
  const end=time+t.dauer*60000
  const command={aktion:'ausblenden',version:t.version}
  assert.throws(()=>changeEvent(t,command,1,end-1),{status:409})
  assert.throws(()=>changeEvent(t,command,3,end),{status:404})
  const a=changeEvent(t,command,2,end)
  assert.deepEqual(a,{...t,ausgeblendet:[2]})
  assert.deepEqual(changeEvent(a,command,2,end),a)
  assert.deepEqual(changeEvent(a,command,1,end).ausgeblendet,[2,1])
})

test('LiveKit access is valid only for the person, the room and a short join window',async()=>{
  const environment={LIVEKIT_API_KEY:'test',LIVEKIT_API_SECRET:randomUUID(),LIVEKIT_URL:'wss://mitte-test.livekit.cloud'}
  const access=conferenceAccess(environment)
  assert.equal(conferenceAccess({...environment,LIVEKIT_URL:'ws://example.org'}),undefined)
  const t=create()
  const fixed=changeEvent(t,fix,1)
  for (const [event,person,now] of [[t,me],[fixed,{id:3}],[fixed,me,time-16*60000],[fixed,me,time+45*60000],[fixed,me,time+60*60000],[{...fixed,abgesagt:true},me]]) {
    await assert.rejects(admission(event,person,access,now),{status:403})
  }
  const card=await admission(fixed,me,access)
  const data=JSON.parse(Buffer.from(card.token.split('.')[1],'base64url'))
  assert.equal(data.video.room,'termin-'+t.id+'-0')
  assert.equal(data.video.roomJoin,true)
  assert.ok(!data.video.roomAdmin)
  assert.equal(data.video.canPublishData,true)
  assert.equal(data.sub,'mitglied-1')
  assert.ok(data.exp*1000<=Date.now()+120000)
})

test('Changing guests requires the organizer, the current revision and, for chats, the original group',()=>{
  const t=create()
  const command={aktion:'gaeste',gaeste:[3],version:0}
  const context={profil:me,mitglieder:people}
  const change=(t,b,k=1,ctx=context)=>changeEvent(t,b,k,Date.now(),ctx)
  assert.throws(()=>change(t,command,2),{status:403})
  for (const guests of [[],[1],[2,2],[6]]) assert.throws(()=>change(t,{...command,gaeste: guests}),{status:400})
  assert.throws(()=>change(t,{...command,gaeste:[2,3]},1,{...context,profil:{...me,verwaltung:false}}),{status:403})
  const data={nachrichten:[{id:'a',von:me.name,an:people[1].name}]}
  const chat=create({quelle:{art:'chat',id:'a'}},data)
  assert.throws(()=>change(chat,command,1,{...context,daten: data}),{status:403})
  const reply=change(t,{aktion:'antwort',werte:['ja','nein'],version:0},2)
  assert.throws(()=>change(reply,command),{status:409})
  const fresh=change(reply,{...command,version:1})
  assert.deepEqual(fresh.kreis,[1,3])
  assert.deepEqual(fresh.antworten,{})
  const fixed=create({fest:true,zeiten:[time]})
  const alone=change(fixed,{...fix,gaeste:[]})
  assert.deepEqual(alone.kreis,[1])
  assert.equal(alone.terminstand,fixed.geaendert)
  assert.throws(()=>change(alone,{aktion:'teilnahme',wahl:'ja',version:1,vorher:null,folge:0},2),{status:404})
})

test('Admitted guests survive a brief disruption after the last status request',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const access={key:'test',secret:randomUUID(),url:'ws://127.0.0.1:7880',lokal:true}
  const event=create({fest:true,zeiten:[time]})
  const guest={id:3,name:'Lea'}
  const w=waitingArea(access,()=>event,{getParticipant:async()=>({state:2})})
  const {anfrage: request}=await w.bearbeiten(event.id,guest,{aktion:'anfragen'})
  await w.bearbeiten(event.id,me,{aktion:'zulassen',anfrage: request})
  const retrieve=action=>w.bearbeiten(event.id,guest,{aktion: action,anfrage: request})
  await retrieve('beitreten')
  // The check starts after 15 seconds and expires after another ten.
  t.mock.timers.tick(15000+10000+55000)
  assert.equal((await retrieve('status')).status,'verbunden')
  await assert.rejects(retrieve('beitreten'),{status:403})
  t.mock.timers.tick(120000)
  await assert.rejects(retrieve('status'),{status:404})
})

test('Only invitees in the call may grant admission. The approval is personal, single-use and limited to the room',async()=>{
  const access={key:'test',secret:randomUUID(),url:'ws://127.0.0.1:7880',lokal:true}
  let t=create({fest:true,zeiten:[time]})
  const max={id:2,name:'Max'},lea={id:3,name:'Lea'}
  const live={getParticipant:async(room,id)=>({state:id==='mitglied-2'?2:3})}
  const w=waitingArea(access,()=>t,live)
  const r=(who,action,request)=>w.bearbeiten(t.id,who,{aktion: action,anfrage: request})
  const {anfrage: request}=await r(lea,'anfragen')
  assert.deepEqual((await r(max,'liste')).anfragen,[{anfrage: request,name:'Lea'}])
  await assert.rejects(r(me,'zulassen',request),{status:403})
  await assert.rejects(r(lea,'zulassen',request),{status:403})
  await assert.rejects(r(max,'status',request),{status:404})
  const result=await Promise.allSettled([r(max,'zulassen',request),r(max,'ablehnen',request)])
  assert.deepEqual(result.map(e=>e.status),['fulfilled','rejected'])
  const {raum: room}=await r(lea,'status',request)
  assert.deepEqual(room,{folge:0,schluss:time+60*60000})
  const card=await r(lea,'beitreten',request)
  const data=JSON.parse(Buffer.from(card.token.split('.')[1],'base64url'))
  assert.equal(data.sub,'mitglied-3')
  assert.equal(data.video.room,'termin-'+t.id+'-0')
  assert.ok(!data.video.roomAdmin)
  await assert.rejects(r(lea,'beitreten',request),{status:403})
  assert.deepEqual(t.kreis,[1,2])
  t={...t,folge:1}
  await assert.rejects(r(lea,'status',request),{status:404})
  const fresh=await r(lea,'anfragen')
  await r(max,'ablehnen',fresh.anfrage)
  await assert.rejects(r(lea,'beitreten',fresh.anfrage),{status:403})
  t={...t,abgesagt:true}
  await assert.rejects(r(lea,'anfragen'),{status:404})
})

test('Cancellation and a new time close the previous video room, a new guest list only revokes individuals\' access',async()=>{
  const access={key:'test',secret:randomUUID(),url:'ws://127.0.0.1:7880',lokal:true}
  const t=create({fest:true,zeiten:[time],gaeste:[2,3]})
  const room='termin-'+t.id+'-0'
  let calls=[],error
  const w=waitingArea(access,()=>t,{
    async deleteRoom(name) {
      calls.push(['schliessen',name])
      if (error) throw error
    },
    async removeParticipant(name,id){calls.push(['entfernen',name,id])}
  })
  const sync=async(command,old=t)=>{
    calls=[]
    await w.sync(old,changeEvent(old,{version:old.version,...command},1,Date.now(),{profil:me,daten:null,mitglieder:people}))
    return calls
  }
  assert.deepEqual(await sync({aktion:'absagen'}),[['schliessen',room]])
  assert.deepEqual(await sync({...fix,zeit:time+3600000}),[['schliessen',room]])
  assert.deepEqual(await sync({...fix,ort:{art:'adresse',wert:'Forum'}}),[['schliessen',room]])
  assert.deepEqual(await sync({...fix,gaeste:[2]}),[['entfernen',room,'mitglied-3']])
  // Before admission there is no room yet. An empty room must not prevent the cancellation.
  const later=create({fest:true,zeiten:[time+86400000]})
  assert.deepEqual(await sync({aktion:'absagen'},later),[])
  error=Object.assign(new Error(),{code:'not_found'})
  assert.deepEqual(await sync({aktion:'absagen'}),[['schliessen',room]])
})

test('Local invitations are private, duplicate submissions do not create a second event',async t=>{
  const service=localService(':memory:')
  service.listen(0,'127.0.0.1')
  await once(service,'listening')
  t.after(()=>new Promise(r=>service.close(r)))
  const origin='http://127.0.0.1:'+service.address().port
  const user=[]
  for (const p of people) {
    const r=await fetch(origin+'/registrieren',{method:'POST',redirect:'manual',headers:{origin},
      body:registration({name:p.name,mail:'test'+p.konto+'@example.org',passwort:randomUUID()})})
    assert.equal(r.status,303)
    const cookie=r.headers.get('set-cookie').split(';')[0]
    user.push((target,method='GET',input)=>fetch(origin+target,{method,headers:{cookie,origin,
      'X-Mitte-Profil':String(p.konto),'Content-Type':'application/json'},body:JSON.stringify(input)}))
  }
  const [a,b,c]=user
  const command={...plan,vorgang:randomUUID()}
  const url='/api/termine'
  const created=await (await a(url,'POST',command)).json()
  const path=url+'/'+created.id
  assert.equal((await (await a(url,'POST',command)).json()).id,created.id)
  const list=await (await b(url)).json()
  assert.equal(list.length,1)
  assert.equal(list[0].teilnehmerMails,undefined)
  assert.deepEqual((await (await b(path)).json()).teilnehmerMails,{1:'test1@example.org',2:'test2@example.org'})
  assert.equal((await c(path)).status,404)
  assert.deepEqual(await (await c(url)).json(),[])
  assert.equal((await b(path,'PUT',fix)).status,403)
  assert.equal((await a(path,'PUT',fix)).status,200)
  assert.equal((await b(path+'/kalender.ics')).status,200)
  const mail=await b(path+'/vorschau')
  assert.match(await mail.text(),/Zum Videoanruf/)
  assert.match(mail.headers.get('content-security-policy'),/script-src 'none'/)
  assert.equal((await c(path+'/vorschau')).status,404)
  assert.equal((await c(path+'/kalender.ics')).status,404)
  assert.equal((await c(path+'/einlass','POST')).status,404)
  assert.equal((await c('/os/konferenz/'+created.id)).status,404)
  assert.match((await b('/os/konferenz/'+created.id)).headers.get('permissions-policy'),/camera=\(self\)/)
  assert.match((await b('/os/termine')).headers.get('permissions-policy'),/camera=\(\)/)
  assert.ok(!(await (await b('/api/stand')).text()).includes(created.id))
})
