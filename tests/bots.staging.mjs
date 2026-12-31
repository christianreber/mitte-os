import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {testEnvironment} from './test-environment.mjs'
import {devinMock} from './devin-mock.mjs'
import {onSignIn,revision as participationRevision} from '../apps/staging/participation.mjs'
import {botRegistry,createBots} from '../apps/staging/bots.mjs'
import {botService} from '../apps/staging/bot-service.mjs'
import {karmaService} from '../apps/staging/karma.mjs'
import {GithubError} from '../apps/api/github.mjs'
import deletions from '../apps/web/deleted.js'
import {accountDeletion} from '../apps/staging/account-deletion.mjs'
import {load,save} from '../apps/staging/data.mjs'
import {backUp,restore} from '../apps/staging/backup.mjs'

const password=randomUUID()
const pr='https://github.com/beispiel/kalender/pull/7'

async function environment(t,{mock,env,options}={}) {
  const devin=await devinMock(t,mock)
  // The clock only runs by hand. This keeps every order traceable.
  const u=await testEnvironment(t,0,false,false,'127.0.0.1',undefined,undefined,false,false,false,undefined,undefined,undefined,
    pool=>botService(pool,botRegistry(env??devin.env),{tick:3600000,interval:()=>0,gracePeriod:0,...options}))
  // Triggering on save must not start an unobserved run.
  u.bots.trigger=()=>{}
  async function person(name,administration=false) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org',sessionKey=randomUUID()
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,verwaltung,teilnahme) VALUES($1,$2,$3,$4,$5) RETURNING id',
      [uid,mail,name,administration,onSignIn({meinungen:participationRevision})])
    u.konten.set(uid,password)
    u.faktoren.add(uid)
    await u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[sessionKey,id])
    const b=u.browser()
    await b('/anmelden',{mail,passwort:password})
    await b('/zweiter-faktor',{code:'123456'})
    return {id,name,mail,b,profil:{id,name,mail,kennung:sessionKey,generation:0,verwaltung:administration}}
  }
  const kim=await person('Kim',true),max=await person('Max'),lea=await person('Lea')
  await createBots(u.pool)
  const {rows:[bot]}=await u.pool.query("SELECT id,name,mail FROM mitte.konto WHERE bot='devin'")
  async function write(p,to,content,more={}) {
    const id=randomUUID()
    await save(u.pool,{...p.profil,...more},{aenderungen:[{bereich:'nachrichten',fassung:0,wert:{id,von:p.name,an:to,inhalt:content,zeit:Date.now(),gelesen:[]}}],bilder:[]},u.speicher,u.versand)
    return id
  }
  const messages=async p=>(await load(u.pool,p.profil,null,u.versand)).daten.nachrichten
  const replies=async p=>(await messages(p)).filter(m=>m.von===bot.name).map(m=>m.inhalt)
  const sessions=async()=>(await u.pool.query('SELECT * FROM mitte.bot_sitzung ORDER BY angelegt')).rows
  const makeDue=()=>u.pool.query("UPDATE mitte.bot_sitzung SET naechste=now() WHERE naechste IS NOT NULL")
  const rounds=async n=>{ for (let i=0;i<n;i++) await u.bots.check() }
  const question=async(p,id)=>{
    const state=await load(u.pool,p.profil,null,u.versand)
    return {f:state.daten.fragen.find(f=>f.id===id),revision:state.fassungen['fragen/'+id],profil:state.profil}
  }
  const saveQuestion=(p,value,revision,more={})=>save(u.pool,{...p.profil,...more},{aenderungen:[{bereich:'fragen',fassung:revision,wert:value}],bilder:[]},u.speicher,u.versand)
  async function discuss(p,title,reason='',more={}) {
    const id=randomUUID()
    await saveQuestion(p,{id,titel:title,grund:reason,projekt:'',entwurf:'',person:p.name,zeit:Date.now(),beitraege:[],verlauf:[],...more},0)
    return id
  }
  async function comment(p,id,content,more={}) {
    const {f,revision}=await question(p,id)
    const time=f.zeit=Date.now()
    f.beitraege.push({person:p.name,inhalt:content,zeit:time,anzahl:0,zustimmung:[],...more})
    return saveQuestion(p,f,revision)
  }
  const botPosts=async(p,id)=>(await question(p,id)).f.beitraege.filter(b=>b.person===bot.name).map(b=>b.inhalt)
  return {...u,devin,kim,max,lea,bot,person,question,saveQuestion,discuss,comment,botPosts,write,messages,replies,sessions,makeDue,rounds}
}

