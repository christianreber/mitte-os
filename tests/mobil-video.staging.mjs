import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {pruefumgebung} from './pruefumgebung.mjs'
import {iphone,iosTest} from './iphone.mjs'
import {testaufnahme} from './testaufnahme.mjs'

async function umgebung(t) {
  const lk=testaufnahme()
  const video={url:'ws://127.0.0.1:7880',key:'lokal',secret:randomUUID(),lokal:true}
  const u=await pruefumgebung(t,0,false,false,'127.0.0.1',undefined,video,false,true,false,lk,iosTest())
  async function person(name) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org',passwort=randomUUID()
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,teilnahme) VALUES($1,$2,$3,$4) RETURNING id',
      [uid,mail,name,beiAnmeldung({meinungen:fassung})])
    u.konten.set(uid,passwort)
    u.faktoren.add(uid)
    const {aufruf,b}=await iphone(u,{mail,passwort})
    const roh=(weg,daten,kopf={})=>aufruf('/api/v1/'+weg,daten,undefined,{'Idempotency-Key':randomUUID(),...kopf})
    async function api(...parameter) {
      const r=await roh(...parameter)
      assert.equal(r.status,200,parameter[0])
      return r.json()
    }
    return {id,roh,api,b}
  }
  return {...u,lk,person}
}

test('Vorstellungen sind eigene Diskussionen, kompatibel mit älteren Apps und Antworten im Web',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim'),noa=await u.person('Noa')
  assert.ok((await kim.api('me')).aktionen.includes('introductions'))
  const befehl={titel:'Hallo, ich bin Kim',inhalt:'Ich helfe beim Aufbau.',vorstellung:true}
  const kopf={'Idempotency-Key':randomUUID()}
  const erste=await kim.api('discussions',befehl,kopf)
  assert.deepEqual(await kim.api('discussions',befehl,kopf),erste)
  await kim.api('discussions',{titel:'Wann starten wir?',inhalt:'Um acht?'})
  assert.equal((await noa.api('discussions')).eintraege.length,2)
  assert.equal((await noa.api('discussions?vorstellung=0')).eintraege.length,1)
  const {eintraege}=await noa.api('discussions?vorstellung=1&abgeschlossen=0')
  assert.equal(eintraege.length,1)
  assert.equal(eintraege[0].vorstellung,true)
  assert.equal(eintraege[0].id,erste.id)
  assert.equal((await noa.roh('discussions?vorstellung=0&vorstellung=1')).status,400)
  const weg='discussions/'+erste.id
  await noa.api(weg+'/replies',{fassung:1,inhalt:'Herzlich willkommen!'})
  const web=await (await kim.b('/api/stand')).json()
  const frage=web.daten.fragen.find(f=>f.id===erste.id)
  assert.equal(frage.vorstellung,true)
  assert.equal(frage.beitraege[0].inhalt,'Herzlich willkommen!')
  for (const anders of [{vorstellung:false},{inhalt:' '},{projekt:randomUUID()},
    {umfrage:{optionen:['Ja','Nein'],mehrfach:false,ohneNamen:true}}]) {
    assert.equal((await kim.roh('discussions',{...befehl,...anders})).status,400)
  }
})

test('Nur Eingeladene können Aufnahmen abschnittsweise ansehen. Eine Sperre gilt auch beim Vorspulen.',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim'),max=await u.person('Max'),lea=await u.person('Lea')
  assert.ok((await kim.api('me')).aktionen.includes('recordings'))
  const id=randomUUID(),aufnahme=randomUUID(),pfad='events/'+id+'/recordings'
  const plan={vorgang:id,titel:'Treffen',zeiten:[Math.ceil(Date.now()/60000)*60000+300000],dauer:45,gaeste:[max.id],ort:{art:'livekit'},fest:true}
  await kim.api('events',plan)
  const liste='events?ansicht=aufnahmen'
  assert.equal((await max.api('events?ansicht=naechste')).eintraege[0].id,id)
  assert.equal((await max.api('events?ansicht=vergangen')).eintraege.length,0)
  assert.equal((await max.api(liste)).eintraege.length,0)
  await u.pool.query(`INSERT INTO mitte.aufnahme(id,termin,raum,von,status,beteiligte,dauer,groesse)
    VALUES($1,$2,'test',$3,'fertig',ARRAY[$3::int],120,$4)`,[aufnahme,id,kim.id,u.lk.inhalt.length])
  u.lk.dateien.set('aufnahmen/'+aufnahme+'.mp4',u.lk.inhalt)
  assert.equal((await max.api(liste)).eintraege[0].id,id)
  assert.equal((await max.api(pfad)).aufnahmen[0].abspielbar,true)
  assert.equal((await lea.api(liste)).eintraege.length,0)
  assert.equal((await lea.roh(pfad)).status,404)
  const teil=(wer,range='bytes=2-9')=>wer.roh(pfad+'?aufnahme='+aufnahme,undefined,range?{Range:range}:{})
  assert.equal((await teil(lea)).status,404)
  for(const falsch of ['','bytes=8-5','bytes=0-2097152','bytes=0-','bytes=0-1,4-5']) {
    assert.equal((await teil(max,falsch)).status,400)
  }
  const r=await teil(max)
  assert.equal(r.status,206)
  assert.equal(r.headers.get('content-range'),'bytes 2-9/'+u.lk.inhalt.length)
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),u.lk.inhalt.subarray(2,10))
  assert.equal((await teil(max,'bytes=123-234')).status,416)
  await u.pool.query(`INSERT INTO mitte.meldung(id,bereich,eintrag,nr,grund,stand,verdeckt,abdruck,original)
    VALUES($1,'aufnahmen',$2,0,'Prüfung','offen',true,'test','{}')`,[randomUUID(),aufnahme])
  assert.equal((await max.api(liste)).eintraege.length,0)
  assert.equal((await max.api(pfad)).aufnahmen[0].abspielbar,undefined)
  assert.equal((await teil(max)).status,404)
})
