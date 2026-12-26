import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {terminverwaltung} from '../apps/staging/termine.mjs'

const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}
const ort={art:'livekit'}
const zeit=Math.ceil(Date.now()/60000)*60000+300000
const plan={titel:'Offene Runde',zeiten:[zeit],dauer:45,gaeste:[2],ort}

async function umgebung(t,testbetrieb=true,zugang=video) {
  const u=await pruefumgebung(t,0,false,testbetrieb,'127.0.0.1',undefined,zugang)
  async function anmelden(name) {
    const mail=name.toLowerCase()+'@example.org',uid=randomUUID(),passwort=randomUUID()
    u.konten.set(uid,passwort)
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES($1,$2,$3) RETURNING id',[mail,name,uid])
    const browser=u.browser()
    await browser('/anmelden',{mail,passwort})
    const r=await browser('/zweiter-faktor',{code:'123456'})
    const cookie=r.headers.get('set-cookie').split(';')[0]
    return (weg,method='GET',befehl,konto=id)=>fetch(u.ort+weg,{method,headers:{
      cookie,origin:u.ursprung,'x-mitte-profil':String(konto),'Content-Type':'application/json'
    },body:JSON.stringify(befehl),redirect:'manual'})
  }
  return {...u,kim:await anmelden('Kim'),max:await anmelden('Max'),lea:await anmelden('Lea')}
}

test('Staging trennt Termine und Video vom allgemeinen Stand und von nicht eingeladenen Konten',async t=>{
  const {kim,max,lea,post,pool,browser}=await umgebung(t)
  const pfad='/api/termine'
  assert.equal((await browser()(pfad)).status,401)
  assert.equal((await (await kim('/api/stand')).json()).profil.konferenz,'cloud')
  assert.equal((await kim(pfad,'POST',plan,2)).status,401)
  const neu={...plan,vorgang:randomUUID()}
  const antworten=await Promise.all([kim(pfad,'POST',neu),kim(pfad,'POST',neu)])
  for (const r of antworten) assert.equal(r.status,200)
  const weg=pfad+'/'+neu.vorgang,raum='/os/konferenz/'+neu.vorgang
  assert.equal((await (await max(pfad)).json()).length,1)
  assert.deepEqual(await (await lea(pfad)).json(),[])
  assert.doesNotMatch(await (await max('/api/stand')).text(),/Offene Runde/)
  assert.equal((await max(weg+'/einlass','POST')).status,403)
  const wahl={aktion:'antwort',version:0,werte:['ja'],vorher:null}
  const beide=await Promise.all([kim(weg,'PUT',wahl),max(weg,'PUT',wahl)])
  assert.deepEqual(beide.map(r=>r.status),[200,200])
  assert.equal((await max(weg,'PUT',wahl)).status,409)
  const fest={aktion:'festlegen',version:2,zeit,ort}
  assert.equal((await max(weg,'PUT',fest)).status,403)
  assert.equal((await kim(weg,'PUT',{...fest,version:1})).status,409)
  assert.equal((await kim(weg,'PUT',fest)).status,200)
  for (const ziel of [weg,weg+'/kalender.ics',weg+'/vorschau',raum]) assert.equal((await lea(ziel)).status,404)
  assert.equal((await lea(weg+'/einlass','POST')).status,404)
  assert.equal((await lea(weg,'PUT',wahl)).status,404)
  const seite=await max(raum)
  assert.match(seite.headers.get('permissions-policy'),/camera=\(self\), microphone=\(self\)/)
  assert.match(await seite.text(),/data-konto="2"/)
  assert.match((await max('/os/termine')).headers.get('permissions-policy'),/camera=\(\)/)
  assert.match((await max('/os/livekit.js')).headers.get('content-type'),/javascript/)
  const karte=await (await max(weg+'/einlass','POST')).json()
  const token=JSON.parse(Buffer.from(karte.token.split('.')[1],'base64url'))
  assert.equal(token.video.room,'staging-termin-'+neu.vorgang+'-0')
  assert.equal(token.sub,'mitglied-2')
  const ics=(await (await max(weg+'/kalender.ics')).text()).replaceAll('\r\n ','')
  assert.ok(ics.includes('https://staging.mitte.de'+raum))
  assert.doesNotMatch(ics,/kim@|\.livekit\.cloud|token=/)
  assert.ok((await (await max(weg+'/vorschau')).text()).includes('https://staging.mitte.de'+raum))
  assert.equal((await kim(weg,'PUT',{aktion:'absagen',version:3})).status,200)
  assert.equal((await max(weg+'/einlass','POST')).status,403)
  assert.equal((await max(raum)).status,404)
  assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis')).rowCount,0)
  assert.equal(post.length,0)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=2')
  assert.equal((await max(weg)).status,401)
})

test('Feste Termine aus Artikelkommentaren sind sofort und nur für Eingeladene im Kalender verfügbar',async t=>{
  const {kim,max,lea,pool,post}=await umgebung(t)
  const id=randomUUID()
  const fest={...plan,fest:true,vorgang:randomUUID(),quelle:{art:'wissen',id}}
  const pfad='/api/termine'
  assert.equal((await kim(pfad,'POST',fest)).status,404)
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,inhalt) VALUES ('dokumente',$1,1,1,$2)",
    [id,{id,fassungen:[{id:randomUUID(),titel:'Thema',inhalt:'Artikel',person:'Kim',zeit:Date.now()}]}])
  for (let i=0;i<2;i++) assert.equal((await (await kim(pfad,'POST',fest)).json()).zeit,zeit)
  assert.equal((await (await max(pfad)).json()).length,1)
  const datei=pfad+'/'+fest.vorgang+'/kalender.ics'
  assert.equal((await max(datei)).status,200)
  assert.equal((await lea(datei)).status,404)
  assert.equal(post.length,0)
})

test('Einladungen aus Chats hängen an festen Konten. KI-Apps erhalten keinen Schreibzugriff',async t=>{
  const {kim,max,lea,pool}=await umgebung(t)
  const id=randomUUID()
  await pool.query("INSERT INTO mitte.eintrag(bereich,id,fassung,autor,empfang,inhalt) VALUES ('nachrichten',$1,1,1,2,$2)",
    [id,{id,von:'Kim',an:'Max',inhalt:'Treffen?',gelesen:[]}])
  const ausChat={...plan,quelle:{art:'chat',id}}
  assert.equal((await lea('/api/termine','POST',ausChat)).status,404)
  assert.equal((await kim('/api/termine','POST',{...ausChat,gaeste:[3]})).status,403)
  assert.equal((await kim('/api/termine','POST',ausChat)).status,200)
  assert.equal((await (await max('/api/termine')).json()).length,1)
  assert.throws(()=>terminverwaltung(pool).schreiben(null,plan,{id:1,freigabe:'App'}),{status:403})
})

test('Die Terminvorschau bleibt auf den Testbetrieb beschränkt, ohne Videozugang sind Treffen vor Ort möglich',async t=>{
  const {kim}=await umgebung(t,false)
  assert.equal((await kim('/api/termine')).status,404)
  assert.equal((await kim('/os/livekit.js')).status,404)
  assert.equal((await (await kim('/api/stand')).json()).profil.konferenz,undefined)
  const ohne=await umgebung(t,true,null)
  assert.equal((await ohne.kim('/api/termine','POST',plan)).status,409)
  assert.equal((await ohne.kim('/api/termine','POST',{...plan,ort:{art:'adresse',wert:'Forum'}})).status,200)
})