for (const [name,mock] of [['v3',{}],['v1',{key:'apk_test'}]]) {
  test(`${name}: mention in the group, reply, question and continued work`,async t=>{
    const u=await environment(t,{mock}),{kim,max,lea,bot,devin}=u,noa=await u.person('Noa')
    await u.write(kim,['Lea','Max'],'Der Kalender zeigt den falschen Tag. ![Bild](bild:0123456789abcdef)')
    await u.write(max,['Kim','Lea'],'Bei mir auch.')
    await u.write(kim,'Lea','Geheim zwischen Kim und Lea')
    await u.write(kim,['Lea','Max','Noa'],'Geheim in der größeren Gruppe')
    assert.equal(await u.bots.check(),0,'Nothing happens without a mention')
    await u.write(kim,['Lea','Max'],`[@mitgebaut](/os/mitglieder/${bot.id}) bitte beheben`)
    await u.rounds(1)
    const [prompt]=devin.sent()
    for (const part of ['Auftrag von Kim','Kim:\nDer Kalender','Max:\nBei mir auch','https://mitte.de/api/bilder/0123456789abcdef',"Beteiligte: Kim, Max."]) assert.ok(prompt.includes(part),part)
    assert.ok(!/Geheim|example\.org/.test(JSON.stringify(devin.requests)))
    let [s]=await u.sessions()
    assert.deepEqual([s.status,s.devin_session_id,s.session_url,s.kreis],['arbeitet',devin.latest().id,devin.latest().url,[kim.id,max.id,lea.id]])

    devin.reply('Welcher Browser?',name==='v3'?{detail:'waiting_for_user'}:{status:'blocked'})
    await u.rounds(4)
    ;[s]=await u.sessions()
    assert.equal(s.status,'rueckfrage')
    assert.equal(s.naechste,null,'Polling rests')
    assert.equal(s.last_event_id,devin.latest().messages.at(-1).event_id)
    const before=devin.requests.length
    await u.rounds(3)
    assert.equal(devin.requests.length,before)
    for (const p of [kim,max,lea]) {
      const list=(await u.messages(p)).filter(m=>m.bot)
      assert.deepEqual(list.map(m=>[m.von,m.an,m.bot]),list.map(()=>['mitgebaut',['Kim','Max','Lea'],'gast']))
      assert.equal((await u.replies(p)).at(-1),'Welcher Browser?')
    }
    assert.deepEqual(await u.replies(noa),[])

    // The answer needs no new mention. Devin never gets its own texts back.
    devin.latest().detail='working'
    if (name==='v1') devin.latest().status='working'
    await u.write(max,['Kim','Lea'],'Chrome')
    await u.rounds(1)
    assert.match(devin.sent().at(-1),/Max:\nChrome/)
    assert.ok(!devin.sent().at(-1).includes('Welcher Browser'))
    devin.reply('Erledigt: https://github.com/beispiel/projekt/pull/7',{pr:'https://github.com/beispiel/projekt/pull/7',...name==='v3'?{detail:'finished'}:{status:'finished'}})
    await u.rounds(5)
    ;[s]=await u.sessions()
    assert.deepEqual([s.status,s.links,s.naechste,devin.sessions.size],['fertig',['https://github.com/beispiel/projekt/pull/7'],null,1])
    const texts=await u.replies(max)
    assert.equal(texts.length,3)
    assert.equal(new Set(texts).size,3)
    // Bots trigger no notices and no emails.
    assert.equal((await u.pool.query("SELECT 1 FROM mitte.hinweis WHERE konto=$1 OR kontext->>'autor'=$1::text",[bot.id])).rowCount,0)
    const state=(await load(u.pool,max.profil,null,u.versand)).profil.botsitzungen
    assert.deepEqual(state.map(x=>[x.status,x.adresse,x.links.length]),[['fertig',devin.latest().url,1]])
    assert.deepEqual((await load(u.pool,noa.profil,null,u.versand)).profil.botsitzungen,[])
  })
}

test('Several services and a crash create no duplicate reply',async t=>{
  const u=await environment(t),{kim,devin}=u
  await u.write(kim,['Lea','Max'],'@mitgebaut Hallo')
  await u.rounds(1)
  devin.reply('Einmal',{id:'event-1'})
  const second=botService(u.pool,botRegistry(devin.env),{interval:()=>0,gracePeriod:0})
  await Promise.all([u.bots.check(),second.check()])
  // The state before the bookmark was saved. Devin delivers everything again.
  await u.pool.query('UPDATE mitte.bot_sitzung SET lesezeichen=NULL,last_event_id=NULL,naechste=now()')
  await Promise.all([u.bots.check(),second.check()])
  assert.equal((await u.replies(kim)).filter(x=>x==='Einmal').length,1)
  assert.equal(devin.sessions.size,1)
})

test('Even as a group member the bot only replies after a mention',async t=>{
  const u=await environment(t),{kim,max,devin}=u
  await u.write(kim,['Max','mitgebaut'],'Nur zur Info')
  await u.rounds(1)
  assert.equal(devin.sessions.size,0)
  await u.write(max,['Kim','mitgebaut'],'@mitgebaut hilf uns')
  await u.rounds(1)
  assert.match(devin.sent()[0],/Nur zur Info/)
  const m=(await u.messages(kim)).at(-1)
  assert.deepEqual([m.von,m.an,m.bot],['mitgebaut',['Kim','Max'],'mitglied'])
})

test('No bot works in direct messages',async t=>{
  const u=await environment(t),{kim,max,bot,devin}=u
  // Between two members a mention stays ordinary text, and "stopp" triggers no reply either.
  await u.write(kim,'Max',`[@mitgebaut](/os/mitglieder/${bot.id}) bitte beheben`)
  await u.write(max,'Kim','@mitgebaut stopp')
  assert.deepEqual((await u.messages(kim)).map(m=>m.von),['Kim','Max'])
  // Alone with the bot the service accepts nothing, not even as a list or from an old interface.
  for (const to of ['mitgebaut',['mitgebaut']]) await assert.rejects(u.write(kim,to,'Hallo'),e=>e.status===403 || e.name==='ZodError')
  assert.equal((await u.sessions()).length,0)
  // The database guards the limit as well.
  await assert.rejects(u.pool.query(`INSERT INTO mitte.bot_sitzung(id,bot,kreis,ausgeloest,ausloeser)
    VALUES($1,$2,$3,$4,'x')`,[randomUUID(),bot.id,[kim.id,max.id],kim.id]),/bot_sitzung_kreis_check/)
  await u.rounds(1)
  assert.equal(devin.requests.length,0)
  // The same people can commission the bot in a group. Their direct messages are not part of it.
  await u.write(kim,['Max','mitgebaut'],'@mitgebaut in der Gruppe')
  await u.rounds(1)
  assert.equal(devin.sessions.size,1)
  assert.doesNotMatch(devin.sent()[0],/bitte beheben/)
})

test('Faults delay only the bot. It names lasting errors in the conversation',async t=>{
  const u=await environment(t),{kim,devin}=u
  // Devin created the session, the response was lost.
  devin.faults.push({method:'POST'})
  await u.write(kim,['Lea','Max'],'@mitgebaut los')
  await u.rounds(1)
  let [s]=await u.sessions()
  assert.equal(s.versuche,1)
  assert.ok(s.naechste>Date.now())
  assert.deepEqual(await u.replies(kim),[])
  await u.write(kim,['Lea','Max'],'Das Gespräch geht weiter')
  await u.rounds(1)
  assert.equal(devin.sessions.size,1)
  assert.match(devin.sent().at(-1),/Kim:\nDas Gespräch geht weiter/)
  devin.faults.push({method:'GET',before:true,status:429,header:{'Retry-After':'120'}})
  await u.rounds(1)
  ;[s]=await u.sessions()
  assert.ok(s.naechste-Date.now()>100000,'Retry-After applies')
  await u.makeDue()
  devin.faults.push(...Array.from({length:10},()=>({method:'GET',before:true,status:503})))
  for (let i=0;i<12;i++) { await u.rounds(1); await u.makeDue() }
  ;[s]=await u.sessions()
  assert.deepEqual([s.status,s.aktiv],['fehler',false])
  assert.match((await u.replies(kim)).at(-1),/nicht erreichbar/)
  devin.faults.length=0
  devin.faults.push({method:'POST',before:true,status:403})
  await u.write(kim,['Lea','Max'],'@mitgebaut noch einmal')
  await u.rounds(1)
  assert.match((await u.replies(kim)).at(-1),/Zugang abgelehnt/)
})

