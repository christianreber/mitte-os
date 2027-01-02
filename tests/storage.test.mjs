import { registration } from './profile.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { localService } from '../apps/api/service.mjs'
import { workspace } from './workspace.mjs'
import { device } from '../apps/api/session.mjs'

test('Only coarse device details are kept',()=>{
  assert.equal(device('Mozilla/5.0 (iPhone) Version/20.0 Safari/604.1'),'Safari auf iPhone')
  assert.equal(device('Mozilla/5.0 (Macintosh) Chrome/133.0 Safari/537.36 Edg/137.0'),'Edge auf macOS')
  assert.equal(device('<Text>'),'Unbekanntes Gerät')
})

test('Locally, too, only another session of your own can be ended',async t=>{
  const {cookie,konto: account,ort: place,senden: send,holen: fetchData}=await launch(t)
  const r=await send('/anmelden',account)
  const second=r.headers.get('set-cookie').split(';')[0]
  const [here,there]=await (await fetchData('/api/sitzungen')).json()
  const signOut=s=>fetch(place+'/api/sitzungen/'+s.nummer+'/beenden',{method:'PUT',headers:{cookie,origin:place,'X-Mitte-Profil':'1'}})
  assert.equal((await signOut(here)).status,404)
  assert.equal((await signOut(there)).status,204)
  assert.equal((await fetch(place+'/api/stand',{headers:{cookie:second}})).status,401)
  assert.equal((await fetchData('/api/stand')).status,200)
  const third=(await send('/anmelden',account)).headers.get('set-cookie').split(';')[0]
  const all=profile=>fetch(place+'/api/sitzungen/beenden',{method:'PUT',headers:{cookie,origin:place,'X-Mitte-Profil':profile}})
  assert.equal((await all('2')).status,401)
  for (let index=0;index<2;index++) assert.equal((await all('1')).status,204)
  assert.equal((await fetch(place+'/api/stand',{headers:{cookie:third}})).status,401)
  assert.equal((await fetchData('/api/stand')).status,200)
})

async function launch(t,file=':memory:',newAccount=true,password=randomUUID()) {
  const service=localService(file,process.env.MITTE_WEBSITE)
  service.listen(0,'127.0.0.1')
  await once(service,'listening')
  const place='http://127.0.0.1:'+service.address().port
  const finish=()=>new Promise(resolve=>service.close(resolve))
  t.after(()=>service.listening && finish())
  const account={mail:'kim@example.invalid',name:'Kim Beispiel',passwort: password}
  const send=(target,fields,cookie='',origin=place)=>fetch(place+target,{
    method:'POST',headers:{origin,cookie},body:target==='/registrieren'?registration(fields):new URLSearchParams(fields),redirect:'manual'
  })
  const signIn=await send(newAccount?'/registrieren':'/anmelden',account)
  assert.equal(signIn.status,303)
  const cookie=signIn.headers.get('set-cookie').split(';')[0]
  const fetchData=path=>fetch(place+path,{headers:{cookie}})
  const read=async()=>{
    const {version,daten: data}=await (await fetchData('/api/stand')).json()
    return {version,daten: data}
  }
  const write=(data,version=0,images=[],origin=place)=>fetch(place+'/api/stand',{
    method:'PUT',headers:{origin,cookie,'X-Mitte-Profil':'1','Content-Type':'application/json'},body:JSON.stringify({daten: data,version,bilder: images})
  })
  return {ort: place,lesen: read,schreiben: write,beenden: finish,holen: fetchData,senden: send,cookie,konto: account,anmeldung: signIn}
}

test('Locally, too, tasks in progress need a responsible person',async t=>{
  const {schreiben: write,lesen: read}=await launch(t)
  const {daten: data}=workspace()
  const a=data.aufgaben[1]
  a.status='arbeit'
  for (const person of ['',null,'Anna Beispiel','Unbekannt']) {
    a.person=person
    assert.equal((await write(data)).status,400)
  }
  a.person='Kim Beispiel'
  assert.equal((await write(data)).status,200)
  a.person=''
  assert.equal((await write(data,1)).status,400)
  assert.equal((await read()).daten.aufgaben[1].person,'Kim Beispiel')
})

