import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {RoomServiceClient} from 'livekit-server-sdk'
import {beiAnmeldung,fassung as teilnahmefassung} from '../apps/staging/teilnahme.mjs'
import {pruefumgebung} from './pruefumgebung.mjs'
import {registrierung} from './profil.mjs'
import {iphone,iosTest} from './iphone.mjs'

async function umgebung(t) {
  const regel=iosTest()
  const video={url:'ws://127.0.0.1:7880',key:'lokal',secret:randomUUID(),lokal:true}
  const u=await pruefumgebung(t,0,false,false,'127.0.0.1',undefined,video,false,true,false,undefined,regel)
  async function person(name,verwaltung=false,teilnahme=beiAnmeldung({meinungen:teilnahmefassung})) {
    const uid=randomUUID(),mail=name.toLowerCase()+'@example.org',passwort=randomUUID()
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(uid,mail,name,verwaltung,teilnahme) VALUES($1,$2,$3,$4,$5) RETURNING id',[uid,mail,name,verwaltung,teilnahme])
    u.konten.set(uid,passwort)
    u.faktoren.add(uid)
    const {aufruf,b}=await iphone(u,{mail,passwort})
    const roh=(weg,daten,method,key=randomUUID())=>aufruf('/api/v1/'+weg,daten,method,{'Idempotency-Key':key})
    async function api(...argumente) {
      const r=await roh(...argumente)
      assert.equal(r.status,200,argumente[0]+' ergab '+r.status)
      return r.json()
    }
    // Das isolierte Testkonto entscheidet im Web, unabhängig von seiner iPhone-Sitzung.
    async function meinungswahl(aktiv,bisher=null) {
      const r=await b('/api/teilnahme',{fassung:teilnahmefassung,aktiv,bisher},id)
      assert.equal(r.status,200)
      return (await r.json()).zeit
    }
    const web=async()=>await (await b('/api/stand')).json()
    return {name,id,api,b,roh,web,aufruf,meinungswahl}
  }
  return {...u,person,regel}
}

test('Aufgabe vom iPhone im Web, parallele Wiederholung, veraltete Fassung und Updatesperre',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim'),lea=await u.person('Lea')
  const me=await kim.api('me')
  assert.equal(me.name,'Kim')
  assert.ok(me.aktionen.includes('tasks'))
  assert.ok(!me.mail)
  const {id,fassung}=await lea.api('tasks',{titel:'Erste Schritte',person:'Kim'})
  assert.equal(fassung,1)
  const pfad='tasks/'+id,aktion=pfad+'/status'
  const anfang=await kim.api(pfad)
  assert.equal(anfang.status,'offen')
  assert.equal(anfang.erstelltVon,'Lea')
  const start=await kim.api('home')
  assert.deepEqual(start.aufgaben,[anfang])
  assert.equal(start.hinweise[0].art,'zuweisung')
  assert.equal(start.hinweise[0].titel,'MIT-'+String(anfang.nummer).padStart(2,'0')+' · Erste Schritte')
  assert.equal(start.hinweise[0].betreff,'Dir wurde eine Aufgabe zugewiesen')
  const hinweis={id:start.hinweise[0].id}
  assert.equal((await lea.roh('home/read',hinweis,'PUT')).status,404)
  assert.equal((await kim.roh('home/read',{id:'9223372036854775808'},'PUT')).status,400)
  assert.equal((await kim.api('home')).hinweise.length,1)
  for (let i=0;i<2;i++) assert.equal((await kim.roh('home/read',hinweis,'PUT')).status,204)
  assert.deepEqual((await kim.api('home')).hinweise,[])
  assert.deepEqual((await kim.web()).profil.persoenlich.post,[hinweis.id])
  assert.deepEqual((await lea.api('tasks?mine=1')).eintraege,[])
  assert.deepEqual((await kim.api('tasks?mine=1')).eintraege,[anfang])
  const key=randomUUID(),befehl={fassung,status:'arbeit'}
  assert.equal((await kim.aufruf('/api/v1/'+aktion,befehl,'PUT')).status,400)
  const neu=()=>kim.api(aktion,befehl,'PUT',key)
  const antwort={id,fassung:2}
  assert.deepEqual(await Promise.all([neu(),neu()]),[antwort,antwort])
  assert.equal((await kim.roh(aktion,{...befehl,status:'fertig'},'PUT',key)).status,409)
  const web=await kim.web()
  const alt=web.daten.aufgaben[0]
  assert.equal(alt.status,'arbeit')
  assert.equal(web.fassungen['aufgaben/'+id],2)
  const speichern={aenderungen:[{bereich:'aufgaben',fassung:2,wert:{...alt,titel:'Vom Browser'}}],bilder:[]}
  assert.equal((await lea.b('/api/stand',speichern,lea.id)).status,200)
  assert.equal((await kim.roh(aktion,{fassung:2,status:'fertig'},'PUT')).status,409)
  assert.equal((await kim.api(pfad)).titel,'Vom Browser')
  assert.deepEqual(await neu(),antwort)
  u.regel.minimumBuild=2
  for (const r of [await kim.roh(pfad),await kim.roh(aktion,{fassung:3,status:'fertig'},'PUT')]) {
    assert.equal(r.status,403)
    assert.equal((await r.json()).code,'APP_UPDATE_REQUIRED')
  }
  assert.equal((await kim.web()).fassungen['aufgaben/'+id],3)
  u.regel.minimumBuild=1
  assert.equal((await kim.api(pfad)).status,'arbeit')
  const retry=randomUUID()
  assert.equal((await kim.roh(pfad,{fassung:3,person:''},'PUT',retry)).status,400)
  assert.equal((await kim.api(pfad,{fassung:3,person:'Lea',prioritaet:'hoch'},'PUT',retry)).fassung,4)
  assert.equal((await kim.api(pfad+'/comments',{fassung:4,inhalt:'Anmerkung'})).fassung,5)
  assert.equal((await lea.api(pfad)).kommentare[0].person,'Kim')
  assert.equal((await kim.roh('tasks',{titel:'Unbesetzt',status:'arbeit'})).status,400)
  assert.equal((await kim.roh('tasks',{titel:'Unzulässig',erstelltVon:'Lea'})).status,400)
  assert.equal((await kim.roh(pfad,{fassung:5,titel:'Titel'},'POST')).status,405)
})

