import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'
import {load} from '../apps/staging/data.mjs'
import {backUp} from '../apps/staging/backup.mjs'
import {botRegistry,createBots} from '../apps/staging/bots.mjs'
import {botService} from '../apps/staging/bot-service.mjs'
import {karmaService} from '../apps/staging/karma.mjs'
import {devinMock} from './devin-mock.mjs'
import {accountDeletion} from '../apps/staging/account-deletion.mjs'

async function environment(t,withBots) {
  const u=await testEnvironment(t,...withBots?[0,false,false,undefined,undefined,undefined,false,false,false,undefined,undefined,undefined,withBots]:[])
  async function signIn(name) {
    const mail=name.toLowerCase()+'@example.org',uid=randomUUID(),password=randomUUID()
    u.konten.set(uid,password)
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4) RETURNING id',
      [mail,name,uid,onSignIn({meinungen:revision})])
    const browser=u.browser()
    await browser('/anmelden',{mail,passwort:password})
    const cookie=(await browser('/zweiter-faktor',{code:'123456'})).headers.get('set-cookie').split(';')[0]
    const call=(path,value,header={})=>fetch(u.ort+path,{method:value===undefined?'GET':'PUT',headers:{
      cookie,origin:u.ursprung,'x-mitte-profil':String(id),'Content-Type':'application/json',...header},
      ...value!==undefined && {body:JSON.stringify(value)},redirect:'manual'})
    const send=(to,fields={},state=0)=>{
      const value={id:randomUUID(),von:name,an:to,inhalt:'Hallo',zeit:Date.now(),gelesen:[],...fields}
      return call('/api/stand',{aenderungen:[{bereich:'nachrichten',fassung:state,wert:value}],bilder:[]})
        .then(async r=>({status:r.status,answer:r.ok?await r.json():null,value}))
    }
    const state=async()=>(await call('/api/stand')).json()
    const get=async(message,known='')=>(await call('/api/chat?nachricht='+message+'&kennt='+known)).json()
    return Object.assign(call,{id,mail,send,state,get})
  }
  return {...u,kim:await signIn('Kim'),max:await signIn('Max'),lea:await signIn('Lea')}
}

test('Reactions and typing stay in the conversation and change no message revision',async t=>{
  const {kim,max,lea,browser,pool}=await environment(t)
  const {value:n}=await kim.send('Max')
  const before=await max.state()
  assert.equal(before.profil.chat,true)
  const b={nachricht:n.id,zeichen:'👍',aktiv:true}
  assert.equal((await browser()('/api/chat?nachricht='+n.id)).status,401)
  assert.equal((await kim('/api/chat?nachricht='+n.id,undefined,{'x-mitte-profil':String(max.id)})).status,401)
  assert.equal((await kim('/api/chat/reaktion',b,{origin:'https://example.org'})).status,403)
  assert.equal((await kim('/api/chat/reaktion',b,{'Content-Type':'text/plain'})).status,415)
  assert.equal((await kim('/api/chat/reaktion',{...b,zeichen:'🍕'})).status,400)
  assert.equal((await kim('/api/chat?nachricht=1')).status,400)
  assert.equal((await kim('/api/chat?nachricht='+randomUUID())).status,404)
  for (const [path,value] of [['/api/chat?nachricht='+n.id],['/api/chat/reaktion',b],['/api/chat/schreibt',{nachricht:n.id,aktiv:true}]]) {
    assert.equal((await lea(path,value)).status,404)
  }
  let {stand: state}=await kim.get(n.id)
  let waiting=kim.get(n.id,state)
  assert.equal((await max('/api/chat/schreibt',{nachricht:n.id,aktiv:true})).status,204)
  let fresh=await waiting
  assert.deepEqual(fresh.schreiben,[max.id])
  waiting=kim.get(n.id,fresh.stand)
  await Promise.all([max('/api/chat/reaktion',b),max('/api/chat/reaktion',b)])
  fresh=await waiting
  assert.deepEqual(fresh.reaktionen,{[n.id]:[['👍',[max.id]]]})
  await kim('/api/chat/reaktion',b)
  assert.deepEqual((await max.get(n.id)).reaktionen,{[n.id]:[['👍',[max.id,kim.id]]]})
  assert.deepEqual((await (await max('/api/chat/reaktion',{...b,aktiv:false})).json()).reaktionen,{[n.id]:[['👍',[kim.id]]]})
  const after=await max.state()
  assert.equal(after.version,before.version)
  assert.deepEqual(after.fassungen,before.fassungen)
  // A reaction from the meantime does not prevent the read receipt.
  state=(await kim.get(n.id)).stand
  waiting=kim.get(n.id,state)
  const {nachrichten:[received]}=after.daten
  assert.equal((await max.send('Max',{...received,gelesen:['Max']},1)).status,200)
  assert.notEqual((await waiting).verlauf,fresh.verlauf)
  assert.deepEqual((await kim.state()).daten.nachrichten[0].gelesen,['Max'])
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM mitte.hinweis WHERE art<>'direkt'")).rows[0].n,0)
})