test('An ended session is replaced with the whole history on the next request',async t=>{
  const u=await environment(t),{kim,devin}=u
  await u.write(kim,['Lea','Max'],'@mitgebaut Erstens')
  await u.rounds(1)
  devin.reply('Pause',{detail:'finished'})
  await u.rounds(4)
  devin.latest().status='exit'
  await u.write(kim,['Lea','Max'],'Zweitens')
  await u.rounds(3)
  assert.equal(devin.sessions.size,2)
  assert.match(devin.latest().prompt,/Erstens[^]*mitgebaut \(Bot\):\nPause[^]*Zweitens/)
  assert.deepEqual((await u.sessions()).map(s=>s.aktiv),[false,true])
  devin.reply('Letzte Worte',{status:'error'})
  await u.rounds(2)
  const texts=await u.replies(kim)
  assert.equal(texts.at(-2),'Letzte Worte')
  assert.match(texts.at(-1),/mit einem Fehler beendet/)
  await u.write(kim,['Lea','Max'],'Ohne Erwähnung bleibt es ruhig')
  await u.rounds(1)
  assert.equal(devin.sessions.size,2)
})

test('Long histories arrive completely and in order',async t=>{
  const u=await environment(t,{options:{limit:12000}}),{kim,max,devin}=u
  for (let i=0;i<6;i++) await u.write(i%2?kim:max,i%2?['Lea','Max']:['Kim','Lea'],'Teil'+i+' '+String(i).repeat(5000))
  await u.write(kim,['Lea','Max'],'@mitgebaut fass zusammen')
  await u.rounds(1)
  const texts=devin.sent()
  assert.ok(texts.length>1 && texts.every(x=>x.length<=12000))
  assert.match(texts[0],/Auftrag von Kim:\n@mitgebaut fass zusammen/)
  const all=texts.join('')
  // A text can be split across two bundles. Put together, nothing is missing.
  const history=all.replaceAll('Neue Nachrichten aus dem Gespräch:\n\n','')
  for (let i=0;i<6;i++) assert.ok(history.includes('Teil'+i+' '+String(i).repeat(5000)),'Part '+i)
  assert.equal(devin.sessions.size,1)
})

test('stopp ends reading along and halts the session at Devin',async t=>{
  const u=await environment(t),{kim,max,bot,devin}=u
  await u.write(kim,['Lea','Max'],'@mitgebaut los')
  await u.rounds(1)
  await u.write(max,['Kim','Lea'],`[@mitgebaut](/os/mitglieder/${bot.id}) stopp`)
  await u.rounds(2)
  assert.ok(devin.latest().archived)
  const count=devin.sent().length
  await u.write(kim,['Lea','Max'],'Das bleibt unter uns')
  await u.rounds(2)
  assert.equal(devin.sent().length,count)
  assert.match((await u.replies(kim)).at(-1),/lese hier nicht mehr mit/)
})

test('Without a key the bot stays switched off and says so',async t=>{
  const u=await environment(t,{env:{}}),{kim,devin}=u
  await u.write(kim,['Lea','Max'],'@mitgebaut los')
  await u.rounds(1)
  assert.equal(devin.requests.length,0)
  const texts=await u.replies(kim)
  assert.equal(texts.length,1)
  assert.match(texts[0],/noch nicht eingerichtet.*nichts an Devin/)
  assert.deepEqual((await (await kim.b('/api/stand')).json()).profil.botsBereit,[])
})

test('Only people involved commission the bot. Forged replies are kept out',async t=>{
  const u=await environment(t),{kim,max,lea,devin}=u
  const forbidden=(p,value)=>assert.rejects(save(u.pool,p.profil,{aenderungen:[{bereich:'nachrichten',fassung:0,wert:value}],bilder:[]},u.speicher,u.versand),{status:403})
  const m=more=>({id:randomUUID(),von:'Lea',an:'Max',inhalt:'@mitgebaut los',zeit:Date.now(),gelesen:[],...more})
  await forbidden(lea,m({von:'Kim'}))
  await forbidden(lea,m({von:'mitgebaut'}))
  await forbidden(lea,m({bot:'gast'}))
  assert.equal((await u.sessions()).length,0)

  // Bots take on no teams or tasks and appear in no notice.
  await assert.rejects(save(u.pool,kim.profil,{aenderungen:[{bereich:'teams',fassung:0,wert:{id:randomUUID(),name:'Runde',mitglieder:['Kim','mitgebaut']}}],bilder:[]},u.speicher,u.versand),{status:400})
  // When a person involved is blocked, reading along ends too.
  await u.write(kim,['Lea','Max'],'@mitgebaut los')
  await u.rounds(1)
  await u.pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[max.id])
  devin.reply('Zu spät')
  await u.rounds(2)
  assert.ok(!(await u.replies(kim)).includes('Zu spät'))
  assert.equal((await u.sessions())[0].aktiv,false)
  assert.ok(devin.latest().archived)
})

test('The bot limits too many new requests without losing the message',async t=>{
  const u=await environment(t),{kim}=u
  await u.pool.query(`INSERT INTO mitte.bot_sitzung(id,bot,kreis,ausgeloest,ausloeser,aktiv,naechste)
    SELECT gen_random_uuid(),$1,ARRAY[$2::int,$3,$1],$2,gen_random_uuid(),false,NULL FROM generate_series(1,10)`,[u.bot.id,kim.id,u.max.id])
  await u.write(kim,['Lea','Max'],'@mitgebaut los')
  assert.match((await u.replies(kim))[0],/später noch einmal/)
  assert.equal((await u.sessions()).length,10)
  assert.equal((await u.messages(kim)).length,2)
})