async function einwilligungFehlt(anfrage) {
  const antwort=await anfrage
  assert.equal(antwort.status,412)
  assert.deepEqual(await antwort.json(),{code:'CONSENT_REQUIRED'})
}

test('Ohne Einwilligung kann das iPhone Geräte verwalten, aber weder einwilligen noch Arbeitsdaten lesen oder ändern',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim',false,null),lea=await u.person('Lea')
  assert.equal((await kim.roh('auth/devices')).status,200)
  await einwilligungFehlt(kim.roh('home'))
  const versuch=await kim.aufruf('/api/teilnahme',{fassung:teilnahmefassung,aktiv:true,bisher:null},'PUT',
    {Origin:u.ursprung,'X-Mitte-Profil':String(kim.id)})
  assert.equal(versuch.status,401)
  const titel='Wo treffen wir uns?',inhalt='Zwei Vorschläge'
  const umfrage={titel,optionen:['Park','See'],mehrfach:false,ohneNamen:true}
  const key=randomUUID()
  const frage=()=>kim.roh('discussions',{titel,inhalt},'POST',key)
  await einwilligungFehlt(frage())
  await einwilligungFehlt(kim.roh('tasks',{titel:'Treffen organisieren'}))
  const aufgabe=await lea.api('tasks',{titel:'Treffen organisieren'})
  await einwilligungFehlt(kim.roh('tasks/'+aufgabe.id+'/comments',{fassung:1,inhalt,umfrage}))
  await einwilligungFehlt(kim.roh('messages',{an:[lea.name],inhalt,umfrage}))
  const datei={id:'a123456789012345',format:'text/markdown',inhalt:Buffer.from('Beispiel').toString('base64')}
  u.speicher.pruefen=t.mock.fn(async()=>'NO_THREATS_FOUND')
  await einwilligungFehlt(kim.roh('discussions',{titel,inhalt:'![Plan.md](md:'+datei.id+')',bilder:[datei]}))
  assert.equal(u.speicher.pruefen.mock.callCount(),0)
  assert.equal(u.dateien.size,0)
  assert.deepEqual((await lea.api('discussions')).eintraege,[])
  assert.deepEqual((await lea.api('messages')).eintraege,[])
  assert.deepEqual((await lea.api('tasks/'+aufgabe.id)).kommentare,[])
  assert.equal((await u.pool.query('SELECT teilnahme FROM mitte.konto WHERE id=$1',[kim.id])).rows[0].teilnahme,null)
  // Die Ablehnung darf den Vorgangsschlüssel nicht als erfolgreich verbrauchen.
  await kim.meinungswahl(true)
  assert.equal((await frage()).status,200)
  assert.equal((await lea.api('discussions')).eintraege.length,1)
})

