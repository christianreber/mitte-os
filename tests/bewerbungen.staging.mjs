import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { pruefumgebung } from './pruefumgebung.mjs'
import { sichern,wiederherstellen } from '../apps/staging/sicherung.mjs'

const passwort=randomUUID()
const bewerbung=(mail='nora@example.org')=>({aktion:'eingang',name:'Nora Beispiel',mail,inhalt:'Ich möchte\nmitarbeiten.',eingang:'2026-01-15'})

async function starten(t) {
  const u=await pruefumgebung(t)
  await u.pool.query("INSERT INTO mitte.konto(mail,verwaltung) VALUES('kim@example.org',true),('kai@example.org',false)")
  const anmelden=async (mail,name)=>{
    const b=u.browser()
    assert.equal((await b('/einladung',{mail})).status,200)
    const code=u.post.at(-1).text.match(/\d{6}/)[0]
    await b('/einladung',{mail,code})
    await b('/einladung/abschliessen',{mail,name,passwort})
    assert.equal((await b('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
    return b
  }
  const kim=await anmelden('kim@example.org','Kim'), kai=await anmelden('kai@example.org','Kai')
  u.post.length=0
  const senden=(wert,b=kim,profil=1)=>b('/api/bewerbungen',wert,profil)
  const lesen=async id=>(await kim('/api/bewerbungen'+(id?'?id='+id:''))).json()
  const tun=async (aktion,id,notiz)=>(await senden({aktion,id,...(notiz===undefined?{}:{notiz})})).status
  const eintragen=async mail=>(await (await senden(bewerbung(mail))).json()).id
  return {...u,kim,kai,senden,lesen,tun,eintragen,anmelden}
}
const schritte=b=>b.verlauf.map(v=>[v.aktion,v.person,v.notiz])

test('Eine Bewerbung führt über Rückfrage und Zusage erst mit einem eigenen Schritt zur Einladung',async t=>{
  const u=await starten(t)
  const id=await u.eintragen()
  let b=await u.lesen(id)
  assert.equal(b.zustand,'eingegangen')
  assert.equal(b.eingang,'2026-01-15')
  assert.equal(b.inhalt,'Ich möchte\nmitarbeiten.')
  assert.equal(await u.tun('pruefung',id),200)
  assert.equal(await u.tun('rueckfrage',id,'Woran möchtest du arbeiten?'),200)
  assert.equal((await u.lesen(id)).zustand,'rueckfrage')
  assert.equal(await u.tun('antwort',id,'An der Recherche.'),200)
  assert.equal(await u.tun('einladung',id),409)
  assert.equal(await u.tun('zusage',id,'Passt.'),200)
  b=await u.lesen(id)
  assert.deepEqual([b.zustand,b.eingeladen,b.beigetreten],['zugesagt',false,false])
  assert.equal(u.post.length,0)
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.konto WHERE mail='nora@example.org'")).rowCount,0)

  assert.equal(await u.tun('einladung',id),200)
  assert.deepEqual(u.post.map(p=>p.mail),['nora@example.org'])
  b=await u.lesen(id)
  assert.equal(b.eingeladen,true)
  assert.deepEqual(schritte(b),[['eingang','Kim',''],['pruefung','Kim',''],['rueckfrage','Kim','Woran möchtest du arbeiten?'],
    ['antwort','Kim','An der Recherche.'],['zusage','Kim','Passt.'],['einladung','Kim','']])
  assert.ok(b.verlauf.every(v=>Date.parse(v.zeit)))
  assert.equal(await u.tun('oeffnen',id),409)
  // Die Sperre gegen doppelten Versand gilt auch hier.
  assert.equal(await u.tun('einladung',id),429)
  assert.equal(u.post.length,1)
  await u.anmelden('nora@example.org','Nora')
  assert.equal((await u.lesen(id)).beigetreten,true)
  assert.equal(await u.tun('einladung',id),409)
})

test('Eine Absage verschickt nichts und lässt die Registrierung gesperrt',async t=>{
  const u=await starten(t)
  const id=await u.eintragen()
  await u.tun('pruefung',id)
  assert.equal(await u.tun('absage',id,'Derzeit kein Platz.'),200)
  assert.equal((await u.lesen(id)).zustand,'abgesagt')
  assert.equal(await u.tun('einladung',id),409)
  assert.equal(await u.tun('zusage',id),409)
  assert.equal(await u.tun('oeffnen',id),200)
  assert.equal((await u.lesen(id)).zustand,'pruefung')
  assert.equal(u.post.length,0)
})

test('Weder Eingang noch Zusage erlauben eine Registrierung ohne Einladung',async t=>{
  const u=await starten(t)
  const id=await u.eintragen()
  const gast=u.browser()
  const gesperrt=async()=>{
    for (const weg of ['/registrieren','/registrieren/abschliessen']) assert.equal((await gast(weg,{mail:'nora@example.org'})).status,403)
    await gast('/einladung',{mail:'nora@example.org'})
    assert.equal(u.post.length,0)
    assert.equal((await gast('/api/stand')).status,401)
    assert.equal((await u.pool.query("SELECT 1 FROM mitte.konto WHERE mail='nora@example.org'")).rowCount,0)
  }
  await gesperrt()
  await u.tun('pruefung',id)
  await u.tun('zusage',id)
  await gesperrt()
})

test('Nur die Verwaltung kann Bewerbungen lesen und bearbeiten',async t=>{
  const u=await starten(t)
  const id=await u.eintragen()
  for (const weg of ['','?id='+id]) {
    assert.equal((await u.browser()('/api/bewerbungen'+weg)).status,401)
    assert.equal((await u.kai('/api/bewerbungen'+weg)).status,403)
  }
  for (const wert of [bewerbung('x@example.org'),{aktion:'pruefung',id},{aktion:'loeschen',id}]) {
    assert.equal((await u.senden(wert,u.kai,2)).status,403)
  }
  assert.equal((await u.kim('/api/bewerbungen',{aktion:'loeschen',id},1,'https://fremd.example')).status,403)
  assert.doesNotMatch(await (await u.kai('/api/stand')).text(),/Nora|nora@/)
  assert.doesNotMatch(await (await u.kim('/api/stand')).text(),/Nora|nora@/)
  assert.doesNotMatch(await (await u.kim('/api/bewerbungen')).text(),/mitarbeiten/)
  await u.pool.query('UPDATE mitte.konto SET verwaltung=false WHERE id=1')
  assert.equal((await u.kim('/api/bewerbungen')).status,403)
  assert.equal(await u.tun('loeschen',id),403)
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bewerbung')).rowCount,1)
})

test('Im Testbetrieb sind Bewerbungen auch für die Verwaltung gesperrt',async t=>{
  const {pool,browser,anbieter}=await pruefumgebung(t,0,false,true)
  const uid=await anbieter.registrieren('kim@example.org',passwort)
  await pool.query("INSERT INTO mitte.konto(mail,name,uid,verwaltung) VALUES('kim@example.org','Kim',$1,true)",[uid])
  const kim=browser()
  assert.equal((await kim('/anmelden',{mail:'kim@example.org',passwort})).headers.get('location'),'/zweiter-faktor')
  assert.equal((await kim('/zweiter-faktor',{code:'123456'})).headers.get('location'),'/os/')
  assert.equal((await kim('/api/stand')).status,200)
  assert.equal((await kim('/api/bewerbungen')).status,403)
  assert.equal((await kim('/api/bewerbungen',bewerbung(),1)).status,403)
  assert.equal((await pool.query('SELECT 1 FROM mitte.bewerbung')).rowCount,0)
})

test('Scheitert der Versand, bleibt die Zusage ohne Einladung bestehen',async t=>{
  const u=await starten(t)
  const id=await u.eintragen()
  await u.tun('pruefung',id)
  await u.tun('zusage',id)
  const senden=u.versand.senden
  u.versand.senden=async()=>{throw new Error('Versand gestört')}
  assert.equal(await u.tun('einladung',id),503)
  const b=await u.lesen(id)
  assert.deepEqual([b.zustand,b.eingeladen,b.verlauf.at(-1).aktion],['zugesagt',false,'zusage'])
  assert.equal((await u.pool.query("SELECT 1 FROM mitte.konto WHERE mail='nora@example.org'")).rowCount,0)
  u.versand.senden=senden
  assert.equal(await u.tun('einladung',id),200)
  assert.equal(u.post.length,1)
})

test('Unpassende Schritte, doppelte und unvollständige Bewerbungen werden abgelehnt',async t=>{
  const u=await starten(t)
  const id=await u.eintragen()
  for (const aktion of ['zusage','absage','oeffnen','einladung']) assert.equal(await u.tun(aktion,id),409)
  assert.equal(await u.tun('rueckfrage',id,'Frage?'),409)
  assert.equal(await u.tun('rueckfrage',id,' '),400)
  assert.equal(await u.tun('pruefung',999),404)
  assert.equal((await u.senden(bewerbung('NORA@example.org'))).status,409)
  for (const falsch of [{name:''},{mail:'keine'},{inhalt:' '},{eingang:'2999-01-01'},{eingang:'gestern'},{punkte:3}]) {
    assert.equal((await u.senden({...bewerbung('eva@example.org'),...falsch})).status,400)
  }
  await u.tun('pruefung',id)
  await u.tun('absage',id)
  const neu=await u.eintragen()
  assert.notEqual(neu,id)
  // Eine ältere Entscheidung lässt sich nicht neben einer neuen offenen Bewerbung öffnen.
  assert.equal(await u.tun('oeffnen',id),409)
  const gleichzeitig=await Promise.all([u.tun('pruefung',neu),u.tun('pruefung',neu)])
  assert.deepEqual(gleichzeitig.sort(),[200,409])
  assert.equal((await u.lesen(neu)).verlauf.length,2)
})

test('Löschen entfernt Angaben und Verlauf und hinterlässt nur die Nummer',async t=>{
  const u=await starten(t)
  const id=await u.eintragen()
  await u.tun('pruefung',id)
  assert.equal(await u.tun('loeschen',id),200)
  assert.equal((await u.kim('/api/bewerbungen?id='+id)).status,404)
  assert.deepEqual(await u.lesen(),[])
  assert.equal((await u.pool.query('SELECT 1 FROM mitte.bewerbungsverlauf')).rowCount,0)
  const {rows}=await u.pool.query("SELECT konto,ziel FROM mitte.protokoll WHERE aktion='bewerbung-loeschen'")
  assert.deepEqual(rows,[{konto:1,ziel:String(id)}])
})

test('Bewerbungen lassen sich aus der Tagessicherung wiederherstellen, ältere Sicherungen bleiben lesbar',async t=>{
  const u=await starten(t)
  const id=await u.eintragen()
  await u.tun('pruefung',id)
  await u.tun('rueckfrage',id,'Frage?')
  const archiv=new Map()
  await sichern(u.pool,u.speicher,async (name,puffer)=>archiv.set(name.split('/').slice(3).join('/'),puffer))
  const ziel=await pruefumgebung(t)
  await wiederherstellen(ziel.pool,name=>archiv.get(name),ziel.speicher)
  const zeile=async sql=>(await ziel.pool.query(sql)).rows
  assert.deepEqual(await zeile('SELECT name,mail,eingang::text,zustand FROM mitte.bewerbung'),
    [{name:'Nora Beispiel',mail:'nora@example.org',eingang:'2026-01-15',zustand:'rueckfrage'}])
  assert.deepEqual((await zeile('SELECT aktion FROM mitte.bewerbungsverlauf ORDER BY id')).map(v=>v.aktion),['eingang','pruefung','rueckfrage'])
  assert.equal((await zeile("INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang) VALUES('A','a@example.org','B','2026-01-01') RETURNING id"))[0].id,id+1)

  // Sicherungen von vor den Bewerbungen kennen die beiden Tabellen noch nicht.
  const alt=JSON.parse(gunzipSync(archiv.get('stand.json.gz')))
  delete alt.bewerbung
  delete alt.bewerbungsverlauf
  const frueher=await pruefumgebung(t)
  await wiederherstellen(frueher.pool,name=>name==='stand.json.gz'?gzipSync(JSON.stringify(alt)):archiv.get(name),frueher.speicher)
  assert.equal((await frueher.pool.query('SELECT 1 FROM mitte.konto')).rowCount,2)
  assert.equal((await frueher.pool.query('SELECT 1 FROM mitte.bewerbung')).rowCount,0)
})

test('Der Anwendungsdienst darf Bewerbungen bearbeiten, den Verlauf aber nicht ändern',async t=>{
  const u=await starten(t)
  const id=await u.eintragen()
  const db=await u.pool.connect()
  await db.query('BEGIN')
  try {
    // Die Rolle gilt für die ganze Instanz und verschwindet mit dem Abbruch wieder.
    await db.query(await readFile(new URL('../apps/staging/zugriffsrechte.sql',import.meta.url),'utf8'))
    await db.query('SET LOCAL ROLE mitte_staging')
    assert.equal((await db.query('SELECT 1 FROM mitte.bewerbung')).rowCount,1)
    await db.query("UPDATE mitte.bewerbung SET zustand='pruefung' WHERE id=$1",[id])
    await db.query("INSERT INTO mitte.bewerbungsverlauf(bewerbung,konto,aktion) VALUES($1,1,'pruefung')",[id])
    await db.query("INSERT INTO mitte.bewerbung(name,mail,inhalt,eingang) VALUES('A','a@example.org','B','2026-01-01')")
    for (const sql of ["UPDATE mitte.bewerbungsverlauf SET notiz='anders'",'DELETE FROM mitte.bewerbungsverlauf']) {
      await db.query('SAVEPOINT versuch')
      await assert.rejects(db.query(sql),{code:'42501'})
      await db.query('ROLLBACK TO versuch')
    }
    assert.equal((await db.query('DELETE FROM mitte.bewerbung WHERE id=$1',[id])).rowCount,1)
    assert.equal((await db.query('SELECT 1 FROM mitte.bewerbungsverlauf')).rowCount,0)
  } finally {
    await db.query('ROLLBACK')
    db.release()
  }
})

test('Bewerbungsformular prüft die Adresse vor dem Upload und verbraucht jeden Beleg einmal',async t=>{
  const u=await pruefumgebung(t)
  const mail='testperson@example.org'
  const senden=(weg,felder,beleg)=>fetch(u.ort+'/api/bewerben/'+weg,{method:'POST',
    headers:{origin:u.ursprung,...(felder instanceof FormData?{}:{'content-type':'application/json'}),...(beleg?{'X-Mitte-Bewerbung':beleg}:{})},
    body:felder instanceof FormData?felder:JSON.stringify(felder)})
  const f=new FormData()
  f.set('mail',mail)
  f.set('name','Testperson')
  f.set('inhalt','Ich möchte beim Testen helfen.')
  assert.equal((await senden('einreichen',f)).status,401)
  assert.equal((await senden('code',{mail})).status,204)
  const code=u.post.at(-1).text.match(/\d{6}/)[0]
  assert.equal((await senden('pruefen',{mail,code:'000000'})).status,401)
  const {beleg}=await (await senden('pruefen',{mail,code})).json()
  assert.equal((await senden('pruefen',{mail,code})).status,401)
  f.set('mail','andere@example.org')
  assert.equal((await senden('einreichen',f,beleg)).status,401)
  f.set('mail',mail)
  const beide=await Promise.all([senden('einreichen',f,beleg),senden('einreichen',f,beleg)])
  assert.deepEqual(beide.map(r=>r.status).sort(),[204,401])
})
