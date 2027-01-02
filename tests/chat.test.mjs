import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {chat} from '../apps/api/chat.mjs'
import {newMessageValid,localMessages} from '../apps/api/messages.mjs'
import {localService} from '../apps/api/service.mjs'
import {registration} from './profile.mjs'
import {workspace} from './workspace.mjs'

const time=new Date(2026,5,10,12,0).getTime(),minute=60000
const m=(from,after,fields={})=>({id:randomUUID(),von:from,an:'Kim',inhalt:'Hallo',zeit:time+after*minute,gelesen:[],...fields})

test('A reply only refers to a message from the same set of people',()=>{
  const accounts=['Kim','Max','Lea'].map(name=>({name,status:'aktiv'}))
  const direct=m('Max',0),foreign=m('Lea',0,{an:'Max'}),group=m('Max',0,{an:['Kim','Lea']}),call=m('Max',0,{anruf:'verpasst'})
  const all=[direct,foreign,group,call]
  const fresh=(to,replyTo)=>({id:randomUUID(),von:'Kim',an:to,inhalt:'Gerne',zeit:time,gelesen:[],...replyTo && {antwortAuf:replyTo}})
  const valid=n=>newMessageValid(n,'Kim',accounts,all)
  assert.equal(valid(fresh('Max')),true)
  assert.equal(valid(fresh('Max',direct.id)),true)
  assert.equal(valid(fresh(['Lea','Max'],group.id)),true)
  for (const target of [foreign.id,group.id,call.id,randomUUID()]) assert.equal(valid(fresh('Max',target)),false)
  // The reference is fixed after sending, also when the message is marked as read.
  const reply={...fresh('Max',direct.id),von:'Max',an:'Kim'}
  assert.equal(localMessages([direct,reply],[direct,{...reply,antwortAuf:undefined,gelesen:['Kim']}],'Kim',accounts),null)
  assert.ok(localMessages([direct,reply],[direct,{...reply,gelesen:['Kim']}],'Kim',accounts))
})

function room(t,options) {
  const reactions={},message=randomUUID(),circle=[1,2]
  let history=1
  const c=chat({
    circle(p,id) {
      if (id!==message || !circle.includes(p.id)) throw Object.assign(new Error(),{status:404})
      return circle
    },
    read:()=>({verlauf:String(history),reaktionen:structuredClone(reactions)}),
    set(p,b) { reactions[b.nachricht]=b.aktiv?[[b.zeichen,[p.id]]]:[] }
  },options)
  t.after(c.stop)
  const get=(id,known='',signal=new AbortController().signal)=>c.follow({id},message,known,signal)
  return {c,message,get,add:()=>{ history++ }}
}

test('Reactions, new messages and the typing indicator reach the waiting person at once',async t=>{
  const {c,message,get,add}=room(t)
  let {stand: state,schreiben: typing}=await get(2)
  assert.deepEqual(typing,[])
  let waiting=get(2,state)
  await c.reportTyping({id:1},{nachricht:message,aktiv:true})
  ;({stand: state,schreiben: typing}=await waiting)
  assert.deepEqual(typing,[1])
  assert.deepEqual((await get(1)).schreiben,[],'your own input does not appear')
  waiting=get(2,state)
  await c.react({id:1},{nachricht:message,zeichen:'👍',aktiv:true})
  let reply=await waiting
  assert.deepEqual(reply.reaktionen,{[message]:[['👍',[1]]]})
  waiting=get(2,reply.stand)
  add()
  c.changed([2,1],1)
  reply=await waiting
  assert.equal(reply.verlauf,'2')
  assert.deepEqual(reply.schreiben,[],'the typing indicator ends with sending')
})

test('The typing indicator expires without another report, unused conversations do not stay in memory',async t=>{
  const {c,message,get}=room(t,{typingTime:40,waitTime:60})
  await c.reportTyping({id:1},{nachricht:message,aktiv:true})
  const first=await get(2)
  assert.deepEqual(first.schreiben,[1])
  assert.deepEqual((await get(2,first.stand)).schreiben,[])
  assert.equal(c.roomCount(),0)
  const quiet=await get(2)
  // Even without a change the request ends after the limit with the same state.
  assert.equal((await get(2,quiet.stand)).stand,quiet.stand)
  assert.equal(c.roomCount(),0)
})