test('Bots cannot sign in by any route',async t=>{
  const u=await environment(t),{bot}=u,b=u.browser()
  assert.ok(!bot.mail.includes('@'))
  for (const [path,fields] of [['/anmelden',{mail:bot.mail,passwort:password}],['/passwort',{mail:bot.mail}],['/einladung',{mail:bot.mail}]]) {
    const r=await b(path,fields)
    assert.equal(r.status,400,path)
    assert.equal(r.headers.getSetCookie().length,0)
  }
  // Even a bug in the service could not create a session, code or passkey.
  await assert.rejects(u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES('x',$1,now()+interval '1 hour')",[bot.id]),/Bots können sich nicht anmelden/)
  await assert.rejects(u.pool.query("UPDATE mitte.sitzung SET konto=$1",[bot.id]),/Bots können sich nicht anmelden/)
  await assert.rejects(u.pool.query("INSERT INTO mitte.einmal(konto,zweck,wert,bis) VALUES($1,'passwort','x',now())",[bot.id]),/Bots können sich nicht anmelden/)
  await assert.rejects(u.pool.query("UPDATE mitte.konto SET mail='bot@example.org' WHERE id=$1",[bot.id]),/konto_bot/)
  await assert.rejects(u.pool.query('UPDATE mitte.konto SET verwaltung=true WHERE id=$1',[bot.id]),/konto_bot/)
})

test('Only the administration creates, blocks and unblocks bots',async t=>{
  const u=await environment(t),{kim,max,bot,devin}=u
  const fresh={aktion:'bot-anlegen',name:'baumeister',adapter:'devin',beitrag:'Baut mit'}
  assert.equal((await max.b('/verwaltung',fresh)).status,403)
  assert.equal((await max.b('/verwaltung',{aktion:'bot-sperren',id:bot.id})).status,403)
  assert.equal((await kim.b('/verwaltung',fresh)).status,303)
  assert.equal((await kim.b('/verwaltung',fresh)).status,409)
  assert.equal((await kim.b('/verwaltung',{...fresh,name:'Max'})).status,409)
  assert.equal((await kim.b('/verwaltung',{...fresh,name:'anderer',adapter:'constructor'})).status,400)
  assert.equal((await kim.b('/verwaltung',{aktion:'bot-sperren',id:max.id})).status,404)
  assert.equal((await kim.b('/verwaltung',{aktion:'sperren',id:bot.id})).status,404)
  const page=await (await kim.b('/verwaltung')).text()
  assert.match(page,/baumeister · Bot mit Devin · eingerichtet/)
  const accounts=(await load(u.pool,max.profil,null,u.versand)).daten.konten
  assert.deepEqual(accounts.filter(k=>k.bot).map(k=>[k.name,k.bot]),[['mitgebaut','devin'],['baumeister','devin']])
  assert.ok(accounts.filter(k=>!k.bot).every(k=>!('bot' in k)))

  await u.write(kim,['Lea','Max'],'@mitgebaut los')
  await u.rounds(1)
  assert.equal((await kim.b('/verwaltung',{aktion:'bot-sperren',id:bot.id})).status,303)
  await u.rounds(1)
  assert.ok(devin.latest().archived)
  await u.write(kim,['Lea','Max'],'@mitgebaut noch da?')
  await assert.rejects(u.write(kim,['Max','mitgebaut'],'Hallo'),{status:403})
  assert.equal((await u.sessions()).length,1)
  // The next start creates no second bot and does not lift the block.
  await createBots(u.pool)
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.konto WHERE bot='devin'")).rowCount,2)
  assert.equal((await kim.b('/verwaltung',{aktion:'bot-aktivieren',id:bot.id})).status,303)
  await u.write(kim,['Max','mitgebaut'],'@mitgebaut Hallo')
  assert.equal((await u.sessions()).length,2)
})

test('Account deletion removes the mapping, the backup restores bots at rest',async t=>{
  const u=await environment(t),target=await testEnvironment(t),{kim,max,lea}=u,noa=await u.person('Noa')
  await u.write(kim,['Lea','Max'],'@mitgebaut los')
  await u.write(kim,['Lea','Noa'],'@mitgebaut auch hier')
  await u.rounds(1)
  await accountDeletion(u.pool,u.anbieter,u.speicher).loeschen(max.profil)
  assert.deepEqual((await u.sessions()).map(s=>s.kreis),[[kim.id,lea.id,noa.id]])
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bot_ereignis')).rowCount,1)
  assert.deepEqual((await u.messages(kim)).find(m=>m.bot && m.an.length===3 && !m.an.includes('Noa')).an,['Kim','Ehemaliges Mitglied '+max.id,'Lea'])
  const archive=new Map()
  assert.equal(await backUp(u.pool,u.speicher,async(name,buffer)=>archive.set(name.split('/').slice(3).join('/'),buffer)),true)
  await restore(target.pool,name=>archive.get(name),target.speicher)
  const {rows:[s]}=await target.pool.query('SELECT aktiv,naechste,status,devin_session_id FROM mitte.bot_sitzung')
  assert.deepEqual([s.aktiv,s.naechste],[false,null])
  assert.ok(s.devin_session_id)
  assert.equal((await target.pool.query("SELECT 1 FROM mitte.konto WHERE bot='devin'")).rowCount,1)
})

test('Before migration 014 the service keeps working without bots',async t=>{
  const u=await testEnvironment(t)
  await u.pool.query('DROP TABLE mitte.bot_pr,mitte.bot_ereignis,mitte.bot_sitzung; DROP FUNCTION mitte.bot_ohne_anmeldung() CASCADE; ALTER TABLE mitte.konto DROP COLUMN bot')
  const profiles=[]
  for (const name of ['Kim','Max']) {
    const sessionKey=randomUUID()
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,teilnahme) VALUES($1,$2,$3,$4) RETURNING id',[randomUUID(),name+'@example.org',name,onSignIn({meinungen:participationRevision})])
    await u.pool.query("INSERT INTO mitte.sitzung(kennung,konto,bis) VALUES($1,$2,now()+interval '1 hour')",[sessionKey,id])
    profiles.push({id,name,mail:name+'@example.org',kennung:sessionKey,generation:0,verwaltung:false})
  }
  await createBots(u.pool)
  const id=randomUUID()
  await save(u.pool,profiles[0],{aenderungen:[{bereich:'nachrichten',fassung:0,wert:{id,von:'Kim',an:'Max',inhalt:'@mitgebaut',zeit:Date.now(),gelesen:[]}}],bilder:[]},u.speicher,u.versand)
  assert.equal((await load(u.pool,profiles[1],null,u.versand)).daten.nachrichten.length,1)
  assert.equal(await backUp(u.pool,u.speicher,async()=>{}),true)
  assert.equal(await botService(u.pool,botRegistry({})).check(),0)
  await accountDeletion(u.pool,u.anbieter,u.speicher).loeschen(profiles[1])
})

