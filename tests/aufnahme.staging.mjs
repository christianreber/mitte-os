import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {pruefumgebung} from './pruefumgebung.mjs'
import {testaufnahme,beispieltext} from './testaufnahme.mjs'
import {aufnahmen} from '../apps/staging/aufnahme.mjs'
import {terminverwaltung} from '../apps/staging/termine.mjs'

const video={url:'wss://mitte-test.livekit.cloud',key:'test',secret:randomUUID()}

async function umgebung(t,ki,mitAufnahme=true) {
  const lk=testaufnahme(ki)
  const u=await pruefumgebung(t,0,false,true,'127.0.0.1',undefined,video,false,false,false,mitAufnahme?lk:undefined)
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
  const id=randomUUID(),weg='/api/termine/'+id,pfad=weg+'/aufnahme',raum='staging-termin-'+id+'-0'
  const plan={vorgang:id,titel:'Offene Runde',zeiten:[Math.ceil(Date.now()/60000)*60000+300000],dauer:45,gaeste:[2],ort:{art:'livekit'},fest:true}
  assert.equal((await kim('/api/termine','POST',plan)).status,200)
  const stand=async wer=>(await wer(pfad)).json()
  const zeile=async()=>(await u.pool.query('SELECT * FROM mitte.aufnahme ORDER BY angelegt DESC LIMIT 1')).rows[0]
  const frei=async()=>{ await u.aufnahmen.takt(true); await u.aufnahmen.takt(true); await u.aufnahmen.warten() }
  async function aufzeichnen(mitKi=false) {
    lk.anwesend(raum,1,2)
    const a=(await (await kim(pfad,'POST',{aktion:'anfragen',ki:mitKi})).json()).aktiv
    assert.equal((await max(pfad,'POST',{aktion:'zustimmen',aufnahme:a.id})).status,200)
    return a.id
  }
  async function fertig(mitKi) {
    const a=await aufzeichnen(mitKi)
    assert.equal((await kim(pfad,'POST',{aktion:'beenden',aufnahme:a})).status,200)
    lk.abschliessen()
    await frei()
    return a
  }
  return {...u,lk,kim,max,lea,id,weg,pfad,raum,stand,zeile,frei,aufzeichnen,fertig}
}

test('Ohne Zugänge bleibt die Aufnahme ausgeschaltet',async t=>{
  const {kim,pfad}=await umgebung(t,undefined,false)
  assert.equal((await kim(pfad)).status,404)
  assert.equal((await (await kim('/api/stand')).json()).profil.aufnahmen,undefined)
})

test('Aufgezeichnet wird erst mit der Zustimmung aller Anwesenden',async t=>{
  const {lk,kim,max,lea,pfad,weg,raum,stand,zeile}=await umgebung(t)
  assert.equal((await (await kim('/api/stand')).json()).profil.aufnahmen,true)
  const anfrage={aktion:'anfragen',ki:false}
  assert.equal((await kim(pfad,'POST',anfrage)).status,409,'Die Organisation muss im Gespräch sein')
  lk.anwesend(raum,1,2)
  assert.equal((await max(pfad,'POST',anfrage)).status,403)
  assert.equal((await lea(pfad)).status,404)
  assert.equal((await lea(pfad,'POST',anfrage)).status,403)
  assert.equal((await kim(pfad,'POST',{...anfrage,ki:true})).status,409,'Ohne KI-Zugang keine Zusammenfassung')
  assert.equal((await kim(pfad,'POST',anfrage,{'x-mitte-profil':'2'})).status,401)
  const {aktiv}=await (await kim(pfad,'POST',anfrage)).json()
  assert.equal(aktiv.status,'angefragt')
  assert.equal(lk.vorgaenge.size,0)
  assert.equal((await kim(pfad,'POST',anfrage)).status,409)
  // Auch vor dem Start kommt niemand mehr ohne Zustimmung in den Raum.
  assert.equal((await max(weg+'/einlass','POST')).status,409)
  assert.equal((await kim(weg+'/einlass','POST')).status,200)
  assert.deepEqual((await stand(max)).aktiv,{id:aktiv.id,status:'angefragt',ki:false,zugestimmt:false})
  const ja={aktion:'zustimmen',aufnahme:aktiv.id}
  assert.equal((await lea(pfad,'POST',ja)).status,404)
  const beide=await Promise.all([max(pfad,'POST',ja),max(pfad,'POST',ja)])
  assert.deepEqual(beide.map(r=>r.status),[200,200])
  assert.equal(lk.vorgaenge.size,1,'Doppelte Zustimmung startet nur eine Aufnahme')
  assert.equal((await stand(max)).aktiv.status,'laeuft')
  assert.equal((await max(weg+'/einlass','POST')).status,200)
  assert.deepEqual(Object.keys((await zeile()).zustimmungen).sort(),['1','2'])
})

