import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {testaufnahme} from './testaufnahme.mjs'
import {aufnahmen} from '../apps/staging/aufnahme.mjs'
import {terminverwaltung} from '../apps/staging/termine.mjs'
import weiterleitung from '../apps/staging/weiterleitung.mjs'

const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}

async function umgebung(t,mitAufnahme=true,vorschau) {
  const lk=testaufnahme()
  const u=await pruefumgebung(t,0,false,!vorschau,'127.0.0.1',undefined,vorschau??video,false,!!vorschau,false,mitAufnahme?lk:undefined)
  async function anmelden(name) {
    const mail=name.toLowerCase()+'@example.org',uid=randomUUID(),passwort=randomUUID()
    u.konten.set(uid,passwort)
    const {rows:[{id}]}=await u.pool.query('INSERT INTO mitte.konto(mail,name,uid) VALUES($1,$2,$3) RETURNING id',[mail,name,uid])
    const browser=u.browser()
    await browser('/anmelden',{mail,passwort})
    const cookie=(await browser('/zweiter-faktor',{code:'123456'})).headers.get('set-cookie').split(';')[0]
    return (weg,method='GET',befehl,kopf)=>fetch(u.ort+weg,{method,headers:{
      cookie,origin:u.ursprung,'x-mitte-profil':String(id),'Content-Type':'application/json',...kopf
    },body:JSON.stringify(befehl)})
  }
  const kim=await anmelden('Kim'),max=await anmelden('Max'),lea=await anmelden('Lea')
  const id=randomUUID(),weg='/api/termine/'+id,pfad=weg+'/aufnahme',raum='staging-aufnahme-termin-'+id+'-0'
  const plan={vorgang:id,titel:'Offene Runde',zeiten:[Math.ceil(Date.now()/60000)*60000+300000],dauer:45,gaeste:[2],ort:{art:'livekit'},fest:true}
  assert.equal((await kim('/api/termine','POST',plan)).status,200)
  const stand=async wer=>(await wer(pfad)).json()
  const zeile=async()=>(await u.pool.query('SELECT * FROM mitte.aufnahme ORDER BY beginn DESC LIMIT 1')).rows[0]
  const frei=async()=>{ await u.aufnahmen.takt(true); await u.aufnahmen.takt(true); await u.aufnahmen.warten() }
  const starten=async(wer=kim,vorher=null)=>wer(pfad,'POST',{aktion:'starten',vorher})
  const stoppen=(aufnahme,wer=kim)=>wer(pfad,'POST',{aktion:'beenden',aufnahme})
  async function aufzeichnen() {
    lk.anwesend(raum,1,2)
    const r=await starten()
    assert.equal(r.status,200)
    await u.aufnahmen.warten()
    const {aktiv}=await stand(kim)
    assert.equal(aktiv.status,'laeuft')
    return aktiv.id
  }
  async function fertig() {
    const a=await aufzeichnen()
    assert.equal((await stoppen(a)).status,200)
    lk.abschliessen()
    await frei()
    return a
  }
  return {...u,lk,kim,max,lea,id,weg,pfad,raum,stand,zeile,frei,starten,stoppen,aufzeichnen,fertig}
}

const ja='?aufnahme=zugestimmt'
test('Ohne Einrichtung ist kein Hinweis und keine Bestätigung nötig',async t=>{
  const {kim,pfad,weg}=await umgebung(t,false)
  assert.equal((await kim(pfad)).status,404)
  assert.equal((await (await kim('/api/stand')).json()).profil.aufnahmen,undefined)
  assert.equal((await kim(weg+'/einlass','POST')).status,200)
})