test('Widerruf im Web sperrt das verbundene iPhone bis zur erneuten persönlichen Einwilligung',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim'),lea=await u.person('Lea',false,null)
  const zeit=await lea.meinungswahl(true)
  const umfrage={optionen:['Blau','Grün'],mehrfach:false,ohneNamen:true}
  const {id}=await kim.api('discussions',{titel:'Welche Farbe?',inhalt:'Vorschläge',umfrage})
  const frage='discussions/'+id,stimme=frage+'/vote',wahl='polls/'+id
  await lea.api(stimme,{fassung:1,nummer:0,stimme:1},'PUT')
  await lea.api(wahl,{auswahl:[0],vorher:[]},'PUT')
  const widerruf=await lea.meinungswahl(false,zeit)
  await einwilligungFehlt(lea.roh(frage))
  await einwilligungFehlt(lea.roh(wahl))
  await einwilligungFehlt(lea.roh(frage+'/replies',{fassung:2,inhalt:'Mein Vorschlag'}))
  await einwilligungFehlt(lea.roh(stimme,{fassung:2,nummer:0,stimme:-1},'PUT'))
  await einwilligungFehlt(lea.roh(wahl,{auswahl:[1],vorher:[0]},'PUT'))
  await einwilligungFehlt(lea.roh(wahl,{auswahl:[],vorher:[0]},'PUT'))
  const erneut=await lea.meinungswahl(true,widerruf)
  assert.deepEqual((await lea.api(wahl)).eigene,[0])
  assert.equal((await lea.api(frage)).stimme,1)
  assert.deepEqual((await lea.api(wahl,{auswahl:[],vorher:[0]},'PUT')).eigene,[])
  await lea.api(stimme,{fassung:2,nummer:0,stimme:0},'PUT')
  assert.equal((await lea.api(frage)).stimme,0)
  await lea.meinungswahl(false,erneut)
  const {devices}=await lea.api('auth/devices')
  assert.equal((await lea.roh('auth/devices/'+devices.find(g=>g.current).id+'/revoke',{})).status,204)
  assert.equal((await lea.roh('auth/devices')).status,401)
})

test('Posteingang liefert aktuelle Diskussionstitel und zählt fremde Antworten ohne den Lesestand zu verändern',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim'),lea=await u.person('Lea')
  const {id}=await kim.api('discussions',{titel:'Gemeinsamer Start',inhalt:'Vorbereitung'})
  const pfad='discussions/'+id
  await lea.api(pfad+'/replies',{fassung:1,inhalt:'Erste Probeantwort'})
  await kim.api(pfad+'/replies',{fassung:2,inhalt:'Eigene Probeantwort'})
  await lea.api(pfad+'/replies',{fassung:3,inhalt:'@Kim Zweite Probeantwort'})
  const {hinweise}=await kim.api('home')
  assert.deepEqual(hinweise.map(h=>h.art),['erwaehnung','antwort'])
  for (const h of hinweise) {
    assert.equal(h.titel,'Gemeinsamer Start')
    assert.equal(h.neueAntworten,2)
    assert.equal(h.vorstellung,false)
    assert.doesNotMatch(JSON.stringify(h),/Probeantwort|Vorbereitung/)
  }
  assert.deepEqual((await kim.api('home')).hinweise,hinweise)
  assert.equal((await kim.api(pfad)).gelesen,0)
  await kim.api(pfad+'/preferences',{art:'gelesen',anzahl:1},'PUT')
  assert.equal((await kim.api('home')).hinweise[0].neueAntworten,1)
  const wert=(await lea.web()).daten.fragen[0]
  wert.beitraege[2]={...wert.beitraege[2],inhalt:'Dieser Kommentar wurde gelöscht.',geloescht:true}
  assert.equal((await lea.b('/api/stand',{aenderungen:[{bereich:'fragen',wert,fassung:4}],bilder:[]},lea.id)).status,200)
  const danach=(await kim.api('home')).hinweise
  assert.deepEqual(danach,[{...hinweise[1],neueAntworten:0}])
})

