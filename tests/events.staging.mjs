import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {S3Client} from '@aws-sdk/client-s3'
import {receiver,handler} from '../apps/staging/inbox.mjs'
import {testReply} from './event-mailbox.mjs'
import {eventManagement} from '../apps/staging/events.mjs'
import {planEventMail} from '../apps/staging/event-mail.mjs'

const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}
const place={art:'livekit'}
const time=Math.ceil(Date.now()/60000)*60000+300000
const plan={titel:'Offene Runde',zeiten:[time],dauer:45,gaeste:[2],ort: place}

async function environment(t,testMode=true,access=video,testDelivery=false,localPreview=false,liveEvents=false) {
  const u=await testEnvironment(t,0,false,testMode,'127.0.0.1',undefined,access,testDelivery,localPreview,liveEvents)
  async function signIn(name) {
    const mail=name.toLowerCase()+'@example.org',uid=randomUUID(),password=randomUUID()
    u.konten.set(uid,password)
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4) RETURNING id',[mail,name,uid,onSignIn({meinungen:revision})])
    const browser=u.browser()
    await browser('/anmelden',{mail,passwort: password})
    const r=await browser('/zweiter-faktor',{code:'123456'})
    const cookie=r.headers.get('set-cookie').split(';')[0]
    return (route,method='GET',command,account=id)=>fetch(u.ort+route,{method,headers:{
      cookie,origin:u.ursprung,'x-mitte-profil':String(account),'Content-Type':'application/json'
    },body:JSON.stringify(command),redirect:'manual'})
  }
  return {...u,kim:await signIn('Kim'),max:await signIn('Max'),lea:await signIn('Lea')}
}