test('Die lokale Cloud-Vorschau verwendet einen eigenen Aufnahmeraum und verlangt die Bestätigung',async t=>{
  const raumPraefix='vorschau-'+randomUUID()+'-'
  const {kim,id,weg}=await umgebung(t,true,{...video,testprojekt:true,raumPraefix})
  const {profil}=await (await kim('/api/stand')).json()
  assert.equal(profil.konferenz,'cloud')
  assert.equal(profil.aufnahmen,true)
  assert.ok(!profil.testbetrieb)
  assert.equal((await kim(weg+'/einlass','POST')).status,409)
  const {token}=await (await kim(weg+'/einlass'+ja,'POST')).json()
  const karte=JSON.parse(Buffer.from(token.split('.')[1],'base64url'))
  assert.equal(karte.video.room,raumPraefix+'aufnahme-termin-'+id+'-0')
})

test('Nur Terminanrufe verwenden die Aufnahmefunktion und deren Beitrittsbestätigung',async t=>{
  const {kim,max,id,lk}=await umgebung(t)
  const seite=async nr=>(await max('/os/konferenz/'+nr)).text()
  const termin=await seite(id)
  assert.match(termin,/data-aufnahmen="aktiv"/)
  assert.doesNotMatch(termin,/data-anruf/)
  const {id:anruf}=await (await kim('/api/anrufe','POST',{an:2})).json()
  const direkt=await seite(anruf)
  assert.match(direkt,/data-anruf/)
  assert.doesNotMatch(direkt,/data-aufnahmen/)
  assert.equal((await max('/api/anrufe/'+anruf+'/einlass','POST',{})).status,200)
  assert.equal((await kim('/api/termine/'+anruf+'/aufnahme','POST',{aktion:'starten',vorher:null})).status,404)
  assert.equal(lk.vorgaenge.size,0)
})

test('Vor dem Beitritt gilt die Bestätigung auch ohne laufende Aufnahme',async t=>{
  const {kim,max,lea,pfad,weg,lk,raum,starten,stand,aufnahmen}=await umgebung(t)
  assert.equal((await (await kim('/api/stand')).json()).profil.aufnahmen,true)
  assert.equal((await kim(weg+'/einlass','POST')).status,409)
  assert.equal((await kim(weg+'/einlass'+ja,'POST')).status,200)
  assert.equal((await starten()).status,409)
  lk.anwesend(raum,1,2)
  assert.equal((await starten(lea)).status,404)
  assert.equal((await lea(pfad)).status,404)
  assert.equal((await kim(pfad,'POST',{aktion:'starten',vorher:null},{'x-mitte-profil':'2'})).status,401)
  assert.equal((await kim(pfad,'POST',{aktion:'anfragen',ki:true})).status,400)
  const r=await starten(max)
  await aufnahmen.warten()
  assert.equal(r.status,200)
  assert.equal((await stand(kim)).aktiv.status,'laeuft')
  assert.equal((await kim(pfad,'POST',{aktion:'beenden',aufnahme:(await stand(kim)).aktiv.id})).status,403,'Auch die Organisation kann eine fremde Aufnahme nicht stoppen')
  assert.equal(lk.vorgaenge.size,1)
  assert.equal((await max(weg+'/einlass','POST')).status,409)
  assert.equal((await max(weg+'/einlass'+ja,'POST')).status,200)
})

test('Die Bestätigung erreicht den Dienst auch hinter Cloudflare',async t=>{
  // Die Weiterleitungen vor Staging und mitte.de reichen nur wenige Kopfzeilen durch.
  const {kim,weg}=await umgebung(t)
  const netz=globalThis.fetch
  t.mock.method(globalThis,'fetch',(url,anfrage)=>{
    const ziel=new URL(url)
    if (ziel.host!=='mitte-os-test-4ghk.onrender.com') return netz(url,anfrage)
    const {origin,...kopf}=Object.fromEntries(anfrage.headers)
    assert.equal(origin,ziel.origin)
    return kim(ziel.pathname+ziel.search,anfrage.method,undefined,kopf)
  })
  const beitritt=zusatz=>weiterleitung.fetch(new Request('https://staging.mitte.de'+weg+'/einlass'+zusatz,
    {method:'POST',headers:{origin:'https://staging.mitte.de','X-Mitte-Profil':'1'}}))
  assert.equal((await beitritt('')).status,409)
  assert.equal((await beitritt(ja)).status,200)
})