test('Replies name their message permanently and never exceed the set of people',async t=>{
  const {kim,max,lea,pool,versand: delivery}=await environment(t)
  const {value:direct}=await kim.send('Max')
  const {value:group}=await kim.send(['Max','Lea'])
  assert.equal((await max.send('Kim',{antwortAuf:group.id})).status,403)
  assert.equal((await lea.send('Kim',{antwortAuf:direct.id})).status,403)
  assert.equal((await max.send('Kim',{antwortAuf:'falsch'})).status,400)
  const {status,value:reply}=await max.send('Kim',{antwortAuf:direct.id})
  assert.equal(status,200)
  assert.equal((await lea.send(['Kim','Max'],{antwortAuf:group.id})).status,200)
  const read=async()=>(await kim.state()).daten.nachrichten.find(m=>m.id===reply.id)
  const received=await read()
  assert.equal(received.antwortAuf,direct.id)
  assert.equal((await kim.send('Kim',{...received,antwortAuf:group.id,gelesen:['Kim']},1)).status,403)
  const {rows:[e]}=await pool.query('SELECT inhalt,zusatz,antwort_auf FROM mitte.eintrag WHERE id=$1',[reply.id])
  assert.equal(e.inhalt.antwortAuf,undefined,'the older version does not know the field')
  assert.equal(e.zusatz,null)
  assert.equal(e.antwort_auf,direct.id)
  // This is how an older version saves the read receipt.
  await pool.query('UPDATE mitte.eintrag SET inhalt=$2,zusatz=NULL,fassung=fassung+1 WHERE id=$1',[reply.id,{...e.inhalt,gelesen:['Kim']}])
  assert.equal((await read()).antwortAuf,direct.id)
  const app={id:kim.id,name:'Kim',mail:kim.mail,verwaltung:false,freigabe:randomUUID(),rechte:['mitte.lesen','mitte.nachrichten']}
  const {profil: profile}=await load(pool,app,null,delivery)
  assert.equal(profile.chat,undefined,'AI apps get no access to reactions')
})

test('A group and a direct conversation of the same people share neither reactions nor typing',async t=>{
  const {kim,max,lea}=await environment(t)
  const {value:direct}=await kim.send('Max'),{value:group}=await kim.send(['Max','Lea'])
  await max('/api/chat/reaktion',{nachricht:group.id,zeichen:'🙏',aktiv:true})
  await max('/api/chat/schreibt',{nachricht:group.id,aktiv:true})
  const {reaktionen: reactions,schreiben: typing}=await kim.get(direct.id)
  assert.deepEqual([reactions,typing],[{},[]])
  assert.deepEqual((await lea.get(group.id)).schreiben,[max.id])
})

test('The reply of a guest bot wakes the waiting chat and accepts replies and reactions of the group only',async t=>{
  const devin=await devinMock(t)
  const {kim,max,lea,pool}=await environment(t,db=>botService(db,botRegistry(devin.env),{tick:50,interval:()=>0.1,gracePeriod:0}))
  await createBots(pool)
  const {value:start}=await kim.send(['Max','Lea'],{inhalt:'Hallo zusammen'})
  const {value:direct}=await kim.send('Max')
  const {stand:quiet}=await max.get(direct.id)
  const {rows:[{id:bot}]}=await pool.query("SELECT id FROM mitte.konto WHERE bot='devin'")
  const {stand: known,verlauf: before}=await max.get(start.id)
  assert.equal((await kim.send(['Max','Lea'],{inhalt:'[@mitgebaut](/os/mitglieder/'+bot+') hilfst du uns?'})).status,200)
  // Every new history ends the waiting request, until the reply of the bot is there.
  let live={stand:known,verlauf:before},reply
  while (!reply) {
    live=await max.get(start.id,live.stand)
    reply=(await max.state()).daten.nachrichten.find(m=>m.von==='mitgebaut')
  }
  assert.equal(reply.bot,'gast')
  assert.deepEqual([...reply.an].sort(),['Kim','Lea','Max'])
  assert.notEqual(live.verlauf,before)
  assert.equal((await max.get(direct.id)).stand,quiet,'the direct conversation of two members stays untouched')
  assert.equal((await max('/api/chat/reaktion',{nachricht:reply.id,zeichen:'👍',aktiv:true})).status,200)
  assert.deepEqual((await lea.get(start.id)).reaktionen,{[reply.id]:[['👍',[max.id]]]})
  assert.equal((await lea.send(['Kim','Max'],{inhalt:'Danke!',antwortAuf:reply.id})).status,200)
  assert.equal((await kim.send('Max',{antwortAuf:reply.id})).status,403,'a reply stays in the same set of people')
})

