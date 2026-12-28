import { registrierung } from './profil.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { lokalerDienst } from '../apps/api/dienst.mjs'
import { arbeitsbereich } from './arbeitsbereich.mjs'
import { geraet } from '../apps/api/sitzung.mjs'

test('Nur grobe Angaben zum Gerät bleiben erhalten',()=>{
  assert.equal(geraet('Mozilla/5.0 (iPhone) Version/20.0 Safari/604.1'),'Safari auf iPhone')
  assert.equal(geraet('Mozilla/5.0 (Macintosh) Chrome/133.0 Safari/537.36 Edg/137.0'),'Edge auf macOS')
  assert.equal(geraet('<Text>'),'Unbekanntes Gerät')
})

test('Auch lokal lässt sich nur eine andere eigene Sitzung beenden',async t=>{
  const {cookie,konto,ort,senden,holen}=await starten(t)
  const r=await senden('/anmelden',konto)
  const zweiter=r.headers.get('set-cookie').split(';')[0]
  const [hier,dort]=await (await holen('/api/sitzungen')).json()
  const abmelden=s=>fetch(ort+'/api/sitzungen/'+s.nummer+'/beenden',{method:'PUT',headers:{cookie,origin:ort,'X-Mitte-Profil':'1'}})
  assert.equal((await abmelden(hier)).status,404)
  assert.equal((await abmelden(dort)).status,204)
  assert.equal((await fetch(ort+'/api/stand',{headers:{cookie:zweiter}})).status,401)
  assert.equal((await holen('/api/stand')).status,200)
})

async function starten(t,datei=':memory:',neuesKonto=true,passwort=randomUUID()) {
  const dienst=lokalerDienst(datei,process.env.MITTE_WEBSITE)
  dienst.listen(0,'127.0.0.1')
  await once(dienst,'listening')
  const ort='http://127.0.0.1:'+dienst.address().port
  const beenden=()=>new Promise(resolve=>dienst.close(resolve))
  t.after(()=>dienst.listening && beenden())
  const konto={mail:'kim@example.invalid',name:'Kim Beispiel',passwort}
  const senden=(ziel,felder,cookie='',origin=ort)=>fetch(ort+ziel,{
    method:'POST',headers:{origin,cookie},body:ziel==='/registrieren'?registrierung(felder):new URLSearchParams(felder),redirect:'manual'
  })
  const anmeldung=await senden(neuesKonto?'/registrieren':'/anmelden',konto)
  assert.equal(anmeldung.status,303)
  const cookie=anmeldung.headers.get('set-cookie').split(';')[0]
  const holen=pfad=>fetch(ort+pfad,{headers:{cookie}})
  const lesen=async()=>{
    const {version,daten}=await (await holen('/api/stand')).json()
    return {version,daten}
  }
  const schreiben=(daten,version=0,bilder=[],origin=ort)=>fetch(ort+'/api/stand',{
    method:'PUT',headers:{origin,cookie,'X-Mitte-Profil':'1','Content-Type':'application/json'},body:JSON.stringify({daten,version,bilder})
  })
  return {ort,lesen,schreiben,beenden,holen,senden,cookie,konto,anmeldung}
}

test('Auch lokal brauchen laufende Aufgaben eine verantwortliche Person',async t=>{
  const {schreiben,lesen}=await starten(t)
  const {daten}=arbeitsbereich()
  const a=daten.aufgaben[1]
  a.status='arbeit'
  for (const person of ['',null,'Anna Beispiel','Unbekannt']) {
    a.person=person
    assert.equal((await schreiben(daten)).status,400)
  }
  a.person='Kim Beispiel'
  assert.equal((await schreiben(daten)).status,200)
  a.person=''
  assert.equal((await schreiben(daten,1)).status,400)
  assert.equal((await lesen()).daten.aufgaben[1].person,'Kim Beispiel')
})

function testMitDatei(name,pruefen) {
  test(name,async t=>{
    const ordner=await mkdtemp(join(tmpdir(),'mitte-test-'))
    try {
      await pruefen(t,join(ordner,'test.sqlite'))
    } finally {
      // Die Abschlussfunktionen laufen in der Reihenfolge ihrer Anmeldung.
      // Erst alle Dienste mit SQLite schließen, dann den Ordner entfernen.
      t.after(()=>rm(ordner,{recursive:true,force:true}))
    }
  })
}