test('Eine Ablehnung verhindert die Aufnahme und bleibt ohne Namen',async t=>{
  const {lk,kim,max,pfad,weg,raum,stand,zeile}=await umgebung(t)
  lk.anwesend(raum,1,2)
  const {aktiv}=await (await kim(pfad,'POST',{aktion:'anfragen',ki:false})).json()
  assert.equal((await max(pfad,'POST',{aktion:'ablehnen',aufnahme:aktiv.id})).status,200)
  assert.equal(lk.vorgaenge.size,0)
  const s=await stand(kim)
  assert.equal(s.aktiv,null)
  assert.deepEqual(s.letzte,{id:aktiv.id,status:'abgelehnt'})
  assert.deepEqual(s.aufnahmen,[])
  const z=await zeile()
  assert.deepEqual(Object.keys(z.zustimmungen),['1'])
  assert.ok(z.bis-Date.now()<=3600000)
  assert.equal((await max(weg+'/einlass','POST')).status,200)
})

test('Unbeantwortete Anfragen verfallen, Nachzügler ohne Zustimmung verlassen den Raum',async t=>{
  const {lk,kim,pool,pfad,raum,stand,frei,aufzeichnen,aufnahmen:dienst}=await umgebung(t)
  lk.anwesend(raum,1,2)
  await kim(pfad,'POST',{aktion:'anfragen',ki:false})
  await pool.query("UPDATE mitte.aufnahme SET angelegt=now()-interval '3 minutes'")
  await frei()
  assert.equal((await stand(kim)).letzte.status,'abgelaufen')
  await aufzeichnen()
  lk.raeume.get(raum).add(3)
  await dienst.takt(true)
  assert.deepEqual(lk.entfernt,[3])
  // Geht die fehlende Person, startet eine offene Anfrage mit den übrigen Zustimmungen.
  lk.abschliessen()
  await frei()
  lk.anwesend(raum,1,2)
  await kim(pfad,'POST',{aktion:'anfragen',ki:false})
  lk.anwesend(raum,1)
  await frei()
  assert.equal((await stand(kim)).aktiv.status,'laeuft')
})

test('Eingeladene spielen die Aufnahme ab, andere nicht',async t=>{
  const {lk,kim,max,lea,pfad,stand,aufzeichnen,frei,pool}=await umgebung(t)
  const a=await aufzeichnen(),datei=pfad+'/'+a+'.mp4'
  assert.equal((await max(datei)).status,404)
  assert.equal((await max(pfad,'POST',{aktion:'beenden',aufnahme:a})).status,200,'Alle Aufgezeichneten dürfen beenden')
  assert.ok([...lk.vorgaenge.values()][0].angehalten)
  assert.equal((await stand(kim)).aufnahmen[0].status,'verarbeitung')
  lk.abschliessen()
  await frei()
  const [e]=(await stand(max)).aufnahmen
  assert.equal(e.status,'fertig')
  assert.equal(e.dauer,125)
  assert.ok(e.abspielbar && e.loeschbar)
  const ganz=await max(datei)
  assert.equal(ganz.status,200)
  assert.equal(ganz.headers.get('content-type'),'video/mp4')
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
  await pool.query('UPDATE mitte.aufnahme SET bis=now()')
  await haupt.takt(true)
  assert.equal(lk.dateien.size,1)
})

test('Der Widerruf einer aufgezeichneten Person löscht Video und Text für alle',async t=>{
  const {lk,kim,max,pfad,stand,zeile,fertig,frei,aufzeichnen}=await umgebung(t,async()=>beispieltext)
  const a=await fertig(true)
  assert.equal((await stand(max)).aufnahmen[0].inhalt.kurz,beispieltext.kurz)
  assert.equal(lk.dateien.size,1,'Die Tondatei ist nach der Mitschrift gelöscht')
  assert.equal((await max(pfad,'POST',{aktion:'loeschen',aufnahme:a})).status,200)
  assert.equal(lk.dateien.size,0)
  assert.equal((await zeile()).inhalt,null)
  const [e]=(await stand(kim)).aufnahmen
  assert.equal(e.status,'geloescht')
  assert.ok(!e.inhalt && !e.abspielbar)
  assert.equal((await kim(pfad+'/'+a+'.mp4')).status,404)
  // Eine Löschung während der Verarbeitung wartet, bis LiveKit fertig ist.
  const b=await aufzeichnen(true)
  assert.equal((await kim(pfad,'POST',{aktion:'loeschen',aufnahme:b})).status,409)
  await kim(pfad,'POST',{aktion:'beenden',aufnahme:b})
  assert.equal((await max(pfad,'POST',{aktion:'loeschen',aufnahme:b})).status,200)
  assert.equal((await zeile()).bereinigt,false)
  lk.abschliessen()
  assert.equal(lk.dateien.size,2)
  await frei()
  assert.equal(lk.dateien.size,0)
  assert.equal((await zeile()).bereinigt,true)
})