test('Fragen, Antwortbezüge, Merken, Stimmen und Abstimmungen verwenden die Webregeln',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim'),lea=await u.person('Lea')
  const umfrage={optionen:['Gelb','Orange'],mehrfach:false,ohneNamen:true}
  const {id}=await kim.api('discussions',{titel:'Welche Farbe?',inhalt:'Unsere **Auswahl**',umfrage})
  const pfad='discussions/'+id
  assert.equal((await lea.api(pfad)).abo,false)
  assert.equal((await kim.api('home')).abstimmungen[0].id,id)
  assert.equal((await lea.api('polls')).eintraege[0].id,id)
  const ergebnis=await lea.api('polls/'+id,{auswahl:[0],vorher:[]},'PUT')
  assert.deepEqual(ergebnis,{beendet:false,eigene:[0],teilnahmen:1,ergebnis:[{anzahl:1},{anzahl:0}]})
  assert.deepEqual((await kim.api('polls/'+id)).eigene,[])
  assert.equal((await lea.roh('polls/'+id,{auswahl:[1],vorher:[]},'PUT')).status,409)
  const key=randomUUID()
  const antwort=()=>lea.api(pfad+'/replies',{fassung:1,inhalt:'Orange passt.'},'POST',key)
  assert.deepEqual(await Promise.all([antwort(),antwort()]),[{id,fassung:2},{id,fassung:2}])
  assert.equal((await lea.api(pfad)).abo,true)
  await kim.api(pfad+'/replies',{fassung:2,inhalt:'Danke @Lea',antwortAuf:1})
  await kim.api(pfad+'/vote',{fassung:3,nummer:1,stimme:1},'PUT')
  await lea.api(pfad+'/vote',{fassung:4,nummer:0,stimme:-1},'PUT')
  for (const wunsch of [{art:'gemerkt',aktiv:true},{art:'abos',aktiv:false},{art:'gelesen',anzahl:2}]) {
    assert.equal((await lea.api(pfad+'/preferences',wunsch,'PUT')).fassung,5)
  }
  const f=await lea.api(pfad)
  assert.equal(f.gemerkt,true)
  assert.equal(f.abo,false)
  assert.equal(f.gelesen,2)
  assert.equal(f.stimme,-1)
  assert.equal(f.beitraege.length,2)
  assert.equal(f.beitraege[0].punkte,1)
  assert.equal(f.beitraege[0].stimme,0)
  assert.equal(f.beitraege[1].antwortAuf,1)
  assert.equal((await kim.api(pfad)).beitraege[0].stimme,1)
  assert.equal((await lea.api('discussions?gemerkt=1')).eintraege.length,1)
  assert.equal((await kim.api('discussions?gemerkt=1')).eintraege.length,0)
  assert.doesNotMatch(JSON.stringify(f),/ablehnung|zustimmung/)
  const alt=(await kim.web()).daten.fragen[0]
  const wert={...alt,verlauf:[{person:kim.name,zeit:Date.now(),abgeschlossen:true}]}
  assert.equal((await kim.b('/api/stand',{aenderungen:[{bereich:'fragen',fassung:5,wert}],bilder:[]},kim.id)).status,200)
  assert.equal((await lea.api('discussions?abgeschlossen=1')).eintraege[0].id,id)
  assert.deepEqual((await lea.api('discussions?abgeschlossen=0')).eintraege,[])
  assert.deepEqual((await lea.api('home')).abstimmungen,[])
  assert.equal((await lea.roh(pfad+'/replies',{fassung:6,inhalt:'Noch da?'})).status,403)
  assert.equal((await lea.api('polls/'+id)).beendet,true)
  const offen=await kim.api('discussions',{titel:'Wer hilft?',inhalt:'Aufbau',umfrage:{...umfrage,ohneNamen:false}})
  await lea.api('polls/'+offen.id,{auswahl:[1],vorher:[]},'PUT')
  assert.deepEqual((await kim.api('polls/'+offen.id)).ergebnis,[{anzahl:0,personen:[]},{anzahl:1,personen:['Lea']}])
})

test('Privater Chat, Gruppenlesestand, Anhänge und Suchauszüge sind auf den Empfängerkreis begrenzt',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim'),lea=await u.person('Lea'),noa=await u.person('Noa')
  const bild={id:'1234567812345678',format:'image/png',inhalt:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC'}
  const befehl={an:['Lea'],inhalt:'Der **Kö**nig reist ![Foto](bild:'+bild.id+')',bilder:[bild]}
  const key=randomUUID(),senden=()=>kim.api('messages',befehl,'POST',key)
  const [a,b]=await Promise.all([senden(),senden()])
  assert.deepEqual(a,b)
  assert.equal(u.dateien.size,1)
  assert.equal((await lea.api('home')).ungelesen,1)
  assert.equal((await kim.api('home')).ungelesen,0)
  assert.equal((await lea.api('messages')).eintraege[0].gelesen,false)
  assert.deepEqual((await noa.api('messages')).eintraege,[])
  assert.equal((await lea.roh('media/'+bild.id)).headers.get('Content-Type'),'image/png')
  assert.equal((await noa.roh('media/'+bild.id)).status,404)
  assert.equal((await noa.roh('messages/'+a.id+'/read',{fassung:1},'PUT')).status,404)
  assert.equal((await kim.roh('messages/'+a.id+'/read',{fassung:1},'PUT')).status,403)
  const treffer=await lea.api('search?q=Koenig')
  assert.deepEqual(treffer.eintraege,[{id:a.id,art:'messages',titel:'Kim',inhalt:'Der König reist'}])
  assert.deepEqual((await noa.api('search?q=Koenig')).eintraege,[])
  await lea.api('messages/'+a.id+'/read',{fassung:1},'PUT')
  assert.equal((await lea.api('home')).ungelesen,0)
  const gruppe=await kim.api('messages',{an:['Lea','Noa'],inhalt:'Hallo zusammen'})
  assert.equal((await lea.api('home')).ungelesen,1)
  assert.equal((await noa.api('home')).ungelesen,1)
  const erste=await lea.api('messages?limit=1')
  assert.equal(erste.eintraege[0].id,gruppe.id)
  assert.equal((await lea.api('messages?limit=1&cursor='+erste.cursor)).eintraege[0].id,a.id)
  assert.equal((await noa.roh('messages?limit=101')).status,400)
  await lea.api('messages/'+gruppe.id+'/read',{fassung:1},'PUT')
  assert.equal((await lea.api('home')).ungelesen,0)
  assert.equal((await noa.api('home')).ungelesen,1)
  assert.equal((await lea.roh('messages',{an:['Lea'],inhalt:'Test'})).status,403)
})