test('Strangers, AI apps and invalid input get nothing, aborting and the limit release requests',async t=>{
  const {c,message,get}=room(t)
  const b={nachricht:message,zeichen:'👍',aktiv:true}
  for (const call of [()=>get(3),()=>c.react({id:3},b),()=>c.reportTyping({id:3},{nachricht:message,aktiv:true})]) await assert.rejects(async()=>call(),{status:404})
  const app={id:1,freigabe:'app'}
  for (const call of [()=>c.follow(app,message),()=>c.react(app,b),()=>c.reportTyping(app,{nachricht:message,aktiv:true})]) await assert.rejects(async()=>call(),{status:403})
  for (const wrong of [{zeichen:'<b>'},{zeichen:'🍕'},{aktiv:'ja'},{nachricht:'1'},{konto:2}]) await assert.rejects(c.react({id:1},{...b,...wrong}),{name:'ZodError'})
  const {stand: state}=await get(1),abort=new AbortController()
  const open=Array.from({length:12},()=>get(1,state,abort.signal))
  await new Promise(setImmediate)
  await assert.rejects(get(1,state),{status:429})
  abort.abort()
  await Promise.all(open)
  assert.equal(c.roomCount(),0)
  assert.equal((await get(1)).stand,state)
})

test('The local preview stores replies and reactions only for the people involved',async t=>{
  const service=localService(':memory:',process.env.MITTE_WEBSITE)
  service.listen(0,'127.0.0.1')
  await once(service,'listening')
  t.after(()=>new Promise(resolve=>service.close(resolve)))
  const place='http://127.0.0.1:'+service.address().port
  async function person(name,nr) {
    const r=await fetch(place+'/registrieren',{method:'POST',headers:{origin:place},redirect:'manual',
      body:registration({mail:'konto'+nr+'@example.invalid',name,passwort:randomUUID()})})
    assert.equal(r.status,303)
    const headers={origin:place,cookie:r.headers.get('set-cookie').split(';')[0],'X-Mitte-Profil':String(nr),'Content-Type':'application/json'}
    return (path,value)=>fetch(place+path,value===undefined?{headers}:{method:'PUT',headers,body:JSON.stringify(value)})
  }
  const kim=await person('Kim Beispiel',1),max=await person('Max',2),lea=await person('Lea',3)
  const state=async p=>(await p('/api/stand')).json()
  const first={id:randomUUID(),von:'Kim Beispiel',an:'Max',inhalt:'Passt Donnerstag?',zeit:time,gelesen:[]}
  const {daten: data}=workspace(),start=await state(kim)
  assert.equal(start.profil.chat,true)
  data.konten=[...data.konten.filter(k=>!k.konto),...start.mitglieder]
  data.nachrichten=[first]
  assert.equal((await kim('/api/stand',{version:start.version,daten:data,bilder:[]})).status,200)
  const fromMax=await state(max)
  fromMax.daten.nachrichten.push({id:randomUUID(),von:'Max',an:'Kim Beispiel',inhalt:'Ja',zeit:time+1,gelesen:[],antwortAuf:first.id})
  assert.equal((await max('/api/stand',{version:fromMax.version,daten:fromMax.daten,bilder:[]})).status,200)
  assert.equal((await state(kim)).daten.nachrichten[1].antwortAuf,first.id)
  const reaction={nachricht:first.id,zeichen:'❤️',aktiv:true}
  for (let i=0;i<2;i++) assert.deepEqual((await (await max('/api/chat/reaktion',reaction)).json()).reaktionen,{[first.id]:[['❤️',[2]]]})
  assert.deepEqual((await (await kim('/api/chat?nachricht='+first.id)).json()).reaktionen,{[first.id]:[['❤️',[2]]]})
  assert.equal((await lea('/api/chat?nachricht='+first.id)).status,404)
  assert.equal((await lea('/api/chat/reaktion',reaction)).status,404)
  assert.equal((await kim('/api/chat/reaktion',{...reaction,zeichen:'x'})).status,400)
  assert.equal((await max('/api/chat/schreibt',{nachricht:first.id,aktiv:true})).status,204)
  assert.deepEqual((await (await kim('/api/chat?nachricht='+first.id)).json()).schreiben,[2])
  assert.deepEqual((await (await max('/api/chat/reaktion',{...reaction,aktiv:false})).json()).reaktionen,{})
})