test('Endet das Konto während der Raumprüfung, startet keine Aufnahme mehr',async t=>{
  const {pool,lk,starten,zeile}=await umgebung(t)
  lk.dienst.anwesende=async()=>{
    await pool.query('UPDATE mitte.konto SET aktiv=false WHERE id=1')
    return [1,2]
  }
  assert.equal((await starten()).status,401)
  assert.equal(await zeile(),undefined)
  assert.equal(lk.vorgaenge.size,0)
})

test('Zwei gleichzeitige Klicks und eine verspätete Wiederholung starten nur eine Aufnahme',async t=>{
  const {kim,max,raum,lk,starten,stoppen,frei,stand,aufnahmen}=await umgebung(t)
  lk.anwesend(raum,1,2)
  const beides=await Promise.all([starten(kim),starten(max)])
  await aufnahmen.warten()
  const ids=await Promise.all(beides.map(async r=>(await r.json()).aktiv.id))
  assert.equal(ids[0],ids[1])
  assert.equal(lk.vorgaenge.size,1)
  const eigene=(await stand(max)).aktiv.eigene
  assert.notEqual(eigene,(await stand(kim)).aktiv.eigene)
  assert.equal((await stoppen(ids[0],eigene?kim:max)).status,403)
  assert.equal((await stoppen(ids[0],eigene?max:kim)).status,200)
  lk.abschliessen()
  await frei()
  await starten()
  assert.equal((await stand(kim)).aktiv,null)
  await starten(kim,ids[0])
  assert.equal(lk.vorgaenge.size,2)
})

test('Fehler beim Stoppen hält Einlass und weitere Aufnahmen bis zur Bestätigung gesperrt',async t=>{
  const {lk,kim,max,weg,aufzeichnen,stoppen,starten,stand,aufnahmen}=await umgebung(t)
  const a=await aufzeichnen(),alt=lk.dienst.beenden
  lk.dienst.beenden=async()=>{throw Error('Ausfall')}
  const r=await stoppen(a,kim)
  assert.equal((await r.json()).aktiv.status,'stoppt')
  assert.equal((await max(weg+'/einlass'+ja,'POST')).status,409)
  await starten(kim,a)
  assert.equal(lk.vorgaenge.size,1)
  lk.dienst.beenden=alt
  await aufnahmen.takt(true)
  assert.ok([...lk.vorgaenge.values()][0].angehalten)
  assert.equal((await stand(kim)).aktiv.status,'stoppt')
  const erneut=t.mock.method(lk.dienst,'beenden')
  await aufnahmen.takt(true)
  assert.equal(erneut.mock.callCount(),0,'Während der Verarbeitung ist kein weiterer Stopp nötig')
  lk.abschliessen()
  await aufnahmen.takt(true)
  assert.equal((await stand(kim)).aktiv,null)
  assert.equal((await max(weg+'/einlass'+ja,'POST')).status,200)
})

test('Eine Kennung allein bestätigt noch keine laufende Aufnahme',async t=>{
  const {lk,kim,max,raum,stand,starten,stoppen,zeile,aufnahmen}=await umgebung(t)
  lk.anwesend(raum,1,2)
  lk.wartet=true
  await starten()
  await aufnahmen.warten()
  assert.ok((await zeile()).bildspur)
  await aufnahmen.takt(true)
  const {aktiv}=await stand(kim)
  assert.equal(aktiv.status,'startet')
  lk.wartet=false
  await aufnahmen.takt(true)
  assert.equal((await stand(max)).aktiv.status,'laeuft')
  await stoppen(aktiv.id)
  await aufnahmen.takt(true)
  assert.equal((await stand(kim)).aktiv.status,'stoppt')
})

