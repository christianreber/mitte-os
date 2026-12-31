import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {RoomServiceClient} from 'livekit-server-sdk'
import {onSignIn,revision as participationRevision} from '../apps/staging/participation.mjs'
import {botReply,createBots} from '../apps/staging/bots.mjs'
import {testEnvironment} from './test-environment.mjs'
import {registration} from './profile.mjs'
import {iphone,iosTest} from './iphone.mjs'

async function environment(t) {
  const rule=iosTest()
  const video={url:'ws://127.0.0.1:7880',key:'lokal',secret:randomUUID(),lokal:true}
  const u=await testEnvironment(t,0,false,false,'127.0.0.1',undefined,video,false,true,false,undefined,rule)
  async function person(name,administration=false,participation=onSignIn({meinungen:participationRevision})) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org',password=randomUUID()
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,verwaltung,teilnahme) VALUES($1,$2,$3,$4,$5) RETURNING id',[uid,mail,name,administration,participation])
    u.konten.set(uid,password)
    u.faktoren.add(uid)
    const {aufruf: call,b}=await iphone(u,{mail,passwort: password})
    const raw=(route,data,method,key=randomUUID())=>call('/api/v1/'+route,data,method,{'Idempotency-Key':key})
    async function api(...args) {
      const r=await raw(...args)
      assert.equal(r.status,200,args[0]+' ergab '+r.status)
      return r.json()
    }
    // The isolated test account decides on the web, independently of its iPhone
    // session.
    async function opinionChoice(active,previous=null) {
      const r=await b('/api/teilnahme',{fassung:participationRevision,aktiv: active,bisher: previous},id)
      assert.equal(r.status,200)
      return (await r.json()).zeit
    }
    const web=async()=>await (await b('/api/stand')).json()
    return {name,id,api,b,roh: raw,web,aufruf: call,meinungswahl: opinionChoice}
  }
  return {...u,person,regel: rule}
}

test('Task from the iPhone on the web, parallel retry, stale revision and update lock',async t=>{
  const u=await environment(t),kim=await u.person('Kim'),lea=await u.person('Lea')
  const me=await kim.api('me')
  assert.equal(me.name,'Kim')
  assert.ok(me.aktionen.includes('tasks'))
  assert.ok(!me.mail)
  const {id,fassung: revision}=await lea.api('tasks',{titel:'Erste Schritte',person:'Kim'})
  assert.equal(revision,1)
  const path='tasks/'+id,action=path+'/status'
  const startIndex=await kim.api(path)
  assert.equal(startIndex.status,'offen')
  assert.equal(startIndex.erstelltVon,'Lea')
  const start=await kim.api('home')
  assert.deepEqual(start.aufgaben,[startIndex])
  assert.equal(start.hinweise[0].art,'zuweisung')
  const notice={id:start.hinweise[0].id}
  assert.equal((await lea.roh('home/read',notice,'PUT')).status,404)
  assert.equal((await kim.roh('home/read',{id:'9223372036854775808'},'PUT')).status,400)
  assert.equal((await kim.api('home')).hinweise.length,1)
  for (let i=0;i<2;i++) assert.equal((await kim.roh('home/read',notice,'PUT')).status,204)
  assert.deepEqual((await kim.api('home')).hinweise,[])
  assert.deepEqual((await kim.web()).profil.persoenlich.post,[notice.id])
  assert.deepEqual((await lea.api('tasks?mine=1')).eintraege,[])
  assert.deepEqual((await kim.api('tasks?mine=1')).eintraege,[startIndex])
  const key=randomUUID(),command={fassung: revision,status:'arbeit'}
  assert.equal((await kim.aufruf('/api/v1/'+action,command,'PUT')).status,400)
  const fresh=()=>kim.api(action,command,'PUT',key)
  const reply={id,fassung:2}
  assert.deepEqual(await Promise.all([fresh(),fresh()]),[reply,reply])
  assert.equal((await kim.roh(action,{...command,status:'fertig'},'PUT',key)).status,409)
  const web=await kim.web()
  const old=web.daten.aufgaben[0]
  assert.equal(old.status,'arbeit')
  assert.equal(web.fassungen['aufgaben/'+id],2)
  const save={aenderungen:[{bereich:'aufgaben',fassung:2,wert:{...old,titel:'Vom Browser'}}],bilder:[]}
  assert.equal((await lea.b('/api/stand',save,lea.id)).status,200)
  assert.equal((await kim.roh(action,{fassung:2,status:'fertig'},'PUT')).status,409)
  assert.equal((await kim.api(path)).titel,'Vom Browser')
  assert.deepEqual(await fresh(),reply)
  u.regel.minimumBuild=2
  for (const r of [await kim.roh(path),await kim.roh(action,{fassung:3,status:'fertig'},'PUT')]) {
    assert.equal(r.status,403)
    assert.equal((await r.json()).code,'APP_UPDATE_REQUIRED')
  }
  assert.equal((await kim.web()).fassungen['aufgaben/'+id],3)
  u.regel.minimumBuild=1
  assert.equal((await kim.api(path)).status,'arbeit')
  const retry=randomUUID()
  assert.equal((await kim.roh(path,{fassung:3,person:''},'PUT',retry)).status,400)
  assert.equal((await kim.api(path,{fassung:3,person:'Lea',prioritaet:'hoch'},'PUT',retry)).fassung,4)
  assert.equal((await kim.api(path+'/comments',{fassung:4,inhalt:'Anmerkung'})).fassung,5)
  assert.equal((await lea.api(path)).kommentare[0].person,'Kim')
  assert.equal((await kim.roh('tasks',{titel:'Unbesetzt',status:'arbeit'})).status,400)
  assert.equal((await kim.roh('tasks',{titel:'Unzulässig',erstelltVon:'Lea'})).status,400)
  assert.equal((await kim.roh(path,{fassung:5,titel:'Titel'},'POST')).status,405)
})