test('Nach 30 Tagen verschwinden Datei und Eintrag, auch wenn der Speicher zunächst ausfällt',async t=>{
  const {lk,pool,zeile,fertig,frei}=await umgebung(t)
  await fertig()
  const z=await zeile()
  assert.equal(Math.round((z.bis-z.angelegt)/86400000),30)
  await pool.query('UPDATE mitte.aufnahme SET bis=now()')
  const loeschen=lk.speicher.loeschen
  lk.speicher.loeschen=async()=>{throw Error('Speicher nicht erreichbar')}
  await frei()
  assert.ok(await zeile())
  lk.speicher.loeschen=loeschen
  await frei()
  assert.equal(await zeile(),undefined)
  assert.equal(lk.dateien.size,0)
})

test('Fehler beim Start und bei der KI bleiben begrenzt',async t=>{
  let versuche=0
  const {lk,kim,pool,pfad,raum,stand,zeile,fertig,frei}=await umgebung(t,async()=>{versuche++;throw Error('KI nicht erreichbar')})
  await fertig(true)
  for (let i=0;i<4;i++) {
    await pool.query('UPDATE mitte.aufnahme SET ki_ab=now()')
    await frei()
  }
  assert.equal(versuche,3)
  assert.equal((await stand(kim)).aufnahmen[0].ki,'fehler')
  assert.ok((await stand(kim)).aufnahmen[0].abspielbar)
  assert.equal(lk.dateien.size,1)
  lk.stoerung=true
  lk.anwesend(raum,1)
  const s=await (await kim(pfad,'POST',{aktion:'anfragen',ki:false})).json()
  assert.equal(s.aktiv,null)
  assert.equal(s.letzte.status,'fehlgeschlagen')
  // Ein Neustart zwischen Start und Speichern lässt keine Aufnahme unbemerkt weiterlaufen.
  lk.stoerung=false
  await kim(pfad,'POST',{aktion:'anfragen',ki:false})
  await pool.query("UPDATE mitte.aufnahme SET status='startet',bildspur=NULL,beginn=now()-interval '2 minutes' WHERE status='laeuft'")
  await frei()
  assert.ok([...lk.vorgaenge.values()].at(-1).angehalten)
  assert.equal((await zeile()).status,'fehlgeschlagen')
  assert.equal((await zeile()).bereinigt,false)
  lk.abschliessen()
  await frei()
  assert.equal((await zeile()).bereinigt,true)
  assert.equal(lk.dateien.size,1)
})

test('Eingelassene Gäste stimmen zu, sehen keine Inhalte und können löschen',async t=>{
  const {lk,pool,kim,id,pfad,raum,frei}=await umgebung(t,async()=>beispieltext)
  const verwaltung=terminverwaltung(pool),termin=await verwaltung.raum(id)
  const direkt=aufnahmen({pool,zugang:{...video,raumPraefix:'staging-'},termine:verwaltung,...lk})
  const lea={id:3,name:'Lea'}
  lk.anwesend(raum,1,3)
  const {aktiv}=await (await kim(pfad,'POST',{aktion:'anfragen',ki:true})).json()
  await assert.rejects(direkt.einlassPruefen(id,3),{status:409})
  await assert.rejects(direkt.bearbeiten(termin,lea,{aktion:'zustimmen',aufnahme:aktiv.id},false),{status:404})
  await assert.rejects(direkt.bearbeiten(termin,{...lea,freigabe:1},{aktion:'zustimmen',aufnahme:aktiv.id},true),{status:400})
  assert.equal((await direkt.bearbeiten(termin,lea,{aktion:'zustimmen',aufnahme:aktiv.id},true)).aktiv.status,'laeuft')
  await direkt.einlassPruefen(id,3)
  await kim(pfad,'POST',{aktion:'beenden',aufnahme:aktiv.id})
  lk.abschliessen()
  await frei()
  const [a]=(await direkt.zeigen(termin,3,false)).aufnahmen
  assert.deepEqual(Object.keys(a).sort(),['beginn','bis','dauer','id','loeschbar','status'])
  await assert.rejects(direkt.senden(termin,lea,aktiv.id,{headers:{}},{}),{status:404})
  await direkt.bearbeiten(termin,lea,{aktion:'loeschen',aufnahme:aktiv.id},false)
  assert.equal(lk.dateien.size,0)
})