function testWithFile(name,check) {
  test(name,async t=>{
    const folder=await mkdtemp(join(tmpdir(),'mitte-test-'))
    try {
      await check(t,join(folder,'test.sqlite'))
    } finally {
      // The teardown functions run in the order they were registered.
      // First close all services with SQLite, then remove the folder.
      t.after(()=>rm(folder,{recursive:true,force:true}))
    }
  })
}

testWithFile('Task, comment and image survive a restart',async (t,file)=>{
  const first=await launch(t,file)
  assert.deepEqual(await first.lesen(),{version:0,daten:null})
  const {daten: data}=workspace()
  const {mitglieder: members}=await (await first.holen('/api/stand')).json()
  Object.assign(data.konten.find(k=>k.konto===1),members[0])
  const image={id:'123456789abced01',format:'image/png',inhalt:'iVBORw0KGgo='}
  data.aufgaben[0].kommentare.push({inhalt:'![Beispiel](bild:'+image.id+')'})
  assert.equal((await first.schreiben(data,0,[image])).status,200)
  await first.beenden()
  const second=await launch(t,file,false,first.konto.passwort)
  assert.deepEqual(await second.lesen(),{version:1,daten: data})
  assert.equal((await second.holen('/api/stand?seit=1')).status,204)
  const reply=await second.holen('/api/bilder/'+image.id)
  assert.equal(reply.headers.get('content-type'),image.format)
  assert.equal(Buffer.from(await reply.arrayBuffer()).toString('base64'),image.inhalt)
})

test('Local articles without a comment list can be commented on too',async t=>{
  const {schreiben: write,lesen: read}=await launch(t)
  const {daten: data}=workspace()
  const article=data.dokumente[0]
  assert.equal((await write(data)).status,200)
  article.kommentare=[{person:'Kim Beispiel',zeit:Date.now(),inhalt:'Hinweis zur Anleitung'}]
  assert.equal((await write(data,1)).status,200)
  assert.deepEqual((await read()).daten.dokumente[0],article)
})

test('Locally, each person changes only their own approval of the opening post and replies',async t=>{
  const {schreiben: write,lesen: read}=await launch(t)
  const {daten: data}=workspace()
  const reply={person:'Kai',inhalt:'Hinweis',zeit:1,anzahl:0,zustimmung:[]}
  const f={id:randomUUID(),titel:'Frage',grund:'',projekt:'',person:'Kai',zeit:1,entwurf:'',verlauf:[],beitraege:[reply]}
  data.fragen.push(f)
  assert.equal((await write(data)).status,200)
  for (const [entry,agreement,status] of [
    [f,['Kai'],403],[reply,['Kai'],403],[f,['Kim Beispiel','Kim Beispiel'],403],[f,'Kim Beispiel',400]
  ]) {
    const previous=entry.zustimmung
    entry.zustimmung=agreement
    assert.equal((await write(data,1)).status,status)
    entry.zustimmung=previous
  }
  f.zustimmung=['Kim Beispiel']
  reply.zustimmung=['Kim Beispiel']
  assert.equal((await write(data,1)).status,200)
  // A stale state remains a conflict.
  assert.equal((await write(data,1)).status,409)
  // An older UI does not send the approval of the opening post.
  delete f.zustimmung
  assert.equal((await write(data,2)).status,200)
  f.zustimmung=['Kim Beispiel']
  assert.deepEqual((await read()).daten.fragen.at(-1),f)
  f.verlauf.push({zeit:2,person:'Kim Beispiel',abgeschlossen:true})
  assert.equal((await write(data,3)).status,200)
  f.zustimmung=[]
  assert.equal((await write(data,4)).status,403)
  // Reopening and changing the approval can arrive together.
  f.verlauf.push({zeit:3,person:'Kim Beispiel',abgeschlossen:false})
  assert.equal((await write(data,4)).status,200)
})