test('Staging separates events and video from the general state and from uninvited accounts',async t=>{
  const {kim,max,lea,post: mails,pool,browser}=await environment(t)
  const path='/api/termine'
  assert.equal((await browser()(path)).status,401)
  assert.equal((await (await kim('/api/stand')).json()).profil.konferenz,'cloud')
  assert.equal((await kim(path,'POST',plan,2)).status,401)
  const fresh={...plan,vorgang:randomUUID()}
  const replies=await Promise.all([kim(path,'POST',fresh),kim(path,'POST',fresh)])
  for (const r of replies) assert.equal(r.status,200)
  const route=path+'/'+fresh.vorgang,room='/os/konferenz/'+fresh.vorgang
  const inBrowser=await browser()('/os/im-browser/konferenz/'+fresh.vorgang+'?weiter=https://example.org')
  assert.equal(inBrowser.status,303)
  assert.equal(inBrowser.headers.get('location'),room)
  assert.equal((await browser()(room)).headers.get('location'),'/anmelden?weiter='+encodeURIComponent(room))
  const list=await (await max(path)).json()
  assert.equal(list.length,1)
  assert.equal(list[0].teilnehmerMails,undefined)
  assert.deepEqual(await (await lea(path)).json(),[])
  assert.doesNotMatch(await (await max('/api/stand')).text(),/Offene Runde/)
  assert.equal((await max(route+'/einlass','POST')).status,403)
  const choice={aktion:'antwort',version:0,werte:['ja'],vorher:null}
  const both=await Promise.all([kim(route,'PUT',choice),max(route,'PUT',choice)])
  assert.deepEqual(both.map(r=>r.status),[200,200])
  assert.equal((await max(route,'PUT',choice)).status,409)
  const fixed={aktion:'festlegen',version:2,zeit: time,ort: place}
  assert.equal((await max(route,'PUT',fixed)).status,403)
  assert.equal((await kim(route,'PUT',{...fixed,version:1})).status,409)
  assert.equal((await kim(route,'PUT',fixed)).status,200)
  for (const target of [route,route+'/kalender.ics',route+'/vorschau']) assert.equal((await lea(target)).status,404)
  const lobby=await (await lea(room)).text()
  assert.match(lobby,/Einlass anfragen/)
  assert.match(lobby,/data-profile="%5B%5D"/)
  assert.doesNotMatch(lobby,/Offene Runde|Kim|Max|example\.org/)
  const request=await (await lea(route+'/wartebereich','POST',{aktion:'anfragen'})).json()
  assert.equal(request.status,'wartet')
  assert.equal((await lea(route+'/wartebereich','POST',{...request,aktion:'zulassen'})).status,403)
  assert.equal((await lea(route+'/wartebereich','POST',{...request,aktion:'beitreten'})).status,403)
  assert.equal((await lea(route+'/wartebereich','POST',{...request,aktion:'zurueckziehen'})).status,200)
  assert.equal((await lea(route+'/einlass','POST')).status,404)
  assert.equal((await lea(route,'PUT',choice)).status,404)
  const page=await max(room)
  assert.match(page.headers.get('permissions-policy'),/camera=\(self\), microphone=\(self\)/)
  const html=await page.text()
  assert.match(html,/data-konto="2"/)
  const people=JSON.parse(decodeURIComponent(html.match(/data-profile="([^"]+)"/)[1]))
  assert.deepEqual(people.sort((a,b)=>a.konto-b.konto),[
    {konto:1,name:'Kim',foto:null},{konto:2,name:'Max',foto:null}
  ])
  assert.match((await max('/os/termine')).headers.get('permissions-policy'),/camera=\(\)/)
  assert.match((await max('/os/livekit.js')).headers.get('content-type'),/javascript/)
  const card=await (await max(route+'/einlass','POST')).json()
  const token=JSON.parse(Buffer.from(card.token.split('.')[1],'base64url'))
  assert.equal(token.video.room,'staging-termin-'+fresh.vorgang+'-0')
  assert.equal(token.sub,'mitglied-2')
  assert.equal(token.video.canPublishData,true)
  assert.ok(!token.video.roomAdmin)
  const ics=(await (await max(route+'/kalender.ics')).text()).replaceAll('\r\n ','')
  assert.ok(ics.includes('https://staging.mitte.de'+room))
  assert.doesNotMatch(ics,/kim@|\.livekit\.cloud|token=/)
  assert.ok((await (await max(route+'/vorschau')).text()).includes('https://staging.mitte.de'+room))
  assert.equal((await kim(route,'PUT',{aktion:'absagen',version:3})).status,200)
  assert.deepEqual((await (await max(route)).json()).teilnehmerMails,{1:'kim@example.org',2:'max@example.org'})
  assert.equal((await max(route+'/einlass','POST')).status,403)
  assert.equal((await max(room)).status,404)
  const remove={aktion:'ausblenden',version:4}
  assert.equal((await lea(route,'PUT',remove)).status,404)
  assert.equal((await max(route,'PUT',{...remove,perMail:true})).status,400)
  for (let i=0;i<2;i++) {
    const reply=await max(route,'PUT',remove)
    assert.equal(reply.status,200)
    assert.ok(!('ausgeblendet' in await reply.json()))
  }
  assert.ok(!(await (await max('/api/termine')).json()).some(t=>t.id===fresh.vorgang))
  assert.ok((await (await kim('/api/termine')).json()).some(t=>t.id===fresh.vorgang && !('ausgeblendet' in t)))
  assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis')).rowCount,0)
  assert.equal(mails.length,0)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=2')
  assert.equal((await max(route)).status,401)
  assert.deepEqual((await (await kim(route)).json()).teilnehmerMails,{1:'kim@example.org'})
})

test('Fixed events from article comments are available in the calendar immediately and only to invitees',async t=>{
  const {kim,max,lea,pool,post: mails}=await environment(t)
  const id=randomUUID()
  const fixed={...plan,fest:true,vorgang:randomUUID(),quelle:{art:'wissen',id}}
  const path='/api/termine'
  assert.equal((await kim(path,'POST',fixed)).status,404)
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES ('dokumente',$1,1,1,$2)",
    [id,{id,fassungen:[{id:randomUUID(),titel:'Thema',inhalt:'Artikel',person:'Kim',zeit:Date.now()}]}])
  for (let i=0;i<2;i++) assert.equal((await (await kim(path,'POST',fixed)).json()).zeit,time)
  assert.equal((await (await max(path)).json()).length,1)
  const file=path+'/'+fixed.vorgang+'/kalender.ics'
  assert.equal((await max(file)).status,200)
  assert.equal((await lea(file)).status,404)
  assert.equal(mails.length,0)
})

test('Invitations from chats are tied to fixed accounts. AI apps get no write access',async t=>{
  const {kim,max,lea,pool}=await environment(t)
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,empfang,inhalt) VALUES ('nachrichten',$1,1,1,2,$2)",
    [id,{id,von:'Kim',an:'Max',inhalt:'Treffen?',gelesen:[]}])
  const fromChat={...plan,quelle:{art:'chat',id}}
  assert.equal((await lea('/api/termine','POST',fromChat)).status,404)
  assert.equal((await kim('/api/termine','POST',{...fromChat,gaeste:[3]})).status,403)
  assert.equal((await kim('/api/termine','POST',fromChat)).status,200)
  assert.equal((await (await max('/api/termine')).json()).length,1)
  assert.throws(()=>eventManagement(pool).schreiben(null,plan,{id:1,freigabe:'App'}),{status:403})
})