test('Terminvorschläge, Teilnahme, Kalender und Videoräume erlauben nur die vorgesehenen Konten',async t=>{
  const beenden=t.mock.method(RoomServiceClient.prototype,'deleteRoom',async()=>{})
  const u=await umgebung(t),kim=await u.person('Kim'),lea=await u.person('Lea'),noa=await u.person('Noa')
  const zeit=(Math.ceil(Date.now()/60000)+5)*60000,ort={art:'livekit'}
  const vorgang=randomUUID()
  const plan={vorgang,titel:'Austausch',zeiten:[zeit,zeit+3600000],dauer:30,gaeste:[lea.id],ort,fest:false}
  const anlage=await kim.api('events',plan)
  assert.equal(anlage.id,vorgang)
  assert.deepEqual(await kim.api('events',plan),anlage)
  for (const anders of [{titel:'Anderes Treffen'},{gaeste:[noa.id]},{dauer:45},{zeiten:[zeit]},{ort:{art:'adresse',wert:'Büro'}}]) {
    assert.equal((await kim.roh('events',{...plan,...anders})).status,409)
  }
  // Das bisherige Webprotokoll gibt bei wiederverwendeter Kennung weiter den vorhandenen Eintrag zurück.
  const browser=await kim.b('/api/termine',{...plan,titel:'Änderung im Web'},kim.id)
  assert.equal(browser.status,200)
  assert.equal((await browser.json()).titel,plan.titel)
  const weg='events/'+vorgang
  assert.deepEqual((await noa.api('events')).eintraege,[])
  assert.equal((await noa.roh(weg)).status,404)
  assert.equal((await noa.roh(weg+'/join',{})).status,404)
  assert.equal((await noa.roh(weg+'/calendar')).status,404)
  const vorschlag=await lea.api(weg,{aktion:'antwort',zeit,wahl:'ja',version:0,vorher:null},'PUT')
  assert.deepEqual(vorschlag.antworten[lea.id],['ja',null])
  assert.deepEqual(await kim.api('events',plan),vorschlag)
  const festlegen={aktion:'festlegen',version:vorschlag.version,zeit,ort}
  assert.equal((await lea.roh(weg,festlegen,'PUT')).status,403)
  const termin=await kim.api(weg,festlegen,'PUT')
  const antwort=await lea.api(weg,{aktion:'teilnahme',version:termin.version,folge:termin.folge,wahl:'ja',vorher:null},'PUT')
  assert.equal(antwort.teilnahmen[lea.id].wahl,'ja')
  assert.ok(antwort.teilnahmen[lea.id].zeit>0)
  assert.deepEqual((await lea.api('home')).termine,[antwort])
  assert.deepEqual((await noa.api('home')).termine,[])
  const kalender=await (await lea.roh(weg+'/calendar')).text()
  assert.match(kalender,/BEGIN:VEVENT/)
  assert.doesNotMatch(kalender,/@example.org/)
  const karte=await lea.api(weg+'/join',{})
  assert.equal(karte.url,'ws://127.0.0.1:7880')
  assert.ok(karte.token)
  assert.equal((await noa.roh(weg+'/join',{})).status,404)
  const absage={aktion:'absagen',version:antwort.version}
  assert.equal((await lea.roh(weg,absage,'PUT')).status,403)
  assert.equal((await kim.roh(weg,{...absage,version:0},'PUT')).status,409)
  assert.equal((await kim.api(weg,absage,'PUT')).abgesagt,true)
  assert.equal(beenden.mock.calls[0].arguments[0],'termin-'+vorgang+'-'+termin.folge)
  assert.equal((await lea.roh(weg+'/join',{})).status,403)
  assert.deepEqual((await lea.api('home')).termine,[])
  assert.equal((await kim.roh('events',plan)).status,409)
  const anruf=await kim.api('calls',{an:lea.id})
  assert.equal(anruf.status,'klingelt')
  const pfad='calls/'+anruf.id
  assert.equal((await lea.api('calls')).anruf.id,anruf.id)
  assert.equal((await noa.api('calls')).anruf,null)
  assert.equal((await noa.roh(pfad+'/join',{})).status,404)
  assert.ok((await kim.api(pfad+'/join',{})).token)
  assert.ok((await lea.api(pfad+'/join',{})).token)
  assert.equal((await kim.api(pfad)).status,'verbunden')
  assert.equal((await lea.api(pfad+'/end',{})).status,'beendet')
  assert.equal(beenden.mock.calls[1].arguments[0],'anruf-'+anruf.id)
  assert.equal((await kim.roh(pfad+'/join',{})).status,409)
})