async function consentMissing(request) {
  const reply=await request
  assert.equal(reply.status,412)
  assert.deepEqual(await reply.json(),{code:'CONSENT_REQUIRED'})
}

test('Without consent, the iPhone can manage devices but can neither consent nor read or change work data',async t=>{
  const u=await environment(t),kim=await u.person('Kim',false,null),lea=await u.person('Lea')
  assert.equal((await kim.roh('auth/devices')).status,200)
  await consentMissing(kim.roh('home'))
  const attempt=await kim.aufruf('/api/teilnahme',{fassung:participationRevision,aktiv:true,bisher:null},'PUT',
    {Origin:u.ursprung,'X-Mitte-Profil':String(kim.id)})
  assert.equal(attempt.status,401)
  const title='Wo treffen wir uns?',content='Zwei Vorschläge'
  const poll={titel: title,optionen:['Park','See'],mehrfach:false,ohneNamen:true}
  const key=randomUUID()
  const question=()=>kim.roh('discussions',{titel: title,inhalt: content},'POST',key)
  await consentMissing(question())
  await consentMissing(kim.roh('tasks',{titel:'Treffen organisieren'}))
  const task=await lea.api('tasks',{titel:'Treffen organisieren'})
  await consentMissing(kim.roh('tasks/'+task.id+'/comments',{fassung:1,inhalt: content,umfrage: poll}))
  await consentMissing(kim.roh('messages',{an:[lea.name],inhalt: content,umfrage: poll}))
  const file={id:'a123456789012345',format:'text/markdown',inhalt:Buffer.from('Beispiel').toString('base64')}
  u.speicher.pruefen=t.mock.fn(async()=>'NO_THREATS_FOUND')
  await consentMissing(kim.roh('discussions',{titel: title,inhalt:'![Plan.md](md:'+file.id+')',bilder:[file]}))
  assert.equal(u.speicher.pruefen.mock.callCount(),0)
  assert.equal(u.dateien.size,0)
  assert.deepEqual((await lea.api('discussions')).eintraege,[])
  assert.deepEqual((await lea.api('messages')).eintraege,[])
  assert.deepEqual((await lea.api('tasks/'+task.id)).kommentare,[])
  assert.equal((await u.pool.query('SELECT teilnahme FROM mitte.konto WHERE id=$1',[kim.id])).rows[0].teilnahme,null)
  // The rejection must not consume the operation key as successful.
  await kim.meinungswahl(true)
  assert.equal((await question()).status,200)
  assert.equal((await lea.api('discussions')).eintraege.length,1)
})