test('The local preview connects events and member administration without cloud or event sending',async t=>{
  const local={...video,url:'ws://127.0.0.1:7880',lokal:true}
  const {kim}=await environment(t,false,local,false,true)
  const {profil: profile}=await (await kim('/api/stand')).json()
  assert.equal(profile.konferenz,'lokal')
  assert.ok(!profile.testbetrieb)
  assert.equal((await kim('/api/termine','POST',plan)).status,200)
  assert.equal((await kim('/api/termine','POST',{...plan,perMail:true})).status,409)
  const without=await environment(t,false,video,false,true)
  assert.equal((await without.kim('/api/termine','POST',plan)).status,409)
})

test('The main service stays without event preview, without video access in-person meetings are possible',async t=>{
  const {kim}=await environment(t,false)
  assert.equal((await kim('/api/termine')).status,404)
  assert.equal((await kim('/os/livekit.js')).status,404)
  assert.equal((await (await kim('/api/stand')).json()).profil.konferenz,undefined)
  const without=await environment(t,true,null)
  assert.equal((await without.kim('/api/termine','POST',plan)).status,409)
  assert.equal((await without.kim('/api/termine','POST',{...plan,ort:{art:'adresse',wert:'Forum'}})).status,200)
})

test('The main service separates video rooms, event data and calendar replies from test operation',async t=>{
  const {kim,max,post: mails,pool,ausgang: exit,terminschluessel: eventKey}=await environment(t,false,video,true,false,true)
  const profile=(await (await kim('/api/stand')).json()).profil
  assert.ok(!profile.testbetrieb && profile.terminversand && !profile.terminTestpost)
  assert.equal(profile.konferenz,'cloud')
  const id=randomUUID()
  const route='/api/termine/'+id
  assert.equal((await kim('/api/termine','POST',{...plan,vorgang:id,fest:true,perMail:true})).status,200)
  await exit.warten()
  assert.equal(mails.length,2)
  assert.match(mails[1].optionen.antwort,/^l-[0-9a-f]{48}@antwort\.mitte\.de$/)
  assert.ok(mails[1].text.includes('https://mitte.de/os/konferenz/'+id))
  const card=await (await max(route+'/einlass','POST')).json()
  assert.equal(JSON.parse(Buffer.from(card.token.split('.')[1],'base64url')).video.room,'termin-'+id+'-0')
  const testService=eventManagement(pool)
  assert.deepEqual(await testService.liste(2),[])
  assert.equal(await testService.raum(id),undefined)
  await assert.rejects(testService.holen(id,1),{status:404})
  const {ses,roh: raw}=testReply(mails[1],'ACCEPTED')
  const reply=await receiver(ses,raw,eventKey)
  assert.equal((await max('/api/termine/kalenderantwort','POST',reply)).status,204)
  assert.equal((await (await kim(route)).json()).teilnahmen[2].wahl,'ja')
})

test('Individual replies stay silent. Changed times reach only the current guests',async t=>{
  const {kim,max,lea,post: mails,ausgang: exit}=await environment(t,true,video,true)
  const id=randomUUID(),path='/api/termine/'+id
  const later=time+3600000
  assert.equal((await kim('/api/termine','POST',{...plan,vorgang:id,zeiten:[time,later]})).status,200)
  const reply={aktion:'antwort',zeit: time,wahl:'ja',vorher:null,version:0}
  const both=await Promise.all([max(path,'PUT',reply),max(path,'PUT',{...reply,zeit:later,wahl:'nein'})])
  assert.deepEqual(both.map(r=>r.status),[200,200])
  await exit.warten()
  assert.equal(mails.length,0)
  const change={aktion:'vorschlaege',version:2,zeiten:[time,time+60000,later],perMail:true}
  assert.equal((await max(path,'PUT',change)).status,403)
  assert.equal((await lea(path,'PUT',change)).status,404)
  assert.equal((await kim(path,'PUT',change)).status,200)
  await exit.warten()
  assert.deepEqual(mails.map(p=>p.mail),['max@example.org'])
  assert.deepEqual((await (await max(path)).json()).antworten[2],['ja',null,'nein'])
  assert.equal((await kim(path,'PUT',{...change,version:3,zeiten:[time,later],gaeste:[3]})).status,200)
  await exit.warten()
  assert.deepEqual(mails.map(p=>p.mail),['max@example.org','lea@example.org'])
  assert.equal((await max(path)).status,404)
  assert.deepEqual((await (await lea(path)).json()).antworten,{})
})