test('The service can fully run bots with restricted database rights',async t=>{
  const u=await environment(t),{kim,devin}=u
  const rights=(await readFile(new URL('../apps/staging/access-rights.sql',import.meta.url),'utf8')).replaceAll('mitte_staging','bot_rights_check')
  const db=await u.pool.connect()
  try {
    await db.query('BEGIN')
    await db.query(rights)
    await db.query('SET LOCAL ROLE bot_rights_check')
    // One run on a single connection, so the role is kept and nothing is left behind.
    const pool={query:(...w)=>db.query(...w),connect:async()=>({query:(sql,...w)=>/^(BEGIN|COMMIT)$/.test(sql)?null:db.query(sql,...w),release() {}})}
    await save(pool,kim.profil,{aenderungen:[{bereich:'nachrichten',fassung:0,wert:{id:randomUUID(),von:'Kim',an:['Lea','Max'],inhalt:'@mitgebaut los',zeit:Date.now(),gelesen:[]}}],bilder:[]},u.speicher,u.versand)
    const d=botService(pool,botRegistry(devin.env),{interval:()=>0,gracePeriod:0})
    assert.equal(await d.check(),1)
    devin.reply('Mit wenigen Rechten')
    await d.check()
    assert.equal((await db.query("SELECT 1 FROM mitte.eintrag WHERE inhalt->>'inhalt'='Mit wenigen Rechten'")).rowCount,1)
    // Registering and awarding manage with these rights as well.
    devin.reply('Fertig',{pr})
    await d.check()
    await karmaService(pool,async()=>'gemergt').check()
    assert.equal((await db.query('SELECT punkte FROM mitte.bot_pr')).rows[0].punkte,10)
    await db.query('DELETE FROM mitte.bot_sitzung')
  } finally {
    await db.query('ROLLBACK')
    db.release()
  }
})

test('Discussion: mention, whole history, reply, follow-up post and stopp',async t=>{
  const u=await environment(t),{kim,max,lea,bot,devin}=u
  const other=await u.discuss(lea,'Fremdes Thema','Gehört nicht dazu')
  await u.write(kim,['Lea','Max'],'Privat zwischen Kim und Max')
  const id=await u.discuss(kim,'Wochentag im Kalender','Er beginnt am Sonntag. ![Bild](bild:0123456789abcdef)',
    {umfrage:{optionen:['Montag','Sonntag'],mehrfach:false,ohneNamen:false,frist:null}})
  await u.comment(max,id,'Bei mir auch.')
  await u.comment(lea,id,'Bitte nicht weitergeben')
  await u.comment(lea,id,'Verdeckter Beitrag')
  const removal=await u.question(lea,id)
  removal.f.beitraege[1]=deletions.leeren(removal.f.beitraege[1])
  await u.saveQuestion(lea,removal.f,removal.revision)
  await u.pool.query(`INSERT INTO mitte.meldung(id,bereich,eintrag,nr,grund,stand,verdeckt,abdruck,original)
    VALUES($1,'fragen',$2,3,'Test','offen',true,'x','{}')`,[randomUUID(),id])
  assert.equal(await u.bots.check(),0,'Nothing happens without a mention')
  await u.comment(max,id,`[@mitgebaut](/os/mitglieder/${bot.id}) bitte beheben`,{antwortAuf:1})
  await u.rounds(1)
  const [text]=devin.sent()
  assert.match(text,/in einer Diskussion.*alle Mitglieder lesen/)
  assert.match(text,/Auftrag von Max:/)
  assert.match(text,/Kim:\nTitel: Wochentag im Kalender\n\nEr beginnt am Sonntag\. !\[Bild\]\(https:\/\/mitte\.de\/api\/bilder\/0123456789abcdef\)\nUmfrage mit den Antworten: Montag · Sonntag/)
  assert.match(text,/\[\d{4}-\d\d-\d\dT[^\]]+\] Max:\nBei mir auch\./)
  assert.doesNotMatch(text,/Fremdes|Gehört nicht|Privat|nicht weitergeben|Verdeckter|@example\.org/)
  const [s]=await u.sessions()
  assert.deepEqual([s.diskussion,s.kreis,s.ausloeser,s.status],[id,null,'4','arbeitet'])
  assert.match((await u.botPosts(kim,id))[0],/neuen Beiträge in dieser Diskussion.*stopp/)

  // All members see status and link. The other discussion and private conversations stay untouched.
  assert.deepEqual((await u.question(lea,id)).profil.botsitzungen.map(b=>[b.diskussion,b.adresse,b.aktiv]),[[id,devin.latest().url,true]])
  devin.reply('Behoben: https://github.com/beispiel/kalender/pull/7',{id:'e1',detail:'waiting_for_user',pr:'https://github.com/beispiel/kalender/pull/7'})
  await u.makeDue()
  await u.rounds(3)
  assert.equal((await u.botPosts(kim,id)).filter(b=>b.startsWith('Behoben')).length,1)
  assert.deepEqual((await u.sessions())[0].links,['https://github.com/beispiel/kalender/pull/7'])
  assert.equal((await u.question(kim,other)).f.beitraege.length,0)
  assert.equal((await u.messages(kim)).length,1)

  // Every further post goes into the same session, without the bot's own replies.
  await u.comment(lea,id,'Gilt das auch für den Export?')
  await u.comment(lea,other,'Hier liest niemand mit')
  await u.rounds(1)
  assert.equal(devin.sessions.size,1)
  assert.match(devin.sent().at(-1),/^Neue Beiträge aus der Diskussion:\n\n\[[^\]]+\] Lea:\nGilt das auch für den Export\?$/)

  // A vote and a correction commission nobody.
  const before=devin.sent().length
  const {f,revision}=await u.question(max,id)
  Object.assign(f.beitraege[0],{inhalt:'Bei mir auch, seit gestern.',bearbeitet:true})
  await u.saveQuestion(max,f,revision)
  await u.makeDue()
  await u.rounds(1)
  assert.equal(devin.sent().length,before)

  // The reply to "stopp" is created in the same transaction and confuses no revision.
  const r=await u.comment(max,id,'@mitgebaut stopp')
  const afterwards=await u.question(max,id)
  assert.equal(afterwards.revision,r.fassungen['fragen/'+id]+1)
  assert.match(afterwards.f.beitraege.at(-1).inhalt,/lese hier nicht mehr mit/)
  await u.rounds(1)
  assert.ok(devin.latest().archived)
  await u.comment(kim,id,'Unter uns weiter')
  await u.rounds(1)
  assert.equal(devin.sent().length,before)
  // A new mention starts afresh and brings the whole history along.
  await u.comment(kim,id,'@mitgebaut noch einmal')
  await u.rounds(1)
  assert.equal(devin.sessions.size,2)
  assert.match(devin.sent().at(-1),/mitgebaut \(Bot\):\nBehoben[^]*Unter uns weiter/)
})