test('Projekte und Releases aus dem Web, Teams, aktuelle Doku, Mitglieder, Mithelfen und Entscheidungen',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim',true),lea=await u.person('Lea')
  async function web(bereich,wert,fassung=0) {
    const r=await kim.b('/api/stand',{aenderungen:[{bereich,wert,fassung}],bilder:[]},kim.id)
    assert.equal(r.status,200,bereich)
  }
  const person=kim.name,zeit=Date.now()
  const team={id:randomUUID(),name:'Programm',mitglieder:[person]}
  const release={id:randomUUID(),version:'v1.0',titel:'Auftakt',ziel:'Dokumentation',status:'geplant',datum:''}
  const projekt={id:randomUUID(),titel:'Handbuch',ziel:'Orientierung',person,releases:[release]}
  const doku={id:randomUUID(),fassungen:['Entwurf','Neue Fassung'].map(titel=>({
    id:randomUUID(),zeit,person,titel,inhalt:'Planung für das Treffen'
  }))}
  await web('teams',team)
  await web('projekte',projekt)
  await web('dokumente',doku)
  assert.deepEqual((await lea.api('teams')).eintraege,[team])
  assert.deepEqual((await lea.api('projects')).eintraege,[projekt])
  const artikel=(await lea.api('documents')).eintraege[0]
  assert.equal(artikel.id,doku.id)
  assert.equal(artikel.titel,'Neue Fassung')
  assert.deepEqual((await lea.api('search?q=Entwurf')).eintraege,[])
  const mitglieder=(await lea.api('members')).eintraege
  assert.deepEqual(Object.keys(mitglieder[0]).sort(),['beitrag','id','name','online','ort'])
  assert.deepEqual(mitglieder.map(k=>k.name),['Kim','Lea'])
  assert.ok(mitglieder.find(k=>k.id===lea.id).online)
  const profil=altesFoto=>kim.b('/api/profil',registrierung({ort:null,altesFoto}),kim.id)
  assert.equal((await profil('')).status,200)
  const {foto}=(await lea.api('members')).eintraege[0]
  assert.match(foto,/^[a-f0-9]{16}$/)
  assert.equal((await lea.roh('media/'+foto)).headers.get('content-type'),'image/jpeg')
  assert.equal((await profil(foto)).status,200)
  assert.equal((await lea.roh('media/'+foto)).status,404)
  const task={titel:'Handbuch übersetzen',person:lea.name,projekt:projekt.id,release:release.id}
  const {id}=await lea.api('tasks',task)
  assert.equal((await lea.roh('tasks',{...task,release:randomUUID()})).status,400)
  const alt=(await kim.web()).daten.aufgaben[0]
  const hilfe={zeit,aufwand:'1 h',kontakt:person,faehigkeiten:'Sprache',einstieg:true}
  await web('aufgaben',{...alt,hilfe},1)
  assert.equal((await lea.api('tasks?hilfe=1')).eintraege[0].hilfe.kontakt,person)
  assert.equal((await lea.api('tasks?mine=1&hilfe=1')).eintraege[0].id,id)
  let fassung=2
  for (const status of ['arbeit','fertig','abgelehnt']) {
    await lea.api('tasks/'+id+'/status',{fassung:fassung++,status},'PUT')
    for (const filter of ['mine','hilfe']) {
      const {eintraege}=await lea.api('tasks?'+filter+'=1')
      assert.equal(eintraege.length,status==='arbeit'?1:0)
    }
    assert.equal((await lea.api('tasks/'+id)).status,status)
  }
  const nummer='MIT-'+String(alt.nummer).padStart(2,'0')
  assert.equal((await kim.api('search?q='+nummer)).eintraege[0].id,id)
  const frage=await lea.api('discussions',{titel:'Was steht an?',inhalt:'Programm'})
  const f=(await kim.web()).daten.fragen[0]
  await web('fragen',{...f,verlauf:[{person,zeit,ergebnis:'Erste Lesung',grund:'Zur Vorbereitung'}]},1)
  const entscheidung=(await lea.api('decisions')).eintraege[0]
  assert.equal(entscheidung.id,frage.id)
  assert.equal(entscheidung.titel,'Erste Lesung')
  assert.equal(entscheidung.inhalt,'Zur Vorbereitung')
  const hinweis=(await lea.api('home')).hinweise.find(h=>h.ziel==='entscheidung/'+frage.id)
  assert.equal(hinweis.titel,'Erste Lesung')
  assert.equal(hinweis.neueAntworten,undefined)
})