testMitDatei('Aufgabe, Kommentar und Bild überstehen einen Neustart',async (t,datei)=>{
  const erster=await starten(t,datei)
  assert.deepEqual(await erster.lesen(),{version:0,daten:null})
  const {daten}=arbeitsbereich()
  const {mitglieder}=await (await erster.holen('/api/stand')).json()
  Object.assign(daten.konten.find(k=>k.konto===1),mitglieder[0])
  const bild={id:'123456789abced01',format:'image/png',inhalt:'iVBORw0KGgo='}
  daten.aufgaben[0].kommentare.push({inhalt:'![Beispiel](bild:'+bild.id+')'})
  assert.equal((await erster.schreiben(daten,0,[bild])).status,200)
  await erster.beenden()
  const zweiter=await starten(t,datei,false,erster.konto.passwort)
  assert.deepEqual(await zweiter.lesen(),{version:1,daten})
  assert.equal((await zweiter.holen('/api/stand?seit=1')).status,204)
  const antwort=await zweiter.holen('/api/bilder/'+bild.id)
  assert.equal(antwort.headers.get('content-type'),bild.format)
  assert.equal(Buffer.from(await antwort.arrayBuffer()).toString('base64'),bild.inhalt)
})

test('Auch lokale Artikel ohne Kommentarliste können kommentiert werden',async t=>{
  const {schreiben,lesen}=await starten(t)
  const {daten}=arbeitsbereich()
  const artikel=daten.dokumente[0]
  assert.equal((await schreiben(daten)).status,200)
  artikel.kommentare=[{person:'Kim Beispiel',zeit:Date.now(),inhalt:'Hinweis zur Anleitung'}]
  assert.equal((await schreiben(daten,1)).status,200)
  assert.deepEqual((await lesen()).daten.dokumente[0],artikel)
})

test('Lokal ändert jede Person nur ihre eigene Zustimmung zu Ausgangsbeitrag und Antworten',async t=>{
  const {schreiben,lesen}=await starten(t)
  const {daten}=arbeitsbereich()
  const antwort={person:'Kai',inhalt:'Hinweis',zeit:1,anzahl:0,zustimmung:[]}
  const f={id:randomUUID(),titel:'Frage',grund:'',projekt:'',person:'Kai',zeit:1,entwurf:'',verlauf:[],beitraege:[antwort]}
  daten.fragen.push(f)
  assert.equal((await schreiben(daten)).status,200)
  for (const [eintrag,zustimmung,status] of [
    [f,['Kai'],403],[antwort,['Kai'],403],[f,['Kim Beispiel','Kim Beispiel'],403],[f,'Kim Beispiel',400]
  ]) {
    const bisher=eintrag.zustimmung
    eintrag.zustimmung=zustimmung
    assert.equal((await schreiben(daten,1)).status,status)
    eintrag.zustimmung=bisher
  }
  f.zustimmung=['Kim Beispiel']
  antwort.zustimmung=['Kim Beispiel']
  assert.equal((await schreiben(daten,1)).status,200)
  // Ein veralteter Stand bleibt ein Konflikt.
  assert.equal((await schreiben(daten,1)).status,409)
  // Eine ältere Oberfläche sendet die Zustimmung zum Ausgangsbeitrag nicht mit.
  delete f.zustimmung
  assert.equal((await schreiben(daten,2)).status,200)
  f.zustimmung=['Kim Beispiel']
  assert.deepEqual((await lesen()).daten.fragen.at(-1),f)
  f.verlauf.push({zeit:2,person:'Kim Beispiel',abgeschlossen:true})
  assert.equal((await schreiben(daten,3)).status,200)
  f.zustimmung=[]
  assert.equal((await schreiben(daten,4)).status,403)
  // Wieder öffnen und die Zustimmung ändern kann gemeinsam ankommen.
  f.verlauf.push({zeit:3,person:'Kim Beispiel',abgeschlossen:false})
  assert.equal((await schreiben(daten,4)).status,200)
})