test('Bei einem Beitritt während des Starts bleibt der Stopp der startenden Person vorbehalten',async t=>{
  const {lk,kim,max,weg,raum,stand,starten,stoppen,zeile,pfad,aufnahmen}=await umgebung(t)
  lk.anwesend(raum,1)
  const original=lk.dienst.starten
  const signal=Promise.withResolvers(),weiter=Promise.withResolvers()
  lk.dienst.starten=async(...args)=>{
    const id=await original(...args)
    signal.resolve()
    await weiter.promise
    return id
  }
  const lauf=await starten()
  assert.equal((await lauf.json()).aktiv.status,'startet')
  await signal.promise
  try {
    assert.equal((await max(weg+'/einlass','POST')).status,409)
    assert.equal((await max(weg+'/einlass'+ja,'POST')).status,200)
    lk.anwesend(raum,1,2)
    assert.equal((await max(pfad,'POST',{aktion:'verbunden'})).status,200)
    const {aktiv}=await stand(kim)
    assert.equal(aktiv.status,'startet')
    assert.equal((await stoppen(aktiv.id,max)).status,403)
    assert.equal((await stoppen(aktiv.id,kim)).status,200)
  } finally { weiter.resolve() }
  await aufnahmen.warten()
  assert.ok((await zeile()).beteiligte.includes(2))
  assert.equal((await stand(kim)).aktiv.status,'stoppt')
  assert.ok([...lk.vorgaenge.values()][0].angehalten)
})

test('Eingeladene spielen die Aufnahme ab, andere nicht',async t=>{
  const {lk,kim,max,lea,pfad,stand,aufzeichnen,frei,pool}=await umgebung(t)
  const a=await aufzeichnen(),datei=pfad+'/'+a+'.mp4'
  assert.equal((await max(datei)).status,404)
  assert.equal((await max(datei+'?download=1')).status,404)
  assert.equal((await max(pfad,'POST',{aktion:'beenden',aufnahme:a})).status,403)
  assert.equal((await kim(pfad,'POST',{aktion:'beenden',aufnahme:a})).status,200)
  assert.ok([...lk.vorgaenge.values()][0].angehalten)
  assert.equal((await stand(kim)).aktiv.status,'stoppt')
  lk.abschliessen()
  await frei()
  const [e]=(await stand(max)).aufnahmen
  assert.equal(e.status,'fertig')
  assert.equal(e.dauer,125)
  assert.ok(e.abspielbar && e.loeschbar)
  const ganz=await max(datei)
  assert.equal(ganz.status,200)
  assert.equal(ganz.headers.get('content-type'),'video/mp4')
  assert.equal(ganz.headers.get('content-disposition'),null)
  assert.equal(e.groesse,lk.inhalt.length)
  assert.match(ganz.headers.get('cache-control'),/no-store/)
  assert.equal(await ganz.text(),lk.inhalt.toString())
  const teil=await max(datei,'GET',undefined,{range:'bytes=2-5'})
  assert.equal(teil.status,206)
  assert.equal(teil.headers.get('content-range'),'bytes 2-5/'+lk.inhalt.length)
  assert.equal(await teil.text(),lk.inhalt.toString().slice(2,6))
  assert.equal((await max(datei,'GET',undefined,{range:'bytes=9999-'})).status,416)
  assert.equal((await max(datei,'HEAD')).headers.get('content-length'),String(lk.inhalt.length))
  assert.equal((await lea(datei)).status,404)
  assert.equal((await lea(pfad)).status,404)
  // Private Aufnahmen erscheinen nicht im gemeinsamen Stand und nicht beim getrennten Hauptdienst.
  assert.doesNotMatch(await (await max('/api/stand')).text(),new RegExp(a))
  const haupt=aufnahmen({pool,zugang:video,termine:terminverwaltung(pool,true),live:true,...lk})
  await pool.query("UPDATE mitte.aufnahme SET status='geloescht'")
  await haupt.takt(true)
  assert.equal(lk.dateien.size,1)
})