test('Anhänge müssen die Dateiprüfung bestehen. Gelöschte Kommentare verschwinden aus den Treffern',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim')
  const md={id:'a123456789012345',format:'text/markdown',inhalt:Buffer.from('Beispiel').toString('base64')}
  const {id}=await kim.api('tasks',{titel:'Bericht'})
  const ziel='tasks/'+id+'/comments'
  const inhalt='Unveröffentlichter Kommentar ![Ablaufplan.md](md:'+md.id+')'
  const key=randomUUID(),senden=()=>kim.roh(ziel,{fassung:1,inhalt,bilder:[md]},'POST',key)
  u.speicher.pruefen=async()=>'THREATS_FOUND'
  const abgelehnt=await senden()
  assert.equal(abgelehnt.status,422)
  assert.equal((await abgelehnt.json()).code,'INVALID_INPUT')
  u.speicher.pruefen=async()=>'UNAVAILABLE'
  const gestoert=await senden()
  assert.equal(gestoert.status,503)
  assert.equal((await gestoert.json()).code,'UNAVAILABLE')
  assert.equal(u.dateien.size,0)
  u.speicher.pruefen=async()=>'NO_THREATS_FOUND'
  assert.equal((await senden()).status,200)
  assert.equal(u.dateien.size,1)
  assert.equal((await kim.roh('media/'+md.id)).status,200)
  const suche='search?q=Unveroeffentlichter'
  assert.equal((await kim.api(suche)).eintraege[0].id,id)
  assert.match((await kim.api('search?q=Ablaufplan')).eintraege[0].inhalt,/Ablaufplan.md/)
  const wert=(await kim.web()).daten.aufgaben[0]
  const kommentar=wert.kommentare[0]
  wert.kommentare=[{...kommentar,inhalt:'Dieser Kommentar wurde gelöscht.',geloescht:true}]
  assert.equal((await kim.b('/api/stand',{aenderungen:[{bereich:'aufgaben',wert,fassung:2}],bilder:[]},kim.id)).status,200)
  assert.deepEqual((await kim.api(suche)).eintraege,[])
  assert.equal((await kim.roh('media/'+md.id)).status,404)
  assert.equal((await kim.api('tasks/'+id)).kommentare[0].geloescht,true)
})

test('Im Web gemeldete Kommentare bleiben auch auf dem iPhone in Aufgabe, Suche und Anhängen verborgen',async t=>{
  const u=await umgebung(t),lea=await u.person('Lea'),kim=await u.person('Kim',true)
  const md={id:'a123456789012345',format:'text/markdown',inhalt:Buffer.from('Beispiel').toString('base64')}
  const {id}=await lea.api('tasks',{titel:'Treffen'})
  const pfad='tasks/'+id,suche='search?q=Schutzprobe'
  await lea.api(pfad+'/comments',{fassung:1,inhalt:'Schutzprobe ![Entwurf.md](md:'+md.id+')',bilder:[md]})
  assert.equal((await kim.api(suche)).eintraege[0].id,id)
  assert.equal((await kim.roh('media/'+md.id)).status,200)
  const meldung=await kim.b('/api/meldungen',{aktion:'melden',bereich:'aufgaben',eintrag:id,nr:1,
    fassung:2,grund:'Bitte diesen Text prüfen',bestaetigt:true},kim.id)
  assert.equal(meldung.status,200)
  assert.equal((await meldung.json()).verdeckt,true)
  for (const konto of [lea,kim]) {
    assert.doesNotMatch(JSON.stringify(await konto.api(pfad)),/Schutzprobe|Entwurf\.md|a123456789012345|Bitte diesen/)
    assert.deepEqual((await konto.api(suche)).eintraege,[])
    assert.equal((await konto.roh('media/'+md.id)).status,404)
  }
})

