import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {beiAnmeldung,fassung} from '../apps/staging/teilnahme.mjs'
import {pruefumgebung} from './pruefumgebung.mjs'
import {iphone,iosTest} from './iphone.mjs'

async function umgebung(t) {
  const regel=iosTest()
  const u=await pruefumgebung(t,0,false,false,'127.0.0.1',undefined,undefined,false,true,false,undefined,regel)
  async function anmelden(name,verwaltung) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org',passwort=randomUUID()
    const {rows:[{id}]}=await u.pool.query(
      'INSERT INTO mitte.konto(uid,mail,name,verwaltung,teilnahme) VALUES($1,$2,$3,$4,$5) RETURNING id',
      [uid,mail,name,verwaltung,beiAnmeldung({meinungen:fassung})])
    u.konten.set(uid,passwort)
    u.faktoren.add(uid)
    const {aufruf,b}=await iphone(u,{mail,passwort})
    const roh=(query='',wert)=>aufruf('/api/v1/applications'+query,wert,wert?'PUT':'GET')
    const lesen=async (query='')=>{
      const r=await roh(query)
      assert.equal(r.status,200)
      return r.json()
    }
    const aendern=async wert=>(await roh('',wert)).status
    const aktionen=async ()=>(await (await aufruf('/api/v1/me')).json()).aktionen
    return {id,b,roh,lesen,aendern,aktionen}
  }
  const kim=await anmelden('Kim',true)
  const web=wert=>kim.b('/api/bewerbungen',wert,kim.id)
  const eintragen=async mail=>(await (await web({aktion:'eingang',mail,name:'Nora',eingang:'2026-01-15',inhalt:'Hallo MITTE!'})).json()).id
  return {...u,regel,kim,web,eintragen,anmelden}
}

test('Bewerbungen auf dem iPhone erfordern Verwaltung, Einwilligung und aktuellen Build',async t=>{
  const u=await umgebung(t),lea=await u.anmelden('Lea',false)
  const {kim}=u,id=await u.eintragen('nora@example.org')
  assert((await kim.aktionen()).includes('applications'))
  assert(!(await lea.aktionen()).includes('applications'))
  const befehl={id,aktion:'pruefung',stand:1}
  for (const weg of ['','?count=1','?id='+id]) assert.equal((await lea.roh(weg)).status,403)
  assert.equal(await lea.aendern(befehl),403)
  for (const weg of ['?count=2','?id=01','?id=-1','?id=1&id=2','?count=1&id=1','?id=3&limit=1','?mail=1']) {
    assert.equal((await kim.roh(weg)).status,400)
  }
  for (const aktion of ['loeschen','absage','bestaetigen','senden','eingang','antwort','rueckfrage']) {
    assert.equal(await kim.aendern({...befehl,aktion}),400)
  }
  assert.equal(await kim.aendern({...befehl,entwurf:randomUUID()}),400)
  assert.equal(await kim.aendern({id,aktion:'pruefung'}),400)
  u.regel.minimumBuild=2
  assert.equal((await kim.roh()).status,403)
  assert.equal(await kim.aendern(befehl),403)
  u.regel.minimumBuild=1
  await u.pool.query('UPDATE mitte.konto SET verwaltung=false WHERE id=$1',[kim.id])
  assert.equal((await kim.roh('?count=1')).status,403)
  assert.equal(await kim.aendern(befehl),403)
  await u.pool.query('UPDATE mitte.konto SET verwaltung=true,teilnahme=null WHERE id=$1',[kim.id])
  assert.equal((await kim.roh()).status,412)
  assert.equal(await kim.aendern(befehl),412)
  assert.equal(u.post.length,0)
})

test('Intern zusagen, nach einer Webänderung neu prüfen und die angezeigte Einladung nur einmal versenden',async t=>{
  const u=await umgebung(t),{kim}=u,mail='nora@example.org'
  const id=await u.eintragen(mail)
  const detail=()=>kim.lesen('?id='+id)
  const status=async wert=>(await u.web({id,...wert})).status
  assert.deepEqual(await kim.lesen('?count=1'),{offen:1})
  const b=await detail()
  assert.equal(b.inhalt,'Hallo MITTE!')
  assert.equal(b.stand,1)
  assert.equal(b.vorschau,undefined)
  assert.equal(b.profil,undefined)
  assert.equal(b.entwurf,undefined)
  assert.equal(typeof b.verlauf[0].zeit,'number')
  assert.equal(await kim.aendern({id,aktion:'pruefung',stand:1}),200)
  const zustimmen={id,aktion:'zusage',stand:2,notiz:'Interne Notiz'}
  assert.equal(await status({aktion:'rueckfrage',notiz:'Frage'}),200)
  assert.equal(await status({aktion:'antwort',notiz:'Antwort'}),200)
  assert.equal(await kim.aendern(zustimmen),409)
  const zweimal=()=>kim.aendern({...zustimmen,stand:4})
  assert.deepEqual((await Promise.all([zweimal(),zweimal()])).sort(),[200,409])
  const vermerkt=await detail()
  assert.equal(vermerkt.zustand,'zugesagt')
  assert.equal(vermerkt.verlauf.at(-1).notiz,zustimmen.notiz)
  assert.equal(u.post.length,0)
  assert.equal(await kim.aendern({id,aktion:'oeffnen',stand:5}),200)
  assert.equal(await kim.aendern({...zustimmen,stand:6}),200)
  assert.deepEqual(await kim.lesen('?count=1'),{offen:0})
  const nora=await detail()
  const einladen={id,aktion:'einladung',mail,stand:nora.stand}
  assert.equal(await kim.aendern({...einladen,mail:'anders@example.org'}),409)
  assert.equal(await kim.aendern({...einladen,stand:5}),409)
  assert.equal(u.post.length,0)
  const senden=u.versand.senden
  u.versand.senden=async()=>{throw new Error('Verbindung unterbrochen')}
  assert.equal(await kim.aendern(einladen),503)
  assert.deepEqual(await detail(),nora)
  u.versand.senden=senden
  const versuch=()=>kim.aendern(einladen)
  const antworten=await Promise.all([versuch(),versuch()])
  assert.equal(antworten.filter(status=>status===200).length,1)
  assert.equal(u.post.length,1)
  assert.equal(u.post[0].mail,mail)
  assert.equal(u.post[0].titel,nora.vorschau.titel)
  assert.equal(u.post[0].text,nora.vorschau.text)
  assert(!u.post[0].text.includes(zustimmen.notiz))
  const fertig=await detail()
  assert(fertig.eingeladen && !fertig.beigetreten)
  assert.equal(fertig.vorschau,undefined)
  assert.equal(fertig.verlauf.at(-1).aktion,'einladung')
  assert.equal(await kim.aendern({id,aktion:'oeffnen',stand:fertig.stand}),409)
  const offen=await u.eintragen('zwei@example.org')
  const liste=await kim.lesen('?limit=1')
  assert.deepEqual(liste.eintraege,[{id:offen,name:'Nora',eingang:'2026-01-15',zustand:'eingegangen',eingeladen:false,beigetreten:false}])
  assert.equal((await kim.lesen('?cursor='+liste.cursor)).eintraege[0].id,id)
})