test('Changed times go only to guests with pending replies. New guests get the first invitation',async t=>{
  const {kim,max,lea,post: mails,ausgang: exit}=await environment(t,true,video,true)
  const id=randomUUID(),path='/api/termine/'+id
  const later=time+3600000
  assert.equal((await kim('/api/termine','POST',{...plan,vorgang:id,zeiten:[time,later],perMail:true})).status,200)
  await exit.warten()
  assert.deepEqual(mails.map(p=>p.mail),['max@example.org'])
  assert.match(mails[0].titel,/Termin finden · Offene Runde/)
  assert.equal((await max(path,'PUT',{aktion:'antwort',version:0,werte:['ja','nein'],vorher:null})).status,200)
  const change=async(version,times,guests)=>{
    assert.equal((await kim(path,'PUT',{aktion:'vorschlaege',version,zeiten: times,...guests && {gaeste: guests},perMail:true})).status,200)
    await exit.warten()
  }
  await change(1,[later])
  assert.equal(mails.length,1)
  await change(2,[time+60000,later])
  await change(3,[time+120000,later],[3])
  assert.deepEqual(mails.slice(1).map(p=>p.mail),['max@example.org','lea@example.org'])
  assert.match(mails[1].titel,/Zeiten geändert · Offene Runde/)
  assert.match(mails[1].text,/Kim hat die Zeitvorschläge geändert/)
  assert.match(mails[2].titel,/Termin finden · Offene Runde/)
  assert.equal((await lea(path)).status,200)
})

