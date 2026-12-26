import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {terminverwaltung} from '../apps/staging/termine.mjs'

const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}
const ort={art:'livekit'}
const zeit=Math.ceil(Date.now()/60000)*60000+300000
const plan={titel:'Offene Runde',zeiten:[zeit],dauer:45,gaeste:[2],ort}

async function umgebung(t,testbetrieb=true,zugang=video,testversand=false) {
  const u=await pruefumgebung(t,0,false,testbetrieb,'127.0.0.1',undefined,zugang,testversand)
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

test('Terminpost auf Staging erreicht nur Gäste, verschickt Kalender und trennt den allgemeinen Postausgang',async t=>{
  const {kim,max,lea,pool,post,ausgang}=await umgebung(t,true,video,true)
  const ziel='/api/termine'
  assert.equal((await (await kim('/api/stand')).json()).profil.terminversand,true)
  await pool.query("INSERT INTO mitte.hinweis(konto,art,ziel,status) VALUES(2,'direkt','nachrichten','offen')")
  await pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('jonas@example.org','Jonas',$1)",[randomUUID()])
  const neu={...plan,gaeste:[2,3],vorgang:randomUUID(),perMail:true}
  const pfad=ziel+'/'+neu.vorgang
  const erste=await kim(ziel,'POST',neu)
  assert.equal(erste.status,200)
  assert.ok(!('post' in await erste.json()))
  assert.equal((await kim(ziel,'POST',neu)).status,200)
  await ausgang.warten()
  assert.deepEqual(post.map(p=>p.mail),['max@example.org','lea@example.org'])
  assert.match(post[0].html,/Verfügbarkeit angeben/)
  assert.doesNotMatch(post[0].html,/wurde nicht versendet|lea@example/)
  assert.equal(post[0].optionen.kalender,undefined)
  assert.equal((await max(pfad,'PUT',{aktion:'antwort',version:0,werte:['ja']})).status,200)
  const fest={aktion:'festlegen',version:1,zeit,ort,perMail:true}
  assert.equal((await max(pfad,'PUT',fest)).status,403)
  assert.equal((await kim(pfad,'PUT',fest)).status,200)
  await ausgang.warten()
  assert.equal(post.length,4)
  assert.match(post[2].text,/https:\/\/staging.mitte.de\/os\/konferenz\//)
  assert.match(post[2].optionen.kalender,/METHOD:REQUEST/)
  assert.match(post[2].optionen.kalender,/mailto:max@example.org/)
  assert.doesNotMatch(post[2].optionen.kalender,/lea@example|kim@example/)
  const einstellung={art:'mail',schalter:'termin',aktiv:false}
  assert.equal((await lea('/api/persoenlich','PUT',einstellung)).status,200)
  assert.equal((await kim(pfad,'PUT',{...fest,version:2,zeit:zeit+60000})).status,200)
  await ausgang.warten()
  assert.equal(post.length,5)
  assert.match(post[4].optionen.kalender,/SEQUENCE:1/)
  assert.equal((await kim(pfad,'PUT',{aktion:'absagen',version:3,perMail:true})).status,200)
  await ausgang.warten()
  assert.equal(post.length,6)
  assert.equal(post[5].mail,'max@example.org')
  assert.match(post[5].optionen.kalender,/METHOD:CANCEL/)
  assert.doesNotMatch(post[5].text,/konferenz/)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='offen'")).rowCount,1)
  assert.equal((await pool.query("SELECT 1 FROM mitte.termin WHERE inhalt ? 'post'")).rowCount,0)
})

test('Keine nachträglichen Mails für alte Termine und keine Doppelzustellung nach Wiederholung',async t=>{
  const {kim,post,pool,versand,ausgang}=await umgebung(t,true,video,true)
  const pfad='/api/termine'
  const alt={...plan,vorgang:randomUUID(),fest:true}
  await kim(pfad,'POST',alt)
  await kim(pfad,'POST',{...alt,perMail:true})
  await ausgang.warten()
  assert.equal(post.length,0)
  const original=versand.senden
  versand.senden=async()=>{throw new Error()}
  const neu={...alt,vorgang:randomUUID(),perMail:true}
  assert.equal((await kim(pfad,'POST',neu)).status,200)
  await ausgang.warten()
  assert.ok(!(await (await kim(pfad)).json()).some(t=>t.post))
  assert.ok(!(await (await kim(pfad+'/'+neu.vorgang)).json()).post)
  versand.senden=original
  await pool.query("UPDATE mitte.termin SET inhalt=jsonb_set(inhalt,'{post,ab}','0') WHERE id=$1",[neu.vorgang])
  await Promise.all([ausgang(),ausgang()])
  assert.equal(post.length,1)
  assert.match(post[0].optionen.kalender,/METHOD:REQUEST/)
  const gesperrt=await umgebung(t)
  assert.equal((await gesperrt.kim(pfad,'POST',neu)).status,409)
  assert.equal(gesperrt.post.length,0)
})
