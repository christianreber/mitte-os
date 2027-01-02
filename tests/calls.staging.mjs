import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {testEnvironment} from './test-environment.mjs'
import {onSignIn,revision} from '../apps/staging/participation.mjs'

const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}
const path='/api/anrufe'

async function environment(t,access=video) {
  const u=await testEnvironment(t,0,false,true,'127.0.0.1',undefined,access)
  async function signIn(name) {
    const mail=name.toLowerCase()+'@example.org',uid=randomUUID(),password=randomUUID()
    u.konten.set(uid,password)
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid,teilnahme) VALUES($1,$2,$3,$4) RETURNING id',[mail,name,uid,onSignIn({meinungen:revision})])
    const browser=u.browser()
    await browser('/anmelden',{mail,passwort: password})
    const r=await browser('/zweiter-faktor',{code:'123456'})
    const cookie=r.headers.get('set-cookie').split(';')[0]
    const call=(route,command,account=id,header={},kind='POST')=>fetch(u.ort+route,{method:command===undefined?'GET':kind,headers:{
      cookie,origin:u.ursprung,'x-mitte-profil':String(account),'Content-Type':'application/json',...header
    },...(command===undefined?{}:{body:JSON.stringify(command)}),redirect:'manual'})
    return Object.assign(call,{id,browser})
  }
  return {...u,kim:await signIn('Kim'),max:await signIn('Max'),lea:await signIn('Lea')}
}

test('Direct calls stay between two signed-in members',async t=>{
  const {kim,max,lea,browser,pool}=await environment(t)
  assert.equal((await browser()(path)).status,401)
  assert.equal((await kim(path,{an:max.id},max.id)).status,401)
  assert.equal((await kim(path,{an:max.id},kim.id,{origin:'https://example.org'})).status,403)
  for (const to of [kim.id,'2',null]) assert.equal((await kim(path,{an: to})).status,400)
  assert.equal((await kim(path,{an:99999})).status,404)

  const waiting=max(path+'?kennt=')
  const {id}=await (await kim(path,{an:max.id})).json()
  assert.deepEqual(await (await waiting).json(),{anruf:{id,von:kim.id,name:'Kim'}})

  const route=path+'/'+id,room='/os/konferenz/'+id
  for (const reply of [lea(route),lea(route+'/einlass',{}),lea(route+'/beenden',{})]) assert.equal((await reply).status,404)
  assert.doesNotMatch(await (await lea(room)).text(),/Kim|Max|data-anruf/)
  const page=await max(room)
  assert.match(page.headers.get('permissions-policy'),/camera=\(self\), microphone=\(self\)/)
  assert.match(decodeURIComponent(await page.text()),/"name":"Kim"/)
  assert.doesNotMatch((await max('/os/')).headers.get('permissions-policy')??'',/camera=\(self\)/)

  assert.ok((await (await max(route+'/einlass',{})).json()).token)
  assert.equal((await (await kim(route)).json()).status,'verbunden')
  assert.equal((await (await lea(path,{an:max.id})).json()).status,'besetzt')
  assert.equal((await (await kim(route+'/beenden',{})).json()).grund,'aufgelegt')
  assert.equal((await max(route+'/einlass',{})).status,409)

  // Nothing of calls remains in the database.
  const {rows}=await pool.query("SELECT 1 FROM mitte.eintrag WHERE inhalt::text LIKE '%'||$1||'%'",[id])
  assert.equal(rows.length,0)
})

test('Blocked and signed-out accounts learn nothing about new calls',async t=>{
  const {kim,max,lea,pool}=await environment(t)
  const waiting=max(path+'?kennt=')
  await new Promise(done=>setTimeout(done,50))
  await max.browser('/abmelden',{})
  await kim(path,{an:max.id})
  const reply=await waiting
  assert.equal(reply.status,401)
  assert.doesNotMatch(await reply.text(),/Kim/)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[lea.id])
  assert.equal((await kim(path,{an:lea.id})).status,404)
})

test('Without a video service there are no calls, many attempts are rate limited',async t=>{
  const without=await environment(t,null)
  assert.equal((await without.kim(path)).status,404)
  assert.equal((await without.kim(path,{an:without.max.id})).status,404)
  const {kim,max}=await environment(t)
  for (let i=0;i<30;i++) assert.equal((await kim(path,{an:max.id})).status,200)
  assert.equal((await kim(path,{an:max.id})).status,429)
})

test('A missed call appears in the chat, without a notice and without email',async t=>{
  const {kim,max,lea,pool}=await environment(t)
  const mails=async who=>(await (await who('/api/stand')).json()).daten.nachrichten
  const {id}=await (await kim(path,{an:max.id})).json()
  await kim(path+'/'+id+'/beenden',{})
  let m
  for (let i=0;i<50 && !m;i++) {
    [m]=await mails(max)
    if (!m) await new Promise(done=>setTimeout(done,20))
  }
  assert.deepEqual({...m,id:0,zeit:0},{id:0,zeit:0,von:'Kim',an:'Max',inhalt:'Verpasster Anruf',anruf:'verpasst',gelesen:[]})
  assert.equal((await mails(kim)).length,1)
  assert.deepEqual(await mails(lea),[])
  const unread=await (await max('/api/stand?posteingang=1')).json()
  assert.equal(unread.post.length,1)
  assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis')).rowCount,0)

  // The older revision does not know the attribute. It may therefore only sit next to the
  // content.
  const {rows:[line]}=await pool.query("SELECT inhalt,zusatz FROM mitte.eintrag WHERE bereich='nachrichten'")
  assert.equal(line.inhalt.anruf,undefined)
  assert.deepEqual(line.zusatz,{anruf:'verpasst'})

  const write=(who,value,revision=0)=>who('/api/stand',{aenderungen:[{bereich:'nachrichten',fassung: revision,wert: value}],bilder:[]},who.id,{},'PUT')
  assert.equal((await write(max,{...m,gelesen:['Max']},1)).status,200)
  assert.deepEqual((await mails(max))[0].gelesen,['Max'])
  assert.equal((await mails(max))[0].anruf,'verpasst')
  // Members cannot create the marker themselves.
  assert.equal((await write(max,{...m,id:randomUUID(),von:'Max',an:'Kim'})).status,403)
})