test('Revocation on the web blocks the connected iPhone until personal consent is given again',async t=>{
  const u=await environment(t),kim=await u.person('Kim'),lea=await u.person('Lea',false,null)
  const time=await lea.meinungswahl(true)
  const poll={optionen:['Blau','Grün'],mehrfach:false,ohneNamen:true}
  const {id}=await kim.api('discussions',{titel:'Welche Farbe?',inhalt:'Vorschläge',umfrage: poll})
  const question='discussions/'+id,vote=question+'/vote',choice='polls/'+id
  await lea.api(vote,{fassung:1,nummer:0,stimme:1},'PUT')
  await lea.api(choice,{auswahl:[0],vorher:[]},'PUT')
  const revocation=await lea.meinungswahl(false,time)
  await consentMissing(lea.roh(question))
  await consentMissing(lea.roh(choice))
  await consentMissing(lea.roh(question+'/replies',{fassung:2,inhalt:'Mein Vorschlag'}))
  await consentMissing(lea.roh(vote,{fassung:2,nummer:0,stimme:-1},'PUT'))
  await consentMissing(lea.roh(choice,{auswahl:[1],vorher:[0]},'PUT'))
  await consentMissing(lea.roh(choice,{auswahl:[],vorher:[0]},'PUT'))
  const again=await lea.meinungswahl(true,revocation)
  assert.deepEqual((await lea.api(choice)).eigene,[0])
  assert.equal((await lea.api(question)).stimme,1)
  assert.deepEqual((await lea.api(choice,{auswahl:[],vorher:[0]},'PUT')).eigene,[])
  await lea.api(vote,{fassung:2,nummer:0,stimme:0},'PUT')
  assert.equal((await lea.api(question)).stimme,0)
  await lea.meinungswahl(false,again)
  const {devices}=await lea.api('auth/devices')
  assert.equal((await lea.roh('auth/devices/'+devices.find(g=>g.current).id+'/revoke',{})).status,204)
  assert.equal((await lea.roh('auth/devices')).status,401)
})

test('Questions, reply references, bookmarking, votes and ballots use the web rules',async t=>{
  const u=await environment(t),kim=await u.person('Kim'),lea=await u.person('Lea')
  const poll={optionen:['Gelb','Orange'],mehrfach:false,ohneNamen:true}
  const {id}=await kim.api('discussions',{titel:'Welche Farbe?',inhalt:'Unsere **Auswahl**',umfrage: poll})
  const path='discussions/'+id
  assert.equal((await lea.api(path)).abo,false)
  assert.equal((await kim.api('home')).abstimmungen[0].id,id)
  assert.equal((await lea.api('polls')).eintraege[0].id,id)
  const result=await lea.api('polls/'+id,{auswahl:[0],vorher:[]},'PUT')
  assert.deepEqual(result,{beendet:false,eigene:[0],teilnahmen:1,ergebnis:[{anzahl:1},{anzahl:0}]})
  assert.deepEqual((await kim.api('polls/'+id)).eigene,[])
  assert.equal((await lea.roh('polls/'+id,{auswahl:[1],vorher:[]},'PUT')).status,409)
  const key=randomUUID()
  const reply=()=>lea.api(path+'/replies',{fassung:1,inhalt:'Orange passt.'},'POST',key)
  assert.deepEqual(await Promise.all([reply(),reply()]),[{id,fassung:2},{id,fassung:2}])
  assert.equal((await lea.api(path)).abo,true)
  await kim.api(path+'/replies',{fassung:2,inhalt:'Danke @Lea',antwortAuf:1})
  await kim.api(path+'/vote',{fassung:3,nummer:1,stimme:1},'PUT')
  await lea.api(path+'/vote',{fassung:4,nummer:0,stimme:-1},'PUT')
  for (const wish of [{art:'gemerkt',aktiv:true},{art:'abos',aktiv:false},{art:'gelesen',anzahl:2}]) {
    assert.equal((await lea.api(path+'/preferences',wish,'PUT')).fassung,5)
  }
  const f=await lea.api(path)
  assert.equal(f.gemerkt,true)
  assert.equal(f.abo,false)
  assert.equal(f.gelesen,2)
  assert.equal(f.stimme,-1)
  assert.equal(f.beitraege.length,2)
  assert.equal(f.beitraege[0].punkte,1)
  assert.equal(f.beitraege[0].stimme,0)
  assert.equal(f.beitraege[1].antwortAuf,1)
  assert.equal((await kim.api(path)).beitraege[0].stimme,1)
  assert.equal((await lea.api('discussions?gemerkt=1')).eintraege.length,1)
  assert.equal((await kim.api('discussions?gemerkt=1')).eintraege.length,0)
  assert.doesNotMatch(JSON.stringify(f),/ablehnung|zustimmung/)
  const old=(await kim.web()).daten.fragen[0]
  const value={...old,verlauf:[{person:kim.name,zeit:Date.now(),abgeschlossen:true}]}
  assert.equal((await kim.b('/api/stand',{aenderungen:[{bereich:'fragen',fassung:5,wert: value}],bilder:[]},kim.id)).status,200)
  assert.equal((await lea.api('discussions?abgeschlossen=1')).eintraege[0].id,id)
  assert.deepEqual((await lea.api('discussions?abgeschlossen=0')).eintraege,[])
  assert.deepEqual((await lea.api('home')).abstimmungen,[])
  assert.equal((await lea.roh(path+'/replies',{fassung:6,inhalt:'Noch da?'})).status,403)
  assert.equal((await lea.api('polls/'+id)).beendet,true)
  const isOpen=await kim.api('discussions',{titel:'Wer hilft?',inhalt:'Aufbau',umfrage:{...poll,ohneNamen:false}})
  await lea.api('polls/'+isOpen.id,{auswahl:[1],vorher:[]},'PUT')
  assert.deepEqual((await kim.api('polls/'+isOpen.id)).ergebnis,[{anzahl:0,personen:[]},{anzahl:1,personen:['Lea']}])
})