test('Discussion: the opening post already commissions the bot, closing ends it',async t=>{
  const u=await environment(t),{kim,max,devin}=u
  const id=await u.discuss(kim,'@mitgebaut Suche verbessern')
  await u.rounds(1)
  assert.match(devin.sent()[0],/Auftrag von Kim:\nTitel: @mitgebaut Suche verbessern/)
  // After closing, even a reply that was already finished no longer appears.
  devin.reply('Zu spät')
  const {f,revision}=await u.question(kim,id),count=f.beitraege.length
  f.verlauf.push({person:'Kim',zeit:Date.now(),abgeschlossen:true})
  await u.saveQuestion(kim,f,revision)
  await u.makeDue()
  await u.rounds(2)
  assert.equal((await u.question(kim,id)).f.beitraege.length,count)
  assert.deepEqual((await u.sessions()).map(s=>[s.aktiv,s.status]),[[false,'beendet']])
  assert.ok(devin.latest().archived)
  // Several discussions have their own sessions.
  const a=await u.discuss(max,'Eins','@mitgebaut a'),b=await u.discuss(max,'Zwei','@mitgebaut b')
  await u.rounds(1)
  assert.equal(devin.sessions.size,3)
  assert.notEqual((await u.sessions()).find(s=>s.diskussion===a).devin_session_id,(await u.sessions()).find(s=>s.diskussion===b).devin_session_id)
})

test('Discussion: bot replies preserve votes, names and posts by others',async t=>{
  const u=await environment(t),{kim,max,lea,devin}=u
  const id=await u.discuss(kim,'Kalender')
  await u.comment(max,id,'@mitgebaut los')
  {
    const {f,revision}=await u.question(lea,id)
    f.zustimmung=['Lea']
    f.beitraege[0].ablehnung=['Lea']
    await u.saveQuestion(lea,f,revision)
  }
  await u.pool.query("UPDATE mitte.konto SET name='Maxime' WHERE id=$1",[max.id])
  await u.rounds(1)
  assert.match(devin.sent()[0],/Auftrag von Maxime:/)
  const {f}=await u.question(kim,id)
  assert.deepEqual([f.zustimmung,f.beitraege[0].person,f.beitraege[0].ablehnung,f.beitraege[1].person],[['Lea'],'Maxime',['Lea'],'mitgebaut'])
  // Anyone still holding the state before the reply does not overwrite it.
  const old=await u.question(kim,id)
  devin.reply('Neu',{id:'neu'})
  await u.makeDue()
  await u.rounds(1)
  old.f.beitraege.push({person:'Kim',inhalt:'Gleichzeitig',zeit:Date.now(),anzahl:0,zustimmung:[]})
  await assert.rejects(u.saveQuestion(kim,old.f,old.revision),{status:409})
  assert.ok((await u.botPosts(kim,id)).includes('Neu'))
  // Nobody writes in the bot's name.
  await assert.rejects(u.comment({...kim,name:'mitgebaut'},id,'Gefälscht'),{status:403})
  // A blocked bot writes nothing more, its posts stay recognizable.
  await u.pool.query("UPDATE mitte.konto SET aktiv=false WHERE bot='devin'")
  devin.reply('Zu spät')
  await u.makeDue()
  await u.rounds(2)
  const afterwards=await u.question(kim,id)
  assert.ok(!afterwards.f.beitraege.some(b=>b.inhalt==='Zu spät'))
  assert.deepEqual(afterwards.profil.botnamen,['mitgebaut'])
  assert.ok(devin.latest().archived)
})

test('Discussion: account deletion ends own requests, the backup contains the mapping',async t=>{
  const u=await environment(t),target=await testEnvironment(t),{kim,max,devin}=u
  const a=await u.discuss(kim,'Von Kim','@mitgebaut los'),b=await u.discuss(max,'Von Max','@mitgebaut los')
  await u.rounds(1)
  await accountDeletion(u.pool,u.anbieter,u.speicher).loeschen(max.profil)
  assert.deepEqual((await u.sessions()).map(s=>[s.diskussion,s.aktiv]).sort(),[[a,true],[b,false]].sort())
  await u.rounds(1)
  assert.equal([...devin.sessions.values()].filter(s=>s.archived).length,1)
  const archive=new Map()
  assert.equal(await backUp(u.pool,u.speicher,async(name,buffer)=>archive.set(name.split('/').slice(3).join('/'),buffer)),true)
  await restore(target.pool,name=>archive.get(name),target.speicher)
  const {rows}=await target.pool.query('SELECT diskussion,aktiv,kreis FROM mitte.bot_sitzung')
  assert.deepEqual(rows.map(s=>s.diskussion).sort(),[a,b].sort())
  assert.ok(rows.every(s=>!s.aktiv && s.kreis===null))
})