test('Anyone who answers everything during sending gets no mail about changed times',async t=>{
  const {kim,lea,versand: delivery,post: mails,ausgang: exit,pool}=await environment(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES('jonas@example.org','Jonas',$1,$2)",[randomUUID(),onSignIn({meinungen:revision})])
  const id=randomUUID(),path='/api/termine/'+id
  assert.equal((await kim('/api/termine','POST',{...plan,vorgang:id,gaeste:[2,3],perMail:true})).status,200)
  await exit.warten()
  assert.equal(mails.length,2)
  const send=delivery.senden,reached=Promise.withResolvers(),free=Promise.withResolvers()
  delivery.senden=async(...a)=>{ reached.resolve(); await free.promise; return send(...a) }
  const times=[time,time+60000]
  assert.equal((await kim(path,'PUT',{aktion:'vorschlaege',version:0,zeiten: times,perMail:true})).status,200)
  await reached.promise
  assert.equal((await lea(path,'PUT',{aktion:'antwort',version:1,werte:['ja','nein'],vorher:null})).status,200)
  free.resolve()
  await exit.warten()
  assert.deepEqual(mails.slice(2).map(p=>p.mail),['max@example.org'])
  assert.match(mails[2].titel,/Zeiten geändert/)
  const {rows:[{inhalt: content}]}=await pool.query('SELECT inhalt FROM mitte.termin WHERE id=$1',[id])
  assert.equal(content.post,undefined)
})

test('A first invitation still waiting remains the first invitation after changed times',()=>{
  const old={zeiten:[time],von:1,kreis:[1,2,3],antworten:{},folge:0,post:{offen:[2]}}
  const fresh={...old,zeiten:[time,time+60000],vorschlagsversion:1}
  planEventMail(fresh,true,old)
  assert.deepEqual([fresh.post.offen,fresh.post.zeitwechsel],[[2,3],[3]])
  const guests={...fresh,kreis:[1,2,3,4]}
  planEventMail(guests,true,fresh)
  assert.deepEqual([guests.post.offen,guests.post.zeitwechsel],[[2,3,4],[3]])
})

test('Fixed events also reach the organizer, scheduling polls only guests. The general outbox stays separate',async t=>{
  const {kim,max,lea,pool,post: mails,ausgang: exit}=await environment(t,true,video,true)
  const target='/api/termine'
  assert.equal((await (await kim('/api/stand')).json()).profil.terminversand,true)
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status) VALUES(2,'direkt','nachrichten','offen')")
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ('jonas@example.org','Jonas',$1,$2)",[randomUUID(),onSignIn({meinungen:revision})])
  const fresh={...plan,gaeste:[2,3],vorgang:randomUUID(),perMail:true}
  const path=target+'/'+fresh.vorgang
  const first=await kim(target,'POST',fresh)
  assert.equal(first.status,200)
  assert.ok(!('post' in await first.json()))
  assert.equal((await kim(target,'POST',fresh)).status,200)
  await exit.warten()
  assert.deepEqual(mails.map(p=>p.mail),['max@example.org','lea@example.org'])
  assert.match(mails[0].html,/Verfügbarkeit angeben/)
  assert.doesNotMatch(mails[0].html,/wurde nicht versendet|lea@example/)
  assert.equal(mails[0].optionen.kalender,undefined)
  assert.equal((await max(path,'PUT',{aktion:'antwort',version:0,werte:['ja']})).status,200)
  const fixed={aktion:'festlegen',version:1,zeit: time,ort: place,perMail:true}
  assert.equal((await max(path,'PUT',fixed)).status,403)
  assert.equal((await kim(path,'PUT',fixed)).status,200)
  await exit.warten()
  assert.deepEqual(mails.slice(2).map(p=>p.mail),['kim@example.org','max@example.org','lea@example.org'])
  assert.match(mails[2].text,/organisierst/)
  assert.match(mails[2].optionen.kalender,/PARTSTAT=ACCEPTED/)
  const organisation=mails[2].optionen.kalender.replaceAll('\r\n ','')
  assert.match(organisation,/CN="Max".*PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:max@example.org/)
  assert.match(organisation,/CN="Lea".*PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:lea@example.org/)
  assert.equal(await (await kim(path+'/kalender.ics')).text(),mails[2].optionen.kalender)
  assert.match(mails[3].text,/https:\/\/staging.mitte.de\/os\/konferenz\//)
  assert.match(mails[3].html,/Zu- oder absagen/)
  const invitation=mails[3].optionen.kalender.replaceAll('\r\n ','')
  assert.match(invitation,/METHOD:REQUEST/)
  assert.match(invitation,/mailto:max@example.org/)
  assert.doesNotMatch(invitation,/lea@example|kim@example/)
  const setting={art:'mail',schalter:'termin',aktiv:false}
  assert.equal((await lea('/api/persoenlich','PUT',setting)).status,200)
  assert.equal((await kim(path,'PUT',{...fixed,version:2,zeit:time+60000})).status,200)
  await exit.warten()
  assert.deepEqual(mails.slice(5).map(p=>p.mail),['kim@example.org','max@example.org'])
  assert.match(mails[6].optionen.kalender,/SEQUENCE:1/)
  assert.equal((await kim(path,'PUT',{aktion:'absagen',version:3,perMail:true})).status,200)
  await exit.warten()
  assert.deepEqual(mails.slice(7).map(p=>p.mail),['kim@example.org','max@example.org'])
  assert.match(mails[8].optionen.kalender,/METHOD:CANCEL/)
  assert.doesNotMatch(mails[8].text,/konferenz/)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='offen'")).rowCount,1)
  assert.equal((await pool.query("SELECT 1 FROM mitte.termin WHERE inhalt ? 'post'")).rowCount,0)
})

test('Changing guests in a fixed event changes visibility, sends targeted calendar mail and keeps other acceptances',async t=>{
  const {kim,max,lea,pool,post: mails,ausgang: exit}=await environment(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ('jonas@example.org','Jonas',$1,$2)",[randomUUID(),onSignIn({meinungen:revision})])
  const fixed={...plan,fest:true,vorgang:randomUUID(),zeiten:[time+3600000],perMail:true,gaeste:[2,3]}
  const route='/api/termine/'+fixed.vorgang
  assert.equal((await kim('/api/termine','POST',fixed)).status,200)
  await exit()
  assert.equal(mails.length,3)
  const file=await (await kim(route+'/kalender.ics?eintrag=1')).text()
  assert.match(file,/CLASS:PRIVATE/)
  assert.doesNotMatch(file,/METHOD:|ATTENDEE|ORGANIZER|@example.org/)
  assert.match(mails[0].text,/In Kalender eintragen/)
  const acceptance={aktion:'teilnahme',wahl:'ja',vorher:null,version:0,folge:0}
  assert.equal((await max(route,'PUT',acceptance)).status,200)
  assert.equal((await lea(route,'PUT',acceptance)).status,200)
  const change={aktion:'festlegen',zeit:fixed.zeiten[0],ort: place,gaeste:[2,4],version:2,perMail:true}
  assert.equal((await max(route,'PUT',change)).status,403)
  assert.equal((await kim(route,'PUT',change)).status,200)
  await exit()
  assert.deepEqual(mails.slice(3).map(p=>p.mail),['kim@example.org','jonas@example.org','lea@example.org'])
  assert.match(mails[3].optionen.kalender.replaceAll('\r\n ',''),/CN="Max".*PARTSTAT=ACCEPTED/)
  assert.doesNotMatch(mails[3].optionen.kalender,/lea@example|RSVP=TRUE/)
  assert.match(mails[4].optionen.kalender,/METHOD:REQUEST/)
  assert.match(mails[5].optionen.kalender,/METHOD:CANCEL/)
  assert.doesNotMatch(mails[5].text+mails[5].optionen.kalender,/konferenz|Jonas|jonas@example|max@example/)
  assert.equal((await pool.query("SELECT 1 FROM mitte.termin WHERE inhalt ? 'statusAb'")).rowCount,0)
  assert.equal((await lea(route)).status,404)
  assert.equal((await lea(route+'/kalender.ics')).status,404)
  const current=await (await max(route)).json()
  assert.deepEqual(Object.keys(current.teilnahmen),['2'])
  assert.equal(current.teilnahmen[2].wahl,'ja')
  assert.equal(current.folge,0)
  assert.equal((await kim(route,'PUT',change)).status,409)
  assert.equal((await kim(route,'PUT',{...change,gaeste:[2,3],version:3})).status,200)
  await exit()
  assert.equal(mails[7].mail,'lea@example.org')
  assert.match(mails[7].optionen.kalender,/SEQUENCE:2/)
  assert.match(mails[7].optionen.kalender,/PARTSTAT=NEEDS-ACTION/)
  assert.equal((await lea(route)).status,200)
})

test('Replies from calendar and browser update only the organizer, in bundles',async t=>{
  const {kim,max,lea,post: mails,ausgang: exit,terminschluessel: eventKey,pool}=await environment(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ('jonas@example.org','Jonas',$1,$2)",[randomUUID(),onSignIn({meinungen:revision})])
  const fixed={...plan,gaeste:[2,3],fest:true,vorgang:randomUUID(),perMail:true}
  const route='/api/termine/'+fixed.vorgang
  const deliver=async()=>{
    await pool.query("UPDATE mitte.termin SET inhalt=jsonb_set(inhalt,'{statusAb}','0') WHERE inhalt ? 'statusAb'")
    await exit()
  }
  assert.equal((await kim('/api/termine','POST',fixed)).status,200)
  await exit()
  const reply=async(choice,time)=>{
    const {ses,roh: raw}=testReply(mails[1],choice,time)
    const data=await receiver(ses,raw,eventKey)
    assert.equal((await max('/api/termine/kalenderantwort','POST',data)).status,204)
  }
  const now=Date.now()
  await reply('ACCEPTED',now)
  const maybe={aktion:'teilnahme',wahl:'vielleicht',vorher:null,version:0,folge:0}
  assert.equal((await lea(route,'PUT',maybe)).status,200)
  assert.ok(!('statusAb' in await (await kim(route)).json()))
  await exit()
  assert.equal(mails.length,3)
  await deliver()
  assert.deepEqual(mails.slice(3).map(p=>p.mail),['kim@example.org'])
  const entry=i=>mails[i].optionen.kalender.replaceAll('\r\n ','')
  const sameEvent=i=>entry(i).match(/^(UID|SEQUENCE|ORGANIZER|DTSTART):.+$/gm)
  assert.deepEqual(sameEvent(3),sameEvent(0))
  assert.ok(entry(3).match(/DTSTAMP:.+/)[0]>entry(0).match(/DTSTAMP:.+/)[0])
  assert.equal(mails[3].optionen.antwort,mails[0].optionen.antwort)
  assert.match(entry(3),/CN="Max".*PARTSTAT=ACCEPTED/)
  assert.match(entry(3),/CN="Lea".*PARTSTAT=TENTATIVE/)
  assert.doesNotMatch(entry(3),/RSVP=TRUE/)
  assert.match(mails[3].titel,/Gästeliste aktualisiert/)
  await reply('ACCEPTED',now+1000)
  await deliver()
  assert.equal(mails.length,4)
  await reply('DECLINED',now+2000)
  await deliver()
  assert.equal(mails.length,5)
  assert.equal(mails[4].mail,'kim@example.org')
  assert.match(entry(4),/CN="Max".*PARTSTAT=DECLINED/)
  assert.equal((await kim('/api/persoenlich','PUT',{art:'mail',schalter:'termin',aktiv:false})).status,200)
  await reply('ACCEPTED',now+3000)
  await deliver()
  assert.equal(mails.length,5)
})

test('Guests invited later can reply via their own calendar revision',async t=>{
  const {kim,lea,post: mails,ausgang: exit,terminschluessel: eventKey,pool}=await environment(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ('jonas@example.org','Jonas',$1,$2)",[randomUUID(),onSignIn({meinungen:revision})])
  const fixed={...plan,fest:true,vorgang:randomUUID(),perMail:true}
  const route='/api/termine/'+fixed.vorgang
  assert.equal((await kim('/api/termine','POST',fixed)).status,200)
  await exit()
  const change={aktion:'festlegen',ort: place,zeit: time,gaeste:[2,3],version:0,perMail:true}
  assert.equal((await kim(route,'PUT',change)).status,200)
  await exit()
  const invitation=mails.find(p=>p.mail==='lea@example.org')
  assert.match(invitation.optionen.kalender,/SEQUENCE:1/)
  const {ses,roh: raw}=testReply(invitation,'ACCEPTED')
  const reply=await receiver(ses,raw,eventKey)
  assert.equal((await lea('/api/termine/kalenderantwort','POST',reply)).status,204)
  const current=await (await kim(route+'/kalender.ics')).text()
  assert.match(current.replaceAll('\r\n ',''),/CN="Lea".*PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:lea@example.org/)
  assert.equal((await (await kim(route)).json()).teilnahmen[3].wahl,'ja')
})

for (const [prefix,domain] of [['t-','https://staging.mitte.de'],['l-','https://mitte.de']]) {
test('The calendar receiver separates application mail and passes on only matching replies '+domain,async t=>{
  const old=process.env
  process.env={...old,MITTE_POST_EIMER:'lokal'}
  delete process.env.MITTE_TERMINPOST_GEHEIMNIS
  delete process.env.MITTE_LIVE_TERMINPOST_GEHEIMNIS
  process.env[prefix==='t-'?'MITTE_TERMINPOST_GEHEIMNIS':'MITTE_LIVE_TERMINPOST_GEHEIMNIS']=randomUUID()
  delete process.env.MITTE_POST_GEHEIMNIS
  t.after(()=>{process.env=old})
  const address=prefix+'a'.repeat(48)+'@antwort.mitte.de'
  const calendar='BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:'+randomUUID()+'@mitte.de\r\nSEQUENCE:0\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'
  const {ses,roh: raw}=testReply({mail:'kim@example.org',optionen:{antwort:address,kalender: calendar}},'ACCEPTED')
  const read=t.mock.method(S3Client.prototype,'send',async command=>{
    assert.deepEqual(command.input,{Bucket:'lokal',Key:'eingang/'+ses.mail.messageId})
    return {Body:{transformToByteArray:async()=>raw},ContentLength:raw.length}
  })
  const handover=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,domain+'/api/termine/kalenderantwort')
    assert.equal(options.headers.Origin,domain)
    assert.equal(JSON.parse(JSON.parse(options.body).daten).wahl,'ja')
    return new Response(null,{status:204})
  })
  const foreign={...ses,receipt:{...ses.receipt,recipients:[address.replace(prefix,'b-')]}}
  const spam={...ses,receipt:{...ses.receipt,spamVerdict:{status:'FAIL'}}}
  assert.deepEqual(await handler({Records:[{ses:foreign},{ses:spam},{ses}]}),[204])
  assert.equal(read.mock.callCount(),1)
  assert.equal(handover.mock.callCount(),1)
})
}

test('Calendar replies apply only to the invited account and the current event revision',async t=>{
  const {kim,max,lea,post: mails,pool,ausgang: exit,ort: place,ursprung: origin,terminschluessel: eventKey}=await environment(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES ('jonas@example.org','Jonas',$1,$2)",[randomUUID(),onSignIn({meinungen:revision})])
  const event={...plan,fest:true,vorgang:randomUUID(),gaeste:[2,3],perMail:true}
  const route='/api/termine/'+event.vorgang
  const state=async()=>await (await kim(route)).json()
  assert.equal((await kim('/api/termine','POST',event)).status,200)
  await exit.warten()
  const [,guest,other]=mails
  assert.notEqual(guest.optionen.antwort,other.optionen.antwort)
  assert.match(guest.optionen.kalender,/PARTSTAT=NEEDS-ACTION;RSVP=TRUE/)
  assert.equal(await (await max(route+'/kalender.ics')).text(),guest.optionen.kalender)
  const deliver=async data=>(await fetch(place+'/api/termine/kalenderantwort',{method:'POST',
    headers:{origin:origin,'content-type':'application/json'},body:JSON.stringify(data)})).status
  const now=Date.now()
  const dispatch=async(letter,choice,instant,from,target)=>{
    const {ses,roh: raw}=testReply(letter,choice,instant,from,target)
    return receiver(ses,raw,eventKey)
  }
  const {ses,roh: raw}=testReply(guest,'ACCEPTED')
  assert.equal(await receiver({...ses,receipt:{...ses.receipt,dmarcVerdict:{status:'FAIL'}}},raw,eventKey),undefined)
  assert.equal(await receiver(ses,Buffer.from(raw.toString().replace('METHOD:REPLY','METHOD:REQUEST')),eventKey),undefined)
  assert.equal(await receiver(ses,Buffer.from(raw.toString().replace('From: max','From: lea')),eventKey),undefined)
  assert.equal(await dispatch(guest,'DELEGATED',now),undefined)
  const yes=await dispatch(guest,'ACCEPTED',now)
  assert.equal(await deliver({}),403)
  assert.equal(await deliver({...yes,daten:yes.daten+' '}),403)
  assert.equal(await deliver(await dispatch(guest,'DECLINED',now,'lea@example.org')),403)
  assert.equal(await deliver(await dispatch(guest,'DECLINED',now,'fremd@example.org')),403)
  assert.equal((await state()).teilnahmen,undefined)
  assert.equal(await deliver(yes),204)
  assert.equal(await deliver(yes),204)
  assert.equal((await state()).version,1)
  assert.equal((await state()).teilnahmen[2].wahl,'ja')
  const maybe=await dispatch(guest,'TENTATIVE',now+1000)
  assert.equal(await deliver(maybe),204)
  assert.equal((await state()).teilnahmen[2].wahl,'vielleicht')
  assert.equal(await deliver(await dispatch(guest,'DECLINED',now+2000)),204)
  assert.equal(await deliver(yes),204)
  const no=await state()
  assert.equal(no.teilnahmen[2].wahl,'nein')
  assert.equal(no.folge,0)
  assert.equal(no.version,3)
  assert.equal(mails.length,3)
  assert.equal((await lea(route,'PUT',{aktion:'teilnahme',wahl:'ja',version:0,folge:0,vorher:null})).status,200)
  const second=Math.ceil(Date.now()/1000)*1000
  const before=await dispatch(other,'TENTATIVE',second+100)
  assert.equal(await deliver(before),204)
  assert.equal(await deliver(await dispatch(other,'DECLINED',second+200)),204)
  assert.equal(await deliver(before),204)
  assert.deepEqual((await state()).teilnahmen[3],{wahl:'nein',stand:second+200})
  const fresh={aktion:'festlegen',version:6,zeit:time+60000,ort:plan.ort,perMail:true}
  assert.equal((await kim(route,'PUT',fresh)).status,200)
  await exit.warten()
  assert.equal(mails.length,6)
  assert.equal(mails[4].optionen.antwort,guest.optionen.antwort)
  assert.equal(await deliver(await dispatch(guest,'ACCEPTED',now+3000)),204)
  assert.equal((await state()).teilnahmen,undefined)
  assert.equal(await deliver(await dispatch(mails[4],'ACCEPTED',now+4000)),204)
  assert.equal((await state()).teilnahmen[2].wahl,'ja')
  assert.equal((await kim(route,'PUT',{aktion:'absagen',version:fresh.version+2,perMail:true})).status,200)
  await exit.warten()
  assert.equal(await deliver(await dispatch(mails[4],'DECLINED',now+5000)),204)
  assert.equal((await state()).version,fresh.version+3)
  assert.equal(mails.length,9)
  assert.doesNotMatch(mails[7].optionen.kalender,/RSVP=TRUE/)
})

test('No retroactive mails for old events and no duplicate delivery after a retry',async t=>{
  const {kim,post: mails,pool,versand: delivery,ausgang: exit}=await environment(t,true,video,true)
  const path='/api/termine'
  const old={...plan,vorgang:randomUUID(),fest:true}
  await kim(path,'POST',old)
  await kim(path,'POST',{...old,perMail:true})
  await exit.warten()
  assert.equal(mails.length,0)
  const original=delivery.senden
  delivery.senden=async()=>{throw new Error()}
  const fresh={...old,vorgang:randomUUID(),perMail:true}
  assert.equal((await kim(path,'POST',fresh)).status,200)
  await exit.warten()
  assert.ok(!(await (await kim(path)).json()).some(t=>t.post))
  assert.ok(!(await (await kim(path+'/'+fresh.vorgang)).json()).post)
  delivery.senden=original
  await pool.query("UPDATE mitte.termin SET inhalt=jsonb_set(inhalt,'{post,ab}','0') WHERE id=$1",[fresh.vorgang])
  await Promise.all([exit(),exit()])
  assert.deepEqual(mails.map(p=>p.mail),['kim@example.org','max@example.org'])
  assert.match(mails[0].optionen.kalender,/METHOD:REQUEST/)
  const locked=await environment(t)
  assert.equal((await locked.kim(path,'POST',fresh)).status,409)
  assert.equal(locked.post.length,0)
})