test('Fertige Videos bleiben auch nach Jahren im Termin und als MP4 verfügbar',async t=>{
  const {lk,kim,max,lea,id,pfad,stand,pool,fertig,frei}=await umgebung(t)
  const a=await fertig(),datei=pfad+'/'+a+'.mp4?download=1'
  await pool.query("UPDATE mitte.aufnahme SET beginn=now()-interval '10 years'")
  await frei()
  const [e]=(await stand(max)).aufnahmen
  assert.ok(e.abspielbar && !('bis' in e))
  const download=await max(datei)
  assert.equal(download.status,200)
  assert.equal(download.headers.get('content-type'),'video/mp4')
  assert.match(download.headers.get('content-disposition'),/^attachment; filename="MITTE-Video-[0-9TZ-]+[a-f0-9]{8}\.mp4"$/)
  assert.match(download.headers.get('cache-control'),/no-store/)
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),lk.inhalt)
  const teil=await kim(datei,'GET',undefined,{range:'bytes=3-7'})
  assert.equal(teil.status,206)
  assert.equal(teil.headers.get('content-disposition'),download.headers.get('content-disposition'))
  assert.deepEqual(Buffer.from(await teil.arrayBuffer()),lk.inhalt.subarray(3,8))
  assert.equal((await lea(datei)).status,404)
  await pool.query("UPDATE mitte.termin SET inhalt=jsonb_set(inhalt,'{kreis}','[1]') WHERE id=$1",[id])
  assert.equal((await max(datei)).status,404,'Entfernte Eingeladene dürfen auch über alte Links nichts herunterladen')
  assert.equal((await kim(datei,'HEAD')).status,200)
})

test('Löschen sperrt Downloads sofort. Die Bereinigung wird bei Speicherausfall wiederholt',async t=>{
  const {lk,kim,max,pfad,pool,zeile,fertig,frei}=await umgebung(t)
  const a=await fertig(),datei=pfad+'/'+a+'.mp4?download=1'
  const loeschen=lk.speicher.loeschen
  lk.speicher.loeschen=async()=>{throw Error('Speicher nicht erreichbar')}
  assert.equal((await max(pfad,'POST',{aktion:'loeschen',aufnahme:a})).status,200)
  assert.equal((await kim(datei)).status,404)
  await frei()
  assert.equal(lk.dateien.size,1)
  assert.equal((await zeile()).bereinigt_am,null)
  lk.speicher.loeschen=loeschen
  await frei()
  assert.equal(lk.dateien.size,0)
  assert.ok((await zeile()).bereinigt_am)
  await pool.query("UPDATE mitte.aufnahme SET bereinigt_am=now()-interval '31 days'")
  await frei()
  assert.equal(await zeile(),undefined)
})

test('Wer dabei war, kann die einzige Videodatei für alle löschen',async t=>{
  const {lk,kim,max,pfad,stand,zeile,fertig}=await umgebung(t)
  const a=await fertig()
  assert.deepEqual([...lk.dateien.keys()],['aufnahmen/'+a+'.mp4'])
  assert.equal((await max(pfad,'POST',{aktion:'loeschen',aufnahme:a})).status,200)
  assert.equal(lk.dateien.size,0)
  assert.ok((await zeile()).bereinigt_am)
  const [e]=(await stand(kim)).aufnahmen
  assert.equal(e.status,'geloescht')
  assert.ok(!e.abspielbar)
  assert.equal((await kim(pfad+'/'+a+'.mp4')).status,404)
})