// GitHub is a list here. Every round queries all open pull requests again.
function karmaEnvironment(u) {
  const state=new Map(),queries=[]
  const service=()=>karmaService(u.pool,async address=>{
    queries.push(address)
    const value=state.get(address)??'offen'
    if (value instanceof Error) throw value
    return value
  })
  const k=service()
  return {state,queries,service,
    async round(d=k) {
      await u.pool.query('UPDATE mitte.bot_pr SET naechste=now() WHERE naechste IS NOT NULL')
      return d.check()
    },
    prs:async()=>(await u.pool.query('SELECT p.*,k.name FROM mitte.bot_pr p JOIN mitte.konto k ON k.id=p.konto ORDER BY adresse')).rows,
    karma:async p=>Object.fromEntries((await load(u.pool,p.profil,null,u.versand)).daten.konten.filter(k=>k.prKarma).map(k=>[k.name,k.prKarma]))}
}

test('Karma: a merge from a discussion rewards whoever started it exactly once',async t=>{
  const u=await environment(t),{kim,max,lea,bot,devin}=u,g=karmaEnvironment(u)
  const id=await u.discuss(max,'Wochentag im Kalender')
  for (const p of [max,kim,lea]) {
    const {f,revision}=await u.question(p,id)
    f.zustimmung=[...f.zustimmung??[],p.name]
    await u.saveQuestion(p,f,revision)
  }
  // Kim commissions the bot, the discussion belongs to Max.
  await u.comment(kim,id,'@mitgebaut bitte beheben')
  await u.rounds(1)
  devin.reply('Fertig',{detail:'finished',pr:pr+'/files'})
  await u.rounds(3)
  assert.deepEqual((await g.prs()).map(p=>[p.adresse,p.name,p.stand]),[[pr,'Max','offen']])
  assert.equal(await g.round(),1)
  assert.deepEqual(await g.karma(kim),{},'An open pull request brings nothing')

  g.state.set(pr,'gemergt')
  const {version}=await load(u.pool,kim.profil,null,u.versand)
  await u.pool.query('UPDATE mitte.bot_pr SET naechste=now()')
  await Promise.all([g.service().check(),g.service().check(),g.service().check()])
  // Two votes by others. One's own does not count.
  assert.deepEqual(await g.karma(lea),{Max:{punkte:14,anzahl:1}})
  assert.ok((await load(u.pool,kim.profil,null,u.versand)).version>version,'Open windows learn about it')
  const notices=async()=>(await u.botPosts(kim,id)).filter(b=>b.startsWith('PR gemergt'))
  assert.deepEqual(await notices(),[`PR gemergt: [beispiel/kalender#7](${pr})\n\n**+14 Karma** für [@Max](/os/mitglieder/${max.id}): 10 für den Merge und 4 für 2 Stimmen zur Diskussion.`])

  // Neither another run nor a second session with the same link awards again.
  const before=g.queries.length
  assert.equal(await g.round(),0)
  const second=await u.discuss(lea,'Noch einmal','@mitgebaut los')
  await u.makeDue()
  await u.rounds(1)
  devin.reply('Schon erledigt',{detail:'finished',pr:'https://github.com/Beispiel/Kalender/pull/7'})
  await u.rounds(3)
  assert.equal(await g.round(),0)
  assert.equal(g.queries.length,before)
  assert.deepEqual(await g.karma(lea),{Max:{punkte:14,anzahl:1}})
  assert.equal((await notices()).length,1)
  assert.ok(!(await u.botPosts(kim,second)).some(b=>b.startsWith('PR gemergt')))
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.hinweis WHERE kontext->>'autor'=$1::text",[bot.id])).rowCount,0)
  // Several pull requests count individually.
  devin.latest().prs.push('https://github.com/beispiel/kalender/pull/8')
  await u.comment(kim,second,'Bitte auch den Export')
  await u.rounds(3)
  g.state.set('https://github.com/beispiel/kalender/pull/8','gemergt')
  await g.round()
  assert.deepEqual(await g.karma(kim),{Max:{punkte:14,anzahl:1},Lea:{punkte:10,anzahl:1}})
})

test('Karma: many votes raise the bonus up to the maximum, even after closing',async t=>{
  const u=await environment(t),{kim,max,devin}=u,g=karmaEnvironment(u)
  const id=await u.discuss(max,'Beliebt','@mitgebaut los')
  await u.rounds(1)
  devin.reply('Fertig',{detail:'finished',pr})
  await u.rounds(3)
  await u.pool.query("UPDATE mitte.eintrag SET inhalt=jsonb_set(inhalt,'{zustimmung}',(SELECT jsonb_agg('Person '||n) FROM generate_series(1,12) n)) WHERE id=$1",[id])
  const {f,revision}=await u.question(max,id),count=f.beitraege.length
  f.verlauf.push({person:'Max',zeit:Date.now(),abgeschlossen:true})
  await u.saveQuestion(max,f,revision)
  await u.rounds(1)
  g.state.set(pr,'gemergt')
  await g.round()
  assert.deepEqual(await g.karma(kim),{Max:{punkte:30,anzahl:1}})
  assert.equal((await g.prs())[0].stimmen,12)
  assert.equal((await u.question(kim,id)).f.beitraege.length,count,'A closed discussion stays unchanged')
})