test('Lokal stimmt jede Person nur für sich dagegen und nie zugleich dafür',async t=>{
  const {schreiben,lesen}=await starten(t)
  const {daten}=arbeitsbereich()
  const antwort={person:'Kai',inhalt:'Hinweis',zeit:1,anzahl:0,zustimmung:[]}
  const f={id:randomUUID(),titel:'Frage',grund:'',projekt:'',person:'Kai',zeit:1,entwurf:'',verlauf:[],beitraege:[antwort]}
  daten.fragen.push(f)
  assert.equal((await schreiben(daten)).status,200)
  for (const [eintrag,ablehnung,status] of [
    [f,['Kai'],403],[antwort,['Kai'],403],[antwort,['Kim Beispiel','Kim Beispiel'],403],[antwort,'Kim Beispiel',400]
  ]) {
    eintrag.ablehnung=ablehnung
    assert.equal((await schreiben(daten,1)).status,status)
    delete eintrag.ablehnung
  }
  f.ablehnung=['Kim Beispiel']
  antwort.ablehnung=['Kim Beispiel']
  antwort.zustimmung=['Kim Beispiel']
  assert.equal((await schreiben(daten,1)).status,403)
  antwort.zustimmung=[]
  assert.equal((await schreiben(daten,1)).status,200)
  // Der Wechsel der Richtung kommt in einer Speicherung an.
  Object.assign(antwort,{zustimmung:['Kim Beispiel'],ablehnung:[]})
  assert.equal((await schreiben(daten,2)).status,200)
  // Eine ältere Oberfläche sendet die Stimmen dagegen nicht mit und bearbeitet trotzdem weiter.
  delete f.ablehnung
  delete antwort.ablehnung
  assert.equal((await schreiben(daten,3)).status,200)
  const gespeichert=(await lesen()).daten.fragen.at(-1)
  assert.deepEqual(gespeichert.ablehnung,['Kim Beispiel'])
  assert.deepEqual(gespeichert.beitraege[0],{...antwort,ablehnung:[]})
  f.ablehnung=['Kim Beispiel']
  antwort.ablehnung=[]
  f.verlauf.push({zeit:2,person:'Kim Beispiel',abgeschlossen:true})
  assert.equal((await schreiben(daten,4)).status,200)
  f.ablehnung=[]
  assert.equal((await schreiben(daten,5)).status,403)
})

test('Auch lokal kann ein Projekt ohne Zuordnung geplant und später gestartet werden',async t=>{
  const {schreiben,lesen}=await starten(t)
  const {daten}=arbeitsbereich()
  const p={id:randomUUID(),titel:'Neues Vorhaben',ziel:'',phase:4,team:'',person:''}
  daten.projekte.push(p)
  assert.equal((await schreiben(daten)).status,200)
  p.phase=0
  assert.equal((await schreiben(daten,1)).status,400)
  p.person='Kim Beispiel'
  assert.equal((await schreiben(daten,1)).status,400)
  p.team=daten.teams[0].id
  assert.equal((await schreiben(daten,1)).status,200)
  assert.deepEqual((await lesen()).daten.projekte.at(-1),p)
})

test('Zwei Änderungen derselben Fassung überschreiben sich nicht',async t=>{
  const {schreiben,lesen}=await starten(t)
  const {daten}=arbeitsbereich()
  const antworten=await Promise.all([schreiben(daten),schreiben({...daten,aufgaben:[]})])
  assert.deepEqual(antworten.map(a=>a.status).sort(),[200,409])
  const stand=await lesen()
  assert.equal(stand.version,1)
  assert.equal(stand.daten.aufgaben.length,antworten[0].ok?daten.aufgaben.length:0)
  assert.equal((await schreiben(stand.daten,1)).status,200)
})

test('Fremde Seiten und ungültige Daten ändern den Arbeitsbereich nicht',async t=>{
  const {holen,schreiben,lesen}=await starten(t)
  const {daten}=arbeitsbereich()
  assert.equal((await schreiben(daten,0,[],'https://example.org')).status,403)
  assert.equal((await schreiben({...daten,fragen:null})).status,400)
  assert.equal((await schreiben(daten,0,[{id:'123456789abced01',format:'text/html',inhalt:'AAAA'}])).status,400)
  assert.deepEqual(await lesen(),{version:0,daten:null})
  for (const pfad of ['/daten/mitte.sqlite','/api/dienst.mjs','/.git/config','/README.md']) {
    assert.equal((await holen(pfad)).status,404)
  }
})