test('Umfragen in Aufgaben, Kommentaren, Antworten und Nachrichten behalten ihre eigene Sichtbarkeit und Nummer',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim'),lea=await u.person('Lea'),noa=await u.person('Noa')
  const umfrage={titel:'Welcher Tag?',optionen:['Montag','Freitag'],mehrfach:false,ohneNamen:true,frist:null}
  const auswahl={auswahl:[1],vorher:[]}
  const inhalt='Bitte auswählen'
  const {id}=await kim.api('tasks',{titel:'Gemeinsames Treffen',umfrage})
  const weg='tasks/'+id
  assert.deepEqual((await lea.api(weg)).umfrage,umfrage)
  const frage='polls/'+id+'?bereich=aufgaben'
  assert.equal((await lea.api(frage+'&nr=0',auswahl,'PUT')).teilnahmen,1)
  await kim.api(weg+'/comments',{fassung:1,inhalt,umfrage})
  assert.deepEqual((await lea.api(weg)).kommentare[0].umfrage,umfrage)
  assert.deepEqual((await lea.api(frage+'&nr=1')).eigene,[])
  const zweiteWahl=await lea.api(frage+'&nr=1',{auswahl:[0],vorher:[]},'PUT')
  assert.deepEqual(zweiteWahl.eigene,[0])
  assert.deepEqual((await lea.api(frage)).eigene,[1])
  assert.equal((await lea.roh(frage+'&nr=2')).status,404)
  assert.equal((await lea.roh(frage+'&nr=1&nr=0')).status,400)
  assert.equal((await lea.roh(frage+'&nr=-1')).status,400)
  assert.equal((await lea.roh('polls/'+id+'?bereich=dokumente')).status,400)
  assert.equal((await kim.roh(weg,{fassung:2,umfrage:{...umfrage,titel:'Neu'}},'PUT')).status,403)
  const nachtrag=await kim.api('tasks',{titel:'Planung'})
  await kim.api('tasks/'+nachtrag.id,{fassung:1,umfrage},'PUT')
  assert.deepEqual((await kim.api('tasks/'+nachtrag.id)).umfrage,umfrage)
  const wert=(await kim.web()).daten.aufgaben.find(a=>a.id===id)
  const {person,zeit}=wert.kommentare[0]
  wert.kommentare=[{person,zeit,inhalt:'Dieser Kommentar wurde gelöscht.',geloescht:true}]
  assert.equal((await kim.b('/api/stand',{aenderungen:[{bereich:'aufgaben',wert,fassung:2}],bilder:[]},kim.id)).status,200)
  assert.equal((await lea.api(weg)).kommentare[0].umfrage,undefined)
  assert.equal((await lea.roh(frage+'&nr=1')).status,404)

  const diskussion=await lea.api('discussions',{titel:'Termin',inhalt})
  const thema='discussions/'+diskussion.id
  await kim.api(thema+'/replies',{fassung:1,inhalt,umfrage})
  assert.deepEqual((await lea.api(thema)).beitraege[0].umfrage,umfrage)
  assert.equal((await lea.roh('polls/'+diskussion.id)).status,404)
  assert.equal((await lea.api('polls/'+diskussion.id+'?bereich=fragen&nr=1',auswahl,'PUT')).teilnahmen,1)

  const m=await kim.api('messages',{an:[lea.name],inhalt,umfrage})
  const chat='polls/'+m.id+'?bereich=nachrichten&nr=0'
  assert.deepEqual((await lea.api('messages')).eintraege[0].umfrage,umfrage)
  assert.deepEqual((await lea.api(chat,auswahl,'PUT')).eigene,[1])
  assert.equal((await kim.api(chat)).teilnahmen,1)
  assert.equal((await noa.roh(chat)).status,404)
  assert.equal((await noa.roh(chat,auswahl,'PUT')).status,404)
  assert.equal((await lea.roh('polls/'+m.id+'?bereich=nachrichten&nr=1')).status,400)
  assert.equal((await lea.roh('messages',{an:[noa.name],inhalt,umfrage:{...umfrage,titel:''}})).status,400)
  assert.equal((await lea.api('messages/'+m.id+'/read',{fassung:1},'PUT')).fassung,2)
  assert.equal((await kim.api(chat)).teilnahmen,1)
  assert.deepEqual((await noa.api('polls')).eintraege,[])
})

test('Ältere Push-Ziele bleiben trotz neuer Nachrichten ausschließlich für den Empfänger abrufbar',async t=>{
  const u=await umgebung(t),kim=await u.person('Kim'),lea=await u.person('Lea')
  const {id}=await kim.api('messages',{an:[lea.name],inhalt:'Ankunft'})
  const ziel='nachrichten?nachricht='+id
  const {rows:[ausgang]}=await u.pool.query('SELECT id::text FROM mitte.hinweis WHERE konto=$1 AND ziel=$2',[lea.id,ziel])
  for (let n=0;n<6;n++) await kim.api('messages',{an:[lea.name],inhalt:'Folge '+n})
  const pfad='me?start=1&hinweis='+ausgang.id
  const {start}=await lea.api(pfad)
  assert.ok(!start.direkte.some(h=>h.ziel===ziel))
  assert.deepEqual(start.pushHinweis,{id:ausgang.id,art:'direkt',ziel})
  assert.equal((await kim.api(pfad)).start.pushHinweis,undefined)
  assert.equal((await lea.roh('me?start=1&hinweis=9223372036854775808')).status,400)
})