test('Eine unterbrochene Startantwort gibt den Raum erst nach dem tatsächlichen Ende frei',async t=>{
  const {lk,kim,raum,pool,stand,zeile,frei,starten,aufnahmen}=await umgebung(t)
  lk.anwesend(raum,1)
  const original=lk.dienst.starten
  lk.dienst.starten=async(...args)=>{await original(...args);throw Error('Antwort verloren')}
  await starten()
  await aufnahmen.warten()
  assert.equal((await stand(kim)).aktiv.status,'stoppt')
  await pool.query("UPDATE mitte.aufnahme SET beginn=now()-interval '2 minutes'")
  await frei()
  assert.ok([...lk.vorgaenge.values()][0].angehalten)
  assert.equal((await zeile()).status,'stoppt')
  lk.abschliessen()
  await frei()
  assert.equal((await zeile()).status,'fehlgeschlagen')
  assert.ok((await zeile()).bereinigt_am)
  assert.equal(lk.dateien.size,0)
})

test('Kennt LiveKit den Vorgang nicht mehr, entscheidet die Datei im Speicher',async t=>{
  const {lk,kim,max,pfad,pool,stand,zeile,frei,aufzeichnen,stoppen}=await umgebung(t)
  const a=await aufzeichnen()
  lk.abschliessen()
  lk.vorgaenge.clear()
  await frei()
  assert.equal((await zeile()).status,'laeuft','Eine junge Aufnahme gilt ohne Bestätigung nicht als beendet')
  assert.equal((await stoppen(a)).status,200)
  assert.equal((await zeile()).status,'stoppt')
  await pool.query("UPDATE mitte.aufnahme SET beginn=now()-interval '5 hours'")
  await frei()
  const [e]=(await stand(kim)).aufnahmen
  assert.deepEqual([e.status,e.dauer,e.groesse,e.loeschbar],['fertig',null,lk.inhalt.length,true])
  assert.equal((await max(pfad,'POST',{aktion:'loeschen',aufnahme:a})).status,200)
  assert.equal(lk.dateien.size,0)
})

test('Ohne Vorgang und ohne Datei ist die Aufnahme fehlgeschlagen, bei gesperrtem Speicher bleibt sie offen',async t=>{
  const {lk,pool,zeile,frei,aufzeichnen}=await umgebung(t)
  await aufzeichnen()
  lk.vorgaenge.clear()
  await pool.query("UPDATE mitte.aufnahme SET beginn=now()-interval '5 hours'")
  const groesse=lk.speicher.groesse
  lk.speicher.groesse=async()=>{throw Error('Zugriff gesperrt')}
  await frei()
  assert.equal((await zeile()).status,'laeuft')
  lk.speicher.groesse=groesse
  await frei()
  assert.equal((await zeile()).status,'fehlgeschlagen')
})

test('Eingelassene Gäste können starten und löschen, erhalten aber keine Wiedergabe',async t=>{
  const {lk,pool,id,raum,frei,aufnahmen:direkt}=await umgebung(t)
  const termin=await terminverwaltung(pool).raum(id)
  const lea={id:3,name:'Lea'},befehl={aktion:'starten',vorher:null}
  lk.anwesend(raum,1,3)
  await assert.rejects(direkt.bearbeiten(termin,lea,befehl,false),{status:404})
  await assert.rejects(direkt.bearbeiten(termin,{...lea,freigabe:1},befehl,true),{status:400})
  const {aktiv}=await direkt.bearbeiten(termin,lea,befehl,true)
  await direkt.warten()
  assert.equal((await direkt.zeigen(termin,3,true)).aktiv.status,'laeuft')
  await direkt.bearbeiten(termin,lea,{aktion:'beenden',aufnahme:aktiv.id},true)
  lk.abschliessen()
  await frei()
  const [a]=(await direkt.zeigen(termin,3,false)).aufnahmen
  assert.equal(a.loeschbar,true)
  assert.equal(a.abspielbar,undefined)
  await assert.rejects(direkt.senden(termin,lea,aktiv.id,{headers:{}},{}),{status:404})
  await assert.rejects(direkt.senden(termin,lea,aktiv.id,{headers:{}},{},true),{status:404})
  await direkt.bearbeiten(termin,lea,{aktion:'loeschen',aufnahme:aktiv.id},false)
  assert.equal(lk.dateien.size,0)
})