test('Private chat, group read state, attachments and search excerpts are limited to the recipients',async t=>{
  const u=await environment(t),kim=await u.person('Kim'),lea=await u.person('Lea'),noa=await u.person('Noa')
  const image={id:'1234567812345678',format:'image/png',inhalt:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC'}
  const command={an:['Lea'],inhalt:'Der **Kö**nig reist ![Foto](bild:'+image.id+')',bilder:[image]}
  const key=randomUUID(),send=()=>kim.api('messages',command,'POST',key)
  const [a,b]=await Promise.all([send(),send()])
  assert.deepEqual(a,b)
  assert.equal(u.dateien.size,1)
  assert.equal((await lea.api('home')).ungelesen,1)
  assert.equal((await kim.api('home')).ungelesen,0)
  assert.equal((await lea.api('messages')).eintraege[0].gelesen,false)
  assert.deepEqual((await noa.api('messages')).eintraege,[])
  assert.equal((await lea.roh('media/'+image.id)).headers.get('Content-Type'),'image/png')
  assert.equal((await noa.roh('media/'+image.id)).status,404)
  assert.equal((await noa.roh('messages/'+a.id+'/read',{fassung:1},'PUT')).status,404)
  assert.equal((await kim.roh('messages/'+a.id+'/read',{fassung:1},'PUT')).status,403)
  const match=await lea.api('search?q=Koenig')
  assert.deepEqual(match.eintraege,[{id:a.id,art:'messages',titel:'Kim',inhalt:'Der König reist'}])
  assert.deepEqual((await noa.api('search?q=Koenig')).eintraege,[])
  await lea.api('messages/'+a.id+'/read',{fassung:1},'PUT')
  assert.equal((await lea.api('home')).ungelesen,0)
  const group=await kim.api('messages',{an:['Lea','Noa'],inhalt:'Hallo zusammen'})
  assert.equal((await lea.api('home')).ungelesen,1)
  assert.equal((await noa.api('home')).ungelesen,1)
  const first=await lea.api('messages?limit=1')
  assert.equal(first.eintraege[0].id,group.id)
  assert.equal((await lea.api('messages?limit=1&cursor='+first.cursor)).eintraege[0].id,a.id)
  assert.equal((await noa.roh('messages?limit=101')).status,400)
  await lea.api('messages/'+group.id+'/read',{fassung:1},'PUT')
  assert.equal((await lea.api('home')).ungelesen,0)
  assert.equal((await noa.api('home')).ungelesen,1)
  assert.equal((await lea.roh('messages',{an:['Lea'],inhalt:'Test'})).status,403)
})

test('Event proposals, attendance, calendar and video rooms allow only the intended accounts',async t=>{
  const finish=t.mock.method(RoomServiceClient.prototype,'deleteRoom',async()=>{})
  const u=await environment(t),kim=await u.person('Kim'),lea=await u.person('Lea'),noa=await u.person('Noa')
  const time=(Math.ceil(Date.now()/60000)+5)*60000,place={art:'livekit'}
  const operation=randomUUID()
  const plan={vorgang: operation,titel:'Austausch',zeiten:[time,time+3600000],dauer:30,gaeste:[lea.id],ort: place,fest:false}
  const attachment=await kim.api('events',plan)
  assert.equal(attachment.id,operation)
  assert.deepEqual(await kim.api('events',plan),attachment)
  for (const different of [{titel:'Anderes Treffen'},{gaeste:[noa.id]},{dauer:45},{zeiten:[time]},{ort:{art:'adresse',wert:'Büro'}}]) {
    assert.equal((await kim.roh('events',{...plan,...different})).status,409)
  }
  // The previous web protocol still returns the existing entry for a reused ID.
  const browser=await kim.b('/api/termine',{...plan,titel:'Änderung im Web'},kim.id)
  assert.equal(browser.status,200)
  assert.equal((await browser.json()).titel,plan.titel)
  const route='events/'+operation
  assert.deepEqual((await noa.api('events')).eintraege,[])
  assert.equal((await noa.roh(route)).status,404)
  assert.equal((await noa.roh(route+'/join',{})).status,404)
  assert.equal((await noa.roh(route+'/calendar')).status,404)
  const suggestion=await lea.api(route,{aktion:'antwort',zeit: time,wahl:'ja',version:0,vorher:null},'PUT')
  assert.deepEqual(suggestion.antworten[lea.id],['ja',null])
  assert.deepEqual(await kim.api('events',plan),suggestion)
  const fix={aktion:'festlegen',version:suggestion.version,zeit: time,ort: place}
  assert.equal((await lea.roh(route,fix,'PUT')).status,403)
  const event=await kim.api(route,fix,'PUT')
  const reply=await lea.api(route,{aktion:'teilnahme',version:event.version,folge:event.folge,wahl:'ja',vorher:null},'PUT')
  assert.equal(reply.teilnahmen[lea.id].wahl,'ja')
  assert.ok(reply.teilnahmen[lea.id].zeit>0)
  assert.deepEqual((await lea.api('home')).termine,[reply])
  assert.deepEqual((await noa.api('home')).termine,[])
  const calendar=await (await lea.roh(route+'/calendar')).text()
  assert.match(calendar,/BEGIN:VEVENT/)
  assert.doesNotMatch(calendar,/@example.org/)
  const card=await lea.api(route+'/join',{})
  assert.equal(card.url,'ws://127.0.0.1:7880')
  assert.ok(card.token)
  assert.equal((await noa.roh(route+'/join',{})).status,404)
  const cancellation={aktion:'absagen',version:reply.version}
  assert.equal((await lea.roh(route,cancellation,'PUT')).status,403)
  assert.equal((await kim.roh(route,{...cancellation,version:0},'PUT')).status,409)
  assert.equal((await kim.api(route,cancellation,'PUT')).abgesagt,true)
  assert.equal(finish.mock.calls[0].arguments[0],'termin-'+operation+'-'+event.folge)
  assert.equal((await lea.roh(route+'/join',{})).status,403)
  assert.deepEqual((await lea.api('home')).termine,[])
  assert.equal((await kim.roh('events',plan)).status,409)
  const call=await kim.api('calls',{an:lea.id})
  assert.equal(call.status,'klingelt')
  const path='calls/'+call.id
  assert.equal((await lea.api('calls')).anruf.id,call.id)
  assert.equal((await noa.api('calls')).anruf,null)
  assert.equal((await noa.roh(path+'/join',{})).status,404)
  assert.ok((await kim.api(path+'/join',{})).token)
  assert.ok((await lea.api(path+'/join',{})).token)
  assert.equal((await kim.api(path)).status,'verbunden')
  assert.equal((await lea.api(path+'/end',{})).status,'beendet')
  assert.equal(finish.mock.calls[1].arguments[0],'anruf-'+call.id)
  assert.equal((await kim.roh(path+'/join',{})).status,409)
})

test('Projects and releases from the web, teams, current docs, members, Mithelfen and decisions',async t=>{
  const u=await environment(t),kim=await u.person('Kim',true),lea=await u.person('Lea')
  async function web(area,value,revision=0) {
    const r=await kim.b('/api/stand',{aenderungen:[{bereich: area,wert: value,fassung: revision}],bilder:[]},kim.id)
    assert.equal(r.status,200,area)
  }
  const person=kim.name,time=Date.now()
  const team={id:randomUUID(),name:'Programm',mitglieder:[person]}
  const release={id:randomUUID(),version:'v1.0',titel:'Auftakt',ziel:'Dokumentation',status:'geplant',datum:''}
  const project={id:randomUUID(),titel:'Handbuch',ziel:'Orientierung',person,releases:[release]}
  const docs={id:randomUUID(),fassungen:['Entwurf','Neue Fassung'].map(title=>({
    id:randomUUID(),zeit: time,person,titel: title,inhalt:'Planung für das Treffen'
  }))}
  await web('teams',team)
  await web('projekte',project)
  await web('dokumente',docs)
  assert.deepEqual((await lea.api('teams')).eintraege,[team])
  assert.deepEqual((await lea.api('projects')).eintraege,[project])
  const article=(await lea.api('documents')).eintraege[0]
  assert.equal(article.id,docs.id)
  assert.equal(article.titel,'Neue Fassung')
  assert.deepEqual((await lea.api('search?q=Entwurf')).eintraege,[])
  const members=(await lea.api('members')).eintraege
  assert.deepEqual(Object.keys(members[0]).sort(),['beitrag','id','name','online','ort'])
  assert.deepEqual(members.map(k=>k.name),['Kim','Lea'])
  assert.ok(members.find(k=>k.id===lea.id).online)
  const profile=oldPhoto=>kim.b('/api/profil',registration({ort:null,altesFoto: oldPhoto}),kim.id)
  assert.equal((await profile('')).status,200)
  const {foto: photo}=(await lea.api('members')).eintraege[0]
  assert.match(photo,/^[a-f0-9]{16}$/)
  assert.equal((await lea.roh('media/'+photo)).headers.get('content-type'),'image/jpeg')
  assert.equal((await profile(photo)).status,200)
  assert.equal((await lea.roh('media/'+photo)).status,404)
  const task={titel:'Handbuch übersetzen',person:lea.name,projekt:project.id,release:release.id}
  const {id}=await lea.api('tasks',task)
  assert.equal((await lea.roh('tasks',{...task,release:randomUUID()})).status,400)
  const old=(await kim.web()).daten.aufgaben[0]
  const help={zeit: time,aufwand:'1 h',kontakt:person,faehigkeiten:'Sprache',einstieg:true}
  await web('aufgaben',{...old,hilfe: help},1)
  assert.equal((await lea.api('tasks?hilfe=1')).eintraege[0].hilfe.kontakt,person)
  assert.equal((await lea.api('tasks?mine=1&hilfe=1')).eintraege[0].id,id)
  let revision=2
  for (const status of ['arbeit','fertig','abgelehnt']) {
    await lea.api('tasks/'+id+'/status',{fassung:revision++,status},'PUT')
    for (const filter of ['mine','hilfe']) {
      const {eintraege: entries}=await lea.api('tasks?'+filter+'=1')
      assert.equal(entries.length,status==='arbeit'?1:0)
    }
    assert.equal((await lea.api('tasks/'+id)).status,status)
  }
  const number='MIT-'+String(old.nummer).padStart(2,'0')
  assert.equal((await kim.api('search?q='+number)).eintraege[0].id,id)
  const question=await lea.api('discussions',{titel:'Was steht an?',inhalt:'Programm'})
  const f=(await kim.web()).daten.fragen[0]
  await web('fragen',{...f,verlauf:[{person,zeit: time,ergebnis:'Erste Lesung',grund:'Zur Vorbereitung'}]},1)
  const decision=(await lea.api('decisions')).eintraege[0]
  assert.equal(decision.id,question.id)
  assert.equal(decision.titel,'Erste Lesung')
  assert.equal(decision.inhalt,'Zur Vorbereitung')
})

test('Attachments must pass the file check. Deleted comments disappear from the results',async t=>{
  const u=await environment(t),kim=await u.person('Kim')
  const md={id:'a123456789012345',format:'text/markdown',inhalt:Buffer.from('Beispiel').toString('base64')}
  const {id}=await kim.api('tasks',{titel:'Bericht'})
  const target='tasks/'+id+'/comments'
  const content='Unveröffentlichter Kommentar ![Ablaufplan.md](md:'+md.id+')'
  const key=randomUUID(),send=()=>kim.roh(target,{fassung:1,inhalt: content,bilder:[md]},'POST',key)
  u.speicher.pruefen=async()=>'THREATS_FOUND'
  const rejected=await send()
  assert.equal(rejected.status,422)
  assert.equal((await rejected.json()).code,'INVALID_INPUT')
  u.speicher.pruefen=async()=>'UNAVAILABLE'
  const disturbed=await send()
  assert.equal(disturbed.status,503)
  assert.equal((await disturbed.json()).code,'UNAVAILABLE')
  assert.equal(u.dateien.size,0)
  u.speicher.pruefen=async()=>'NO_THREATS_FOUND'
  assert.equal((await send()).status,200)
  assert.equal(u.dateien.size,1)
  assert.equal((await kim.roh('media/'+md.id)).status,200)
  const search='search?q=Unveroeffentlichter'
  assert.equal((await kim.api(search)).eintraege[0].id,id)
  assert.match((await kim.api('search?q=Ablaufplan')).eintraege[0].inhalt,/Ablaufplan.md/)
  const value=(await kim.web()).daten.aufgaben[0]
  const comment=value.kommentare[0]
  value.kommentare=[{...comment,inhalt:'Dieser Kommentar wurde gelöscht.',geloescht:true}]
  assert.equal((await kim.b('/api/stand',{aenderungen:[{bereich:'aufgaben',wert: value,fassung:2}],bilder:[]},kim.id)).status,200)
  assert.deepEqual((await kim.api(search)).eintraege,[])
  assert.equal((await kim.roh('media/'+md.id)).status,404)
  assert.equal((await kim.api('tasks/'+id)).kommentare[0].geloescht,true)
})

test('Comments reported on the web also stay hidden on the iPhone in the task, search and attachments',async t=>{
  const u=await environment(t),lea=await u.person('Lea'),kim=await u.person('Kim',true)
  const md={id:'a123456789012345',format:'text/markdown',inhalt:Buffer.from('Beispiel').toString('base64')}
  const {id}=await lea.api('tasks',{titel:'Treffen'})
  const path='tasks/'+id,search='search?q=Schutzprobe'
  await lea.api(path+'/comments',{fassung:1,inhalt:'Schutzprobe ![Entwurf.md](md:'+md.id+')',bilder:[md]})
  assert.equal((await kim.api(search)).eintraege[0].id,id)
  assert.equal((await kim.roh('media/'+md.id)).status,200)
  const statusMessage=await kim.b('/api/meldungen',{aktion:'melden',bereich:'aufgaben',eintrag:id,nr:1,
    fassung:2,grund:'Bitte diesen Text prüfen',bestaetigt:true},kim.id)
  assert.equal(statusMessage.status,200)
  assert.equal((await statusMessage.json()).verdeckt,true)
  for (const account of [lea,kim]) {
    assert.doesNotMatch(JSON.stringify(await account.api(path)),/Schutzprobe|Entwurf\.md|a123456789012345|Bitte diesen/)
    assert.deepEqual((await account.api(search)).eintraege,[])
    assert.equal((await account.roh('media/'+md.id)).status,404)
  }
})

test('Polls in tasks, comments, replies and messages keep their own visibility and number',async t=>{
  const u=await environment(t),kim=await u.person('Kim'),lea=await u.person('Lea'),noa=await u.person('Noa')
  const poll={titel:'Welcher Tag?',optionen:['Montag','Freitag'],mehrfach:false,ohneNamen:true,frist:null}
  const selection={auswahl:[1],vorher:[]}
  const content='Bitte auswählen'
  const {id}=await kim.api('tasks',{titel:'Gemeinsames Treffen',umfrage: poll})
  const route='tasks/'+id
  assert.deepEqual((await lea.api(route)).umfrage,poll)
  const question='polls/'+id+'?bereich=aufgaben'
  assert.equal((await lea.api(question+'&nr=0',selection,'PUT')).teilnahmen,1)
  await kim.api(route+'/comments',{fassung:1,inhalt: content,umfrage: poll})
  assert.deepEqual((await lea.api(route)).kommentare[0].umfrage,poll)
  assert.deepEqual((await lea.api(question+'&nr=1')).eigene,[])
  const secondChoice=await lea.api(question+'&nr=1',{auswahl:[0],vorher:[]},'PUT')
  assert.deepEqual(secondChoice.eigene,[0])
  assert.deepEqual((await lea.api(question)).eigene,[1])
  assert.equal((await lea.roh(question+'&nr=2')).status,404)
  assert.equal((await lea.roh(question+'&nr=1&nr=0')).status,400)
  assert.equal((await lea.roh(question+'&nr=-1')).status,400)
  assert.equal((await lea.roh('polls/'+id+'?bereich=dokumente')).status,400)
  assert.equal((await kim.roh(route,{fassung:2,umfrage:{...poll,titel:'Neu'}},'PUT')).status,403)
  const addendum=await kim.api('tasks',{titel:'Planung'})
  await kim.api('tasks/'+addendum.id,{fassung:1,umfrage: poll},'PUT')
  assert.deepEqual((await kim.api('tasks/'+addendum.id)).umfrage,poll)
  const value=(await kim.web()).daten.aufgaben.find(a=>a.id===id)
  const {person,zeit: time}=value.kommentare[0]
  value.kommentare=[{person,zeit: time,inhalt:'Dieser Kommentar wurde gelöscht.',geloescht:true}]
  assert.equal((await kim.b('/api/stand',{aenderungen:[{bereich:'aufgaben',wert: value,fassung:2}],bilder:[]},kim.id)).status,200)
  assert.equal((await lea.api(route)).kommentare[0].umfrage,undefined)
  assert.equal((await lea.roh(question+'&nr=1')).status,404)

  const discussion=await lea.api('discussions',{titel:'Termin',inhalt: content})
  const topic='discussions/'+discussion.id
  await kim.api(topic+'/replies',{fassung:1,inhalt: content,umfrage: poll})
  assert.deepEqual((await lea.api(topic)).beitraege[0].umfrage,poll)
  assert.equal((await lea.roh('polls/'+discussion.id)).status,404)
  assert.equal((await lea.api('polls/'+discussion.id+'?bereich=fragen&nr=1',selection,'PUT')).teilnahmen,1)

  const m=await kim.api('messages',{an:[lea.name],inhalt: content,umfrage: poll})
  const chat='polls/'+m.id+'?bereich=nachrichten&nr=0'
  assert.deepEqual((await lea.api('messages')).eintraege[0].umfrage,poll)
  assert.deepEqual((await lea.api(chat,selection,'PUT')).eigene,[1])
  assert.equal((await kim.api(chat)).teilnahmen,1)
  assert.equal((await noa.roh(chat)).status,404)
  assert.equal((await noa.roh(chat,selection,'PUT')).status,404)
  assert.equal((await lea.roh('polls/'+m.id+'?bereich=nachrichten&nr=1')).status,400)
  assert.equal((await lea.roh('messages',{an:[noa.name],inhalt: content,umfrage:{...poll,titel:''}})).status,400)
  assert.equal((await lea.api('messages/'+m.id+'/read',{fassung:1},'PUT')).fassung,2)
  assert.equal((await kim.api(chat)).teilnahmen,1)
  assert.deepEqual((await noa.api('polls')).eintraege,[])
})

test('The iPhone recognizes bots, commissions them and keeps guest replies in the same group',async t=>{
  const u=await environment(t),kim=await u.person('Kim'),lea=await u.person('Lea')
  await createBots(u.pool)
  const members=(await kim.api('members')).eintraege
  assert.deepEqual(members.filter(m=>m.bot).map(m=>m.name),['mitgebaut'])
  const bot=members.find(m=>m.bot).id
  const noa=await u.person('Noa')
  // No bot works in direct messages.
  await kim.api('messages',{an:['Noa'],inhalt:'@mitgebaut los'})
  assert.equal((await kim.roh('messages',{an:['mitgebaut'],inhalt:'Hallo'})).status,403)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bot_sitzung')).rowCount,0)
  await kim.api('messages',{an:['Lea','Noa'],inhalt:'@mitgebaut los'})
  const {rows:[s]}=await u.pool.query('SELECT bot,kreis FROM mitte.bot_sitzung')
  assert.deepEqual(s,{bot,kreis:[kim.id,lea.id,noa.id]})
  await botReply(u.pool,bot,s,'Eins')
  await botReply(u.pool,bot,s,'Zwei')
  await u.pool.query('UPDATE mitte.stand SET version=version+1')
  const read=async()=>(await lea.api('messages')).eintraege
  const [two,one,question]=await read()
  assert.deepEqual([two.bot,two.von,two.an,two.gelesen,question.gelesen],['gast','mitgebaut',['Kim','Lea','Noa'],false,false])
  await lea.api('messages/'+one.id+'/read',{fassung:one.fassung},'PUT')
  assert.deepEqual((await read()).map(m=>m.gelesen),[false,true,true])
  await lea.api('messages/'+two.id+'/read',{fassung:two.fassung},'PUT')
  assert.deepEqual((await read()).map(m=>m.gelesen),[true,true,true])
  assert.equal((await kim.roh('tasks',{titel:'Für den Bot',person:'mitgebaut'})).status,400)
})

test('The iPhone commissions bots in discussions and recognizes their posts',async t=>{
  const u=await environment(t),kim=await u.person('Kim'),lea=await u.person('Lea')
  await createBots(u.pool)
  const f=await kim.api('discussions',{titel:'Kalender',inhalt:'Er beginnt am Sonntag.'})
  assert.equal((await kim.api('discussions/'+f.id)).bots,undefined)
  await lea.api('discussions/'+f.id+'/replies',{fassung:f.fassung,inhalt:'@mitgebaut los'})
  const {rows:[s]}=await u.pool.query('SELECT bot,kreis,diskussion,ausloeser FROM mitte.bot_sitzung')
  assert.deepEqual([s.kreis,s.diskussion,s.ausloeser],[null,f.id,'1'])
  await botReply(u.pool,s.bot,s,'Eins')
  await u.pool.query('UPDATE mitte.stand SET version=version+1')
  const afterwards=await kim.api('discussions/'+f.id)
  assert.deepEqual(afterwards.beitraege.map(b=>[b.person,b.bot]),[['Lea',undefined],['mitgebaut',true]])
  assert.deepEqual(afterwards.bots,['mitgebaut'])
})
