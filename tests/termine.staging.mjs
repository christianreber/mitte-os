import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {S3Client} from '@aws-sdk/client-s3'
import {empfang,handler} from '../apps/staging/posteingang.mjs'
import {testantwort} from './terminpostfach.mjs'
import {terminverwaltung} from '../apps/staging/termine.mjs'
import {planeTerminpost} from '../apps/staging/terminpost.mjs'

const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}
const ort={art:'livekit'}
const zeit=Math.ceil(Date.now()/60000)*60000+300000
const plan={titel:'Offene Runde',zeiten:[zeit],dauer:45,gaeste:[2],ort}

async function umgebung(t,testbetrieb=true,zugang=video,testversand=false,lokaleVorschau=false,liveTermine=false) {
  const u=await pruefumgebung(t,0,false,testbetrieb,'127.0.0.1',undefined,zugang,testversand,lokaleVorschau,liveTermine)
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
  const imBrowser=await browser()('/os/im-browser/konferenz/'+neu.vorgang+'?weiter=https://example.org')
  assert.equal(imBrowser.status,303)
  assert.equal(imBrowser.headers.get('location'),raum)
  assert.equal((await browser()(raum)).headers.get('location'),'/anmelden?weiter='+encodeURIComponent(raum))
  const liste=await (await max(pfad)).json()
  assert.equal(liste.length,1)
  assert.equal(liste[0].teilnehmerMails,undefined)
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
  for (const ziel of [weg,weg+'/kalender.ics',weg+'/vorschau']) assert.equal((await lea(ziel)).status,404)
  const vorraum=await (await lea(raum)).text()
  assert.match(vorraum,/Einlass anfragen/)
  assert.match(vorraum,/data-profile="%5B%5D"/)
  assert.doesNotMatch(vorraum,/Offene Runde|Kim|Max|example\.org/)
  const anfrage=await (await lea(weg+'/wartebereich','POST',{aktion:'anfragen'})).json()
  assert.equal(anfrage.status,'wartet')
  assert.equal((await lea(weg+'/wartebereich','POST',{...anfrage,aktion:'zulassen'})).status,403)
  assert.equal((await lea(weg+'/wartebereich','POST',{...anfrage,aktion:'beitreten'})).status,403)
  assert.equal((await lea(weg+'/wartebereich','POST',{...anfrage,aktion:'zurueckziehen'})).status,200)
  assert.equal((await lea(weg+'/einlass','POST')).status,404)
  assert.equal((await lea(weg,'PUT',wahl)).status,404)
  const seite=await max(raum)
  assert.match(seite.headers.get('permissions-policy'),/camera=\(self\), microphone=\(self\)/)
  const html=await seite.text()
  assert.match(html,/data-konto="2"/)
  const personen=JSON.parse(decodeURIComponent(html.match(/data-profile="([^"]+)"/)[1]))
  assert.deepEqual(personen.sort((a,b)=>a.konto-b.konto),[
    {konto:1,name:'Kim',foto:null},{konto:2,name:'Max',foto:null}
  ])
  assert.match((await max('/os/termine')).headers.get('permissions-policy'),/camera=\(\)/)
  assert.match((await max('/os/livekit.js')).headers.get('content-type'),/javascript/)
  const karte=await (await max(weg+'/einlass','POST')).json()
  const token=JSON.parse(Buffer.from(karte.token.split('.')[1],'base64url'))
  assert.equal(token.video.room,'staging-termin-'+neu.vorgang+'-0')
  assert.equal(token.sub,'mitglied-2')
  assert.equal(token.video.canPublishData,true)
  assert.ok(!token.video.roomAdmin)
  const ics=(await (await max(weg+'/kalender.ics')).text()).replaceAll('\r\n ','')
  assert.ok(ics.includes('https://staging.mitte.de'+raum))
  assert.doesNotMatch(ics,/kim@|\.livekit\.cloud|token=/)
  assert.ok((await (await max(weg+'/vorschau')).text()).includes('https://staging.mitte.de'+raum))
  assert.equal((await kim(weg,'PUT',{aktion:'absagen',version:3})).status,200)
  assert.deepEqual((await (await max(weg)).json()).teilnehmerMails,{1:'kim@example.org',2:'max@example.org'})
  assert.equal((await max(weg+'/einlass','POST')).status,403)
  assert.equal((await max(raum)).status,404)
  const entfernen={aktion:'ausblenden',version:4}
  assert.equal((await lea(weg,'PUT',entfernen)).status,404)
  assert.equal((await max(weg,'PUT',{...entfernen,perMail:true})).status,400)
  for (let i=0;i<2;i++) {
    const antwort=await max(weg,'PUT',entfernen)
    assert.equal(antwort.status,200)
    assert.ok(!('ausgeblendet' in await antwort.json()))
  }
  assert.ok(!(await (await max('/api/termine')).json()).some(t=>t.id===neu.vorgang))
  assert.ok((await (await kim('/api/termine')).json()).some(t=>t.id===neu.vorgang && !('ausgeblendet' in t)))
  assert.equal((await pool.query('SELECT 1 FROM mitte.hinweis')).rowCount,0)
  assert.equal(post.length,0)
  await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=2')
  assert.equal((await max(weg)).status,401)
  assert.deepEqual((await (await kim(weg)).json()).teilnehmerMails,{1:'kim@example.org'})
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

test('Die lokale Vorschau verbindet Termine und Mitgliederverwaltung ohne Cloud oder Terminversand',async t=>{
  const lokal={...video,url:'ws://127.0.0.1:7880',lokal:true}
  const {kim}=await umgebung(t,false,lokal,false,true)
  const {profil}=await (await kim('/api/stand')).json()
  assert.equal(profil.konferenz,'lokal')
  assert.ok(!profil.testbetrieb)
  assert.equal((await kim('/api/termine','POST',plan)).status,200)
  assert.equal((await kim('/api/termine','POST',{...plan,perMail:true})).status,409)
  const ohne=await umgebung(t,false,video,false,true)
  assert.equal((await ohne.kim('/api/termine','POST',plan)).status,409)
})

test('Der Hauptdienst bleibt ohne Terminvorschau, ohne Videozugang sind Treffen vor Ort möglich',async t=>{
  const {kim}=await umgebung(t,false)
  assert.equal((await kim('/api/termine')).status,404)
  assert.equal((await kim('/os/livekit.js')).status,404)
  assert.equal((await (await kim('/api/stand')).json()).profil.konferenz,undefined)
  const ohne=await umgebung(t,true,null)
  assert.equal((await ohne.kim('/api/termine','POST',plan)).status,409)
  assert.equal((await ohne.kim('/api/termine','POST',{...plan,ort:{art:'adresse',wert:'Forum'}})).status,200)
})

test('Der Hauptdienst trennt Videoräume, Termindaten und Kalenderantworten vom Testbetrieb',async t=>{
  const {kim,max,post,pool,ausgang,terminschluessel}=await umgebung(t,false,video,true,false,true)
  const profil=(await (await kim('/api/stand')).json()).profil
  assert.ok(!profil.testbetrieb && profil.terminversand && !profil.terminTestpost)
  assert.equal(profil.konferenz,'cloud')
  const id=randomUUID()
  const weg='/api/termine/'+id
  assert.equal((await kim('/api/termine','POST',{...plan,vorgang:id,fest:true,perMail:true})).status,200)
  await ausgang.warten()
  assert.equal(post.length,2)
  assert.match(post[1].optionen.antwort,/^l-[0-9a-f]{48}@antwort\.mitte\.de$/)
  assert.ok(post[1].text.includes('https://mitte.de/os/konferenz/'+id))
  const karte=await (await max(weg+'/einlass','POST')).json()
  assert.equal(JSON.parse(Buffer.from(karte.token.split('.')[1],'base64url')).video.room,'termin-'+id+'-0')
  const testdienst=terminverwaltung(pool)
  assert.deepEqual(await testdienst.liste(2),[])
  assert.equal(await testdienst.raum(id),undefined)
  await assert.rejects(testdienst.holen(id,1),{status:404})
  const {ses,roh}=testantwort(post[1],'ACCEPTED')
  const antwort=await empfang(ses,roh,terminschluessel)
  assert.equal((await max('/api/termine/kalenderantwort','POST',antwort)).status,204)
  assert.equal((await (await kim(weg)).json()).teilnahmen[2].wahl,'ja')
})

test('Einzelne Antworten bleiben still. Geänderte Zeiten erreichen nur die aktuellen Gäste',async t=>{
  const {kim,max,lea,post,ausgang}=await umgebung(t,true,video,true)
  const id=randomUUID(),pfad='/api/termine/'+id
  const spaeter=zeit+3600000
  assert.equal((await kim('/api/termine','POST',{...plan,vorgang:id,zeiten:[zeit,spaeter]})).status,200)
  const antwort={aktion:'antwort',zeit,wahl:'ja',vorher:null,version:0}
  const beide=await Promise.all([max(pfad,'PUT',antwort),max(pfad,'PUT',{...antwort,zeit:spaeter,wahl:'nein'})])
  assert.deepEqual(beide.map(r=>r.status),[200,200])
  await ausgang.warten()
  assert.equal(post.length,0)
  const aenderung={aktion:'vorschlaege',version:2,zeiten:[zeit,zeit+60000,spaeter],perMail:true}
  assert.equal((await max(pfad,'PUT',aenderung)).status,403)
  assert.equal((await lea(pfad,'PUT',aenderung)).status,404)
  assert.equal((await kim(pfad,'PUT',aenderung)).status,200)
  await ausgang.warten()
  assert.deepEqual(post.map(p=>p.mail),['max@example.org'])
  assert.deepEqual((await (await max(pfad)).json()).antworten[2],['ja',null,'nein'])
  assert.equal((await kim(pfad,'PUT',{...aenderung,version:3,zeiten:[zeit,spaeter],gaeste:[3]})).status,200)
  await ausgang.warten()
  assert.deepEqual(post.map(p=>p.mail),['max@example.org','lea@example.org'])
  assert.equal((await max(pfad)).status,404)
  assert.deepEqual((await (await lea(pfad)).json()).antworten,{})
})

test('Geänderte Zeiten gehen nur an Gäste mit offenen Antworten. Neue Gäste bekommen die erste Einladung',async t=>{
  const {kim,max,lea,post,ausgang}=await umgebung(t,true,video,true)
  const id=randomUUID(),pfad='/api/termine/'+id
  const spaeter=zeit+3600000
  assert.equal((await kim('/api/termine','POST',{...plan,vorgang:id,zeiten:[zeit,spaeter],perMail:true})).status,200)
  await ausgang.warten()
  assert.deepEqual(post.map(p=>p.mail),['max@example.org'])
  assert.match(post[0].titel,/Termin finden · Offene Runde/)
  assert.equal((await max(pfad,'PUT',{aktion:'antwort',version:0,werte:['ja','nein'],vorher:null})).status,200)
  const aendern=async(version,zeiten,gaeste)=>{
    assert.equal((await kim(pfad,'PUT',{aktion:'vorschlaege',version,zeiten,...gaeste && {gaeste},perMail:true})).status,200)
    await ausgang.warten()
  }
  await aendern(1,[spaeter])
  assert.equal(post.length,1)
  await aendern(2,[zeit+60000,spaeter])
  await aendern(3,[zeit+120000,spaeter],[3])
  assert.deepEqual(post.slice(1).map(p=>p.mail),['max@example.org','lea@example.org'])
  assert.match(post[1].titel,/Zeiten geändert · Offene Runde/)
  assert.match(post[1].text,/Kim hat die Zeitvorschläge geändert/)
  assert.match(post[2].titel,/Termin finden · Offene Runde/)
  assert.equal((await lea(pfad)).status,200)
})

test('Wer während des Versands alles beantwortet, bekommt keine Mail zu geänderten Zeiten',async t=>{
  const {kim,lea,versand,post,ausgang,pool}=await umgebung(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES('jonas@example.org','Jonas',$1)",[randomUUID()])
  const id=randomUUID(),pfad='/api/termine/'+id
  assert.equal((await kim('/api/termine','POST',{...plan,vorgang:id,gaeste:[2,3],perMail:true})).status,200)
  await ausgang.warten()
  assert.equal(post.length,2)
  const senden=versand.senden,erreicht=Promise.withResolvers(),frei=Promise.withResolvers()
  versand.senden=async(...a)=>{ erreicht.resolve(); await frei.promise; return senden(...a) }
  const zeiten=[zeit,zeit+60000]
  assert.equal((await kim(pfad,'PUT',{aktion:'vorschlaege',version:0,zeiten,perMail:true})).status,200)
  await erreicht.promise
  assert.equal((await lea(pfad,'PUT',{aktion:'antwort',version:1,werte:['ja','nein'],vorher:null})).status,200)
  frei.resolve()
  await ausgang.warten()
  assert.deepEqual(post.slice(2).map(p=>p.mail),['max@example.org'])
  assert.match(post[2].titel,/Zeiten geändert/)
  const {rows:[{inhalt}]}=await pool.query('SELECT inhalt FROM mitte.termin WHERE id=$1',[id])
  assert.equal(inhalt.post,undefined)
})

test('Eine noch wartende erste Einladung bleibt nach geänderten Zeiten die erste Einladung',()=>{
  const alt={zeiten:[zeit],von:1,kreis:[1,2,3],antworten:{},folge:0,post:{offen:[2]}}
  const neu={...alt,zeiten:[zeit,zeit+60000],vorschlagsversion:1}
  planeTerminpost(neu,true,alt)
  assert.deepEqual([neu.post.offen,neu.post.zeitwechsel],[[2,3],[3]])
  const gaeste={...neu,kreis:[1,2,3,4]}
  planeTerminpost(gaeste,true,neu)
  assert.deepEqual([gaeste.post.offen,gaeste.post.zeitwechsel],[[2,3,4],[3]])
})

test('Feste Termine erreichen auch die Organisation, die Terminfindung nur Gäste. Der allgemeine Postausgang bleibt getrennt',async t=>{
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
  assert.deepEqual(post.slice(2).map(p=>p.mail),['kim@example.org','max@example.org','lea@example.org'])
  assert.match(post[2].text,/organisierst/)
  assert.match(post[2].optionen.kalender,/PARTSTAT=ACCEPTED/)
  const organisation=post[2].optionen.kalender.replaceAll('\r\n ','')
  assert.match(organisation,/CN="Max".*PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:max@example.org/)
  assert.match(organisation,/CN="Lea".*PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:lea@example.org/)
  assert.equal(await (await kim(pfad+'/kalender.ics')).text(),post[2].optionen.kalender)
  assert.match(post[3].text,/https:\/\/staging.mitte.de\/os\/konferenz\//)
  assert.match(post[3].html,/Zu- oder absagen/)
  const einladung=post[3].optionen.kalender.replaceAll('\r\n ','')
  assert.match(einladung,/METHOD:REQUEST/)
  assert.match(einladung,/mailto:max@example.org/)
  assert.doesNotMatch(einladung,/lea@example|kim@example/)
  const einstellung={art:'mail',schalter:'termin',aktiv:false}
  assert.equal((await lea('/api/persoenlich','PUT',einstellung)).status,200)
  assert.equal((await kim(pfad,'PUT',{...fest,version:2,zeit:zeit+60000})).status,200)
  await ausgang.warten()
  assert.deepEqual(post.slice(5).map(p=>p.mail),['kim@example.org','max@example.org'])
  assert.match(post[6].optionen.kalender,/SEQUENCE:1/)
  assert.equal((await kim(pfad,'PUT',{aktion:'absagen',version:3,perMail:true})).status,200)
  await ausgang.warten()
  assert.deepEqual(post.slice(7).map(p=>p.mail),['kim@example.org','max@example.org'])
  assert.match(post[8].optionen.kalender,/METHOD:CANCEL/)
  assert.doesNotMatch(post[8].text,/konferenz/)
  assert.equal((await pool.query("SELECT 1 FROM mitte.hinweis WHERE status='offen'")).rowCount,1)
  assert.equal((await pool.query("SELECT 1 FROM mitte.termin WHERE inhalt ? 'post'")).rowCount,0)
})

test('Gastwechsel im festen Termin ändert die Sichtbarkeit, schickt gezielte Kalenderpost und lässt andere Zusagen bestehen',async t=>{
  const {kim,max,lea,pool,post,ausgang}=await umgebung(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('jonas@example.org','Jonas',$1)",[randomUUID()])
  const fest={...plan,fest:true,vorgang:randomUUID(),zeiten:[zeit+3600000],perMail:true,gaeste:[2,3]}
  const weg='/api/termine/'+fest.vorgang
  assert.equal((await kim('/api/termine','POST',fest)).status,200)
  await ausgang()
  assert.equal(post.length,3)
  const datei=await (await kim(weg+'/kalender.ics?eintrag=1')).text()
  assert.match(datei,/CLASS:PRIVATE/)
  assert.doesNotMatch(datei,/METHOD:|ATTENDEE|ORGANIZER|@example.org/)
  assert.match(post[0].text,/In Kalender eintragen/)
  const zusage={aktion:'teilnahme',wahl:'ja',vorher:null,version:0,folge:0}
  assert.equal((await max(weg,'PUT',zusage)).status,200)
  assert.equal((await lea(weg,'PUT',zusage)).status,200)
  const aendern={aktion:'festlegen',zeit:fest.zeiten[0],ort,gaeste:[2,4],version:2,perMail:true}
  assert.equal((await max(weg,'PUT',aendern)).status,403)
  assert.equal((await kim(weg,'PUT',aendern)).status,200)
  await ausgang()
  assert.deepEqual(post.slice(3).map(p=>p.mail),['kim@example.org','jonas@example.org','lea@example.org'])
  assert.match(post[3].optionen.kalender.replaceAll('\r\n ',''),/CN="Max".*PARTSTAT=ACCEPTED/)
  assert.doesNotMatch(post[3].optionen.kalender,/lea@example|RSVP=TRUE/)
  assert.match(post[4].optionen.kalender,/METHOD:REQUEST/)
  assert.match(post[5].optionen.kalender,/METHOD:CANCEL/)
  assert.doesNotMatch(post[5].text+post[5].optionen.kalender,/konferenz|Jonas|jonas@example|max@example/)
  assert.equal((await pool.query("SELECT 1 FROM mitte.termin WHERE inhalt ? 'statusAb'")).rowCount,0)
  assert.equal((await lea(weg)).status,404)
  assert.equal((await lea(weg+'/kalender.ics')).status,404)
  const aktuell=await (await max(weg)).json()
  assert.deepEqual(Object.keys(aktuell.teilnahmen),['2'])
  assert.equal(aktuell.teilnahmen[2].wahl,'ja')
  assert.equal(aktuell.folge,0)
  assert.equal((await kim(weg,'PUT',aendern)).status,409)
  assert.equal((await kim(weg,'PUT',{...aendern,gaeste:[2,3],version:3})).status,200)
  await ausgang()
  assert.equal(post[7].mail,'lea@example.org')
  assert.match(post[7].optionen.kalender,/SEQUENCE:2/)
  assert.match(post[7].optionen.kalender,/PARTSTAT=NEEDS-ACTION/)
  assert.equal((await lea(weg)).status,200)
})

test('Antworten aus Kalender und Browser aktualisieren gebündelt nur die Organisation',async t=>{
  const {kim,max,lea,post,ausgang,terminschluessel,pool}=await umgebung(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('jonas@example.org','Jonas',$1)",[randomUUID()])
  const fest={...plan,gaeste:[2,3],fest:true,vorgang:randomUUID(),perMail:true}
  const weg='/api/termine/'+fest.vorgang
  const ausliefern=async()=>{
    await pool.query("UPDATE mitte.termin SET inhalt=jsonb_set(inhalt,'{statusAb}','0') WHERE inhalt ? 'statusAb'")
    await ausgang()
  }
  assert.equal((await kim('/api/termine','POST',fest)).status,200)
  await ausgang()
  const antwort=async(wahl,zeit)=>{
    const {ses,roh}=testantwort(post[1],wahl,zeit)
    const daten=await empfang(ses,roh,terminschluessel)
    assert.equal((await max('/api/termine/kalenderantwort','POST',daten)).status,204)
  }
  const jetzt=Date.now()
  await antwort('ACCEPTED',jetzt)
  const vielleicht={aktion:'teilnahme',wahl:'vielleicht',vorher:null,version:0,folge:0}
  assert.equal((await lea(weg,'PUT',vielleicht)).status,200)
  assert.ok(!('statusAb' in await (await kim(weg)).json()))
  await ausgang()
  assert.equal(post.length,3)
  await ausliefern()
  assert.deepEqual(post.slice(3).map(p=>p.mail),['kim@example.org'])
  const eintrag=i=>post[i].optionen.kalender.replaceAll('\r\n ','')
  const gleicherTermin=i=>eintrag(i).match(/^(UID|SEQUENCE|ORGANIZER|DTSTART):.+$/gm)
  assert.deepEqual(gleicherTermin(3),gleicherTermin(0))
  assert.ok(eintrag(3).match(/DTSTAMP:.+/)[0]>eintrag(0).match(/DTSTAMP:.+/)[0])
  assert.equal(post[3].optionen.antwort,post[0].optionen.antwort)
  assert.match(eintrag(3),/CN="Max".*PARTSTAT=ACCEPTED/)
  assert.match(eintrag(3),/CN="Lea".*PARTSTAT=TENTATIVE/)
  assert.doesNotMatch(eintrag(3),/RSVP=TRUE/)
  assert.match(post[3].titel,/Gästeliste aktualisiert/)
  await antwort('ACCEPTED',jetzt+1000)
  await ausliefern()
  assert.equal(post.length,4)
  await antwort('DECLINED',jetzt+2000)
  await ausliefern()
  assert.equal(post.length,5)
  assert.equal(post[4].mail,'kim@example.org')
  assert.match(eintrag(4),/CN="Max".*PARTSTAT=DECLINED/)
  assert.equal((await kim('/api/persoenlich','PUT',{art:'mail',schalter:'termin',aktiv:false})).status,200)
  await antwort('ACCEPTED',jetzt+3000)
  await ausliefern()
  assert.equal(post.length,5)
})

test('Nachträglich eingeladene Gäste können über ihre eigene Kalenderfassung antworten',async t=>{
  const {kim,lea,post,ausgang,terminschluessel,pool}=await umgebung(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('jonas@example.org','Jonas',$1)",[randomUUID()])
  const fest={...plan,fest:true,vorgang:randomUUID(),perMail:true}
  const weg='/api/termine/'+fest.vorgang
  assert.equal((await kim('/api/termine','POST',fest)).status,200)
  await ausgang()
  const aendern={aktion:'festlegen',ort,zeit,gaeste:[2,3],version:0,perMail:true}
  assert.equal((await kim(weg,'PUT',aendern)).status,200)
  await ausgang()
  const einladung=post.find(p=>p.mail==='lea@example.org')
  assert.match(einladung.optionen.kalender,/SEQUENCE:1/)
  const {ses,roh}=testantwort(einladung,'ACCEPTED')
  const antwort=await empfang(ses,roh,terminschluessel)
  assert.equal((await lea('/api/termine/kalenderantwort','POST',antwort)).status,204)
  const aktuell=await (await kim(weg+'/kalender.ics')).text()
  assert.match(aktuell.replaceAll('\r\n ',''),/CN="Lea".*PARTSTAT=ACCEPTED;RSVP=FALSE:mailto:lea@example.org/)
  assert.equal((await (await kim(weg)).json()).teilnahmen[3].wahl,'ja')
})

for (const [praefix,domain] of [['t-','https://staging.mitte.de'],['l-','https://mitte.de']]) {
test('Der Kalenderempfänger trennt Bewerbungspost und übergibt nur passende Antworten an '+domain,async t=>{
  const alt=process.env
  process.env={...alt,MITTE_POST_EIMER:'lokal'}
  delete process.env.MITTE_TERMINPOST_GEHEIMNIS
  delete process.env.MITTE_LIVE_TERMINPOST_GEHEIMNIS
  process.env[praefix==='t-'?'MITTE_TERMINPOST_GEHEIMNIS':'MITTE_LIVE_TERMINPOST_GEHEIMNIS']=randomUUID()
  delete process.env.MITTE_POST_GEHEIMNIS
  t.after(()=>{process.env=alt})
  const adresse=praefix+'a'.repeat(48)+'@antwort.mitte.de'
  const kalender='BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:'+randomUUID()+'@mitte.de\r\nSEQUENCE:0\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'
  const {ses,roh}=testantwort({mail:'kim@example.org',optionen:{antwort:adresse,kalender}},'ACCEPTED')
  const lesen=t.mock.method(S3Client.prototype,'send',async befehl=>{
    assert.deepEqual(befehl.input,{Bucket:'lokal',Key:'eingang/'+ses.mail.messageId})
    return {Body:{transformToByteArray:async()=>roh},ContentLength:roh.length}
  })
  const uebergabe=t.mock.method(globalThis,'fetch',async (url,optionen)=>{
    assert.equal(url,domain+'/api/termine/kalenderantwort')
    assert.equal(optionen.headers.Origin,domain)
    assert.equal(JSON.parse(JSON.parse(optionen.body).daten).wahl,'ja')
    return new Response(null,{status:204})
  })
  const fremd={...ses,receipt:{...ses.receipt,recipients:[adresse.replace(praefix,'b-')]}}
  const spam={...ses,receipt:{...ses.receipt,spamVerdict:{status:'FAIL'}}}
  assert.deepEqual(await handler({Records:[{ses:fremd},{ses:spam},{ses}]}),[204])
  assert.equal(lesen.mock.callCount(),1)
  assert.equal(uebergabe.mock.callCount(),1)
})
}

test('Kalenderantworten gelten nur für das eingeladene Konto und die aktuelle Terminfassung',async t=>{
  const {kim,max,lea,post,pool,ausgang,ort,ursprung,terminschluessel}=await umgebung(t,true,video,true)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid) VALUES ('jonas@example.org','Jonas',$1)",[randomUUID()])
  const termin={...plan,fest:true,vorgang:randomUUID(),gaeste:[2,3],perMail:true}
  const weg='/api/termine/'+termin.vorgang
  const stand=async()=>await (await kim(weg)).json()
  assert.equal((await kim('/api/termine','POST',termin)).status,200)
  await ausgang.warten()
  const [,gast,andere]=post
  assert.notEqual(gast.optionen.antwort,andere.optionen.antwort)
  assert.match(gast.optionen.kalender,/PARTSTAT=NEEDS-ACTION;RSVP=TRUE/)
  assert.equal(await (await max(weg+'/kalender.ics')).text(),gast.optionen.kalender)
  const zustellen=async daten=>(await fetch(ort+'/api/termine/kalenderantwort',{method:'POST',
    headers:{origin:ursprung,'content-type':'application/json'},body:JSON.stringify(daten)})).status
  const jetzt=Date.now()
  const sendung=async(brief,wahl,zeitpunkt,von,ziel)=>{
    const {ses,roh}=testantwort(brief,wahl,zeitpunkt,von,ziel)
    return empfang(ses,roh,terminschluessel)
  }
  const {ses,roh}=testantwort(gast,'ACCEPTED')
  assert.equal(await empfang({...ses,receipt:{...ses.receipt,dmarcVerdict:{status:'FAIL'}}},roh,terminschluessel),undefined)
  assert.equal(await empfang(ses,Buffer.from(roh.toString().replace('METHOD:REPLY','METHOD:REQUEST')),terminschluessel),undefined)
  assert.equal(await empfang(ses,Buffer.from(roh.toString().replace('From: max','From: lea')),terminschluessel),undefined)
  assert.equal(await sendung(gast,'DELEGATED',jetzt),undefined)
  const ja=await sendung(gast,'ACCEPTED',jetzt)
  assert.equal(await zustellen({}),403)
  assert.equal(await zustellen({...ja,daten:ja.daten+' '}),403)
  assert.equal(await zustellen(await sendung(gast,'DECLINED',jetzt,'lea@example.org')),403)
  assert.equal(await zustellen(await sendung(gast,'DECLINED',jetzt,'fremd@example.org')),403)
  assert.equal((await stand()).teilnahmen,undefined)
  assert.equal(await zustellen(ja),204)
  assert.equal(await zustellen(ja),204)
  assert.equal((await stand()).version,1)
  assert.equal((await stand()).teilnahmen[2].wahl,'ja')
  const vielleicht=await sendung(gast,'TENTATIVE',jetzt+1000)
  assert.equal(await zustellen(vielleicht),204)
  assert.equal((await stand()).teilnahmen[2].wahl,'vielleicht')
  assert.equal(await zustellen(await sendung(gast,'DECLINED',jetzt+2000)),204)
  assert.equal(await zustellen(ja),204)
  const nein=await stand()
  assert.equal(nein.teilnahmen[2].wahl,'nein')
  assert.equal(nein.folge,0)
  assert.equal(nein.version,3)
  assert.equal(post.length,3)
  assert.equal((await lea(weg,'PUT',{aktion:'teilnahme',wahl:'ja',version:0,folge:0,vorher:null})).status,200)
  const sekunde=Math.ceil(Date.now()/1000)*1000
  const vorher=await sendung(andere,'TENTATIVE',sekunde+100)
  assert.equal(await zustellen(vorher),204)
  assert.equal(await zustellen(await sendung(andere,'DECLINED',sekunde+200)),204)
  assert.equal(await zustellen(vorher),204)
  assert.deepEqual((await stand()).teilnahmen[3],{wahl:'nein',stand:sekunde+200})
  const neu={aktion:'festlegen',version:6,zeit:zeit+60000,ort:plan.ort,perMail:true}
  assert.equal((await kim(weg,'PUT',neu)).status,200)
  await ausgang.warten()
  assert.equal(post.length,6)
  assert.equal(post[4].optionen.antwort,gast.optionen.antwort)
  assert.equal(await zustellen(await sendung(gast,'ACCEPTED',jetzt+3000)),204)
  assert.equal((await stand()).teilnahmen,undefined)
  assert.equal(await zustellen(await sendung(post[4],'ACCEPTED',jetzt+4000)),204)
  assert.equal((await stand()).teilnahmen[2].wahl,'ja')
  assert.equal((await kim(weg,'PUT',{aktion:'absagen',version:neu.version+2,perMail:true})).status,200)
  await ausgang.warten()
  assert.equal(await zustellen(await sendung(post[4],'DECLINED',jetzt+5000)),204)
  assert.equal((await stand()).version,neu.version+3)
  assert.equal(post.length,9)
  assert.doesNotMatch(post[7].optionen.kalender,/RSVP=TRUE/)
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
  assert.deepEqual(post.map(p=>p.mail),['kim@example.org','max@example.org'])
  assert.match(post[0].optionen.kalender,/METHOD:REQUEST/)
  const gesperrt=await umgebung(t)
  assert.equal((await gesperrt.kim(pfad,'POST',neu)).status,409)
  assert.equal(gesperrt.post.length,0)
})
