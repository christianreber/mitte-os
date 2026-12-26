import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {registrierung} from './profil.mjs'
import {lokalerDienst} from '../apps/api/dienst.mjs'
import {konferenzZugang,einlass} from '../apps/api/konferenz.mjs'
import {neuerTermin,terminAendern,kalender} from '../apps/api/termine.mjs'
import {umfragePruefen} from '../apps/api/umfragen.mjs'
import {umfrageVerweis} from '../apps/mcp/darstellung.mjs'

const ich={id:1,name:'Kim Beispiel',verwaltung:true}
const leute=[ich.name,'Max Beispiel','Lea Beispiel'].map((name,i)=>({name,konto:i+1,status:'aktiv'}))
const zeit=Math.ceil(Date.now()/60000)*60000+300000
const ort={art:'livekit'}
const plan={titel:'Offene Runde',zeiten:[zeit,zeit+3600000],dauer:45,gaeste:[2],ort}
const anlegen=(werte={},daten)=>neuerTermin({...plan,...werte},ich,daten,leute)
const festlegen={aktion:'festlegen',version:0,zeit,ort}

test('Zentrale Meinungsbilder erfordern eine Frist und eine Diskussion. KI-Apps können die Kennzeichnung lesen',()=>{
  const umfrage={optionen:['Ja','Nein'],zentral:true,mehrfach:false,ohneNamen:false,frist:zeit}
  const frage={titel:'Ein Treffen?',person:ich.name,umfrage}
  umfragePruefen(frage,null,ich)
  assert.equal(umfrageVerweis('diskussionen','a',frage).umfrage.zentral,true)
  assert.throws(()=>umfragePruefen({...frage,umfrage:{...umfrage,frist:null}},null,ich),{status:400})
  assert.throws(()=>umfragePruefen({...frage},null,{...ich,freigabe:true,rechte:['mitte.schreiben','mitte.umfragen']}),{status:403})
  assert.throws(()=>umfragePruefen({...frage,umfrage:{...umfrage,titel:'Test'}},null,ich,'nachrichten'),{status:400})
})

test('Terminvorschläge, Orte und Einladungen werden serverseitig geprüft',()=>{
  for (const werte of [{zeiten:[zeit,zeit]},{zeiten:[60000]},{gaeste:[1]},{gaeste:[9]},{gaeste:[2,2]},
    {ort:{art:'link',wert:'kein Link'}},{ort:{art:'link',wert:'http://example.org'}},{ort:{art:'link',wert:'https://kim@example.org'}},{titel:'A\r\nB'}]) {
    assert.throws(()=>anlegen(werte),{status:400})
  }
  assert.throws(()=>neuerTermin({...plan,gaeste:[2,3],alle:true},{...ich,verwaltung:false},null,leute),{status:403})
  assert.throws(()=>neuerTermin({...plan,gaeste:[2,3]},{...ich,verwaltung:false},null,leute),{status:403})
  const quelle={art:'chat',id:'a'}
  const daten={nachrichten:[{id:'a',von:ich.name,an:leute[1].name}]}
  assert.deepEqual(anlegen({quelle},daten).kreis,[1,2])
  assert.throws(()=>anlegen({quelle,gaeste:[3]},daten),{status:403})
  assert.throws(()=>anlegen({quelle},{nachrichten:[]}),{status:404})
})

test('Ein fester Termin ist sofort bestätigt, ein einzelner Vorschlag bleibt offen',()=>{
  const quelle={art:'wissen',id:'artikel'}
  const daten={dokumente:[{id:quelle.id}]}
  const einzeln={zeiten:[zeit],quelle}
  const t=anlegen({...einzeln,fest:true},daten)
  assert.equal(t.zeit,zeit)
  assert.equal(anlegen(einzeln,daten).zeit,undefined)
  assert.equal(t.folge,0)
  assert.match(kalender(t,'https://example.org','test@example.org'),/STATUS:CONFIRMED/)
  assert.throws(()=>anlegen({fest:true}),{status:400})
  assert.throws(()=>anlegen({...einzeln,fest:true},{}),{status:404})
  assert.throws(()=>terminAendern(t,{aktion:'antwort',version:0,werte:['ja']},2),{status:409})
  assert.equal(terminAendern(t,{...festlegen,zeit:zeit+60000},1).folge,1)
})

test('Gleichzeitige Antworten bleiben erhalten. Nur die einladende Person darf den aktuellen Stand bestätigen',()=>{
  const t=anlegen()
  const b={aktion:'antwort',version:0,werte:['ja','nein'],vorher:null}
  const a=terminAendern(t,b,1)
  const c=terminAendern(a,{...b,werte:['nein','ja']},2)
  assert.deepEqual(c.antworten,{1:['ja','nein'],2:['nein','ja']})
  assert.equal(c.zeit,undefined)
  assert.throws(()=>terminAendern(c,b,2),{status:409})
  assert.throws(()=>terminAendern(c,festlegen,1),{status:409})
  assert.throws(()=>terminAendern(c,{...festlegen,version:2},2),{status:403})
  assert.throws(()=>terminAendern(c,{...festlegen,version:2,zeit:zeit+60000},1),{status:400})
  const fest=terminAendern(c,{...festlegen,version:2},1)
  assert.throws(()=>terminAendern(fest,{...b,version:3},2),{status:409})
  assert.throws(()=>terminAendern(fest,{aktion:'absagen',version:3},3),{status:404})
})