test('Locally, each person votes against only for themselves and never for at the same time',async t=>{
  const {schreiben: write,lesen: read}=await launch(t)
  const {daten: data}=workspace()
  const reply={person:'Kai',inhalt:'Hinweis',zeit:1,anzahl:0,zustimmung:[]}
  const f={id:randomUUID(),titel:'Frage',grund:'',projekt:'',person:'Kai',zeit:1,entwurf:'',verlauf:[],beitraege:[reply]}
  data.fragen.push(f)
  assert.equal((await write(data)).status,200)
  for (const [entry,rejection,status] of [
    [f,['Kai'],403],[reply,['Kai'],403],[reply,['Kim Beispiel','Kim Beispiel'],403],[reply,'Kim Beispiel',400]
  ]) {
    entry.ablehnung=rejection
    assert.equal((await write(data,1)).status,status)
    delete entry.ablehnung
  }
  f.ablehnung=['Kim Beispiel']
  reply.ablehnung=['Kim Beispiel']
  reply.zustimmung=['Kim Beispiel']
  assert.equal((await write(data,1)).status,403)
  reply.zustimmung=[]
  assert.equal((await write(data,1)).status,200)
  // The change of direction arrives in a single save.
  Object.assign(reply,{zustimmung:['Kim Beispiel'],ablehnung:[]})
  assert.equal((await write(data,2)).status,200)
  // An older UI does not send the votes against and still keeps editing.
  delete f.ablehnung
  delete reply.ablehnung
  assert.equal((await write(data,3)).status,200)
  const saved=(await read()).daten.fragen.at(-1)
  assert.deepEqual(saved.ablehnung,['Kim Beispiel'])
  assert.deepEqual(saved.beitraege[0],{...reply,ablehnung:[]})
  f.ablehnung=['Kim Beispiel']
  reply.ablehnung=[]
  f.verlauf.push({zeit:2,person:'Kim Beispiel',abgeschlossen:true})
  assert.equal((await write(data,4)).status,200)
  f.ablehnung=[]
  assert.equal((await write(data,5)).status,403)
})

test('Locally, too, a project can be planned without an assignment and started later',async t=>{
  const {schreiben: write,lesen: read}=await launch(t)
  const {daten: data}=workspace()
  const p={id:randomUUID(),titel:'Neues Vorhaben',ziel:'',phase:4,team:'',person:''}
  data.projekte.push(p)
  assert.equal((await write(data)).status,200)
  p.phase=0
  assert.equal((await write(data,1)).status,400)
  p.person='Kim Beispiel'
  assert.equal((await write(data,1)).status,400)
  p.team=data.teams[0].id
  assert.equal((await write(data,1)).status,200)
  assert.deepEqual((await read()).daten.projekte.at(-1),p)
})

test('Two changes to the same revision do not overwrite each other',async t=>{
  const {schreiben: write,lesen: read}=await launch(t)
  const {daten: data}=workspace()
  const replies=await Promise.all([write(data),write({...data,aufgaben:[]})])
  assert.deepEqual(replies.map(a=>a.status).sort(),[200,409])
  const state=await read()
  assert.equal(state.version,1)
  assert.equal(state.daten.aufgaben.length,replies[0].ok?data.aufgaben.length:0)
  assert.equal((await write(state.daten,1)).status,200)
})

test('Foreign sites and invalid data do not change the workspace',async t=>{
  const {holen: fetchData,schreiben: write,lesen: read}=await launch(t)
  const {daten: data}=workspace()
  assert.equal((await write(data,0,[],'https://example.org')).status,403)
  assert.equal((await write({...data,fragen:null})).status,400)
  assert.equal((await write(data,0,[{id:'123456789abced01',format:'text/html',inhalt:'AAAA'}])).status,400)
  assert.deepEqual(await read(),{version:0,daten:null})
  for (const path of ['/daten/mitte.sqlite','/api/dienst.mjs','/.git/config','/README.md']) {
    assert.equal((await fetchData(path)).status,404)
  }
})

