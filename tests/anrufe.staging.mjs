import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'

const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}
const pfad='/api/anrufe'

async function umgebung(t,zugang=video) {
  const u=await pruefumgebung(t,0,false,true,'127.0.0.1',undefined,zugang)
  async function anmelden(name) {
    const mail=name.toLowerCase()+'@example.org',uid=randomUUID(),passwort=randomUUID()
    u.konten.set(uid,passwort)
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES($1,$2,$3) RETURNING id',[mail,name,uid])
    const browser=u.browser()
    await browser('/anmelden',{mail,passwort})
    const r=await browser('/zweiter-faktor',{code:'123456'})
    const cookie=r.headers.get('set-cookie').split(';')[0]
    const ruf=(weg,befehl,konto=id,kopf={},art='POST')=>fetch(u.ort+weg,{method:befehl===undefined?'GET':art,headers:{
      cookie,origin:u.ursprung,'x-mitte-profil':String(konto),'Content-Type':'application/json',...kopf
    },...(befehl===undefined?{}:{body:JSON.stringify(befehl)}),redirect:'manual'})
    return Object.assign(ruf,{id,browser})
  }
  return {...u,kim:await anmelden('Kim'),max:await anmelden('Max'),lea:await anmelden('Lea')}
}

test('Direkte Anrufe bleiben zwischen zwei angemeldeten Mitgliedern',async t=>{
  const {kim,max,lea,browser,pool}=await umgebung(t)
  assert.equal((await browser()(pfad)).status,401)
  assert.equal((await kim(pfad,{an:max.id},max.id)).status,401)
  assert.equal((await kim(pfad,{an:max.id},kim.id,{origin:'https://example.org'})).status,403)
  for (const an of [kim.id,'2',null]) assert.equal((await kim(pfad,{an})).status,400)
  assert.equal((await kim(pfad,{an:99999})).status,404)

  const wartet=max(pfad+'?kennt=')
  const {id}=await (await kim(pfad,{an:max.id})).json()
  assert.deepEqual(await (await wartet).json(),{anruf:{id,von:kim.id,name:'Kim'}})

  const weg=pfad+'/'+id,raum='/os/konferenz/'+id
  for (const antwort of [lea(weg),lea(weg+'/einlass',{}),lea(weg+'/beenden',{})]) assert.equal((await antwort).status,404)
  assert.doesNotMatch(await (await lea(raum)).text(),/Kim|Max|data-anruf/)
  const seite=await max(raum)
  assert.match(seite.headers.get('permissions-policy'),/camera=\(self\), microphone=\(self\)/)
  assert.match(decodeURIComponent(await seite.text()),/"name":"Kim"/)
  assert.doesNotMatch((await max('/os/')).headers.get('permissions-policy')??'',/camera=\(self\)/)

  assert.ok((await (await max(weg+'/einlass',{})).json()).token)
  assert.equal((await (await kim(weg)).json()).status,'verbunden')
  assert.equal((await (await lea(pfad,{an:max.id})).json()).status,'besetzt')
  assert.equal((await (await kim(weg+'/beenden',{})).json()).grund,'aufgelegt')
  assert.equal((await max(weg+'/einlass',{})).status,409)

  // Von Anrufen bleibt nichts in der Datenbank.
  const {rows}=await pool.query("SELECT 1 FROM mitte.eintrag WHERE inhalt::text LIKE '%'||$1||'%'",[id])
  assert.equal(rows.length,0)
})

test('Gesperrte und abgemeldete Konten erfahren nichts über neue Anrufe',async t=>{
  const {kim,max,lea,pool}=await umgebung(t)
  const wartet=max(pfad+'?kennt=')
  await new Promise(fertig=>setTimeout(fertig,50))
  await max.browser('/abmelden',{})
  await kim(pfad,{an:max.id})
  const antwort=await wartet
  assert.equal(antwort.status,401)
  assert.doesNotMatch(await antwort.text(),/Kim/)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=$1',[lea.id])
  assert.equal((await kim(pfad,{an:lea.id})).status,404)
})

test('Ohne Videodienst gibt es keine Anrufe, viele Versuche werden begrenzt',async t=>{
  const ohne=await umgebung(t,null)
  assert.equal((await ohne.kim(pfad)).status,404)
  assert.equal((await ohne.kim(pfad,{an:ohne.max.id})).status,404)
  const {kim,max}=await umgebung(t)
  for (let i=0;i<30;i++) assert.equal((await kim(pfad,{an:max.id})).status,200)
  assert.equal((await kim(pfad,{an:max.id})).status,429)
})

test('Ein verpasster Anruf steht im Chat, ohne Hinweis und ohne E-Mail',async t=>{
  const {kim,max,lea,pool}=await umgebung(t)
  const post=async wer=>(await (await wer('/api/stand')).json()).daten.nachrichten
  const {id}=await (await kim(pfad,{an:max.id})).json()
  await kim(pfad+'/'+id+'/beenden',{})
  let m
  for (let i=0;i<50 && !m;i++) {
    [m]=await post(max)
    if (!m) await new Promise(fertig=>setTimeout(fertig,20))
  }
  assert.deepEqual({...m,id:0,zeit:0},{id:0,zeit:0,von:'Kim',an:'Max',inhalt:'Verpasster Anruf',anruf:'verpasst',gelesen:[]})
  assert.equal((await post(kim)).length,1)
  assert.deepEqual(await post(lea),[])
  const ungelesen=await (await max('/api/stand?posteingang=1')).json()
  assert.equal(ungelesen.post.length,1)
  assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis')).rowCount,0)

  // Die ältere Fassung kennt das Merkmal nicht. Es darf deshalb nur neben dem Inhalt stehen.
  const {rows:[zeile]}=await pool.query("SELECT inhalt,zusatz FROM mitte.eintrag WHERE bereich='nachrichten'")
  assert.equal(zeile.inhalt.anruf,undefined)
  assert.deepEqual(zeile.zusatz,{anruf:'verpasst'})

  const schreiben=(wer,wert,fassung=0)=>wer('/api/stand',{aenderungen:[{bereich:'nachrichten',fassung,wert}],bilder:[]},wer.id,{},'PUT')
  assert.equal((await schreiben(max,{...m,gelesen:['Max']},1)).status,200)
  assert.deepEqual((await post(max))[0].gelesen,['Max'])
  assert.equal((await post(max))[0].anruf,'verpasst')
  // Mitglieder können den Vermerk nicht selbst erzeugen.
  assert.equal((await schreiben(max,{...m,id:randomUUID(),von:'Max',an:'Kim'})).status,403)
})