test('A karma award in a group wakes the waiting chat',async t=>{
  const devin=await devinMock(t)
  let bots
  const {kim,max,pool}=await environment(t,db=>bots=botService(db,botRegistry(devin.env),{tick:50,interval:()=>0.1,gracePeriod:0}))
  await createBots(pool)
  const pr='https://github.com/beispiel/kalender/pull/7'
  const {value:start}=await kim.send(['Max','Lea'],{inhalt:'@mitgebaut bitte beheben'})
  while (!devin.sessions.size) await new Promise(resolve=>setTimeout(resolve,20))
  devin.reply('Fertig',{detail:'finished',pr})
  while (!(await pool.query("SELECT 1 FROM mitte.bot_sitzung WHERE status='fertig' AND naechste IS NULL")).rowCount) await new Promise(resolve=>setTimeout(resolve,20))
  const {stand: known,verlauf: before}=await max.get(start.id)
  const began=Date.now(),waiting=max.get(start.id,known)
  const karma=karmaService(pool,async()=>'gemergt',{onReply:circle=>bots.announce(circle)})
  // The request already waits when the award arrives.
  await new Promise(resolve=>setTimeout(resolve,200))
  assert.equal(await karma.check(),1)
  assert.notEqual((await waiting).verlauf,before)
  assert.ok(Date.now()-began<10000,'the request does not wait until its time limit')
  assert.match((await max.state()).daten.nachrichten.at(-1).inhalt,/^PR gemergt: .*\n\n\*\*\+10 Karma\*\* für \[@Kim\]/)
})

test('Without migration 013 messages stay usable and the new functions are hidden',async t=>{
  const {kim,max,pool,speicher: storage}=await environment(t)
  await pool.query('DROP TABLE mitte.reaktion; ALTER TABLE mitte.eintrag DROP COLUMN antwort_auf')
  assert.equal((await kim.send('Max')).status,200)
  const state=await max.state()
  assert.equal(state.profil.chat,undefined)
  assert.equal(state.daten.nachrichten.length,1)
  const files=new Map()
  assert.equal(await backUp(pool,storage,async(n,w)=>files.set(n,w)),true)
})

test('Without consent the chat stays closed, also for a request that is already waiting',async t=>{
  const {kim,max,pool}=await environment(t)
  const {value:n}=await kim.send('Max')
  const {stand: state}=await max.get(n.id)
  const waiting=max('/api/chat?nachricht='+n.id+'&kennt='+state)
  await new Promise(resolve=>setTimeout(resolve,100))
  await pool.query('UPDATE mitte.konto SET teilnahme=NULL WHERE id=$1',[max.id])
  await kim('/api/chat/schreibt',{nachricht:n.id,aktiv:true})
  assert.equal((await waiting).status,412)
  for (const [path,value] of [['/api/chat?nachricht='+n.id],['/api/chat/reaktion',{nachricht:n.id,zeichen:'👍',aktiv:true}]]) {
    assert.equal((await max(path,value)).status,412)
  }
})

test('A backup contains reactions, deleting an account only removes its own',async t=>{
  const {kim,max,pool,speicher: storage,anbieter: provider}=await environment(t)
  const {value:n}=await kim.send('Max')
  for (const p of [kim,max]) await p('/api/chat/reaktion',{nachricht:n.id,zeichen:'🙏',aktiv:true})
  const files=new Map()
  await backUp(pool,storage,async(name,value)=>files.set(name,value))
  const content=JSON.parse(gunzipSync([...files].find(([name])=>name.endsWith('stand.json.gz'))[1]))
  assert.deepEqual(content.reaktion.map(r=>[r.nachricht,r.konto,r.zeichen]).sort(),[[n.id,kim.id,'🙏'],[n.id,max.id,'🙏']].sort())
  const {rows:[s]}=await pool.query('SELECT kennung FROM mitte.sitzung WHERE konto=$1',[max.id])
  await accountDeletion(pool,provider,storage).loeschen({id:max.id,name:'Max',kennung:s.kennung,generation:0,verwaltung:false})
  assert.deepEqual((await pool.query('SELECT konto FROM mitte.reaktion')).rows,[{konto:kim.id}])
})