test('The web version serves all scripts and styles locally',async t=>{
  const {ort: place,holen: fetchData}=await launch(t)
  const reply=await fetchData('/os/')
  assert.match(reply.headers.get('content-security-policy'),/frame-src https:\/\/www\.youtube-nocookie\.com\/embed\//)
  const html=await reply.text()
  const files=[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(t=>t[1])
  assert.ok(files.includes('/os/mitte.js'))
  for (const path of [...files,'/os/icons/hugeicons.svg','/os/media/logo.webp','/os/media/geist.woff2']) {
    const url=new URL(path,place+'/os/projekt/agenten/fragen')
    assert.equal(url.origin,place)
    assert.equal((await fetch(url)).status,200,path)
  }
})

test('The home page is public, workspace and images require a session',async t=>{
  const {ort: place,holen: fetchData,anmeldung: signIn}=await launch(t)
  const html=await (await fetch(place)).text()
  assert.match(html,/href="\/registrieren"/)
  assert.match(html,/href="\/anmelden"/)
  assert.doesNotMatch(html,/href="\/os\/">Dashboard/)
  const signedIn=await (await fetchData('/')).text()
  assert.match(signedIn,/action="\/abmelden"/)
  assert.match(signedIn,/href="\/os\/">Dashboard/)
  assert.doesNotMatch(signedIn.split('</header>')[0],/href="\/(?:anmelden|registrieren)"/)
  assert.match(signIn.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/)
  for (const path of ['/os/','/os/index.html']) {
    const reply=await fetch(place+path,{redirect:'manual'})
    assert.equal(reply.status,303)
    assert.equal(reply.headers.get('location'),'/anmelden')
  }
  for (const path of ['/api/stand','/api/bilder/123456789abced01']) {
    assert.equal((await fetch(place+path)).status,401)
  }
})

test('Locally the session also lasts 31 days and only the correct account can extend it',async t=>{
  const {anmeldung: signIn,cookie,ort: place,senden: send}=await launch(t)
  const refresh=id=>fetch(place+'/api/sitzung',{method:'PUT',headers:{cookie,origin:place,'X-Mitte-Profil':String(id)}})
  assert.match(signIn.headers.get('set-cookie'),/Max-Age=2678400/)
  assert.equal((await refresh(2)).status,401)
  const fresh=await refresh(1)
  assert.equal(fresh.status,204)
  assert.equal(fresh.headers.get('set-cookie'),signIn.headers.get('set-cookie'))
  await send('/abmelden',{},cookie)
  assert.equal((await refresh(1)).status,401)
})

test('Register, sign out, wrong password, sign in again',async t=>{
  const {senden: send,holen: fetchData,konto: account,cookie,ort: place}=await launch(t)
  const state=await (await fetchData('/api/stand')).json()
  assert.equal(state.profil.name,account.name)
  assert.ok(!JSON.stringify(state).includes(account.passwort))
  assert.equal((await send('/abmelden',{},cookie,'https://example.org')).status,403)
  const off=await send('/abmelden',{},cookie)
  assert.equal(off.status,303)
  assert.match(off.headers.get('set-cookie'),/Max-Age=0/)
  assert.equal((await fetchData('/api/stand')).status,401)
  const wrong=await send('/anmelden',{...account,passwort:'Nicht mein Passwort'})
  assert.equal(wrong.status,401)
  assert.equal(wrong.headers.get('set-cookie'),null)
  assert.ok(!(await wrong.text()).includes('Nicht mein Passwort'))
  const on=await send('/anmelden',{mail:account.mail.toUpperCase(),passwort:account.passwort})
  assert.equal(on.status,303)
  const fresh=on.headers.get('set-cookie').split(';')[0]
  assert.notEqual(fresh,cookie)
  assert.equal((await fetch(place+'/api/stand',{headers:{cookie:fresh}})).status,200)
  assert.equal((await fetchData('/api/stand')).status,401)
})

test('Duplicate accounts, spaces and short passwords are rejected',async t=>{
  const {senden: send,konto: account}=await launch(t)
  for (const [field,value] of [['name',' '],['mail','keine Adresse'],['passwort','kurz']]) {
    const reply=await send('/registrieren',{...account,[field]:value})
    assert.equal(reply.status,400)
    assert.equal(reply.headers.get('set-cookie'),null)
  }
  assert.equal((await send('/registrieren',{...account,name:'Anderer Name',mail:account.mail.toUpperCase()})).status,409)
  assert.equal((await send('/registrieren',{...account,mail:'zwei@example.invalid'})).status,409)
})

test('A second test account appears in the existing workspace without credentials',async t=>{
  const {senden: send,schreiben: write,holen: fetchData,konto: account,ort: place}=await launch(t)
  const {daten: data}=workspace()
  assert.equal((await write(data)).status,200)
  const second={...account,name:'Noa Beispiel',mail:'noa@example.invalid'}
  const reply=await send('/registrieren',second)
  assert.equal(reply.status,303)
  const cookie=reply.headers.get('set-cookie').split(';')[0]
  const state=await (await fetchData('/api/stand')).json()
  assert.equal(state.version,2)
  assert.equal(state.daten.konten.at(-1).name,second.name)
  assert.equal(state.daten.konten.at(-1).verwaltung,false)
  assert.ok(!JSON.stringify(state).includes(second.mail))
  const outdated=await fetch(place+'/api/stand',{headers:{cookie,'X-Mitte-Profil':'1'}})
  assert.equal(outdated.status,401)
})

test('The local preview shows only your own notices and sends no messages',async t=>{
  const {senden: send,schreiben: write,holen: fetchData,konto: account,ort: place}=await launch(t)
  await write(workspace().daten)
  const name='Noa Beispiel'
  const second=await send('/registrieren',{...account,name,mail:'noa@example.invalid'})
  const cookie=second.headers.get('set-cookie').split(';')[0]
  const {daten: data,version}=await (await fetchData('/api/stand')).json()
  data.nachrichten.push({von:account.name,an:name,inhalt:'Nur ein Test',zeit:Date.now(),gelesen:[]})
  assert.equal((await write(data,version)).status,200)
  assert.equal((await write(data,version)).status,409)
  const state=await (await fetch(place+'/api/stand',{headers:{cookie}})).json()
  assert.deepEqual(state.profil.hinweise.map(h=>h.ziel),['nachrichten'])
  assert.deepEqual((await (await fetchData('/api/stand')).json()).profil.hinweise,[])

  // The quick sync returns unread messages and inbox notices separately without text content.
  const questionId=randomUUID()
  const current=await (await fetchData('/api/stand')).json()
  current.daten.fragen.push({
    id:questionId,titel:'Hinweischeck',grund:'Hallo @Noa Beispiel, bitte ansehen.',person:account.name,
    zeit:Date.now(),entwurf:'',projekt:'',verlauf:[],beitraege:[],zustimmung:[]
  })
  assert.equal((await write(current.daten,current.version)).status,200)
  const short=await (await fetch(place+'/api/stand?posteingang=1',{headers:{cookie}})).json()
  assert.equal(short.konto,2)
  assert.equal(short.post.length,1)
  assert.deepEqual(short.hinweise.map(({art: kind,ziel: target})=>({art: kind,ziel: target})),[{art:'erwaehnung',ziel:'frage/'+questionId}])
  assert.equal(JSON.stringify(short).includes('Hallo'),false)
  assert.equal(JSON.stringify(short).includes('Nur ein Test'),false)
  const read=await fetch(place+'/api/persoenlich',{
    method:'PUT',headers:{cookie,origin:place,'Content-Type':'application/json','X-Mitte-Profil':'2'},
    body:JSON.stringify({art:'post',nummern:[short.hinweise[0].id]})
  })
  assert.equal(read.status,200)
  const after=await (await fetch(place+'/api/stand?posteingang=1',{headers:{cookie}})).json()
  assert.deepEqual(after.hinweise,[])
})

test('The local preview keeps group chats and images separate even when other accounts save',async t=>{
  const {senden: send,schreiben: write,lesen: read,konto: account,ort: place}=await launch(t)
  await write(workspace().daten)
  async function register(name) {
    const r=await send('/registrieren',{...account,name,mail:name.toLowerCase()+'@example.invalid'})
    const cookie=r.headers.get('set-cookie').split(';')[0]
    return (path,options={})=>fetch(place+path,{...options,headers:{cookie,origin:place,...options.headers}})
  }
  const second=await register('Mira')
  const third=await register('Noa')
  const fourth=await register('Jan')
  const {version,daten: data}=await read()
  const image={id:'726315739ba324df',format:'image/png',inhalt:'iVBORw0KGgo='}
  const m={id:randomUUID(),von:account.name,an:['Mira','Noa'],zeit:Date.now(),gelesen:[],inhalt:'Hallo zusammen! ![Bild](bild:'+image.id+')'}
  data.nachrichten.push(m)
  assert.equal((await write(data,version,[image])).status,200)
  for (const person of [second,third]) {
    const state=await (await person('/api/stand')).json()
    assert.deepEqual(state.daten.nachrichten,[m])
    assert.equal(state.profil.hinweise.length,1)
    assert.equal((await person('/api/bilder/'+image.id)).status,200)
  }
  const state=await (await fourth('/api/stand')).json()
  assert.deepEqual(state.daten.nachrichten,[])
  assert.deepEqual(state.profil.hinweise,[])
  assert.equal((await fourth('/api/bilder/'+image.id)).status,404)
  const backUp=()=>fourth('/api/stand',{method:'PUT',headers:{'X-Mitte-Profil':'4','Content-Type':'application/json'},
    body:JSON.stringify({version:state.version,daten:state.daten,bilder:[]})})
  state.daten.nachrichten.push(m)
  assert.equal((await backUp()).status,403)
  state.daten.nachrichten=[]
  assert.equal((await backUp()).status,200)
  assert.deepEqual((await read()).daten.nachrichten,[m])
})

testWithFile('The first registration keeps the previous work state without a sample sign-in',async (t,file)=>{
  const {daten: data}=workspace()
  data.konten=data.konten.filter(p=>!p.konto)
  data.aufgaben[0].kommentare.push({inhalt:'Vor der Registrierung gespeichert'})
  const db=new DatabaseSync(file)
  db.exec('CREATE TABLE arbeitsbereich (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, inhalt TEXT)')
  db.prepare('INSERT INTO arbeitsbereich VALUES (1,7,?)').run(JSON.stringify(data))
  db.close()
  const {lesen: read,schreiben: write}=await launch(t,file)
  const state=await read()
  assert.equal(state.version,8)
  assert.deepEqual(state.daten.aufgaben,data.aufgaben)
  assert.deepEqual(state.daten.konten.slice(0,-1),data.konten)
  assert.equal(state.daten.konten.at(-1).name,'Kim Beispiel')
  assert.equal((await write(state.daten,8)).status,200)
})

test('Direct page paths load the workspace, missing files remain unreachable',async t=>{
  const {holen: fetchData,ort: place}=await launch(t)
  const start=await (await fetchData('/os/')).text()
  for (const path of ['fragen','aufgaben/meine','frage/modelle?aus=fragen','projekt/agenten/fragen','wissen/aufgaben/v1','nachrichten/mitglied-Lea%20Wagner','teams/technik/']) {
    const reply=await fetchData('/os/'+path)
    assert.equal(reply.status,200,path)
    assert.equal(await reply.text(),start,path)
  }
  assert.equal((await fetchData('/os/media/fehlt.png')).status,404)
  // Pages opened before the rename still request the former addresses.
  for (const [former,current] of [['/os/speicher.js','/os/storage.js'],['/os/medien/zeichen.webp','/os/media/logo.webp'],['/konto.css','/os/account.css']]) {
    const reply=await fetchData(former)
    assert.equal(reply.status,200)
    assert.deepEqual(await reply.arrayBuffer(),await (await fetchData(current)).arrayBuffer())
  }
  assert.equal((await fetchData('/os/constructor')).status,404)
  assert.equal((await fetchData('/werkstatt/')).url,place+'/os/')
})

test('A direct link is preserved through sign-in, account switches and input errors',async t=>{
  const {ort: place,senden: send,konto: account,cookie}=await launch(t)
  await send('/abmelden',{},cookie)
  const target='/os/aufgabe/a1?aus=projekt/agenten/arbeit'
  const request=await fetch(place+target)
  const next='?weiter='+encodeURIComponent(target)
  assert.equal(request.url,place+'/anmelden'+next)
  assert.ok((await request.text()).includes('href="/registrieren'+next+'"'))
  const wrong=await send('/anmelden'+next,{...account,passwort:'falsch'})
  assert.ok((await wrong.text()).includes('action="/anmelden'+next+'"'))
  const on=await send('/anmelden'+next,account)
  assert.equal(on.headers.get('location'),target)
  const headers={cookie:on.headers.get('set-cookie').split(';')[0]}
  for (const foreign of ['//example.invalid','/os/../abmelden','/api/stand','https://example.invalid/os/fragen']) {
    const reply=await fetch(place+'/anmelden?weiter='+encodeURIComponent(foreign),{headers,redirect:'manual'})
    assert.equal(reply.headers.get('location'),'/os/')
  }
})

testWithFile('Profile photo and place survive further changes and a restart',async (t,file)=>{
  const u=await launch(t,file)
  const {daten: data}=workspace()
  assert.equal((await u.schreiben(data)).status,200)
  const person=(await u.lesen()).daten.konten.find(k=>k.konto===1)
  const send=(id,values)=>fetch(u.ort+'/api/profil',{method:'PUT',body:registration(values),
    headers:{origin:u.ort,cookie:u.cookie,'X-Mitte-Profil':String(id)}})
  const values={alterOrt:person.ort,ort:'Köln',altesFoto:person.foto}
  assert.equal((await send(2,values)).status,401)
  const r=await send(1,values)
  assert.equal(r.status,200)
  const {foto: photo}=await r.json()
  assert.notEqual(photo,person.foto)
  assert.equal((await u.holen('/api/bilder/'+person.foto)).status,404)
  assert.equal((await send(1,values)).status,409)
  const current=await u.lesen()
  assert.equal((await u.schreiben(current.daten,current.version)).status,200)
  await u.beenden()
  const fresh=await launch(t,file,false,u.konto.passwort)
  assert.deepEqual((await fresh.lesen()).daten.konten.find(k=>k.konto===1),{...person,ort:'Köln',foto: photo})
  assert.equal((await fresh.holen('/api/bilder/'+photo)).status,200)
})

testWithFile('Contact details extend an existing local profile and survive older requests',async (t,file)=>{
  const u=await launch(t,file)
  assert.equal((await u.schreiben(workspace().daten)).status,200)
  const before=(await u.lesen()).daten.konten.find(k=>k.konto===1)
  await u.beenden()
  // This is what the table looked like before the contact
  // details.
  const db=new DatabaseSync(file)
  db.exec('ALTER TABLE profil DROP COLUMN kontakt')
  db.close()

  const fresh=await launch(t,file,false,u.konto.passwort)
  const person=async v=>(await v.lesen()).daten.konten.find(k=>k.konto===1)
  assert.deepEqual(await person(fresh),before)
  const send=(v,values)=>fetch(v.ort+'/api/profil',{method:'PUT',body:registration({ort:null,foto:null,...values}),
    headers:{origin:v.ort,cookie:v.cookie,'X-Mitte-Profil':'1'}})
  const r=await send(fresh,{github:'@kim','bisher-github':'',telefon:'+49 30 1234567','bisher-telefon':''})
  assert.equal(r.status,200)
  const contact={github:'https://github.com/kim',telefon:'+49 30 1234567'}
  assert.deepEqual((await r.json()).kontakt,contact)
  assert.equal((await send(fresh,{ort:'Köln',alterOrt:before.ort})).status,200)
  assert.equal((await send(fresh,{github:'andere','bisher-github':''})).status,409)
  assert.equal((await send(fresh,{webseite3:'https://example.org','bisher-webseite3':''})).status,400)
  const state=await fresh.lesen()
  assert.equal((await fresh.schreiben(state.daten,state.version)).status,200)
  await fresh.beenden()

  const after=await launch(t,file,false,u.konto.passwort)
  assert.deepEqual(await person(after),{...before,ort:'Köln',kontakt: contact})
  assert.equal((await send(after,{github:'','bisher-github':contact.github,telefon:'','bisher-telefon':contact.telefon})).status,200)
  assert.deepEqual(await person(after),{...before,ort:'Köln'})
})