test('Die Webversion liefert alle Skripte und Stile lokal aus',async t=>{
  const {ort,holen}=await starten(t)
  const antwort=await holen('/os/')
  assert.match(antwort.headers.get('content-security-policy'),/frame-src https:\/\/www\.youtube-nocookie\.com\/embed\//)
  const html=await antwort.text()
  const dateien=[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(t=>t[1])
  assert.ok(dateien.includes('/os/mitte.js'))
  for (const pfad of [...dateien,'/os/bildzeichen/hugeicons.svg','/os/medien/zeichen.webp','/os/medien/geist.woff2']) {
    const url=new URL(pfad,ort+'/os/projekt/agenten/fragen')
    assert.equal(url.origin,ort)
    assert.equal((await fetch(url)).status,200,pfad)
  }
})

test('Die Startseite ist öffentlich, Arbeitsbereich und Bilder erfordern eine Sitzung',async t=>{
  const {ort,holen,anmeldung}=await starten(t)
  const html=await (await fetch(ort)).text()
  assert.match(html,/href="\/registrieren"/)
  assert.match(html,/href="\/anmelden"/)
  assert.doesNotMatch(html,/href="\/os\/">Dashboard/)
  const angemeldet=await (await holen('/')).text()
  assert.match(angemeldet,/action="\/abmelden"/)
  assert.match(angemeldet,/href="\/os\/">Dashboard/)
  assert.doesNotMatch(angemeldet.split('</header>')[0],/href="\/(?:anmelden|registrieren)"/)
  assert.match(anmeldung.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/)
  for (const pfad of ['/os/','/os/index.html']) {
    const antwort=await fetch(ort+pfad,{redirect:'manual'})
    assert.equal(antwort.status,303)
    assert.equal(antwort.headers.get('location'),'/anmelden')
  }
  for (const pfad of ['/api/stand','/api/bilder/123456789abced01']) {
    assert.equal((await fetch(ort+pfad)).status,401)
  }
})

test('Lokal läuft die Sitzung ebenfalls 31 Tage und nur das richtige Konto kann sie verlängern',async t=>{
  const {anmeldung,cookie,ort,senden}=await starten(t)
  const auffrischen=id=>fetch(ort+'/api/sitzung',{method:'PUT',headers:{cookie,origin:ort,'X-Mitte-Profil':String(id)}})
  assert.match(anmeldung.headers.get('set-cookie'),/Max-Age=2678400/)
  assert.equal((await auffrischen(2)).status,401)
  const neu=await auffrischen(1)
  assert.equal(neu.status,204)
  assert.equal(neu.headers.get('set-cookie'),anmeldung.headers.get('set-cookie'))
  await senden('/abmelden',{},cookie)
  assert.equal((await auffrischen(1)).status,401)
})

test('Registrieren, Abmelden, falsches Passwort, erneutes Anmelden',async t=>{
  const {senden,holen,konto,cookie,ort}=await starten(t)
  const stand=await (await holen('/api/stand')).json()
  assert.equal(stand.profil.name,konto.name)
  assert.ok(!JSON.stringify(stand).includes(konto.passwort))
  assert.equal((await senden('/abmelden',{},cookie,'https://example.org')).status,403)
  const aus=await senden('/abmelden',{},cookie)
  assert.equal(aus.status,303)
  assert.match(aus.headers.get('set-cookie'),/Max-Age=0/)
  assert.equal((await holen('/api/stand')).status,401)
  const falsch=await senden('/anmelden',{...konto,passwort:'Nicht mein Passwort'})
  assert.equal(falsch.status,401)
  assert.equal(falsch.headers.get('set-cookie'),null)
  assert.ok(!(await falsch.text()).includes('Nicht mein Passwort'))
  const ein=await senden('/anmelden',{mail:konto.mail.toUpperCase(),passwort:konto.passwort})
  assert.equal(ein.status,303)
  const neu=ein.headers.get('set-cookie').split(';')[0]
  assert.notEqual(neu,cookie)
  assert.equal((await fetch(ort+'/api/stand',{headers:{cookie:neu}})).status,200)
  assert.equal((await holen('/api/stand')).status,401)
})

test('Doppelte Konten, Leerzeichen und kurze Passwörter werden abgewiesen',async t=>{
  const {senden,konto}=await starten(t)
  for (const [feld,wert] of [['name',' '],['mail','keine Adresse'],['passwort','kurz']]) {
    const antwort=await senden('/registrieren',{...konto,[feld]:wert})
    assert.equal(antwort.status,400)
    assert.equal(antwort.headers.get('set-cookie'),null)
  }
  assert.equal((await senden('/registrieren',{...konto,name:'Anderer Name',mail:konto.mail.toUpperCase()})).status,409)
  assert.equal((await senden('/registrieren',{...konto,mail:'zwei@example.invalid'})).status,409)
})

test('Ein zweites Testkonto erscheint ohne Zugangsdaten im bestehenden Arbeitsbereich',async t=>{
  const {senden,schreiben,holen,konto,ort}=await starten(t)
  const {daten}=arbeitsbereich()
  assert.equal((await schreiben(daten)).status,200)
  const zweite={...konto,name:'Noa Beispiel',mail:'noa@example.invalid'}
  const antwort=await senden('/registrieren',zweite)
  assert.equal(antwort.status,303)
  const cookie=antwort.headers.get('set-cookie').split(';')[0]
  const stand=await (await holen('/api/stand')).json()
  assert.equal(stand.version,2)
  assert.equal(stand.daten.konten.at(-1).name,zweite.name)
  assert.equal(stand.daten.konten.at(-1).verwaltung,false)
  assert.ok(!JSON.stringify(stand).includes(zweite.mail))
  const veraltet=await fetch(ort+'/api/stand',{headers:{cookie,'X-Mitte-Profil':'1'}})
  assert.equal(veraltet.status,401)
})

test('Die lokale Vorschau zeigt nur eigene Hinweise und versendet keine Nachrichten',async t=>{
  const {senden,schreiben,holen,konto,ort}=await starten(t)
  await schreiben(arbeitsbereich().daten)
  const name='Noa Beispiel'
  const zweite=await senden('/registrieren',{...konto,name,mail:'noa@example.invalid'})
  const cookie=zweite.headers.get('set-cookie').split(';')[0]
  const {daten,version}=await (await holen('/api/stand')).json()
  daten.nachrichten.push({von:konto.name,an:name,inhalt:'Nur ein Test',zeit:Date.now(),gelesen:[]})
  assert.equal((await schreiben(daten,version)).status,200)
  assert.equal((await schreiben(daten,version)).status,409)
  const stand=await (await fetch(ort+'/api/stand',{headers:{cookie}})).json()
  assert.deepEqual(stand.profil.hinweise.map(h=>h.ziel),['nachrichten'])
  assert.deepEqual((await (await holen('/api/stand')).json()).profil.hinweise,[])

  // Der Kurzabgleich liefert ungelesene Nachrichten und Posteingangs-Hinweise getrennt ohne Textinhalte.
  const frageId=randomUUID()
  const aktuell=await (await holen('/api/stand')).json()
  aktuell.daten.fragen.push({
    id:frageId,titel:'Hinweischeck',grund:'Hallo @Noa Beispiel, bitte ansehen.',person:konto.name,
    zeit:Date.now(),entwurf:'',projekt:'',verlauf:[],beitraege:[],zustimmung:[]
  })
  assert.equal((await schreiben(aktuell.daten,aktuell.version)).status,200)
  const kurz=await (await fetch(ort+'/api/stand?posteingang=1',{headers:{cookie}})).json()
  assert.equal(kurz.konto,2)
  assert.equal(kurz.post.length,1)
  assert.deepEqual(kurz.hinweise.map(({art,ziel})=>({art,ziel})),[{art:'erwaehnung',ziel:'frage/'+frageId}])
  assert.equal(JSON.stringify(kurz).includes('Hallo'),false)
  assert.equal(JSON.stringify(kurz).includes('Nur ein Test'),false)
  const gelesen=await fetch(ort+'/api/persoenlich',{
    method:'PUT',headers:{cookie,origin:ort,'Content-Type':'application/json','X-Mitte-Profil':'2'},
    body:JSON.stringify({art:'post',nummern:[kurz.hinweise[0].id]})
  })
  assert.equal(gelesen.status,200)
  const danach=await (await fetch(ort+'/api/stand?posteingang=1',{headers:{cookie}})).json()
  assert.deepEqual(danach.hinweise,[])
})

test('Die lokale Vorschau trennt Gruppenchats und Bilder auch beim Speichern anderer Konten',async t=>{
  const {senden,schreiben,lesen,konto,ort}=await starten(t)
  await schreiben(arbeitsbereich().daten)
  async function registrieren(name) {
    const r=await senden('/registrieren',{...konto,name,mail:name.toLowerCase()+'@example.invalid'})
    const cookie=r.headers.get('set-cookie').split(';')[0]
    return (pfad,optionen={})=>fetch(ort+pfad,{...optionen,headers:{cookie,origin:ort,...optionen.headers}})
  }
  const zweite=await registrieren('Mira')
  const dritte=await registrieren('Noa')
  const vierte=await registrieren('Jan')
  const {version,daten}=await lesen()
  const bild={id:'726315739ba324df',format:'image/png',inhalt:'iVBORw0KGgo='}
  const m={id:randomUUID(),von:konto.name,an:['Mira','Noa'],zeit:Date.now(),gelesen:[],inhalt:'Hallo zusammen! ![Bild](bild:'+bild.id+')'}
  daten.nachrichten.push(m)
  assert.equal((await schreiben(daten,version,[bild])).status,200)
  for (const person of [zweite,dritte]) {
    const stand=await (await person('/api/stand')).json()
    assert.deepEqual(stand.daten.nachrichten,[m])
    assert.equal(stand.profil.hinweise.length,1)
    assert.equal((await person('/api/bilder/'+bild.id)).status,200)
  }
  const stand=await (await vierte('/api/stand')).json()
  assert.deepEqual(stand.daten.nachrichten,[])
  assert.deepEqual(stand.profil.hinweise,[])
  assert.equal((await vierte('/api/bilder/'+bild.id)).status,404)
  const sichern=()=>vierte('/api/stand',{method:'PUT',headers:{'X-Mitte-Profil':'4','Content-Type':'application/json'},
    body:JSON.stringify({version:stand.version,daten:stand.daten,bilder:[]})})
  stand.daten.nachrichten.push(m)
  assert.equal((await sichern()).status,403)
  stand.daten.nachrichten=[]
  assert.equal((await sichern()).status,200)
  assert.deepEqual((await lesen()).daten.nachrichten,[m])
})

testMitDatei('Die erste Registrierung erhält den bisherigen Arbeitsstand ohne Beispielanmeldung',async (t,datei)=>{
  const {daten}=arbeitsbereich()
  daten.konten=daten.konten.filter(p=>!p.konto)
  daten.aufgaben[0].kommentare.push({inhalt:'Vor der Registrierung gespeichert'})
  const db=new DatabaseSync(datei)
  db.exec('CREATE TABLE arbeitsbereich (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, inhalt TEXT)')
  db.prepare('INSERT INTO arbeitsbereich VALUES (1,7,?)').run(JSON.stringify(daten))
  db.close()
  const {lesen,schreiben}=await starten(t,datei)
  const stand=await lesen()
  assert.equal(stand.version,8)
  assert.deepEqual(stand.daten.aufgaben,daten.aufgaben)
  assert.deepEqual(stand.daten.konten.slice(0,-1),daten.konten)
  assert.equal(stand.daten.konten.at(-1).name,'Kim Beispiel')
  assert.equal((await schreiben(stand.daten,8)).status,200)
})

test('Direkte Seitenpfade laden den Arbeitsbereich, fehlende Dateien bleiben unerreichbar',async t=>{
  const {holen,ort}=await starten(t)
  const start=await (await holen('/os/')).text()
  for (const pfad of ['fragen','aufgaben/meine','frage/modelle?aus=fragen','projekt/agenten/fragen','wissen/aufgaben/v1','nachrichten/mitglied-Lea%20Wagner','teams/technik/']) {
    const antwort=await holen('/os/'+pfad)
    assert.equal(antwort.status,200,pfad)
    assert.equal(await antwort.text(),start,pfad)
  }
  assert.equal((await holen('/os/medien/fehlt.png')).status,404)
  assert.equal((await holen('/werkstatt/')).url,ort+'/os/')
})

test('Ein Direktlink bleibt bei Anmeldung, Kontowechsel und Eingabefehlern erhalten',async t=>{
  const {ort,senden,konto,cookie}=await starten(t)
  await senden('/abmelden',{},cookie)
  const ziel='/os/aufgabe/a1?aus=projekt/agenten/arbeit'
  const anfrage=await fetch(ort+ziel)
  const weiter='?weiter='+encodeURIComponent(ziel)
  assert.equal(anfrage.url,ort+'/anmelden'+weiter)
  assert.ok((await anfrage.text()).includes('href="/registrieren'+weiter+'"'))
  const falsch=await senden('/anmelden'+weiter,{...konto,passwort:'falsch'})
  assert.ok((await falsch.text()).includes('action="/anmelden'+weiter+'"'))
  const ein=await senden('/anmelden'+weiter,konto)
  assert.equal(ein.headers.get('location'),ziel)
  const headers={cookie:ein.headers.get('set-cookie').split(';')[0]}
  for (const fremd of ['//example.invalid','/os/../abmelden','/api/stand','https://example.invalid/os/fragen']) {
    const antwort=await fetch(ort+'/anmelden?weiter='+encodeURIComponent(fremd),{headers,redirect:'manual'})
    assert.equal(antwort.headers.get('location'),'/os/')
  }
})

testMitDatei('Profilfoto und Ort bleiben nach weiteren Änderungen und einem Neustart erhalten',async (t,datei)=>{
  const u=await starten(t,datei)
  const {daten}=arbeitsbereich()
  assert.equal((await u.schreiben(daten)).status,200)
  const person=(await u.lesen()).daten.konten.find(k=>k.konto===1)
  const senden=(id,werte)=>fetch(u.ort+'/api/profil',{method:'PUT',body:registrierung(werte),
    headers:{origin:u.ort,cookie:u.cookie,'X-Mitte-Profil':String(id)}})
  const werte={alterOrt:person.ort,ort:'Köln',altesFoto:person.foto}
  assert.equal((await senden(2,werte)).status,401)
  const r=await senden(1,werte)
  assert.equal(r.status,200)
  const {foto}=await r.json()
  assert.notEqual(foto,person.foto)
  assert.equal((await u.holen('/api/bilder/'+person.foto)).status,404)
  assert.equal((await senden(1,werte)).status,409)
  const aktuell=await u.lesen()
  assert.equal((await u.schreiben(aktuell.daten,aktuell.version)).status,200)
  await u.beenden()
  const neu=await starten(t,datei,false,u.konto.passwort)
  assert.deepEqual((await neu.lesen()).daten.konten.find(k=>k.konto===1),{...person,ort:'Köln',foto})
  assert.equal((await neu.holen('/api/bilder/'+foto)).status,200)
})

testMitDatei('Kontaktangaben ergänzen ein vorhandenes lokales Profil und überstehen ältere Anfragen',async (t,datei)=>{
  const u=await starten(t,datei)
  assert.equal((await u.schreiben(arbeitsbereich().daten)).status,200)
  const vorher=(await u.lesen()).daten.konten.find(k=>k.konto===1)
  await u.beenden()
  // So sah die Tabelle vor den Kontaktangaben aus.
  const db=new DatabaseSync(datei)
  db.exec('ALTER TABLE profil DROP COLUMN kontakt')
  db.close()

  const neu=await starten(t,datei,false,u.konto.passwort)
  const person=async v=>(await v.lesen()).daten.konten.find(k=>k.konto===1)
  assert.deepEqual(await person(neu),vorher)
  const senden=(v,werte)=>fetch(v.ort+'/api/profil',{method:'PUT',body:registrierung({ort:null,foto:null,...werte}),
    headers:{origin:v.ort,cookie:v.cookie,'X-Mitte-Profil':'1'}})
  const r=await senden(neu,{github:'@kim','bisher-github':'',telefon:'+49 30 1234567','bisher-telefon':''})
  assert.equal(r.status,200)
  const kontakt={github:'https://github.com/kim',telefon:'+49 30 1234567'}
  assert.deepEqual((await r.json()).kontakt,kontakt)
  assert.equal((await senden(neu,{ort:'Köln',alterOrt:vorher.ort})).status,200)
  assert.equal((await senden(neu,{github:'andere','bisher-github':''})).status,409)
  assert.equal((await senden(neu,{webseite3:'https://example.org','bisher-webseite3':''})).status,400)
  const stand=await neu.lesen()
  assert.equal((await neu.schreiben(stand.daten,stand.version)).status,200)
  await neu.beenden()

  const danach=await starten(t,datei,false,u.konto.passwort)
  assert.deepEqual(await person(danach),{...vorher,ort:'Köln',kontakt})
  assert.equal((await senden(danach,{github:'','bisher-github':kontakt.github,telefon:'','bisher-telefon':kontakt.telefon})).status,200)
  assert.deepEqual(await person(danach),{...vorher,ort:'Köln'})
})