test('Einladungen behalten die Kennung bei Änderung und Absage. Der Link enthält keinen Zugangsschlüssel',()=>{
  const t=terminAendern(anlegen({titel:'Änderung, '+'ü'.repeat(80)}),festlegen,1)
  const a=terminAendern(t,{...festlegen,zeit:zeit+60000,version:1},1)
  const b=terminAendern(a,{aktion:'absagen',version:2},1)
  for (const [folge,termin] of [t,a,b].entries()) {
    const ics=kalender(termin,'http://127.0.0.1:4319','kim@example.org')
    assert.ok(ics.split('\r\n').every(z=>Buffer.byteLength(z)<=75))
    const inhalt=ics.replaceAll('\r\n ','')
    assert.ok(inhalt.includes('UID:'+t.id+'@mitte.de'))
    assert.ok(inhalt.includes('SEQUENCE:'+folge))
    assert.ok(inhalt.includes(b===termin?'METHOD:CANCEL':'METHOD:REQUEST'))
    assert.equal(inhalt.includes('/os/konferenz/'+t.id),termin!==b)
    assert.doesNotMatch(inhalt,/token|secret|livekit\.cloud/i)
  }
  assert.throws(()=>terminAendern(b,{...festlegen,version:3},1),{status:409})
})

test('Der LiveKit-Zugang gilt nur für die Person, den Raum und eine kurze Beitrittsfrist',async()=>{
  const umgebung={LIVEKIT_API_KEY:'test',LIVEKIT_API_SECRET:randomUUID(),LIVEKIT_URL:'wss://mitte-test.livekit.cloud'}
  const zugang=konferenzZugang(umgebung)
  assert.equal(konferenzZugang({...umgebung,LIVEKIT_URL:'ws://example.org'}),undefined)
  const t=anlegen()
  const fest=terminAendern(t,festlegen,1)
  for (const [termin,person,jetzt] of [[t,ich],[fest,{id:3}],[fest,ich,zeit-16*60000],[fest,ich,zeit+60*60000],[{...fest,abgesagt:true},ich]]) {
    await assert.rejects(einlass(termin,person,zugang,jetzt),{status:403})
  }
  const karte=await einlass(fest,ich,zugang)
  const daten=JSON.parse(Buffer.from(karte.token.split('.')[1],'base64url'))
  assert.equal(daten.video.room,'termin-'+t.id+'-0')
  assert.equal(daten.video.roomJoin,true)
  assert.ok(!daten.video.roomAdmin)
  assert.equal(daten.sub,'mitglied-1')
  assert.ok(daten.exp*1000<=Date.now()+120000)
})

test('Lokale Einladungen sind privat, doppelte Eingaben erzeugen keinen zweiten Termin',async t=>{
  const dienst=lokalerDienst(':memory:')
  dienst.listen(0,'127.0.0.1')
  await once(dienst,'listening')
  t.after(()=>new Promise(r=>dienst.close(r)))
  const origin='http://127.0.0.1:'+dienst.address().port
  const nutzer=[]
  for (const p of leute) {
    const r=await fetch(origin+'/registrieren',{method:'POST',redirect:'manual',headers:{origin},
      body:registrierung({name:p.name,mail:'test'+p.konto+'@example.org',passwort:randomUUID()})})
    assert.equal(r.status,303)
    const cookie=r.headers.get('set-cookie').split(';')[0]
    nutzer.push((ziel,method='GET',eingabe)=>fetch(origin+ziel,{method,headers:{cookie,origin,
      'X-Mitte-Profil':String(p.konto),'Content-Type':'application/json'},body:JSON.stringify(eingabe)}))
  }
  const [a,b,c]=nutzer
  const befehl={...plan,vorgang:randomUUID()}
  const url='/api/termine'
  const erstellt=await (await a(url,'POST',befehl)).json()
  const pfad=url+'/'+erstellt.id
  assert.equal((await (await a(url,'POST',befehl)).json()).id,erstellt.id)
  assert.equal((await (await b(url)).json()).length,1)
  assert.deepEqual(await (await c(url)).json(),[])
  assert.equal((await b(pfad,'PUT',festlegen)).status,403)
  assert.equal((await a(pfad,'PUT',festlegen)).status,200)
  assert.equal((await b(pfad+'/kalender.ics')).status,200)
  const mail=await b(pfad+'/vorschau')
  assert.match(await mail.text(),/Zum Videoanruf/)
  assert.match(mail.headers.get('content-security-policy'),/script-src 'none'/)
  assert.equal((await c(pfad+'/vorschau')).status,404)
  assert.equal((await c(pfad+'/kalender.ics')).status,404)
  assert.equal((await c(pfad+'/einlass','POST')).status,404)
  assert.equal((await c('/os/konferenz/'+erstellt.id)).status,404)
  assert.match((await b('/os/konferenz/'+erstellt.id)).headers.get('permissions-policy'),/camera=\(self\)/)
  assert.match((await b('/os/termine')).headers.get('permissions-policy'),/camera=\(\)/)
  assert.ok(!(await (await b('/api/stand')).text()).includes(erstellt.id))
})