test('Karma: in a conversation the first request counts, even after an expired session',async t=>{
  const u=await environment(t),{kim,max,lea,devin}=u,noa=await u.person('Noa'),g=karmaEnvironment(u)
  await u.write(lea,['Kim','Max'],'Der Kalender ist falsch')
  await u.write(max,['Kim','Lea'],'@mitgebaut bitte beheben')
  await u.rounds(1)
  devin.reply('Welcher Tag?',{detail:'finished'})
  await u.rounds(3)
  devin.latest().status='exit'
  await u.write(kim,['Lea','Max'],'@mitgebaut Montag')
  await u.rounds(3)
  assert.equal(devin.sessions.size,2)
  const [,s]=await u.sessions()
  assert.deepEqual([s.ausgeloest,s.auftraggeber],[kim.id,max.id])
  devin.reply('Fertig',{pr})
  await u.makeDue()
  await u.rounds(1)
  // The merge only comes after "stopp".
  await u.write(kim,['Lea','Max'],'@mitgebaut stopp')
  await u.rounds(1)
  g.state.set(pr,'gemergt')
  await g.round()
  assert.equal((await u.replies(lea)).at(-1),`PR gemergt: [beispiel/kalender#7](${pr})\n\n**+10 Karma** für [@Max](/os/mitglieder/${max.id}).`)
  // Everyone sees the sum, but only those involved see the pull request from the private conversation.
  assert.deepEqual(await g.karma(noa),{Max:{punkte:10,anzahl:1}})
  assert.ok(!JSON.stringify(await load(u.pool,noa.profil,null,u.versand)).includes(pr))
})

test('Karma: nothing without a merge, for bots and for blocked accounts',async t=>{
  const u=await environment(t),{kim,max,lea,bot,devin}=u,g=karmaEnvironment(u)
  const a=await u.discuss(max,'Eins','@mitgebaut los')
  await u.rounds(1)
  devin.reply('Fertig',{detail:'finished',pr})
  await u.rounds(3)
  g.state.set(pr,'geschlossen')
  await g.round()
  assert.deepEqual((await g.prs()).map(p=>[p.stand,p.punkte]),[['geschlossen',0]])
  assert.ok((await g.prs())[0].naechste>Date.now(),'It can be reopened')
  // An error never counts as a merge and does not replace the last state.
  g.state.set(pr,new GithubError(404))
  await g.round()
  assert.deepEqual((await g.prs()).map(p=>[p.stand,p.punkte]),[['geschlossen',0]])
  assert.ok((await g.prs())[0].naechste-Date.now()>50*60000)
  assert.deepEqual(await g.karma(kim),{})
  // With an exhausted quota all queries rest.
  g.state.set(pr,new GithubError(429,600))
  await g.round()
  const before=g.queries.length
  assert.equal(await g.round(),0)
  assert.equal(g.queries.length,before)
  await u.pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[max.id])
  g.state.set(pr,'gemergt')
  await g.round(g.service())
  assert.deepEqual((await g.prs()).map(p=>[p.stand,p.punkte,p.naechste]),[['gemergt',0,null]])
  assert.ok(!(await u.botPosts(kim,a)).some(b=>b.startsWith('PR gemergt')))

  // Even if a discussion belongs to a bot, it receives no karma.
  const b=await u.discuss(lea,'Zwei','@mitgebaut los')
  await u.pool.query('UPDATE mitte.eintrag SET autor=$2 WHERE id=$1',[b,bot.id])
  await u.rounds(1)
  devin.reply('Fertig',{pr:'https://github.com/beispiel/kalender/pull/8'})
  await u.rounds(2)
  assert.equal((await g.prs()).length,1)
  // After 90 days without a merge the search ends.
  await u.pool.query("UPDATE mitte.bot_pr SET stand='offen',punkte=0,gemergt_am=NULL,naechste=now(),angelegt=now()-interval '91 days'")
  g.state.set(pr,'offen')
  await g.round(g.service())
  assert.equal((await g.prs())[0].naechste,null)
})

test('Karma: account deletion and backup',async t=>{
  const u=await environment(t),target=await testEnvironment(t),{kim,max,lea,devin}=u,g=karmaEnvironment(u)
  const nr=n=>'https://github.com/beispiel/kalender/pull/'+n
  for (const [p,n] of [[max,1],[lea,2],[max,3],[lea,4]]) {
    if (n<3) await u.discuss(p,'Thema '+n,'@mitgebaut los')
    else await u.write(p,n===3?['Kim','Lea']:['Kim','Max',(await u.person('Noa')).name],'@mitgebaut los')
    await u.rounds(1)
    devin.reply('Fertig',{pr:nr(n)})
    await u.rounds(2)
  }
  g.state.set(nr(1),'gemergt')
  await g.round()
  assert.deepEqual((await g.prs()).map(p=>[p.name,p.stand]),[['Max','gemergt'],['Lea','offen'],['Max','offen'],['Lea','offen']])
  await accountDeletion(u.pool,u.anbieter,u.speicher).loeschen(max.profil)
  assert.deepEqual((await g.prs()).map(p=>[p.adresse,p.stand]),[[nr(1),'gemergt'],[nr(2),'offen']])
  assert.deepEqual(await g.karma(kim),{})
  assert.doesNotMatch(JSON.stringify((await load(u.pool,kim.profil,null,u.versand)).daten.fragen),/@Max/)
  g.state.set(nr(2),'gemergt')
  await g.round()
  const archive=new Map()
  assert.equal(await backUp(u.pool,u.speicher,async(name,buffer)=>archive.set(name.split('/').slice(3).join('/'),buffer)),true)
  await restore(target.pool,name=>archive.get(name),target.speicher)
  const {rows}=await target.pool.query('SELECT adresse,punkte,naechste FROM mitte.bot_pr ORDER BY adresse')
  assert.deepEqual(rows,[{adresse:nr(1),punkte:10,naechste:null},{adresse:nr(2),punkte:10,naechste:null}])
})

test('With migration 014 but without 015 bots keep working without karma',async t=>{
  const u=await environment(t),{kim,max,devin}=u
  await u.pool.query('DROP TABLE mitte.bot_pr; ALTER TABLE mitte.bot_sitzung DROP COLUMN auftraggeber')
  await u.write(max,['Kim','Lea'],'@mitgebaut los')
  await u.rounds(1)
  devin.reply('Fertig',{detail:'finished',pr})
  await u.rounds(3)
  devin.latest().status='exit'
  await u.write(max,['Kim','Lea'],'Weiter')
  await u.rounds(2)
  assert.equal(devin.sessions.size,2)
  assert.ok((await u.replies(kim)).includes('Fertig'))
  assert.equal(await karmaService(u.pool,()=>assert.fail('No query')).check(),0)
  assert.equal(await backUp(u.pool,u.speicher,async()=>{}),true)
  await accountDeletion(u.pool,u.anbieter,u.speicher).loeschen(max.profil)
})
